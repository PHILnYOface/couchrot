// CouchRot search edge function
//
// GET /functions/v1/search?q=<query>&category=all|movies|shows|books|games&limit=20
//
// Proxies to TMDB / Google Books / RAWG based on category, hiding API keys
// from the client. Returns a unified shape regardless of source.
//
// Does NOT insert into media_items — search is read-only. media_items rows
// are created later when the user actually logs an item (in the log-item
// edge function).

import "@supabase/functions-js/edge-runtime.d.ts";

const TMDB_API_KEY = Deno.env.get("TMDB_API_KEY");
const GOOGLE_BOOKS_API_KEY = Deno.env.get("GOOGLE_BOOKS_API_KEY");
const RAWG_API_KEY = Deno.env.get("RAWG_API_KEY");

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

type Category = "movies" | "shows" | "books" | "games";
type Source = "tmdb_movie" | "tmdb_show" | "google_books" | "rawg";

type SearchResult = {
  source: Source;
  source_id: string;
  category: Category;
  title: string;
  metadata: Record<string, unknown>;
};

// ─────────────────────────────────────────────────────────────
// TMDB genre cache (lives across warm invocations on the same isolate)
// ─────────────────────────────────────────────────────────────

let tmdbMovieGenres: Map<number, string> | null = null;
let tmdbShowGenres: Map<number, string> | null = null;

async function loadTmdbGenres(
  kind: "movie" | "tv",
): Promise<Map<number, string>> {
  const url =
    `https://api.themoviedb.org/3/genre/${kind}/list?api_key=${TMDB_API_KEY}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`TMDB genre fetch failed: ${res.status} ${res.statusText}`);
  }
  const data = await res.json();
  return new Map(
    (data.genres ?? []).map(
      (g: { id: number; name: string }) => [g.id, g.name] as const,
    ),
  );
}

// ─────────────────────────────────────────────────────────────
// Per-source search implementations
// ─────────────────────────────────────────────────────────────

async function searchTmdbMovies(
  q: string,
  limit: number,
): Promise<SearchResult[]> {
  if (!tmdbMovieGenres) tmdbMovieGenres = await loadTmdbGenres("movie");
  const genres = tmdbMovieGenres;

  const url = `https://api.themoviedb.org/3/search/movie?query=${
    encodeURIComponent(q)
  }&api_key=${TMDB_API_KEY}&include_adult=false`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`TMDB movies search failed: ${res.status}`);
  }
  const data = await res.json();

  return (data.results ?? []).slice(0, limit).map((m: {
    id: number;
    title?: string;
    poster_path?: string | null;
    release_date?: string;
    overview?: string;
    genre_ids?: number[];
    original_language?: string;
    vote_average?: number;
  }) => ({
    source: "tmdb_movie",
    source_id: String(m.id),
    category: "movies",
    title: m.title ?? "Unknown",
    metadata: {
      poster_url: m.poster_path
        ? `https://image.tmdb.org/t/p/w500${m.poster_path}`
        : null,
      release_date: m.release_date ?? null,
      overview: m.overview ?? null,
      genres: (m.genre_ids ?? [])
        .map((id) => genres.get(id))
        .filter((name): name is string => Boolean(name)),
      original_language: m.original_language ?? null,
      vote_average: m.vote_average ?? null,
    },
  }));
}

async function searchTmdbShows(
  q: string,
  limit: number,
): Promise<SearchResult[]> {
  if (!tmdbShowGenres) tmdbShowGenres = await loadTmdbGenres("tv");
  const genres = tmdbShowGenres;

  const url = `https://api.themoviedb.org/3/search/tv?query=${
    encodeURIComponent(q)
  }&api_key=${TMDB_API_KEY}&include_adult=false`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`TMDB shows search failed: ${res.status}`);
  }
  const data = await res.json();

  return (data.results ?? []).slice(0, limit).map((s: {
    id: number;
    name?: string;
    poster_path?: string | null;
    first_air_date?: string;
    overview?: string;
    genre_ids?: number[];
    original_language?: string;
    vote_average?: number;
  }) => ({
    source: "tmdb_show",
    source_id: String(s.id),
    category: "shows",
    title: s.name ?? "Unknown",
    metadata: {
      poster_url: s.poster_path
        ? `https://image.tmdb.org/t/p/w500${s.poster_path}`
        : null,
      first_air_date: s.first_air_date ?? null,
      overview: s.overview ?? null,
      genres: (s.genre_ids ?? [])
        .map((id) => genres.get(id))
        .filter((name): name is string => Boolean(name)),
      original_language: s.original_language ?? null,
      vote_average: s.vote_average ?? null,
    },
  }));
}

async function searchGoogleBooks(
  q: string,
  limit: number,
): Promise<SearchResult[]> {
  const url = `https://www.googleapis.com/books/v1/volumes?q=${
    encodeURIComponent(q)
  }&key=${GOOGLE_BOOKS_API_KEY}&maxResults=${Math.min(limit, 40)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Google Books search failed: ${res.status}`);
  }
  const data = await res.json();

  return (data.items ?? []).slice(0, limit).map((item: {
    id: string;
    volumeInfo?: {
      title?: string;
      subtitle?: string;
      authors?: string[];
      publisher?: string;
      publishedDate?: string;
      description?: string;
      categories?: string[];
      imageLinks?: { thumbnail?: string; smallThumbnail?: string };
      pageCount?: number;
      averageRating?: number;
    };
  }) => {
    const vi = item.volumeInfo ?? {};
    // Google often returns http:// thumbnails; upgrade to https for app use.
    const cover = (vi.imageLinks?.thumbnail ?? vi.imageLinks?.smallThumbnail ??
      null)?.replace(/^http:/, "https:") ?? null;
    return {
      source: "google_books",
      source_id: item.id,
      category: "books",
      title: vi.title ?? "Unknown",
      metadata: {
        subtitle: vi.subtitle ?? null,
        authors: vi.authors ?? [],
        publisher: vi.publisher ?? null,
        published_date: vi.publishedDate ?? null,
        description: vi.description ?? null,
        genres: vi.categories ?? [],
        cover_url: cover,
        page_count: vi.pageCount ?? null,
        average_rating: vi.averageRating ?? null,
      },
    };
  });
}

async function searchRawg(q: string, limit: number): Promise<SearchResult[]> {
  const url = `https://api.rawg.io/api/games?search=${
    encodeURIComponent(q)
  }&key=${RAWG_API_KEY}&page_size=${Math.min(limit, 40)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`RAWG search failed: ${res.status}`);
  }
  const data = await res.json();

  return (data.results ?? []).slice(0, limit).map((g: {
    id: number;
    name?: string;
    background_image?: string | null;
    released?: string;
    genres?: { name: string }[];
    platforms?: { platform: { name: string } }[];
    rating?: number;
    metacritic?: number | null;
  }) => ({
    source: "rawg",
    source_id: String(g.id),
    category: "games",
    title: g.name ?? "Unknown",
    metadata: {
      cover_url: g.background_image ?? null,
      released: g.released ?? null,
      genres: (g.genres ?? []).map((x) => x.name),
      platforms: (g.platforms ?? []).map((p) => p.platform.name),
      rating: g.rating ?? null,
      metacritic: g.metacritic ?? null,
    },
  }));
}

// ─────────────────────────────────────────────────────────────
// Handler
// ─────────────────────────────────────────────────────────────

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "GET") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }
  if (!TMDB_API_KEY || !GOOGLE_BOOKS_API_KEY || !RAWG_API_KEY) {
    return jsonResponse(
      {
        error:
          "Missing API keys. Set TMDB_API_KEY, GOOGLE_BOOKS_API_KEY, and RAWG_API_KEY as edge function secrets.",
      },
      500,
    );
  }

  try {
    const url = new URL(req.url);
    const q = url.searchParams.get("q")?.trim();
    const categoryRaw = url.searchParams.get("category");
    const limitRaw = url.searchParams.get("limit");
    const limit = Math.min(
      Math.max(parseInt(limitRaw ?? "20", 10) || 20, 1),
      40,
    );

    if (!q) {
      return jsonResponse({ error: "Missing required query param: q" }, 400);
    }
    if (
      !categoryRaw ||
      !["all", "movies", "shows", "books", "games"].includes(categoryRaw)
    ) {
      return jsonResponse(
        {
          error:
            "Missing or invalid category. Use one of: all, movies, shows, books, games",
        },
        400,
      );
    }

    let results: SearchResult[];
    if (categoryRaw === "all") {
      // Fan out to every source in parallel. Per-source limit splits the
      // requested total so the merged response stays bounded; a single
      // source failure doesn't tank the whole query.
      const perSource = Math.max(1, Math.ceil(limit / 4));
      const [movies, shows, books, games] = await Promise.all([
        searchTmdbMovies(q, perSource).catch(() => [] as SearchResult[]),
        searchTmdbShows(q, perSource).catch(() => [] as SearchResult[]),
        searchGoogleBooks(q, perSource).catch(() => [] as SearchResult[]),
        searchRawg(q, perSource).catch(() => [] as SearchResult[]),
      ]);
      results = [...movies, ...shows, ...books, ...games];
    } else {
      const category = categoryRaw as Category;
      switch (category) {
        case "movies":
          results = await searchTmdbMovies(q, limit);
          break;
        case "shows":
          results = await searchTmdbShows(q, limit);
          break;
        case "books":
          results = await searchGoogleBooks(q, limit);
          break;
        case "games":
          results = await searchRawg(q, limit);
          break;
      }
    }

    return jsonResponse({ results });
  } catch (e) {
    console.error("search error:", e);
    return jsonResponse(
      { error: "Search failed", detail: String(e) },
      500,
    );
  }
});
