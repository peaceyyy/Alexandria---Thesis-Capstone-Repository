import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/services/auth-service";
import { getThesisAccess, type ThesisAccessRecord } from "@/lib/auth/thesis-access";
import { createAdminClient } from "@/lib/supabase/admin";

const THESIS_FILES_BUCKET = "thesis_files_bucket";
const SIGNED_URL_TTL_SECONDS = 60;
const PRIVATE_RESPONSE_HEADERS = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie, Authorization",
};

type ThesisAccessRow = ThesisAccessRecord & {
  id: number;
  title: string;
};

function safePdfName(title: string) {
  const normalizedTitle = title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 100);

  return `${normalizedTitle || "thesis"}.pdf`;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: rawId } = await params;
  const thesisId = Number(rawId);

  if (!Number.isSafeInteger(thesisId) || thesisId < 1) {
    return NextResponse.json(
      { error: "Invalid thesis identifier." },
      { status: 400, headers: PRIVATE_RESPONSE_HEADERS },
    );
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "File access is not configured." },
      { status: 500, headers: PRIVATE_RESPONSE_HEADERS },
    );
  }

  const [principalResult, thesisResult] = await Promise.all([
    getCurrentUser(),
    admin
      .from("theses")
      .select("id, title, review_status, project_progress, submitted_by_user_id")
      .eq("id", thesisId)
      .maybeSingle(),
  ]);

  if (thesisResult.error || !thesisResult.data) {
    return NextResponse.json(
      { error: "Thesis not found." },
      { status: 404, headers: PRIVATE_RESPONSE_HEADERS },
    );
  }

  const thesis = thesisResult.data as ThesisAccessRow;
  const viewer = principalResult.error ? null : principalResult.data;
  const access = getThesisAccess(thesis, viewer);
  const wantsDownload = request.nextUrl.searchParams.get("download") === "1";

  if (!access.canPreviewPdf || (wantsDownload && !access.canDownloadPdf)) {
    return NextResponse.json(
      { error: "You do not have access to this thesis PDF." },
      { status: 403, headers: PRIVATE_RESPONSE_HEADERS },
    );
  }

  // Resolve private asset metadata only after the viewer is authorized.
  const fileResult = await admin
    .from("thesis_files")
    .select("storage_path, file_type")
    .eq("thesis_id", thesisId)
    .eq("is_primary", true)
    .maybeSingle();

  if (
    fileResult.error
    || !fileResult.data?.storage_path
    || fileResult.data.file_type !== "application/pdf"
  ) {
    return NextResponse.json(
      { error: "A primary thesis PDF is not available." },
      { status: 404, headers: PRIVATE_RESPONSE_HEADERS },
    );
  }

  const fileName = safePdfName(thesis.title);
  const { data: signedFile, error: signedFileError } = await admin.storage
    .from(THESIS_FILES_BUCKET)
    .createSignedUrl(
      fileResult.data.storage_path,
      SIGNED_URL_TTL_SECONDS,
      wantsDownload ? { download: fileName } : undefined,
    );

  if (signedFileError || !signedFile?.signedUrl) {
    return NextResponse.json(
      { error: "The thesis PDF could not be opened." },
      { status: 502, headers: PRIVATE_RESPONSE_HEADERS },
    );
  }

  return NextResponse.redirect(signedFile.signedUrl, {
    headers: PRIVATE_RESPONSE_HEADERS,
  });
}
