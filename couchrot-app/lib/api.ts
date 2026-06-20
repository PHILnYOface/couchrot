import { supabase } from './supabase';

const FUNCTIONS_URL = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1`;
const APIKEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

export type Category = 'movies' | 'shows' | 'books' | 'games';

export type SearchResult = {
  source: 'tmdb_movie' | 'tmdb_show' | 'google_books' | 'rawg';
  source_id: string;
  category: Category;
  title: string;
  metadata: {
    poster_url?: string | null;
    cover_url?: string | null;
    release_date?: string | null;
    first_air_date?: string | null;
    published_date?: string | null;
    released?: string | null;
    overview?: string | null;
    description?: string | null;
    subtitle?: string | null;
    authors?: string[];
    publisher?: string | null;
    page_count?: number | null;
    average_rating?: number | null;
    vote_average?: number | null;
    rating?: number | null;
    metacritic?: number | null;
    genres?: string[];
    platforms?: string[];
    original_language?: string | null;
  };
};

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { apikey: APIKEY };
  const { data: { session } } = await supabase.auth.getSession();
  if (session) {
    headers['Authorization'] = `Bearer ${session.access_token}`;
  }
  return headers;
}

export async function search(
  query: string,
  category: Category | 'all',
  limit = 20,
): Promise<SearchResult[]> {
  if (!query.trim()) return [];

  const url =
    `${FUNCTIONS_URL}/search` +
    `?q=${encodeURIComponent(query)}` +
    `&category=${category}` +
    `&limit=${limit}`;

  const res = await fetch(url, { headers: await authHeaders() });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Search failed: ${res.status} ${body}`);
  }
  const data = await res.json() as { results: SearchResult[] };
  return data.results ?? [];
}

export function imageUrlFor(result: SearchResult): string | null {
  return result.metadata.poster_url ?? result.metadata.cover_url ?? null;
}

export function subtitleFor(result: SearchResult): string {
  const meta = result.metadata;
  switch (result.category) {
    case 'movies':
      return meta.release_date ? meta.release_date.slice(0, 4) : '';
    case 'shows':
      return meta.first_air_date ? meta.first_air_date.slice(0, 4) : '';
    case 'books':
      return (meta.authors ?? []).join(', ');
    case 'games':
      return meta.released ? meta.released.slice(0, 4) : '';
  }
}

// ─────────────────────────────────────────────────────────────
// log-item: save a SearchResult to the user's library
// ─────────────────────────────────────────────────────────────

export type LogItemStatus = 'want_to_consume' | 'consumed';

export type LogItemResult = {
  library_item_id: string;
  media_id: string;
  already_existed: boolean;
};

export async function logItem(
  result: SearchResult,
  status: LogItemStatus,
): Promise<LogItemResult> {
  const url = `${FUNCTIONS_URL}/log-item`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      ...(await authHeaders()),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      source: result.source,
      source_id: result.source_id,
      category: result.category,
      title: result.title,
      metadata: result.metadata,
      status,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Save failed: ${res.status} ${body}`);
  }
  return await res.json() as LogItemResult;
}

// ─────────────────────────────────────────────────────────────
// Read the user's library — for the Rot list tab
// ─────────────────────────────────────────────────────────────

export type LibraryRow = {
  id: string;
  status: LogItemStatus;
  added_at: string;
  consumed_at: string | null;
  rank_in_category: number | null;
  tags: string[];
  media: {
    id: string;
    title: string;
    category: Category;
    source: SearchResult['source'];
    source_id: string;
    metadata: SearchResult['metadata'];
  };
};

export async function removeLibraryItem(libraryItemId: string): Promise<void> {
  const { error } = await supabase
    .from('library_items')
    .delete()
    .eq('id', libraryItemId);
  if (error) throw new Error(error.message);
}

// Tags constraints (must stay in sync with migration
// 20260525172047_add_library_items_tags.sql):
//   - max 12 tags per library_item
//   - each tag 1..32 chars after normalization
export const TAG_MAX_COUNT = 12;
export const TAG_MAX_LENGTH = 32;

// Normalize: trim, lowercase, collapse internal whitespace, drop empties,
// dedupe, cap length per-tag and count overall. Pure function so we can
// call from any UI before write.
export function normalizeTags(raw: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    const t = r.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!t) continue;
    const clipped = t.length > TAG_MAX_LENGTH ? t.slice(0, TAG_MAX_LENGTH) : t;
    if (seen.has(clipped)) continue;
    seen.add(clipped);
    out.push(clipped);
    if (out.length >= TAG_MAX_COUNT) break;
  }
  return out;
}

export async function updateLibraryItemTags(
  libraryItemId: string,
  tags: string[],
): Promise<void> {
  const normalized = normalizeTags(tags);
  const { error } = await supabase
    .from('library_items')
    .update({ tags: normalized })
    .eq('id', libraryItemId);
  if (error) throw new Error(error.message);
}

export async function getLibraryItemForMedia(
  source: SearchResult['source'],
  source_id: string,
): Promise<LibraryRow | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from('library_items')
    .select(
      'id, status, added_at, consumed_at, rank_in_category, tags, media:media_items!inner(id, title, category, source, source_id, metadata)',
    )
    .eq('user_id', user.id)
    .eq('media.source', source)
    .eq('media.source_id', source_id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data ?? null) as unknown as LibraryRow | null;
}

export async function getLibrary(
  status?: LogItemStatus,
): Promise<LibraryRow[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  let q = supabase
    .from('library_items')
    .select(
      'id, status, added_at, consumed_at, rank_in_category, tags, media:media_items(id, title, category, source, source_id, metadata)',
    )
    .eq('user_id', user.id)
    .order('added_at', { ascending: false });

  if (status) q = q.eq('status', status);

  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as LibraryRow[];
}

// ─────────────────────────────────────────────────────────────
// Ranked list (consumed items with rank_in_category, sorted)
// ─────────────────────────────────────────────────────────────

// Fast lookup of media_ids the current user has rotted (consumed + ranked).
// Used by the home feed's "New to you" filter to hide recs for items the
// viewer has already acted on.
export async function getMyRottedMediaIds(): Promise<Set<string>> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Set();

  const { data, error } = await supabase
    .from('library_items')
    .select('media_id')
    .eq('user_id', user.id)
    .eq('status', 'consumed')
    .not('rank_in_category', 'is', null);

  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((r) => r.media_id as string));
}

export async function getRankedList(category: Category): Promise<LibraryRow[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('library_items')
    .select(
      'id, status, added_at, consumed_at, rank_in_category, tags, media:media_items!inner(id, title, category, source, source_id, metadata)',
    )
    .eq('user_id', user.id)
    .eq('status', 'consumed')
    .not('rank_in_category', 'is', null)
    .eq('media.category', category)
    .order('rank_in_category', { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as LibraryRow[];
}

// ─────────────────────────────────────────────────────────────
// rank-item: commit a Beli-style ranking decision
// ─────────────────────────────────────────────────────────────

export type RankItemArgs =
  | {
      libraryItemId: string;
      betterNeighborId: string | null;
      worseNeighborId: string | null;
    }
  | {
      media: {
        source: SearchResult['source'];
        source_id: string;
        category: Category;
        title: string;
        metadata: SearchResult['metadata'];
      };
      betterNeighborId: string | null;
      worseNeighborId: string | null;
    };

export type RankItemResult = {
  library_item_id: string;
  media_id: string;
  category: Category;
  rank_in_category: number;
  was_already_consumed: boolean;
};

export async function rankItem(args: RankItemArgs): Promise<RankItemResult> {
  const url = `${FUNCTIONS_URL}/rank-item`;
  const body =
    'libraryItemId' in args
      ? {
          library_item_id: args.libraryItemId,
          better_neighbor_id: args.betterNeighborId,
          worse_neighbor_id: args.worseNeighborId,
        }
      : {
          media: args.media,
          better_neighbor_id: args.betterNeighborId,
          worse_neighbor_id: args.worseNeighborId,
        };

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      ...(await authHeaders()),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Rank failed: ${res.status} ${text}`);
  }
  return (await res.json()) as RankItemResult;
}

// ─────────────────────────────────────────────────────────────
// Groups
// ─────────────────────────────────────────────────────────────

export type Group = {
  id: string;
  name: string;
  description: string | null;
  is_public: boolean;
  join_code: string;
  avatar_url: string | null;
  banner_url: string | null;
  created_by: string;
  created_at: string;
};

export type GroupRole = 'admin' | 'member';

export type MyGroup = Group & { role: GroupRole; joined_at: string };

export type GroupMember = {
  user_id: string;
  role: GroupRole;
  joined_at: string;
  profile: {
    id: string;
    username: string;
    display_name: string | null;
    avatar_url: string | null;
  };
};

export async function createGroup(args: {
  name: string;
  description?: string | null;
  is_public: boolean;
}): Promise<Group> {
  // created_by is filled in by the DB default (auth.uid()) — if the session
  // is invalid, the NOT NULL constraint will fail with a clear error rather
  // than an opaque RLS violation.
  const { data, error } = await supabase
    .from('groups')
    .insert({
      name: args.name.trim(),
      description: args.description?.trim() || null,
      is_public: args.is_public,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as Group;
}

export async function getMyGroups(): Promise<MyGroup[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');

  const { data, error } = await supabase
    .from('group_members')
    .select('role, joined_at, group:groups(*)')
    .eq('user_id', user.id)
    .order('joined_at', { ascending: false });
  if (error) throw new Error(error.message);

  return (data ?? [])
    .map((r) => {
      const g = Array.isArray(r.group) ? r.group[0] : r.group;
      if (!g) return null;
      return { ...(g as Group), role: r.role as GroupRole, joined_at: r.joined_at };
    })
    .filter((x): x is MyGroup => x !== null);
}

export async function getGroupDetails(
  groupId: string,
): Promise<{ group: Group; members: GroupMember[]; myRole: GroupRole | null }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');

  const [{ data: group, error: gErr }, { data: members, error: mErr }] = await Promise.all([
    supabase.from('groups').select('*').eq('id', groupId).single(),
    supabase
      .from('group_members')
      .select(
        'user_id, role, joined_at, profile:profiles(id, username, display_name, avatar_url)',
      )
      .eq('group_id', groupId)
      .order('joined_at', { ascending: true }),
  ]);
  if (gErr) throw new Error(gErr.message);
  if (mErr) throw new Error(mErr.message);

  const memberList: GroupMember[] = (members ?? []).map((m) => {
    const p = Array.isArray(m.profile) ? m.profile[0] : m.profile;
    return {
      user_id: m.user_id,
      role: m.role as GroupRole,
      joined_at: m.joined_at,
      profile: p as GroupMember['profile'],
    };
  });
  const me = memberList.find((m) => m.user_id === user.id);
  return {
    group: group as Group,
    members: memberList,
    myRole: me?.role ?? null,
  };
}

export async function joinGroupWithCode(code: string): Promise<string> {
  const cleaned = code.trim().toUpperCase();
  if (!cleaned) throw new Error('Enter a join code');
  const { data, error } = await supabase.rpc('join_group_with_code', { p_code: cleaned });
  if (error) {
    if (error.code === 'P0002' || /Invalid join code/i.test(error.message)) {
      throw new Error("That code didn't match any group.");
    }
    throw new Error(error.message);
  }
  return data as string;
}

export async function joinPublicGroup(groupId: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');
  const { error } = await supabase
    .from('group_members')
    .insert({ group_id: groupId, user_id: user.id, role: 'member' });
  if (error) throw new Error(error.message);
}

export async function leaveGroup(groupId: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');
  const { error } = await supabase
    .from('group_members')
    .delete()
    .eq('group_id', groupId)
    .eq('user_id', user.id);
  if (error) throw new Error(error.message);
}

// ─────────────────────────────────────────────────────────────
// Recommendations
// ─────────────────────────────────────────────────────────────

export type Recommender = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
};

export type RecMedia = {
  id: string;
  title: string;
  category: Category;
  source: SearchResult['source'];
  source_id: string;
  metadata: SearchResult['metadata'];
};

export type GroupRec = {
  id: string; // media_id, used as React key
  media: RecMedia;
  recommenders: Recommender[]; // ordered by their recommended_at desc
  latestAt: string;
};

export type CreateRecommendationResult = {
  recommendation_id: string;
  target_count: number;
};

export async function createRecommendation(args: {
  libraryItemId: string;
  groupIds: string[];
  toPublicProfile?: boolean;
}): Promise<CreateRecommendationResult> {
  const url = `${FUNCTIONS_URL}/create-recommendation`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      ...(await authHeaders()),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      library_item_id: args.libraryItemId,
      group_ids: args.groupIds,
      to_public_profile: args.toPublicProfile === true,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Recommend failed: ${res.status} ${text}`);
  }
  return (await res.json()) as CreateRecommendationResult;
}

export async function getGroupRecs(groupId: string): Promise<GroupRec[]> {
  const { data, error } = await supabase
    .from('recommendation_targets')
    .select(
      `
      recommendation:recommendations!inner(
        id,
        rank_at_recommendation,
        recommended_at,
        recommender:profiles!recommendations_recommender_id_fkey(id, username, display_name, avatar_url),
        media:media_items(id, title, category, source, source_id, metadata)
      )
    `,
    )
    .eq('target_type', 'group')
    .eq('group_id', groupId)
    .order('recommended_at', { referencedTable: 'recommendations', ascending: false });
  if (error) throw new Error(error.message);

  // Aggregate by media.id. Each media may have multiple recommenders.
  const byMedia = new Map<string, GroupRec & { _recDates: Map<string, string> }>();
  for (const row of data ?? []) {
    const rec = Array.isArray(row.recommendation) ? row.recommendation[0] : row.recommendation;
    if (!rec) continue;
    const recommender = Array.isArray(rec.recommender)
      ? rec.recommender[0]
      : rec.recommender;
    const media = Array.isArray(rec.media) ? rec.media[0] : rec.media;
    if (!recommender || !media) continue;

    const existing = byMedia.get(media.id);
    if (existing) {
      if (!existing._recDates.has(recommender.id)) {
        existing.recommenders.push(recommender);
        existing._recDates.set(recommender.id, rec.recommended_at);
      }
      if (rec.recommended_at > existing.latestAt) {
        existing.latestAt = rec.recommended_at;
      }
    } else {
      byMedia.set(media.id, {
        id: media.id,
        media: media as RecMedia,
        recommenders: [recommender],
        latestAt: rec.recommended_at,
        _recDates: new Map([[recommender.id, rec.recommended_at]]),
      });
    }
  }
  // Sort recommenders within each entry by their recommended_at desc, then strip helper.
  return Array.from(byMedia.values())
    .map((entry) => {
      entry.recommenders.sort(
        (a, b) =>
          (entry._recDates.get(b.id) ?? '').localeCompare(entry._recDates.get(a.id) ?? ''),
      );
      const { _recDates, ...clean } = entry;
      return clean;
    })
    .sort((a, b) => b.latestAt.localeCompare(a.latestAt));
}

// ─────────────────────────────────────────────────────────────
// Home feed: recs across all groups I'm in
// ─────────────────────────────────────────────────────────────

export type FeedRec = GroupRec & {
  groups: { id: string; name: string }[];
  viaPublic: boolean;
};

// Attach the best (lowest-numbered) position for each rec by fetching each
// recommender's rot list once (in parallel) and computing the position of
// `media.id` within the recommender's list for that category. We surface
// position-of-N rather than an averaged 0-10 score because the score on a
// rec card was misread as a quality rating during dogfood. `bestPosition`
// is null when no recommender has the item ranked & visible (e.g. private
// profile). `withPositionCount` is the count of recommenders whose position
// was resolved — used to render a "+N" tail when there are multiple.
export async function attachScores<T extends GroupRec>(
  recs: T[],
): Promise<
  (T & {
    bestPosition: { position: number; total: number } | null;
    withPositionCount: number;
  })[]
> {
  const recommenderIds = new Set<string>();
  for (const r of recs) for (const rec of r.recommenders) recommenderIds.add(rec.id);
  if (recommenderIds.size === 0) {
    return recs.map((r) => ({ ...r, bestPosition: null, withPositionCount: 0 }));
  }

  const lists = await Promise.all(
    Array.from(recommenderIds).map(async (id) =>
      [id, await getUserRotList(id).catch(() => [] as LibraryRow[])] as const,
    ),
  );

  // userId → category → mediaId → { position, total }
  const positions = new Map<
    string,
    Map<Category, Map<string, { position: number; total: number }>>
  >();
  for (const [userId, list] of lists) {
    const byCat = new Map<Category, LibraryRow[]>();
    for (const row of list) {
      const cat = row.media.category as Category;
      const arr = byCat.get(cat) ?? [];
      arr.push(row);
      byCat.set(cat, arr);
    }
    const catMap = new Map<
      Category,
      Map<string, { position: number; total: number }>
    >();
    for (const [cat, rows] of byCat) {
      const inner = new Map<string, { position: number; total: number }>();
      const total = rows.length;
      for (let i = 0; i < rows.length; i++) {
        inner.set(rows[i].media.id, { position: i + 1, total });
      }
      catMap.set(cat, inner);
    }
    positions.set(userId, catMap);
  }

  return recs.map((r) => {
    const cat = r.media.category as Category;
    const slots: { position: number; total: number }[] = [];
    for (const rec of r.recommenders) {
      const slot = positions.get(rec.id)?.get(cat)?.get(r.media.id);
      if (slot) slots.push(slot);
    }
    const bestPosition = slots.length
      ? slots.reduce((best, s) => (s.position < best.position ? s : best))
      : null;
    return { ...r, bestPosition, withPositionCount: slots.length };
  });
}

export async function getHomeFeed(limit = 200): Promise<FeedRec[]> {
  const { data: { user } } = await supabase.auth.getUser();
  const myId = user?.id ?? null;
  const followingIds = await getMyFollowingIds();

  const groupQuery = supabase
    .from('recommendation_targets')
    .select(
      `
      group:groups(id, name),
      recommendation:recommendations!inner(
        id,
        rank_at_recommendation,
        recommended_at,
        recommender:profiles!recommendations_recommender_id_fkey(id, username, display_name, avatar_url),
        media:media_items(id, title, category, source, source_id, metadata)
      )
    `,
    )
    .eq('target_type', 'group')
    .order('recommended_at', { referencedTable: 'recommendations', ascending: false })
    .limit(limit);

  // Public-profile recs from people I follow. RLS lets us see every public
  // target — we restrict client-side to the recommender ids I follow.
  const publicQuery = followingIds.length > 0
    ? supabase
        .from('recommendation_targets')
        .select(
          `
          recommendation:recommendations!inner(
            id,
            rank_at_recommendation,
            recommended_at,
            recommender:profiles!recommendations_recommender_id_fkey(id, username, display_name, avatar_url),
            media:media_items(id, title, category, source, source_id, metadata)
          )
        `,
        )
        .eq('target_type', 'public_profile')
        .in('recommendation.recommender_id', followingIds)
        .order('recommended_at', { referencedTable: 'recommendations', ascending: false })
        .limit(limit)
    : Promise.resolve({ data: [], error: null as never });

  const [groupRes, publicRes] = await Promise.all([groupQuery, publicQuery]);
  if (groupRes.error) throw new Error(groupRes.error.message);
  if (publicRes.error) throw new Error(publicRes.error.message);

  // Per-card scratch state. We track which channels EACH recommender reached
  // us through so we can collapse "via group + via follow" attributions for
  // the same person — that's just one endorsement coming through two routes,
  // not two distinct endorsements.
  type Acc = Omit<FeedRec, 'viaPublic'> & {
    _recDates: Map<string, string>;
    _recsViaGroup: Set<string>;
    _recsViaPublic: Set<string>;
  };
  const byMedia = new Map<string, Acc>();

  function ingest(
    row: any,
    opts: { group?: { id: string; name: string } | null; viaPublic: boolean },
  ) {
    const rec = Array.isArray(row.recommendation) ? row.recommendation[0] : row.recommendation;
    if (!rec) return;
    const recommender = Array.isArray(rec.recommender) ? rec.recommender[0] : rec.recommender;
    const media = Array.isArray(rec.media) ? rec.media[0] : rec.media;
    if (!recommender || !media) return;
    if (myId && recommender.id === myId) return;

    const existing = byMedia.get(media.id);
    if (existing) {
      if (!existing._recDates.has(recommender.id)) {
        existing.recommenders.push(recommender);
        existing._recDates.set(recommender.id, rec.recommended_at);
      }
      if (opts.group && !existing.groups.some((g) => g.id === opts.group!.id)) {
        existing.groups.push(opts.group);
      }
      if (opts.group) existing._recsViaGroup.add(recommender.id);
      if (opts.viaPublic) existing._recsViaPublic.add(recommender.id);
      if (rec.recommended_at > existing.latestAt) {
        existing.latestAt = rec.recommended_at;
      }
    } else {
      byMedia.set(media.id, {
        id: media.id,
        media: media as RecMedia,
        recommenders: [recommender],
        groups: opts.group ? [opts.group] : [],
        latestAt: rec.recommended_at,
        _recDates: new Map([[recommender.id, rec.recommended_at]]),
        _recsViaGroup: opts.group ? new Set([recommender.id]) : new Set(),
        _recsViaPublic: opts.viaPublic ? new Set([recommender.id]) : new Set(),
      });
    }
  }

  for (const row of groupRes.data ?? []) {
    const group = Array.isArray(row.group) ? row.group[0] : row.group;
    if (!group) continue;
    ingest(row, { group: { id: group.id, name: group.name }, viaPublic: false });
  }
  for (const row of publicRes.data ?? []) {
    ingest(row, { viaPublic: true });
  }

  return Array.from(byMedia.values())
    .map((entry) => {
      entry.recommenders.sort(
        (a, b) =>
          (entry._recDates.get(b.id) ?? '').localeCompare(entry._recDates.get(a.id) ?? ''),
      );
      // Only flag the card as "via a follow" if at least one recommender
      // reached us via public AND wasn't already attributed via a group —
      // otherwise the follow channel is redundant social proof for the
      // same person.
      let viaPublic = false;
      for (const id of entry._recsViaPublic) {
        if (!entry._recsViaGroup.has(id)) {
          viaPublic = true;
          break;
        }
      }
      const { _recDates, _recsViaGroup, _recsViaPublic, ...rest } = entry;
      return { ...rest, viaPublic };
    })
    .sort((a, b) => b.latestAt.localeCompare(a.latestAt));
}

// ─────────────────────────────────────────────────────────────
// Profile
// ─────────────────────────────────────────────────────────────

export type MyProfile = {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  is_public: boolean;
  created_at: string;
};

const USERNAME_RE = /^[a-z0-9_]+$/;

// Mirror of handle_new_user(): 'user_' || first 8 hex chars of id (no dashes).
export function isAutoUsername(profile: { id: string; username: string }): boolean {
  const expected =
    'user_' + profile.id.replace(/-/g, '').slice(0, 8).toLowerCase();
  return profile.username.toLowerCase() === expected;
}

export function validateUsername(username: string): string | null {
  if (!username) return 'Pick a username';
  if (username.length < 3) return 'Min 3 characters';
  if (username.length > 30) return 'Max 30 characters';
  if (!USERNAME_RE.test(username)) return 'Only a-z, 0-9, and _';
  return null;
}

export async function getMyProfile(): Promise<MyProfile | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, bio, avatar_url, is_public, created_at')
    .eq('id', user.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as MyProfile | null) ?? null;
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  const lower = username.toLowerCase();
  const { data: { user } } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from('profiles')
    .select('id')
    .eq('username', lower)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return true;
  return data.id === user?.id;
}

export async function updateMyProfile(args: {
  username?: string;
  display_name?: string | null;
  bio?: string | null;
  avatar_url?: string | null;
}): Promise<MyProfile> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');
  const patch: {
    username?: string;
    display_name?: string | null;
    bio?: string | null;
    avatar_url?: string | null;
  } = {};
  if (args.username !== undefined) patch.username = args.username.trim().toLowerCase();
  if (args.display_name !== undefined) {
    const v = args.display_name?.trim();
    patch.display_name = v ? v : null;
  }
  if (args.bio !== undefined) {
    const v = args.bio?.trim();
    patch.bio = v ? v : null;
  }
  if (args.avatar_url !== undefined) patch.avatar_url = args.avatar_url;

  const { data, error } = await supabase
    .from('profiles')
    .update(patch)
    .eq('id', user.id)
    .select('id, username, display_name, bio, avatar_url, is_public, created_at')
    .single();
  if (error) {
    if (error.code === '23505') throw new Error('That username is taken.');
    if (error.code === '23514') throw new Error('Username must be 3-30 chars, a-z 0-9 _');
    throw new Error(error.message);
  }
  return data as MyProfile;
}

export async function uploadAvatar(
  localUri: string,
  mimeType?: string | null,
): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');

  const rawExt =
    mimeType?.split('/')[1] ??
    localUri.match(/\.([a-zA-Z0-9]+)(?:\?|$)/)?.[1] ??
    'jpg';
  const ext = ['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(
    rawExt.toLowerCase(),
  )
    ? rawExt.toLowerCase()
    : 'jpg';

  const path = `${user.id}/${Date.now()}.${ext}`;
  const response = await fetch(localUri);
  const arrayBuffer = await response.arrayBuffer();
  const contentType =
    mimeType ?? response.headers.get('content-type') ?? `image/${ext}`;

  const { error } = await supabase.storage
    .from('avatars')
    .upload(path, arrayBuffer, { contentType, upsert: false });
  if (error) throw new Error(error.message);

  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  return data.publicUrl;
}

// Delete the caller's account. Calls the delete-account edge function which
// purges avatar storage + calls auth.admin.deleteUser. Cascades through
// profiles to every dependent table. Caller should sign out locally after
// success (the JWT is now invalid).
export async function deleteMyAccount(): Promise<void> {
  const url = `${FUNCTIONS_URL}/delete-account`;
  const res = await fetch(url, {
    method: 'POST',
    headers: await authHeaders(),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Account deletion failed: ${res.status} ${body}`);
  }
}

// ─────────────────────────────────────────────────────────────
// Follows + public profile browsing
// ─────────────────────────────────────────────────────────────

export type PublicProfile = {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  is_public: boolean;
};

export type FollowState = {
  iFollow: boolean;
  followsMe: boolean;
  followerCount: number;
  followingCount: number;
};

export async function getProfileByUsername(
  username: string,
): Promise<PublicProfile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, bio, avatar_url, is_public')
    .eq('username', username.toLowerCase())
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as PublicProfile | null) ?? null;
}

export async function getProfileById(id: string): Promise<PublicProfile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, bio, avatar_url, is_public')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as PublicProfile | null) ?? null;
}

export async function searchUsers(
  query: string,
  limit = 20,
): Promise<PublicProfile[]> {
  const q = query.trim();
  if (!q) return [];
  // Escape PostgREST special chars in ilike pattern (% and _ are wildcards;
  // commas separate or-args).
  const pattern = `%${q.replace(/[\\,%_]/g, (c) => `\\${c}`)}%`;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, bio, avatar_url, is_public')
    .eq('is_public', true)
    .or(`username.ilike.${pattern},display_name.ilike.${pattern}`)
    .order('username', { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as PublicProfile[];
}

export async function followUser(userId: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');
  if (user.id === userId) throw new Error("Can't follow yourself");
  const { error } = await supabase
    .from('follows')
    .insert({ follower_id: user.id, followee_id: userId });
  if (error) {
    if (error.code === '23505') return; // already following — idempotent
    throw new Error(error.message);
  }
}

export async function unfollowUser(userId: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');
  const { error } = await supabase
    .from('follows')
    .delete()
    .eq('follower_id', user.id)
    .eq('followee_id', userId);
  if (error) throw new Error(error.message);
}

export async function getFollowState(userId: string): Promise<FollowState> {
  const { data: { user } } = await supabase.auth.getUser();
  const me = user?.id ?? null;

  const [
    { data: iFollowRow },
    { data: followsMeRow },
    { count: followerCount },
    { count: followingCount },
  ] = await Promise.all([
    me
      ? supabase
          .from('follows')
          .select('follower_id')
          .eq('follower_id', me)
          .eq('followee_id', userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    me
      ? supabase
          .from('follows')
          .select('follower_id')
          .eq('follower_id', userId)
          .eq('followee_id', me)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from('follows')
      .select('*', { count: 'exact', head: true })
      .eq('followee_id', userId),
    supabase
      .from('follows')
      .select('*', { count: 'exact', head: true })
      .eq('follower_id', userId),
  ]);

  return {
    iFollow: !!iFollowRow,
    followsMe: !!followsMeRow,
    followerCount: followerCount ?? 0,
    followingCount: followingCount ?? 0,
  };
}

export async function getFollowers(
  userId: string,
  limit = 200,
): Promise<PublicProfile[]> {
  const { data, error } = await supabase
    .from('follows')
    .select(
      'profile:profiles!follows_follower_id_fkey(id, username, display_name, bio, avatar_url, is_public)',
    )
    .eq('followee_id', userId)
    .order('followed_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((r) => {
      const p = Array.isArray(r.profile) ? r.profile[0] : r.profile;
      return p as PublicProfile | null;
    })
    .filter((x): x is PublicProfile => !!x);
}

export async function getFollowing(
  userId: string,
  limit = 200,
): Promise<PublicProfile[]> {
  const { data, error } = await supabase
    .from('follows')
    .select(
      'profile:profiles!follows_followee_id_fkey(id, username, display_name, bio, avatar_url, is_public)',
    )
    .eq('follower_id', userId)
    .order('followed_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((r) => {
      const p = Array.isArray(r.profile) ? r.profile[0] : r.profile;
      return p as PublicProfile | null;
    })
    .filter((x): x is PublicProfile => !!x);
}

export type UserPublicRec = {
  id: string;
  media: RecMedia;
  recommendedAt: string;
};

export async function getUserRotList(userId: string): Promise<LibraryRow[]> {
  const { data, error } = await supabase
    .from('library_items')
    .select(
      'id, status, added_at, consumed_at, rank_in_category, tags, media:media_items!inner(id, title, category, source, source_id, metadata)',
    )
    .eq('user_id', userId)
    .eq('status', 'consumed')
    .not('rank_in_category', 'is', null)
    .order('rank_in_category', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as LibraryRow[];
}

export async function getUserPublicRecs(
  userId: string,
  limit = 50,
): Promise<UserPublicRec[]> {
  const { data, error } = await supabase
    .from('recommendation_targets')
    .select(
      `
      recommendation:recommendations!inner(
        id,
        recommended_at,
        recommender_id,
        media:media_items(id, title, category, source, source_id, metadata)
      )
    `,
    )
    .eq('target_type', 'public_profile')
    .eq('recommendation.recommender_id', userId)
    .order('recommended_at', { referencedTable: 'recommendations', ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);

  const out: UserPublicRec[] = [];
  for (const row of data ?? []) {
    const rec = Array.isArray(row.recommendation) ? row.recommendation[0] : row.recommendation;
    if (!rec) continue;
    const media = Array.isArray(rec.media) ? rec.media[0] : rec.media;
    if (!media) continue;
    out.push({
      id: rec.id as string,
      media: media as RecMedia,
      recommendedAt: rec.recommended_at as string,
    });
  }
  return out;
}

export async function getMyFollowerCount(): Promise<number> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 0;
  const { count, error } = await supabase
    .from('follows')
    .select('*', { count: 'exact', head: true })
    .eq('followee_id', user.id);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

// ─────────────────────────────────────────────────────────────
// Notifications
// ─────────────────────────────────────────────────────────────

export type NotificationType =
  | 'rec_to_my_group'
  | 'rec_from_followed'
  | 'new_follower'
  | 'group_invite'
  | 'consumed_your_rec';

export type Notification = {
  id: string;
  type: NotificationType;
  read_at: string | null;
  created_at: string;
  actor: PublicProfile | null;
  group: { id: string; name: string } | null;
  recommendation: {
    id: string;
    media: RecMedia | null;
  } | null;
};

export async function getNotifications(limit = 100): Promise<Notification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select(
      `
      id, type, read_at, created_at,
      actor:profiles!notifications_actor_id_fkey(id, username, display_name, bio, avatar_url, is_public),
      group:groups(id, name),
      recommendation:recommendations(
        id,
        media:media_items(id, title, category, source, source_id, metadata)
      )
    `,
    )
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => {
    const actor = Array.isArray(row.actor) ? row.actor[0] : row.actor;
    const group = Array.isArray(row.group) ? row.group[0] : row.group;
    const rec = Array.isArray(row.recommendation) ? row.recommendation[0] : row.recommendation;
    const recMedia = rec
      ? (Array.isArray(rec.media) ? rec.media[0] : rec.media)
      : null;
    return {
      id: row.id as string,
      type: row.type as NotificationType,
      read_at: row.read_at as string | null,
      created_at: row.created_at as string,
      actor: (actor as PublicProfile | null) ?? null,
      group: group ? { id: group.id as string, name: group.name as string } : null,
      recommendation: rec
        ? { id: rec.id as string, media: (recMedia as RecMedia | null) ?? null }
        : null,
    };
  });
}

export async function getUnreadNotificationCount(): Promise<number> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 0;
  const { count, error } = await supabase
    .from('notifications')
    .select('*', { count: 'exact', head: true })
    .is('read_at', null);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export type NotificationPreferences = {
  rec_to_my_group_enabled: boolean;
  rec_from_followed_enabled: boolean;
  new_follower_enabled: boolean;
  group_invite_enabled: boolean;
  consumed_your_rec_enabled: boolean;
  push_enabled: boolean;
  email_digest_frequency: 'never' | 'daily' | 'weekly';
};

export async function getNotificationPreferences(): Promise<NotificationPreferences | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from('notification_preferences')
    .select(
      'rec_to_my_group_enabled, rec_from_followed_enabled, new_follower_enabled, group_invite_enabled, consumed_your_rec_enabled, push_enabled, email_digest_frequency',
    )
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as NotificationPreferences | null) ?? null;
}

export async function updateNotificationPreferences(
  patch: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');
  const { data, error } = await supabase
    .from('notification_preferences')
    .update(patch)
    .eq('user_id', user.id)
    .select(
      'rec_to_my_group_enabled, rec_from_followed_enabled, new_follower_enabled, group_invite_enabled, consumed_your_rec_enabled, push_enabled, email_digest_frequency',
    )
    .single();
  if (error) throw new Error(error.message);
  return data as NotificationPreferences;
}

export async function markAllNotificationsRead(): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .is('read_at', null)
    .eq('user_id', user.id);
  if (error) throw new Error(error.message);
}

export async function getMyFollowingIds(): Promise<string[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from('follows')
    .select('followee_id')
    .eq('follower_id', user.id);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => r.followee_id as string);
}

export async function searchPublicGroups(query: string): Promise<Group[]> {
  const q = query.trim();
  if (!q) return [];
  const { data, error } = await supabase
    .from('groups')
    .select('*')
    .eq('is_public', true)
    .ilike('name', `%${q}%`)
    .limit(20);
  if (error) throw new Error(error.message);
  return (data ?? []) as Group[];
}
