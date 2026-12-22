import { NextResponse, type NextRequest } from "next/server";
import { getThesisAccess } from "@/lib/auth/thesis-access";
import { getCurrentUser } from "@/lib/services/auth-service";
import { isSchoolThesisBrowseEnabled } from "@/lib/services/school-thesis-browse";
import { getSchoolThesisFileTarget } from "@/lib/services/school-thesis-detail";
import { isSchoolPublicReleaseEnabled } from "@/lib/services/school-postgres-config";
import { openVerifiedSchoolPdf, SchoolPdfError } from "@/lib/services/school-thesis-files";
import { safePdfName } from "@/lib/upload/pdf-filename";

const PRIVATE_RESPONSE_HEADERS = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie, Authorization, Host",
};

function notFoundResponse() {
  return NextResponse.json(
    { error: "Thesis not found." },
    { status: 404, headers: PRIVATE_RESPONSE_HEADERS },
  );
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await isSchoolThesisBrowseEnabled())) {
    return notFoundResponse();
  }

  const { id: rawId } = await params;
  const thesisId = Number(rawId);
  if (!Number.isSafeInteger(thesisId) || thesisId < 1) {
    return notFoundResponse();
  }

  const [principalResult, targetResult] = await Promise.all([
    getCurrentUser(),
    getSchoolThesisFileTarget(thesisId),
  ]);

  if (targetResult.error) {
    return NextResponse.json(
      { error: "The thesis PDF could not be opened." },
      { status: 500, headers: PRIVATE_RESPONSE_HEADERS },
    );
  }

  if (!targetResult.data) {
    return notFoundResponse();
  }

  const { thesis, file } = targetResult.data;
  const viewer = principalResult.error ? null : principalResult.data;
  const access = getThesisAccess(thesis, viewer, isSchoolPublicReleaseEnabled());
  const wantsDownload = request.nextUrl.searchParams.get("download") === "1";

  if (!access.canPreviewPdf || (wantsDownload && !access.canDownloadPdf)) {
    return notFoundResponse();
  }

  if (!file || file.content_type !== "application/pdf") {
    return notFoundResponse();
  }

  try {
    const { size, stream } = await openVerifiedSchoolPdf(file.storage_key, request.signal);
    const fileName = safePdfName(thesis.title);
    const disposition = wantsDownload ? "attachment" : "inline";

    return new NextResponse(stream, {
      status: 200,
      headers: {
        ...PRIVATE_RESPONSE_HEADERS,
        "Content-Type": "application/pdf",
        "Content-Length": String(size),
        "Content-Disposition": `${disposition}; filename="${fileName}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof SchoolPdfError) {
      console.error("[school-thesis-file] File open failed", {
        thesisId,
        code: error.code,
      });
      if (error.code === "NOT_FOUND") {
        return notFoundResponse();
      }
      return NextResponse.json(
        { error: "The thesis PDF could not be opened." },
        { status: 500, headers: PRIVATE_RESPONSE_HEADERS },
      );
    }

    console.error("[school-thesis-file] Unexpected file error", { thesisId });
    return NextResponse.json(
      { error: "The thesis PDF could not be opened." },
      { status: 500, headers: PRIVATE_RESPONSE_HEADERS },
    );
  }
}
