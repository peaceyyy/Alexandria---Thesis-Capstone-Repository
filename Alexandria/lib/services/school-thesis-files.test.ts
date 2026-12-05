import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openVerifiedSchoolPdf, SchoolPdfError } from "./school-thesis-files";

vi.mock("server-only", () => ({}));

const VALID_KEY = "11111111-2222-4333-8444-555555555555.pdf";

async function readAllBytes(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

describe("openVerifiedSchoolPdf", () => {
  let tempRoot: string;

  beforeEach(async () => {
    tempRoot = await mkdtemp(path.join(os.tmpdir(), "alexandria-school-pdf-"));
    vi.stubEnv("DCISM_THESIS_PDF_DIR", tempRoot);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(tempRoot, { recursive: true, force: true });
  });

  it("streams a verified PDF file from the configured directory", async () => {
    await writeFile(path.join(tempRoot, VALID_KEY), "%PDF-1.4\nsynthetic\n");

    const { size, stream } = await openVerifiedSchoolPdf(VALID_KEY);
    const content = await readAllBytes(stream);

    expect(size).toBe(Buffer.byteLength("%PDF-1.4\nsynthetic\n"));
    expect(content).toBe("%PDF-1.4\nsynthetic\n");
  });

  it.each([
    "../secret.pdf",
    "nested/11111111-2222-4333-8444-555555555555.pdf",
    "11111111-2222-4333-8444-555555555555.PDF",
    "plain-name.pdf",
  ])("rejects invalid storage key %s", async (invalidKey) => {
    await expect(openVerifiedSchoolPdf(invalidKey)).rejects.toMatchObject({
      name: "SchoolPdfError",
      code: "INVALID_KEY",
    });
  });

  it("rejects missing or non-absolute DCISM_THESIS_PDF_DIR", async () => {
    vi.stubEnv("DCISM_THESIS_PDF_DIR", "relative/path");
    await expect(openVerifiedSchoolPdf(VALID_KEY)).rejects.toMatchObject({
      code: "CONFIG_ERROR",
    });

    vi.stubEnv("DCISM_THESIS_PDF_DIR", "");
    await expect(openVerifiedSchoolPdf(VALID_KEY)).rejects.toMatchObject({
      code: "CONFIG_ERROR",
    });
  });

  it("reports NOT_FOUND when the referenced file does not exist", async () => {
    await expect(openVerifiedSchoolPdf(VALID_KEY)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("rejects empty files and directories", async () => {
    await writeFile(path.join(tempRoot, VALID_KEY), "");
    await expect(openVerifiedSchoolPdf(VALID_KEY)).rejects.toMatchObject({
      code: "INVALID_FILE",
    });

    const dirKey = "22222222-2222-4333-8444-555555555555.pdf";
    await mkdir(path.join(tempRoot, dirKey));
    await expect(openVerifiedSchoolPdf(dirKey)).rejects.toBeInstanceOf(SchoolPdfError);
  });
});
