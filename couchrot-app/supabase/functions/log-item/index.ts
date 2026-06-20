// CouchRot log-item edge function
//
// POST /functions/v1/log-item
// Auth: Bearer <user JWT> required
//
// Body:
//   {
//     source: 'tmdb_movie' | 'tmdb_show' | 'google_books' | 'rawg',
//     source_id: string,
//     category: 'movies' | 'shows' | 'books' | 'games',
//     title: string,
//     metadata: object,
//     status: 'want_to_consume' | 'consumed'
//   }
//
// Behavior:
//   1. Resolve the authenticated user from the JWT.
//   2. Upsert media_items by (source, source_id) using service role.
//   3. Insert library_items (user_id, media_id, status); enforced by RLS so
//      the user can only insert their own library rows.
//   4. If already in library (unique violation), return already_existed=true.
//
// Returns:
//   { library_item_id, media_id, already_existed }

import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SOURCES = new Set([
  "tmdb_movie",
  "tmdb_show",
  "google_books",
  "rawg",
]);
const CATEGORIES = new Set(["movies", "shows", "books", "games"]);
const STATUSES = new Set(["want_to_consume", "consumed"]);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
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
  if (!authHeader) {
    return json({ error: "Missing Authorization header" }, 401);
  }

  // Verify user via user-scoped client
  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userErr } = await userClient.auth.getUser();
  if (userErr || !user) {
    return json({ error: "Invalid or expired session" }, 401);
  }

  // Parse + validate body
  let body: {
    source?: string;
    source_id?: string;
    category?: string;
    title?: string;
    metadata?: Record<string, unknown>;
    status?: string;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const { source, source_id, category, title, metadata, status } = body;

  if (!source || !SOURCES.has(source)) {
    return json({ error: "Invalid or missing source" }, 400);
  }
  if (!source_id || typeof source_id !== "string") {
    return json({ error: "Invalid or missing source_id" }, 400);
  }
  if (!category || !CATEGORIES.has(category)) {
    return json({ error: "Invalid or missing category" }, 400);
  }
  if (!title || typeof title !== "string") {
    return json({ error: "Invalid or missing title" }, 400);
  }
  if (!status || !STATUSES.has(status)) {
    return json({ error: "Invalid or missing status" }, 400);
  }

  // Admin client to bypass RLS for media_items upsert
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  // Upsert media_items by (source, source_id). On conflict, refresh cached_at
  // and overwrite title/metadata in case the source updated it.
  const { data: media, error: mediaErr } = await admin
    .from("media_items")
    .upsert(
      {
        source,
        source_id,
        category,
        title,
        metadata: metadata ?? {},
        cached_at: new Date().toISOString(),
      },
      { onConflict: "source,source_id" },
    )
    .select("id")
    .single();

  if (mediaErr || !media) {
    console.error("media_items upsert failed:", mediaErr);
    return json({ error: "Failed to save media reference" }, 500);
  }

  // Insert library_items as the user (RLS enforces user_id = auth.uid()).
  const { data: lib, error: libErr } = await userClient
    .from("library_items")
    .insert({
      user_id: user.id,
      media_id: media.id,
      status,
      consumed_at: status === "consumed" ? new Date().toISOString() : null,
    })
    .select("id")
    .single();

  if (libErr) {
    // Unique violation: already in library. Look up the existing row.
    if (libErr.code === "23505") {
      const { data: existing } = await userClient
        .from("library_items")
        .select("id")
        .eq("user_id", user.id)
        .eq("media_id", media.id)
        .single();
      return json({
        library_item_id: existing?.id ?? null,
        media_id: media.id,
        already_existed: true,
      });
    }
    console.error("library_items insert failed:", libErr);
    return json({ error: "Failed to add to library" }, 500);
  }

  return json({
    library_item_id: lib.id,
    media_id: media.id,
    already_existed: false,
  });
});
