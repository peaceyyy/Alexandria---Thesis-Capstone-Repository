import { lstat, open, realpath } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openVerifiedSchoolPdf } from "./school-thesis-files";

vi.mock("server-only", () => ({}));
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  const lstat = vi.fn();
  const open = vi.fn();
  const realpath = vi.fn();
  return {
    ...actual,
    default: { ...actual, lstat, open, realpath },
    lstat,
    open,
    realpath,
  };
});

const VALID_KEY = "11111111-2222-4333-8444-555555555555.pdf";
const ROOT_DIR = path.resolve("/data/users/s24103175/alexandria-data/staging/thesis-pdfs");

describe("openVerifiedSchoolPdf symlink guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("DCISM_THESIS_PDF_DIR", ROOT_DIR);
    vi.mocked(realpath).mockResolvedValue(ROOT_DIR);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects when the configured PDF root itself is a symbolic link", async () => {
    vi.mocked(lstat).mockResolvedValue({
      isDirectory: () => true,
      isSymbolicLink: () => true,
    } as never);

    await expect(openVerifiedSchoolPdf(VALID_KEY)).rejects.toMatchObject({
      code: "CONFIG_ERROR",
    });
    expect(open).not.toHaveBeenCalled();
  });

  it("rejects when opening the target file hits ELOOP from O_NOFOLLOW or lstat detects a symlink", async () => {
    vi.mocked(lstat)
      .mockResolvedValueOnce({
        isDirectory: () => true,
        isSymbolicLink: () => false,
      } as never)
      .mockResolvedValueOnce({
        isSymbolicLink: () => false,
      } as never);

    vi.mocked(open).mockRejectedValue(
      Object.assign(new Error("ELOOP"), { code: "ELOOP" }),
    );

    await expect(openVerifiedSchoolPdf(VALID_KEY)).rejects.toMatchObject({
      code: "SYMLINK_REJECTED",
    });
  });
});
