import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Swipeable } from 'react-native-gesture-handler';
import { useFocusEffect } from 'expo-router';
import {
  getLibrary,
  getRankedList,
  removeLibraryItem,
  type Category,
  type LibraryRow,
  type SearchResult,
} from '@/lib/api';
import { formatScore, rankToScore } from '@/lib/score';
import { MediaDetailSheet } from '@/components/media-detail-sheet';

type Mode = 'watchlist' | 'rotted';

const CATEGORIES: Category[] = ['movies', 'shows', 'books', 'games'];
const CATEGORY_LABEL: Record<Category, string> = {
  movies: 'Movies',
  shows: 'Shows',
  books: 'Books',
  games: 'Games',
};

type RottedSection = { title: Category; data: LibraryRow[] };

export default function RotListScreen() {
  const [mode, setMode] = useState<Mode>('watchlist');
  const [watchlist, setWatchlist] = useState<LibraryRow[]>([]);
  const [rotted, setRotted] = useState<RottedSection[]>([]);
  const [genreFilters, setGenreFilters] = useState<Record<string, string | null>>({});
  const [watchlistGenreFilters, setWatchlistGenreFilters] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SearchResult | null>(null);
  const reloadAfterClose = useRef(false);

  const displayedSections = useMemo(() => {
    return rotted.map((s) => {
      const filter = genreFilters[s.title];
      if (!filter) return s;
      return {
        ...s,
        data: s.data.filter((r) =>
          (r.media.metadata.genres ?? []).includes(filter),
        ),
      };
    });
  }, [rotted, genreFilters]);

  const genresBySection = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const s of rotted) {
      const set = new Set<string>();
      for (const r of s.data) {
        for (const g of r.media.metadata.genres ?? []) set.add(g);
      }
      out[s.title] = Array.from(set).sort();
    }
    return out;
  }, [rotted]);

  // Watchlist sectioned by category for the same chip filter UX.
  const watchlistSections = useMemo<RottedSection[]>(() => {
    const buckets = new Map<Category, LibraryRow[]>();
    for (const row of watchlist) {
      const cat = row.media.category as Category;
      const list = buckets.get(cat) ?? [];
      list.push(row);
      buckets.set(cat, list);
    }
    return CATEGORIES
      .map((c) => ({ title: c, data: buckets.get(c) ?? [] }))
      .filter((s) => s.data.length > 0);
  }, [watchlist]);

  const displayedWatchlistSections = useMemo(() => {
    return watchlistSections.map((s) => {
      const filter = watchlistGenreFilters[s.title];
      if (!filter) return s;
      return {
        ...s,
        data: s.data.filter((r) =>
          (r.media.metadata.genres ?? []).includes(filter),
        ),
      };
    });
  }, [watchlistSections, watchlistGenreFilters]);

  const watchlistGenresBySection = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const s of watchlistSections) {
      const set = new Set<string>();
      for (const r of s.data) {
        for (const g of r.media.metadata.genres ?? []) set.add(g);
      }
      out[s.title] = Array.from(set).sort();
    }
    return out;
  }, [watchlistSections]);

  const load = useCallback(
    async (showSpinner: boolean) => {
      if (showSpinner) setLoading(true);
      setError(null);
      try {
        if (mode === 'watchlist') {
          const rows = await getLibrary('want_to_consume');
          setWatchlist(rows);
        } else {
          const lists = await Promise.all(CATEGORIES.map((c) => getRankedList(c)));
          const sections: RottedSection[] = CATEGORIES
            .map((c, i) => ({ title: c, data: lists[i] }))
            .filter((s) => s.data.length > 0);
          setRotted(sections);
        }
      } catch (e) {
        setError(String((e as Error).message ?? e));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [mode],
  );

  // Reload on focus.
  useFocusEffect(
    useCallback(() => {
      load(true);
    }, [load]),
  );

  // Reload when mode changes (useFocusEffect handles this too, but explicit is fine).
  useEffect(() => {
    load(true);
  }, [mode, load]);

  const onRowPress = useCallback((row: LibraryRow) => {
    setSelected({
      source: row.media.source,
      source_id: row.media.source_id,
      category: row.media.category,
      title: row.media.title,
      metadata: row.media.metadata,
    });
  }, []);

  const onRemove = useCallback(async (row: LibraryRow) => {
    // Optimistic remove from current view.
    setWatchlist((prev) => prev.filter((r) => r.id !== row.id));
    try {
      await removeLibraryItem(row.id);
    } catch (e) {
      Alert.alert('Could not remove', String((e as Error).message ?? e));
      load(false);
    }
  }, [load]);

  const onRemoveRotted = useCallback(
    (row: LibraryRow) => {
      Alert.alert(
        `Remove ${row.media.title}?`,
        "You'll lose its ranking. You can re-add and re-rank it later.",
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Remove',
            style: 'destructive',
            onPress: async () => {
              setRotted((prev) =>
                prev
                  .map((s) => ({ ...s, data: s.data.filter((r) => r.id !== row.id) }))
                  .filter((s) => s.data.length > 0),
              );
              try {
                await removeLibraryItem(row.id);
              } catch (e) {
                Alert.alert('Could not remove', String((e as Error).message ?? e));
                load(false);
              }
            },
          },
        ],
      );
    },
    [load],
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Rot</Text>
        <View style={styles.modeRow}>
          <ModePill
            active={mode === 'watchlist'}
            label="Rot list"
            onPress={() => setMode('watchlist')}
          />
          <ModePill
            active={mode === 'rotted'}
            label="Rotted"
            onPress={() => setMode('rotted')}
          />
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color="#f5d28a" />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : mode === 'watchlist' ? (
        watchlist.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.empty}>Nothing here yet.</Text>
            <Text style={styles.emptyBody}>
              Head to the Search tab, find something good, and tap{' '}
              <Text style={styles.emptyEm}>+ Rot list</Text>.
            </Text>
          </View>
        ) : (
          <SectionList
            sections={displayedWatchlistSections}
            keyExtractor={(it) => it.id}
            renderSectionHeader={({ section }) => {
              const genres = watchlistGenresBySection[section.title] ?? [];
              const active = watchlistGenreFilters[section.title] ?? null;
              const showChips = genres.length > 1;
              return (
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionHeaderText}>
                    {CATEGORY_LABEL[section.title].toUpperCase()}
                  </Text>
                  {showChips ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.genreRow}
                    >
                      <GenreChip
                        label="All"
                        active={active === null}
                        onPress={() =>
                          setWatchlistGenreFilters((p) => ({
                            ...p,
                            [section.title]: null,
                          }))
                        }
                      />
                      {genres.map((g) => (
                        <GenreChip
                          key={g}
                          label={g}
                          active={active === g}
                          onPress={() =>
                            setWatchlistGenreFilters((p) => ({
                              ...p,
                              [section.title]: active === g ? null : g,
                            }))
                          }
                        />
                      ))}
                    </ScrollView>
                  ) : null}
                </View>
              );
            }}
            renderItem={({ item }) => (
              <SwipeableRow
                row={item}
                onPress={() => onRowPress(item)}
                onRemove={() => onRemove(item)}
              />
            )}
            ItemSeparatorComponent={() => <View style={styles.sep} />}
            SectionSeparatorComponent={() => <View style={styles.sectionSep} />}
            contentContainerStyle={styles.list}
            stickySectionHeadersEnabled={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  load(false);
                }}
                tintColor="#f5d28a"
              />
            }
          />
        )
      ) : rotted.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>Nothing rotted yet.</Text>
          <Text style={styles.emptyBody}>
            Search something, hit{' '}
            <Text style={styles.emptyEm}>I rotted it</Text>, and rank it.
          </Text>
        </View>
      ) : (
        <SectionList
          sections={displayedSections}
          keyExtractor={(it) => it.id}
          renderSectionHeader={({ section }) => {
            const genres = genresBySection[section.title] ?? [];
            const active = genreFilters[section.title] ?? null;
            const showChips = genres.length > 1;
            return (
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionHeaderText}>
                  {CATEGORY_LABEL[section.title].toUpperCase()}
                </Text>
                {showChips ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.genreRow}
                  >
                    <GenreChip
                      label="All"
                      active={active === null}
                      onPress={() =>
                        setGenreFilters((p) => ({ ...p, [section.title]: null }))
                      }
                    />
                    {genres.map((g) => (
                      <GenreChip
                        key={g}
                        label={g}
                        active={active === g}
                        onPress={() =>
                          setGenreFilters((p) => ({
                            ...p,
                            [section.title]: active === g ? null : g,
                          }))
                        }
                      />
                    ))}
                  </ScrollView>
                ) : null}
              </View>
            );
          }}
          renderItem={({ item, section }) => {
            const original = rotted.find((s) => s.title === section.title);
            const idx = original?.data.findIndex((r) => r.id === item.id) ?? 0;
            const total = original?.data.length ?? section.data.length;
            return (
              <SwipeableRottedRow
                row={item}
                position={idx + 1}
                total={total}
                onPress={() => onRowPress(item)}
                onRemove={() => onRemoveRotted(item)}
              />
            );
          }}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          SectionSeparatorComponent={() => <View style={styles.sectionSep} />}
          contentContainerStyle={styles.list}
          stickySectionHeadersEnabled={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load(false);
              }}
              tintColor="#f5d28a"
            />
          }
        />
      )}

      <MediaDetailSheet
        result={selected}
        onClose={() => {
          setSelected(null);
          if (reloadAfterClose.current) {
            reloadAfterClose.current = false;
            load(false);
          }
        }}
        onRotted={() => {
          reloadAfterClose.current = true;
        }}
        onRemoved={() => {
          reloadAfterClose.current = true;
        }}
      />
    </SafeAreaView>
  );
}

function GenreChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.genreChip, active && styles.genreChipActive]}
    >
      <Text style={[styles.genreChipText, active && styles.genreChipTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

function ModePill({
  active,
  label,
  onPress,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.pill, active && styles.pillActive]}
    >
      <Text style={[styles.pillText, active && styles.pillTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

function SwipeableRow({
  row,
  onPress,
  onRemove,
}: {
  row: LibraryRow;
  onPress: () => void;
  onRemove: () => void;
}) {
  const swipeRef = useRef<Swipeable>(null);

  return (
    <Swipeable
      ref={swipeRef}
      renderRightActions={() => (
        <Pressable
          style={({ pressed }) => [
            styles.removeAction,
            pressed && { opacity: 0.85 },
          ]}
          onPress={() => {
            swipeRef.current?.close();
            onRemove();
          }}
        >
          <Text style={styles.removeActionText}>Remove</Text>
        </Pressable>
      )}
      rightThreshold={40}
    >
      <WatchlistRow row={row} onPress={onPress} />
    </Swipeable>
  );
}

function SwipeableRottedRow({
  row,
  position,
  total,
  onPress,
  onRemove,
}: {
  row: LibraryRow;
  position: number;
  total: number;
  onPress: () => void;
  onRemove: () => void;
}) {
  const swipeRef = useRef<Swipeable>(null);

  return (
    <Swipeable
      ref={swipeRef}
      renderRightActions={() => (
        <Pressable
          style={({ pressed }) => [
            styles.removeAction,
            pressed && { opacity: 0.85 },
          ]}
          onPress={() => {
            swipeRef.current?.close();
            onRemove();
          }}
        >
          <Text style={styles.removeActionText}>Remove</Text>
        </Pressable>
      )}
      rightThreshold={40}
    >
      <RottedRow row={row} position={position} total={total} onPress={onPress} />
    </Swipeable>
  );
}

function WatchlistRow({
  row,
  onPress,
}: {
  row: LibraryRow;
  onPress: () => void;
}) {
  const m = row.media.metadata;
  const image = m.poster_url ?? m.cover_url ?? null;
  const subtitle =
    m.release_date?.slice(0, 4) ??
    m.first_air_date?.slice(0, 4) ??
    m.released?.slice(0, 4) ??
    (m.authors ?? []).join(', ') ??
    '';
  const categoryLabel = row.media.category.toUpperCase();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      {image ? (
        <Image source={{ uri: image }} style={styles.poster} />
      ) : (
        <View style={[styles.poster, styles.posterEmpty]}>
          <Text style={styles.posterEmptyText}>?</Text>
        </View>
      )}
      <View style={styles.rowText}>
        <Text style={styles.kicker}>{categoryLabel}</Text>
        <Text style={styles.rowTitle} numberOfLines={2}>
          {row.media.title}
        </Text>
        {subtitle ? <Text style={styles.rowSub}>{subtitle}</Text> : null}
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function RottedRow({
  row,
  position,
  total,
  onPress,
}: {
  row: LibraryRow;
  position: number;
  total: number;
  onPress: () => void;
}) {
  const m = row.media.metadata;
  const image = m.poster_url ?? m.cover_url ?? null;
  const score = formatScore(rankToScore(position, total));

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={styles.scoreBadge}>
        <Text style={styles.scoreBadgeText}>{score}</Text>
      </View>
      {image ? (
        <Image source={{ uri: image }} style={styles.poster} />
      ) : (
        <View style={[styles.poster, styles.posterEmpty]}>
          <Text style={styles.posterEmptyText}>?</Text>
        </View>
      )}
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={2}>
          {row.media.title}
        </Text>
        <Text style={styles.rankSub}>#{position} of {total}</Text>
        {row.tags.length > 0 ? (
          <View style={styles.rowTags}>
            {row.tags.slice(0, 3).map((t) => (
              <Text key={t} style={styles.rowTag}>
                {t}
              </Text>
            ))}
            {row.tags.length > 3 ? (
              <Text style={styles.rowTagMore}>+{row.tags.length - 3}</Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a0f0a' },
  header: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 14 },
  title: { fontSize: 32, fontWeight: '800', color: '#f5d28a', marginBottom: 14 },
  modeRow: { flexDirection: 'row', gap: 8 },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#2a1d17',
    borderWidth: 1,
    borderColor: '#3a2a22',
  },
  pillActive: { backgroundColor: '#f5d28a', borderColor: '#f5d28a' },
  pillText: { color: '#a89589', fontSize: 14, fontWeight: '600' },
  pillTextActive: { color: '#1a0f0a' },

  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  empty: { color: '#f5e8db', fontSize: 18, fontWeight: '600', marginBottom: 8 },
  emptyBody: {
    color: '#a89589',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyEm: { color: '#f5d28a', fontWeight: '600' },
  error: { color: '#e26d6d', fontSize: 14, textAlign: 'center' },
  list: { paddingHorizontal: 24, paddingBottom: 32 },

  sectionHeader: {
    paddingTop: 18,
    paddingBottom: 10,
  },
  sectionHeaderText: {
    color: '#f5d28a',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 2,
  },
  sectionSep: { height: 0 },
  genreRow: { gap: 6, paddingVertical: 8 },
  genreChip: {
    paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22', borderWidth: 1,
  },
  genreChipActive: { backgroundColor: '#f5d28a', borderColor: '#f5d28a' },
  genreChipText: {
    color: '#a89589', fontSize: 11, fontWeight: '700',
    letterSpacing: 0.5,
  },
  genreChipTextActive: { color: '#1a0f0a' },

  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  rowPressed: { opacity: 0.6 },
  poster: {
    width: 70,
    height: 100,
    borderRadius: 6,
    backgroundColor: '#2a1d17',
  },
  posterEmpty: { justifyContent: 'center', alignItems: 'center' },
  posterEmptyText: { color: '#7a6f6a', fontSize: 24 },
  rowText: { flex: 1, justifyContent: 'center' },
  kicker: {
    color: '#7a6f6a',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 2,
  },
  rowTitle: { color: '#f5e8db', fontSize: 16, fontWeight: '600' },
  rowSub: { color: '#a89589', fontSize: 13, marginTop: 4 },
  chevron: { color: '#7a6f6a', fontSize: 24 },
  sep: { height: 14 },

  scoreBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#2a1d17',
    borderColor: '#f5d28a',
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scoreBadgeText: { color: '#f5d28a', fontSize: 15, fontWeight: '800' },
  rankSub: { color: '#7a6f6a', fontSize: 12, marginTop: 4 },
  rowTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  rowTag: {
    color: '#a89589',
    fontSize: 11,
    fontWeight: '600',
    backgroundColor: '#2a1d17',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
  },
  rowTagMore: {
    color: '#7a6f6a',
    fontSize: 11,
    fontWeight: '700',
    paddingVertical: 3,
  },

  removeAction: {
    backgroundColor: '#9b3a3a',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    borderRadius: 8,
    marginLeft: 10,
  },
  removeActionText: { color: '#f5e8db', fontSize: 14, fontWeight: '700' },
});
