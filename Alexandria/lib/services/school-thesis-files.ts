import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, realpath, rename, unlink, type FileHandle } from "node:fs/promises";
import path from "node:path";
import { MAX_THESIS_PDF_BYTES } from "../upload/file-validation";

const UUID_PDF_KEY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/;
const STREAM_CHUNK_BYTES = 64 * 1024;

export type SchoolPdfErrorCode =
  | "INVALID_KEY"
  | "CONFIG_ERROR"
  | "NOT_FOUND"
  | "SYMLINK_REJECTED"
  | "INVALID_FILE"
  | "IO_ERROR";

export class SchoolPdfError extends Error {
  readonly code: SchoolPdfErrorCode;

  constructor(code: SchoolPdfErrorCode, message: string) {
    super(message);
    this.name = "SchoolPdfError";
    this.code = code;
  }
}

export function isValidSchoolPdfStorageKey(storageKey: string): boolean {
  return UUID_PDF_KEY_PATTERN.test(storageKey);
}

export async function resolveVerifiedPdfRoot(): Promise<string> {
  const configuredDir = process.env.DCISM_THESIS_PDF_DIR?.trim();
  if (!configuredDir || !path.isAbsolute(configuredDir)) {
    throw new SchoolPdfError(
      "CONFIG_ERROR",
      "DCISM_THESIS_PDF_DIR must be configured as an absolute directory path.",
    );
  }

  let dirStat;
  try {
    dirStat = await lstat(configuredDir);
  } catch {
    throw new SchoolPdfError(
      "CONFIG_ERROR",
      "The configured thesis PDF root directory is unavailable.",
    );
  }

  if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) {
    throw new SchoolPdfError(
      "CONFIG_ERROR",
      "The configured thesis PDF root must be a real directory, not a symbolic link.",
    );
  }

  try {
    return await realpath(configuredDir);
  } catch {
    throw new SchoolPdfError(
      "CONFIG_ERROR",
      "The configured thesis PDF root directory could not be resolved.",
    );
  }
}

function createFileHandleStream(
  handle: FileHandle,
  signal?: AbortSignal,
): ReadableStream<Uint8Array> {
  let closed = false;
  let position = 0;

  let onAbort: (() => void) | undefined;

  const closeHandle = async () => {
    if (closed) return;
    closed = true;
    if (signal && onAbort) {
      signal.removeEventListener("abort", onAbort);
    }
    await handle.close().catch(() => {});
  };

  return new ReadableStream<Uint8Array>({
    start(controller) {
      if (!signal) return;
      onAbort = () => {
        void closeHandle();
        try {
          controller.close();
        } catch {
          // Stream may already be closed or errored.
        }
      };
      if (signal.aborted) {
        onAbort();
      } else {
        signal.addEventListener("abort", onAbort, { once: true });
      }
    },
    async pull(controller) {
      if (closed || signal?.aborted) {
        await closeHandle();
        try {
          controller.close();
        } catch {
          // Stream may already be closed.
        }
        return;
      }

      try {
        const buffer = new Uint8Array(STREAM_CHUNK_BYTES);
        const { bytesRead } = await handle.read(buffer, 0, buffer.byteLength, position);
        if (bytesRead === 0) {
          await closeHandle();
          controller.close();
          return;
        }
        position += bytesRead;
        controller.enqueue(bytesRead === buffer.byteLength ? buffer : buffer.subarray(0, bytesRead));
      } catch (error) {
        await closeHandle();
        controller.error(error);
      }
    },
    async cancel() {
      await closeHandle();
    },
  });
}

function getErrnoCode(error: unknown): string | undefined {
  return error instanceof Error && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;
}

/**
 * Open a validated `<uuid>.pdf` inside DCISM_THESIS_PDF_DIR without following symlinks,
 * verify the opened descriptor via fstat, and return a clean Web ReadableStream.
 */
export async function openVerifiedSchoolPdf(
  storageKey: string,
  signal?: AbortSignal,
): Promise<{ size: number; stream: ReadableStream<Uint8Array> }> {
  if (!isValidSchoolPdfStorageKey(storageKey)) {
    throw new SchoolPdfError("INVALID_KEY", "Invalid PDF storage key format.");
  }

  const verifiedRoot = await resolveVerifiedPdfRoot();
  const candidatePath = path.join(/*turbopackIgnore: true*/ verifiedRoot, storageKey);
  if (path.dirname(candidatePath) !== verifiedRoot) {
    throw new SchoolPdfError("INVALID_KEY", "PDF path escapes the verified root.");
  }

  const noFollowFlag = constants.O_NOFOLLOW ?? 0;
  if (noFollowFlag === 0) {
    // Fallback on platforms without O_NOFOLLOW (e.g., Windows during local unit tests).
    let entryStat;
    try {
      entryStat = await lstat(candidatePath);
    } catch (error) {
      const code = getErrnoCode(error);
      if (code === "ENOENT" || code === "ENOTDIR") {
        throw new SchoolPdfError("NOT_FOUND", "Referenced PDF file does not exist.");
      }
      throw new SchoolPdfError("IO_ERROR", "Referenced PDF file could not be inspected.");
    }
    if (entryStat.isSymbolicLink()) {
      throw new SchoolPdfError("SYMLINK_REJECTED", "Symbolic links are not allowed.");
    }
  }

  let handle: FileHandle;
  try {
    handle = await open(candidatePath, constants.O_RDONLY | noFollowFlag);
  } catch (error) {
    const code = getErrnoCode(error);
    if (code === "ENOENT" || code === "ENOTDIR") {
      throw new SchoolPdfError("NOT_FOUND", "Referenced PDF file does not exist.");
    }
    if (code === "ELOOP" || code === "EMLINK") {
      throw new SchoolPdfError("SYMLINK_REJECTED", "Symbolic links are not allowed.");
    }
    throw new SchoolPdfError("IO_ERROR", "Referenced PDF file could not be opened.");
  }

  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size <= 0) {
      throw new SchoolPdfError("INVALID_FILE", "Referenced PDF is not a non-empty regular file.");
    }

    return {
      size: stat.size,
      stream: createFileHandleStream(handle, signal),
    };
  } catch (error) {
    await handle.close().catch(() => {});
    if (error instanceof SchoolPdfError) {
      throw error;
    }
    throw new SchoolPdfError("IO_ERROR", "Referenced PDF file metadata could not be read.");
  }
}

export type PromotedSchoolPdf = {
  storageKey: string;
  byteSize: number;
  checksumSha256: string;
};

/**
 * Write a validated PDF to a temporary file inside DCISM_THESIS_PDF_DIR, sync it,
 * and atomically promote it to a new `<uuid>.pdf` storage key on the same filesystem.
 */
export async function stageAndPromoteSchoolPdf(file: File): Promise<PromotedSchoolPdf> {
  const verifiedRoot = await resolveVerifiedPdfRoot();
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_THESIS_PDF_BYTES) {
    throw new SchoolPdfError("INVALID_FILE", "Validated PDF size is out of range.");
  }

  const checksumSha256 = createHash("sha256").update(bytes).digest("hex");
  const storageKey = `${randomUUID().toLowerCase()}.pdf`;
  const tempPath = path.join(/*turbopackIgnore: true*/ verifiedRoot, `.tmp-${randomUUID().toLowerCase()}.pdf`);
  const finalPath = path.join(/*turbopackIgnore: true*/ verifiedRoot, storageKey);

  if (path.dirname(finalPath) !== verifiedRoot || !isValidSchoolPdfStorageKey(storageKey)) {
    throw new SchoolPdfError("INVALID_KEY", "Generated PDF storage key is invalid.");
  }

  let handle: FileHandle | null = null;
  try {
    handle = await open(
      tempPath,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL,
      0o600,
    );
    let offset = 0;
    while (offset < bytes.byteLength) {
      const { bytesWritten } = await handle.write(bytes, offset, bytes.byteLength - offset, offset);
      if (bytesWritten <= 0) {
        throw new SchoolPdfError("IO_ERROR", "Incomplete write while staging PDF.");
      }
      offset += bytesWritten;
    }
    await handle.sync();
    await handle.close();
    handle = null;

    await rename(tempPath, finalPath);
    return {
      storageKey,
      byteSize: bytes.byteLength,
      checksumSha256,
    };
  } catch (error) {
    if (handle) {
      await handle.close().catch(() => {});
    }
    await unlink(tempPath).catch(() => {});
    if (error instanceof SchoolPdfError) {
      throw error;
    }
    throw new SchoolPdfError("IO_ERROR", "The thesis PDF could not be stored.");
  }
}

/**
 * Remove only a specific validated `<uuid>.pdf` created by an unsuccessful attempt.
 * Returns null on success (or if already absent), or a sanitized failure reason.
 */
export async function removePromotedSchoolPdf(storageKey: string): Promise<string | null> {
  if (!isValidSchoolPdfStorageKey(storageKey)) {
    return "INVALID_KEY";
  }

  try {
    const verifiedRoot = await resolveVerifiedPdfRoot();
    const candidatePath = path.join(/*turbopackIgnore: true*/ verifiedRoot, storageKey);
    if (path.dirname(candidatePath) !== verifiedRoot) {
      return "INVALID_KEY";
    }

    const entryStat = await lstat(candidatePath);
    if (entryStat.isSymbolicLink() || !entryStat.isFile()) {
      return "INVALID_FILE";
    }
    await unlink(candidatePath);
    return null;
  } catch (error) {
    const code = getErrnoCode(error);
    if (code === "ENOENT") {
      return null;
    }
    return code ?? "CLEANUP_FAILED";
  }
}
