import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/services/auth-service";
import { getThesisAccess, type ThesisAccessRecord } from "@/lib/auth/thesis-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { TEASER_PUBLIC_BUCKET, TEASER_STAGING_BUCKET } from "@/lib/upload/storage-helper";

const SIGNED_URL_TTL_SECONDS = 60;
const PRIVATE_RESPONSE_HEADERS = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie, Authorization",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const thesisId = Number((await params).id);
  if (!Number.isSafeInteger(thesisId) || thesisId < 1) {
    return NextResponse.json({ error: "Invalid thesis identifier." }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: "Media access is not configured." }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
  }

  const [principalResult, thesisResult] = await Promise.all([
    getCurrentUser(),
    admin.from("theses").select("review_status, project_progress, submitted_by_user_id").eq("id", thesisId).maybeSingle(),
  ]);

  if (thesisResult.error || !thesisResult.data) {
    return NextResponse.json({ error: "Thesis not found." }, { status: 404, headers: PRIVATE_RESPONSE_HEADERS });
  }

  const thesis = thesisResult.data as ThesisAccessRecord;
  const viewer = principalResult.error ? null : principalResult.data;
  const access = getThesisAccess(thesis, viewer);

  if (!access.canPreviewCover) {
    return NextResponse.json({ error: "You do not have access to this teaser thumbnail." }, { status: 403, headers: PRIVATE_RESPONSE_HEADERS });
  }

  const mediaResult = await admin
    .from("thesis_media")
    .select("staging_storage_path, published_storage_path")
    .eq("thesis_id", thesisId)
    .eq("asset_kind", "teaser_thumbnail")
    .maybeSingle();

  if (mediaResult.error || !mediaResult.data) {
    return NextResponse.json({ error: "A teaser thumbnail is not available." }, { status: 404, headers: PRIVATE_RESPONSE_HEADERS });
  }

  if (access.isPublicRecord && mediaResult.data.published_storage_path) {
    const { data } = admin.storage
      .from(TEASER_PUBLIC_BUCKET)
      .getPublicUrl(mediaResult.data.published_storage_path);
    return NextResponse.redirect(data.publicUrl, { headers: PRIVATE_RESPONSE_HEADERS });
  }

  // Protected records must never fall back to a public-bucket URL.
  if (!mediaResult.data.staging_storage_path) {
    return NextResponse.json({ error: "A teaser thumbnail is not available." }, { status: 404, headers: PRIVATE_RESPONSE_HEADERS });
  }

  const { data: signed, error: signingError } = await admin.storage
    .from(TEASER_STAGING_BUCKET)
    .createSignedUrl(mediaResult.data.staging_storage_path, SIGNED_URL_TTL_SECONDS);
  if (signingError || !signed?.signedUrl) {
    return NextResponse.json({ error: "The teaser thumbnail could not be opened." }, { status: 502, headers: PRIVATE_RESPONSE_HEADERS });
  }

  return NextResponse.redirect(signed.signedUrl, { headers: PRIVATE_RESPONSE_HEADERS });
}
