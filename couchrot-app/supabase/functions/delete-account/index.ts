// CouchRot delete-account edge function
//
// POST /functions/v1/delete-account
// Auth: Bearer <user JWT> required
//
// Behavior:
//   1. Resolve the authenticated user from the JWT.
//   2. Best-effort: purge the user's avatar files from the `avatars`
//      storage bucket (anything under `<user_id>/...`).
//   3. Call `auth.admin.deleteUser(user_id)` with the service role.
//      This cascades through the public schema via existing FKs:
//        - profiles (FK to auth.users on delete cascade)
//        - follows / group_members / library_items / recommendations
//          / notifications / notification_preferences (FK to profiles
//          on delete cascade)
//        - groups.created_by → null per migration 20260525194546.
//        - recommendation_targets, notification actor_id cascade or
//          null per their existing FK rules.
//
// Required by Apple guideline 5.1.1(v): in-app account deletion for
// any app that supports account creation. The destructive action
// lives in the client Profile tab behind a confirmation dialog.
//
// Returns: { deleted: true } on success.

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

  // Resolve user from JWT
  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userErr } = await userClient.auth.getUser();
  if (userErr || !user) {
    return json({ error: "Invalid or expired session" }, 401);
  }

  const userId = user.id;
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  // Best-effort avatar cleanup. If this fails we still proceed — the
  // user shouldn't be stuck unable to delete their account because of a
  // dangling storage object. Orphaned avatar files are harmless and can
  // be swept in a background job.
  try {
    const { data: files } = await admin.storage
      .from("avatars")
      .list(userId, { limit: 100 });
    if (files && files.length > 0) {
      const paths = files.map((f) => `${userId}/${f.name}`);
      await admin.storage.from("avatars").remove(paths);
    }
  } catch (e) {
    console.warn("avatar cleanup failed for", userId, e);
  }

  // Delete the auth user. This cascades to public.profiles and
  // everything that FKs to it (see comment block at top).
  const { error: deleteErr } = await admin.auth.admin.deleteUser(userId);
  if (deleteErr) {
    return json(
      { error: "Account deletion failed", detail: deleteErr.message },
      500,
    );
  }

  return json({ deleted: true });
});
