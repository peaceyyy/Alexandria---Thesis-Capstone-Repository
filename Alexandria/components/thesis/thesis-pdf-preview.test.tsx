import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThesisPdfPreview } from "./thesis-pdf-preview";

const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

function stubBrowserCapabilities({
  pdfViewerEnabled = true,
  coarsePointer = false,
  userAgent = DESKTOP_UA,
}: {
  pdfViewerEnabled?: boolean;
  coarsePointer?: boolean;
  userAgent?: string;
} = {}) {
  Object.defineProperty(window.navigator, "pdfViewerEnabled", {
    configurable: true,
    value: pdfViewerEnabled,
  });
  Object.defineProperty(window.navigator, "userAgent", {
    configurable: true,
    value: userAgent,
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === "(pointer: coarse)" ? coarsePointer : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
      onchange: null,
    })),
  });
}

describe("ThesisPdfPreview", () => {
  beforeEach(() => {
    stubBrowserCapabilities();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not render an iframe during server rendering", () => {
    const html = renderToString(
      <ThesisPdfPreview
        title="Sample Thesis"
        previewUrl="/api/school/theses/1/file"
        downloadUrl="/api/school/theses/1/file?download=1"
      />,
    );

    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("Open PDF");
  });

  it("renders the iframe and header actions on desktop browsers with inline PDF support", () => {
    render(
      <ThesisPdfPreview
        title="Sample Thesis"
        previewUrl="/api/school/theses/1/file"
        downloadUrl="/api/school/theses/1/file?download=1"
      />,
    );

    expect(screen.getByTitle("PDF preview: Sample Thesis")).toHaveAttribute(
      "src",
      "/api/school/theses/1/file",
    );
    expect(screen.getAllByRole("link", { name: "Open PDF" })).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: "Download PDF" })).toHaveLength(1);
  });

  it("shows the fallback card instead of an iframe when pdfViewerEnabled is false", () => {
    stubBrowserCapabilities({ pdfViewerEnabled: false });

    render(
      <ThesisPdfPreview
        title="Sample Thesis"
        previewUrl="/api/school/theses/1/file"
        downloadUrl="/api/school/theses/1/file?download=1"
      />,
    );

    expect(screen.queryByTitle("PDF preview: Sample Thesis")).not.toBeInTheDocument();
    expect(
      screen.getByText("Inline PDF preview isn't available on this browser."),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Open PDF" })).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: "Download PDF" })).toHaveLength(1);
  });

  it("shows the fallback card on touch-first devices even when pdfViewerEnabled is true", () => {
    stubBrowserCapabilities({ pdfViewerEnabled: true, coarsePointer: true });

    render(
      <ThesisPdfPreview
        title="Sample Thesis"
        previewUrl="/api/school/theses/1/file"
        downloadUrl="/api/school/theses/1/file?download=1"
      />,
    );

    expect(screen.queryByTitle("PDF preview: Sample Thesis")).not.toBeInTheDocument();
    expect(
      screen.getByText("Inline PDF preview isn't available on this browser."),
    ).toBeInTheDocument();
  });

  it("shows the fallback card for mobile user agents", () => {
    stubBrowserCapabilities({
      pdfViewerEnabled: true,
      coarsePointer: false,
      userAgent: ANDROID_UA,
    });

    render(
      <ThesisPdfPreview
        title="Sample Thesis"
        previewUrl="/api/school/theses/1/file"
        downloadUrl="/api/school/theses/1/file?download=1"
      />,
    );

    expect(screen.queryByTitle("PDF preview: Sample Thesis")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open PDF" })).toHaveAttribute(
      "href",
      "/api/school/theses/1/file",
    );
  });

  it("shows the empty message when no preview URL is available", () => {
    render(<ThesisPdfPreview title="Sample Thesis" previewUrl={null} />);

    expect(
      screen.getByText("A PDF preview is not available for this thesis."),
    ).toBeInTheDocument();
    expect(screen.queryByTitle("PDF preview: Sample Thesis")).not.toBeInTheDocument();
  });

  it("passes the download attribute for static mock admin PDFs", () => {
    stubBrowserCapabilities({ pdfViewerEnabled: false });

    render(
      <ThesisPdfPreview
        title="Mock Thesis"
        previewUrl="/dummy.pdf"
        downloadUrl="/dummy.pdf"
        downloadFileName="sample-thesis.pdf"
        variant="admin-mock"
      />,
    );

    expect(screen.getByRole("link", { name: "Download PDF" })).toHaveAttribute(
      "download",
      "sample-thesis.pdf",
    );
  });
});
