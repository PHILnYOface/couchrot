// CouchRot rank-item edge function
//
// POST /functions/v1/rank-item
// Auth: Bearer <user JWT> required.
//
// Body: provide EITHER library_item_id (existing row) OR media (create row),
// PLUS the two neighbor library_item_ids that the binary search converged on.
//   {
//     library_item_id?: string,
//     media?: {
//       source: 'tmdb_movie' | 'tmdb_show' | 'google_books' | 'rawg',
//       source_id: string,
//       category: 'movies' | 'shows' | 'books' | 'games',
//       title: string,
//       metadata: object,
//     },
//     better_neighbor_id: string | null,  // ranked above the new item (null = top)
//     worse_neighbor_id: string | null,   // ranked below the new item (null = bottom)
//   }
//
// Behavior:
//   1. Auth user from JWT.
//   2. Resolve the target without writing library_items: for library_item_id, load
//      the row; for media, upsert the catalog row and look up any existing
//      library row (read-only).
//   3. Verify each provided neighbor belongs to the user, has status='consumed',
//      has non-null rank_in_category, matches the new item's category, and is not
//      the item being ranked (re-rank case).
//   4. Compute rank as midpoint of neighbors, or top.rank+1 / bottom.rank-1 / 1.0.
//   5. Write library_items in a single statement (UPDATE existing row, or INSERT
//      a new one with rank+status+consumed_at all set). Neighbor validation
//      precedes this so a failed call cannot leave a consumed+unranked row.
//
// Returns:
//   { library_item_id, media_id, category, rank_in_category, was_already_consumed }

import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SOURCES = new Set(["tmdb_movie", "tmdb_show", "google_books", "rawg"]);
const CATEGORIES = new Set(["movies", "shows", "books", "games"]);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

type Neighbor = { id: string; rank: number; category: string } | null;

async function loadNeighbor(
  client: SupabaseClient,
  userId: string,
  id: string | null,
  expectedCategory: string | null,
  excludeLibraryItemId: string | null,
): Promise<{ ok: true; value: Neighbor } | { ok: false; error: string }> {
  if (id == null) return { ok: true, value: null };
  if (id === excludeLibraryItemId) {
    return { ok: false, error: "Neighbor cannot be the item being ranked" };
  }
  const { data, error } = await client
    .from("library_items")
    .select("id, rank_in_category, status, user_id, media:media_items(category)")
    .eq("id", id)
    .single();
  if (error || !data) return { ok: false, error: "Neighbor not found" };
  if (data.user_id !== userId) {
    return { ok: false, error: "Neighbor does not belong to user" };
  }
  if (data.status !== "consumed" || data.rank_in_category == null) {
    return { ok: false, error: "Neighbor is not ranked" };
  }
  // Supabase typing returns media as array-or-object depending on relationship inference.
  const cat = Array.isArray((data as { media: unknown }).media)
    ? ((data as { media: { category: string }[] }).media[0]?.category ?? null)
    : ((data as { media: { category: string } | null }).media?.category ?? null);
  if (expectedCategory && cat && cat !== expectedCategory) {
    return { ok: false, error: "Neighbor is in a different category" };
  }
  return {
    ok: true,
    value: {
      id: data.id,
      rank: data.rank_in_category as number,
      category: cat ?? "",
    },
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
  const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
  const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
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
    media?: {
      source?: string;
      source_id?: string;
      category?: string;
      title?: string;
      metadata?: Record<string, unknown>;
    };
    better_neighbor_id?: string | null;
    worse_neighbor_id?: string | null;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const { library_item_id, media } = body;
  const better_neighbor_id = body.better_neighbor_id ?? null;
  const worse_neighbor_id = body.worse_neighbor_id ?? null;

  if ((library_item_id && media) || (!library_item_id && !media)) {
    return json({ error: "Provide exactly one of library_item_id or media" }, 400);
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  // Phase 1: resolve the target without mutating user state.
  // We need targetCategory + targetMediaId + (maybe) targetLibraryItemId before
  // we can validate neighbors. The library_items write is deferred to phase 3
  // so a neighbor-validation failure can't leave behind a consumed+unranked row.
  let targetLibraryItemId: string | null = null;
  let targetMediaId: string;
  let targetCategory: string;
  let wasAlreadyConsumed = false;

  if (library_item_id) {
    const { data: row, error: rowErr } = await userClient
      .from("library_items")
      .select("id, media_id, status, media:media_items(category)")
      .eq("id", library_item_id)
      .single();
    if (rowErr || !row) {
      return json({ error: "Library item not found or not yours" }, 404);
    }
    targetLibraryItemId = row.id;
    targetMediaId = row.media_id;
    wasAlreadyConsumed = row.status === "consumed";
    const m = (row as { media: unknown }).media;
    targetCategory = Array.isArray(m)
      ? ((m as { category: string }[])[0]?.category ?? "")
      : ((m as { category: string } | null)?.category ?? "");
  } else if (media) {
    if (!media.source || !SOURCES.has(media.source)) {
      return json({ error: "Invalid or missing media.source" }, 400);
    }
    if (!media.source_id || typeof media.source_id !== "string") {
      return json({ error: "Invalid or missing media.source_id" }, 400);
    }
    if (!media.category || !CATEGORIES.has(media.category)) {
      return json({ error: "Invalid or missing media.category" }, 400);
    }
    if (!media.title || typeof media.title !== "string") {
      return json({ error: "Invalid or missing media.title" }, 400);
    }
    targetCategory = media.category;

    // Catalog upsert is idempotent and not user-state, safe to do up front.
    const { data: mediaRow, error: mediaErr } = await admin
      .from("media_items")
      .upsert(
        {
          source: media.source,
          source_id: media.source_id,
          category: media.category,
          title: media.title,
          metadata: media.metadata ?? {},
          cached_at: new Date().toISOString(),
        },
        { onConflict: "source,source_id" },
      )
      .select("id")
      .single();
    if (mediaErr || !mediaRow) {
      console.error("media upsert failed:", mediaErr);
      return json({ error: "Failed to save media reference" }, 500);
    }
    targetMediaId = mediaRow.id;

    // Read-only check for an existing library_items row — do not insert yet.
    const { data: existing, error: existingErr } = await userClient
      .from("library_items")
      .select("id, status")
      .eq("user_id", user.id)
      .eq("media_id", targetMediaId)
      .maybeSingle();
    if (existingErr) {
      console.error("library lookup failed:", existingErr);
      return json({ error: "Failed to check library" }, 500);
    }
    if (existing) {
      targetLibraryItemId = existing.id;
      wasAlreadyConsumed = existing.status === "consumed";
    }
  } else {
    return json({ error: "Unreachable" }, 500);
  }

  // Phase 2: validate neighbors. If this fails we abort before touching library_items.
  const betterRes = await loadNeighbor(
    admin,
    user.id,
    better_neighbor_id,
    targetCategory,
    targetLibraryItemId,
  );
  if (!betterRes.ok) return json({ error: `better_neighbor: ${betterRes.error}` }, 400);
  const worseRes = await loadNeighbor(
    admin,
    user.id,
    worse_neighbor_id,
    targetCategory,
    targetLibraryItemId,
  );
  if (!worseRes.ok) return json({ error: `worse_neighbor: ${worseRes.error}` }, 400);

  const better = betterRes.value;
  const worse = worseRes.value;

  if (better && worse && better.rank <= worse.rank) {
    return json(
      { error: "better_neighbor must have a higher rank than worse_neighbor" },
      400,
    );
  }

  let newRank: number;
  if (better && worse) newRank = (better.rank + worse.rank) / 2;
  else if (better && !worse) newRank = better.rank - 1;
  else if (!better && worse) newRank = worse.rank + 1;
  else newRank = 1.0;

  // Phase 3: single atomic write to library_items (status + rank set together).
  let writtenId: string;
  let writtenMediaId: string;
  let writtenRank: number;

  if (targetLibraryItemId) {
    const { data: updated, error: updErr } = await userClient
      .from("library_items")
      .update({
        rank_in_category: newRank,
        status: "consumed",
        consumed_at: wasAlreadyConsumed ? undefined : new Date().toISOString(),
      })
      .eq("id", targetLibraryItemId)
      .select("id, media_id, rank_in_category")
      .single();
    if (updErr || !updated) {
      console.error("library update failed:", updErr);
      return json({ error: "Failed to write rank" }, 500);
    }
    writtenId = updated.id;
    writtenMediaId = updated.media_id;
    writtenRank = updated.rank_in_category as number;
  } else {
    const { data: inserted, error: insErr } = await userClient
      .from("library_items")
      .insert({
        user_id: user.id,
        media_id: targetMediaId,
        status: "consumed",
        consumed_at: new Date().toISOString(),
        rank_in_category: newRank,
      })
      .select("id, media_id, rank_in_category")
      .single();
    if (insErr || !inserted) {
      console.error("library insert failed:", insErr);
      return json({ error: "Failed to create library item" }, 500);
    }
    writtenId = inserted.id;
    writtenMediaId = inserted.media_id;
    writtenRank = inserted.rank_in_category as number;
  }

  return json({
    library_item_id: writtenId,
    media_id: writtenMediaId,
    category: targetCategory,
    rank_in_category: writtenRank,
    was_already_consumed: wasAlreadyConsumed,
  });
});
