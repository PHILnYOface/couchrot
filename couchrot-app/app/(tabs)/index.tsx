import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  attachScores,
  getHomeFeed,
  getMyRottedMediaIds,
  getUnreadNotificationCount,
  type Category,
  type FeedRec,
  type Recommender,
  type SearchResult,
} from '@/lib/api';
import { formatPosition } from '@/lib/score';
import { MediaDetailSheet } from '@/components/media-detail-sheet';

type ScoredFeedRec = FeedRec & {
  bestPosition: { position: number; total: number } | null;
  withPositionCount: number;
};

type FeedFilter = 'all' | 'new';

export default function HomeScreen() {
  const router = useRouter();
  const [feed, setFeed] = useState<ScoredFeedRec[]>([]);
  const [rottedIds, setRottedIds] = useState<Set<string>>(new Set());
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SearchResult | null>(null);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async (showSpinner: boolean) => {
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const [rows, count, rotted] = await Promise.all([
        getHomeFeed(),
        getUnreadNotificationCount().catch(() => 0),
        getMyRottedMediaIds().catch(() => new Set<string>()),
      ]);
      // Render immediately without positions so the feed isn't blocked on the
      // per-recommender rot list fetches; then attach positions when ready.
      setFeed(
        rows.map((r) => ({ ...r, bestPosition: null, withPositionCount: 0 })),
      );
      setUnread(count);
      setRottedIds(rotted);
      attachScores(rows)
        .then((scored) => setFeed(scored))
        .catch(() => {});
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const visibleFeed = useMemo(() => {
    if (feedFilter === 'all') return feed;
    return feed.filter((r) => !rottedIds.has(r.media.id));
  }, [feed, feedFilter, rottedIds]);

  const hiddenCount = feed.length - visibleFeed.length;

  useFocusEffect(
    useCallback(() => {
      load(feed.length === 0);
    }, [load, feed.length]),
  );

  function onPressRec(rec: ScoredFeedRec) {
    setSelected(recToSearchResult(rec));
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.brand}>Home</Text>
        <Pressable
          onPress={() => router.push('/notifications')}
          hitSlop={12}
          style={({ pressed }) => [styles.bell, pressed && styles.bellPressed]}
        >
          <Ionicons name="notifications-outline" size={26} color="#f5d28a" />
          {unread > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color="#f5d28a" />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : feed.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>Quiet in here.</Text>
          <Text style={styles.emptyBody}>
            Join a group or rot something and send it. The feed fills up when
            people start sharing.
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.filterRow}>
            <FilterPill
              label="All"
              active={feedFilter === 'all'}
              onPress={() => setFeedFilter('all')}
            />
            <FilterPill
              label="New to you"
              active={feedFilter === 'new'}
              onPress={() => setFeedFilter('new')}
            />
          </View>
          {visibleFeed.length === 0 ? (
            <View style={styles.center}>
              <Text style={styles.empty}>You&apos;ve rotted it all.</Text>
              <Text style={styles.emptyBody}>
                Every rec in your feed is something you&apos;ve already rotted.
                Tap All to see them again.
              </Text>
            </View>
          ) : (
            <FlatList
              data={visibleFeed}
              keyExtractor={(r) => r.id}
              renderItem={({ item }) => (
                <FeedCard rec={item} onPress={() => onPressRec(item)} />
              )}
              ListFooterComponent={
                feedFilter === 'new' && hiddenCount > 0 ? (
                  <Text style={styles.footerNote}>
                    {hiddenCount} {hiddenCount === 1 ? 'rec' : 'recs'} hidden
                    (already rotted)
                  </Text>
                ) : null
              }
              ItemSeparatorComponent={() => <View style={styles.sep} />}
              contentContainerStyle={styles.list}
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
        </>
      )}

      <MediaDetailSheet result={selected} onClose={() => setSelected(null)} />
    </SafeAreaView>
  );
}

function FeedCard({
  rec,
  onPress,
}: {
  rec: ScoredFeedRec;
  onPress: () => void;
}) {
  const m = rec.media.metadata;
  const image = m.poster_url ?? m.cover_url ?? null;
  const sourceLabel = formatSourceLabel(rec.groups, rec.viaPublic);
  const timeAgo = formatTimeAgo(rec.latestAt);
  const { lead, suffix } = formatRecommendersSplit(rec.recommenders);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.cardWrap, pressed && styles.cardPressed]}
    >
      {sourceLabel ? (
        <Text style={styles.sourceLabel} numberOfLines={1}>
          • {sourceLabel}
        </Text>
      ) : null}
      <View style={styles.card}>
        <View>
          {image ? (
            <Image source={{ uri: image }} style={styles.poster} />
          ) : (
            <View style={[styles.poster, styles.posterEmpty]}>
              <Text style={styles.posterEmptyText}>?</Text>
            </View>
          )}
          {rec.bestPosition ? (
            <View style={styles.scoreBadge}>
              <Text style={styles.scoreBadgeText}>
                {formatPosition(
                  rec.bestPosition,
                  Math.max(0, rec.withPositionCount - 1),
                )}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={styles.cardText}>
          <Text style={styles.category}>{rec.media.category.toUpperCase()}</Text>
          <Text style={styles.title} numberOfLines={2}>
            {rec.media.title}
          </Text>
          <Text style={styles.recBy} numberOfLines={2}>
            <Text style={styles.recByName}>{lead}</Text>
            {suffix} rotted it
          </Text>
          <Text style={styles.timeAgo}>{timeAgo}</Text>
        </View>
      </View>
    </Pressable>
  );
}

function formatRecommendersSplit(rs: Recommender[] | undefined): {
  lead: string;
  suffix: string;
} {
  if (!rs || rs.length === 0) return { lead: '', suffix: '' };
  const names = rs.map((r) => r.display_name ?? r.username);
  if (names.length === 1) return { lead: names[0], suffix: '' };
  if (names.length === 2)
    return { lead: names[0], suffix: ` & ${names[1]}` };
  if (names.length === 3)
    return { lead: names[0], suffix: `, ${names[1]} & ${names[2]}` };
  return {
    lead: names[0],
    suffix: `, ${names[1]} & ${names.length - 2} others`,
  };
}

function formatSourceLabel(
  groups: { id: string; name: string }[] | undefined,
  viaPublic: boolean,
): string {
  const groupNames = (groups ?? []).map((g) => g.name.toUpperCase());
  const parts: string[] = [];
  if (groupNames.length === 1) parts.push(groupNames[0]);
  else if (groupNames.length === 2) parts.push(`${groupNames[0]} · ${groupNames[1]}`);
  else if (groupNames.length > 2)
    parts.push(`${groupNames[0]} & ${groupNames.length - 1} MORE`);
  if (viaPublic) parts.push('FROM A FOLLOW');
  return parts.join(' · ');
}

function formatTimeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  const diff = Math.max(0, Date.now() - then);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

function FilterPill({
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
      style={[styles.filterPill, active && styles.filterPillActive]}
    >
      <Text
        style={[styles.filterPillText, active && styles.filterPillTextActive]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function recToSearchResult(rec: ScoredFeedRec): SearchResult {
  return {
    source: rec.media.source,
    source_id: rec.media.source_id,
    category: rec.media.category as Category,
    title: rec.media.title,
    metadata: rec.media.metadata,
  };
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a0f0a' },
  header: {
    paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  brand: { fontSize: 32, fontWeight: '800', color: '#f5d28a' },
  bell: { padding: 6 },
  bellPressed: { opacity: 0.6 },
  badge: {
    position: 'absolute', top: 0, right: 0,
    minWidth: 18, height: 18, borderRadius: 9,
    backgroundColor: '#e26d6d',
    alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: '#1a0f0a', fontSize: 11, fontWeight: '800' },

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
  error: { color: '#e26d6d', fontSize: 14, textAlign: 'center' },

  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 24,
    paddingBottom: 14,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: '#2a1d17',
    borderWidth: 1,
    borderColor: '#3a2a22',
  },
  filterPillActive: { backgroundColor: '#f5d28a', borderColor: '#f5d28a' },
  filterPillText: { color: '#a89589', fontSize: 13, fontWeight: '600' },
  filterPillTextActive: { color: '#1a0f0a' },
  footerNote: {
    color: '#7a6f6a',
    fontSize: 12,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingTop: 18,
  },

  list: { paddingHorizontal: 24, paddingBottom: 32 },
  sep: { height: 18 },

  cardWrap: { gap: 6 },
  sourceLabel: {
    color: '#f5d28a',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  card: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  cardPressed: { opacity: 0.6 },
  poster: {
    width: 80,
    height: 116,
    borderRadius: 6,
    backgroundColor: '#2a1d17',
  },
  posterEmpty: { justifyContent: 'center', alignItems: 'center' },
  posterEmptyText: { color: '#7a6f6a', fontSize: 24 },
  scoreBadge: {
    position: 'absolute', top: 6, left: 6,
    backgroundColor: 'rgba(26,15,10,0.9)',
    paddingHorizontal: 7, paddingVertical: 3,
    borderRadius: 6,
    borderColor: '#f5d28a', borderWidth: 1,
  },
  scoreBadgeText: { color: '#f5d28a', fontSize: 12, fontWeight: '800' },

  cardText: { flex: 1, paddingTop: 2 },
  category: {
    color: '#7a6f6a',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  title: { color: '#f5e8db', fontSize: 17, fontWeight: '700', marginBottom: 6 },
  recBy: { color: '#a89589', fontSize: 13, lineHeight: 18 },
  recByName: { color: '#f5d28a', fontWeight: '700' },
  timeAgo: { color: '#7a6f6a', fontSize: 12, marginTop: 4 },
});
