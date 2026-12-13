import "server-only";

import { createAdminClient } from "../supabase/admin";

/**
 * Batch-resolves Supabase public.users display names by UUID while auth/users remain on Supabase.
 */
export async function loadSupabaseUserNames(userIds: string[]): Promise<Map<string, string>> {
  const uniqueIds = [...new Set(userIds.filter(Boolean))];
  if (uniqueIds.length === 0) return new Map();

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("users")
      .select("id, profile_name")
      .in("id", uniqueIds);
    if (error || !data) return new Map();

    return new Map(
      (data as Array<{ id: string; profile_name: string | null }>).map((row) => [
        row.id,
        row.profile_name?.trim() || "Unknown user",
      ]),
    );
  } catch {
    return new Map();
  }
}
