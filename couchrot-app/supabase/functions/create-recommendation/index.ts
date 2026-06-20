// CouchRot create-recommendation edge function
//
// POST /functions/v1/create-recommendation
// Auth: Bearer <user JWT> required.
//
// Body:
//   {
//     library_item_id: string,        // must belong to user, status='consumed', ranked
//     group_ids?: string[],           // user must be a member of each
//     to_public_profile?: boolean     // send to user's followers
//   }
// At least one of group_ids (non-empty) or to_public_profile=true is required.
//
// Behavior:
//   1. Resolve user from JWT.
//   2. Verify the library item is yours, consumed, and ranked.
//   3. Verify you're a member of every target group (RLS-enforced lookup).
//   4. Upsert one `recommendations` row snapshotting rank_at_recommendation
//      from library_items.rank_in_category.
//   5. Upsert `recommendation_targets`:
//        - one per group (target_type='group')
//        - plus one target_type='public_profile' if requested
//      The fanout_recommendation_notifications trigger fans notifications out
//      to group members and followers respectively.
//
// Returns:
//   { recommendation_id, target_count }

import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
  const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return json({ error: "Server misconfigured" }, 500);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Missing Authorization header" }, 401);

  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userErr } = await userClient.auth.getUser();
  if (userErr || !user) return json({ error: "Invalid or expired session" }, 401);

  let body: {
    library_item_id?: string;
    group_ids?: unknown;
    to_public_profile?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const libraryItemId = body.library_item_id;
  if (!libraryItemId || typeof libraryItemId !== "string") {
    return json({ error: "library_item_id required" }, 400);
  }
  const groupIds = Array.isArray(body.group_ids)
    ? body.group_ids.filter((x): x is string => typeof x === "string")
    : [];
  const toPublic = body.to_public_profile === true;
  if (groupIds.length === 0 && !toPublic) {
    return json({ error: "At least one target required" }, 400);
  }
  // Dedupe.
  const uniqueGroupIds = Array.from(new Set(groupIds));

  // Verify the library item.
  const { data: libRow, error: libErr } = await userClient
    .from("library_items")
    .select("id, media_id, status, rank_in_category, user_id")
    .eq("id", libraryItemId)
    .single();
  if (libErr || !libRow) {
    return json({ error: "Library item not found" }, 404);
  }
  if (libRow.user_id !== user.id) {
    return json({ error: "Not your library item" }, 403);
  }
  if (libRow.status !== "consumed" || libRow.rank_in_category == null) {
    return json({ error: "Item must be rotted (consumed + ranked) before recommending" }, 400);
  }

  // Verify membership in every target group (RLS-enforced).
  if (uniqueGroupIds.length > 0) {
    const { data: memberships, error: memErr } = await userClient
      .from("group_members")
      .select("group_id")
      .eq("user_id", user.id)
      .in("group_id", uniqueGroupIds);
    if (memErr) {
      console.error("membership check failed:", memErr);
      return json({ error: "Failed to verify group membership" }, 500);
    }
    const memberOf = new Set((memberships ?? []).map((m) => m.group_id));
    const notMember = uniqueGroupIds.filter((g) => !memberOf.has(g));
    if (notMember.length > 0) {
      return json(
        { error: "Not a member of all target groups", offending: notMember },
        403,
      );
    }
  }

  // Upsert the recommendation. One rec per (recommender, media) — re-sending
  // bumps recommended_at + refreshes the rank snapshot.
  const { data: rec, error: recErr } = await userClient
    .from("recommendations")
    .upsert(
      {
        recommender_id: user.id,
        media_id: libRow.media_id,
        rank_at_recommendation: libRow.rank_in_category,
        recommended_at: new Date().toISOString(),
      },
      { onConflict: "recommender_id,media_id" },
    )
    .select("id")
    .single();
  if (recErr || !rec) {
    console.error("recommendations upsert failed:", recErr);
    return json({ error: "Failed to create recommendation" }, 500);
  }

  // Bulk upsert targets (idempotent — re-targeting the same group is a no-op,
  // doesn't fire fanout_recommendation_notifications a second time).
  const targetRows: Array<{
    recommendation_id: string;
    target_type: "group" | "public_profile";
    group_id: string | null;
  }> = uniqueGroupIds.map((gid) => ({
    recommendation_id: rec.id,
    target_type: "group",
    group_id: gid,
  }));
  if (toPublic) {
    targetRows.push({
      recommendation_id: rec.id,
      target_type: "public_profile",
      group_id: null,
    });
  }
  const { error: tgtErr } = await userClient
    .from("recommendation_targets")
    .upsert(targetRows, {
      onConflict: "recommendation_id,group_id",
      ignoreDuplicates: true,
    });
  if (tgtErr) {
    console.error("recommendation_targets upsert failed:", tgtErr);
    return json({ error: "Failed to attach targets" }, 500);
  }

  return json({
    recommendation_id: rec.id,
    target_count: targetRows.length,
  });
});
