import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import {
  attachScores,
  getGroupDetails,
  getGroupRecs,
  joinPublicGroup,
  leaveGroup,
  type Category,
  type Group,
  type GroupMember,
  type GroupRec,
  type GroupRole,
  type Recommender,
  type SearchResult,
} from '@/lib/api';
import { formatPosition } from '@/lib/score';
import { shareGroupInvite } from '@/lib/share';
import { MediaDetailSheet } from '@/components/media-detail-sheet';

type ScoredGroupRec = GroupRec & {
  bestPosition: { position: number; total: number } | null;
  withPositionCount: number;
};

type CategoryFilter = Category | 'all';

const CATEGORY_ORDER: Category[] = ['movies', 'shows', 'books', 'games'];
const CATEGORY_LABEL: Record<Category, string> = {
  movies: 'Movies',
  shows: 'Shows',
  books: 'Books',
  games: 'Games',
};

export default function GroupDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [myRole, setMyRole] = useState<GroupRole | null>(null);
  const [recs, setRecs] = useState<ScoredGroupRec[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [joining, setJoining] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<SearchResult | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

  const categoriesPresent = useMemo<Category[]>(() => {
    const set = new Set<Category>();
    for (const r of recs) set.add(r.media.category as Category);
    return CATEGORY_ORDER.filter((c) => set.has(c));
  }, [recs]);

  const filteredRecs = useMemo<ScoredGroupRec[]>(() => {
    if (categoryFilter === 'all') return recs;
    return recs.filter((r) => r.media.category === categoryFilter);
  }, [recs, categoryFilter]);

  // If the active category disappears (e.g. last rec in that bucket was
  // withdrawn), fall back to "all" so the user isn't stranded on an empty
  // filter whose pill is no longer visible.
  useEffect(() => {
    if (categoryFilter !== 'all' && !categoriesPresent.includes(categoryFilter)) {
      setCategoryFilter('all');
    }
  }, [categoryFilter, categoriesPresent]);

  const load = useCallback(
    async (showSpinner: boolean) => {
      if (!id) return;
      if (showSpinner) setLoading(true);
      setError(null);
      try {
        const [{ group, members, myRole }, recsResult] = await Promise.all([
          getGroupDetails(id),
          getGroupRecs(id).catch(() => [] as GroupRec[]),
        ]);
        setGroup(group);
        setMembers(members);
        setMyRole(myRole);
        setRecs(
          recsResult.map((r) => ({ ...r, bestPosition: null, withPositionCount: 0 })),
        );
        attachScores(recsResult)
          .then((scored) => setRecs(scored))
          .catch(() => {});
      } catch (e) {
        setError(String((e as Error).message ?? e));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id],
  );

  useFocusEffect(
    useCallback(() => {
      load(true);
    }, [load]),
  );

  async function onCopyCode() {
    if (!group) return;
    await Clipboard.setStringAsync(group.join_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function onJoinPublic() {
    if (!group) return;
    setJoining(true);
    try {
      await joinPublicGroup(group.id);
      await load(true);
    } catch (e) {
      Alert.alert('Could not join', String((e as Error).message ?? e));
    } finally {
      setJoining(false);
    }
  }

  function onLeave() {
    if (!group) return;
    Alert.alert(
      `Leave ${group.name}?`,
      "You'll stop seeing recs from this group.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: async () => {
            setLeaving(true);
            try {
              await leaveGroup(group.id);
              router.back();
            } catch (e) {
              Alert.alert('Could not leave', String((e as Error).message ?? e));
              setLeaving(false);
            }
          },
        },
      ],
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <TopBar onBack={() => router.back()} />
        <View style={styles.center}>
          <ActivityIndicator color="#f5d28a" />
        </View>
      </SafeAreaView>
    );
  }

  if (error || !group) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <TopBar onBack={() => router.back()} />
        <View style={styles.center}>
          <Text style={styles.error}>{error ?? 'Group not found.'}</Text>
        </View>
      </SafeAreaView>
    );
  }

  const isMember = myRole !== null;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <TopBar onBack={() => router.back()} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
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
      >
        <View style={styles.avatarLarge}>
          <Text style={styles.avatarLargeText}>
            {group.name.slice(0, 1).toUpperCase()}
          </Text>
        </View>
        <Text style={styles.name}>{group.name}</Text>
        <Text style={styles.badge}>
          {group.is_public ? 'PUBLIC' : 'PRIVATE'}
          {' · '}
          {members.length} {members.length === 1 ? 'member' : 'members'}
        </Text>
        {group.description ? (
          <Text style={styles.description}>{group.description}</Text>
        ) : null}

        {isMember ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Invite with code</Text>
            <Pressable
              onPress={onCopyCode}
              style={({ pressed }) => [
                styles.codeBox,
                pressed && styles.btnPressed,
              ]}
            >
              <Text style={styles.code}>{group.join_code}</Text>
              <Text style={styles.copyHint}>
                {copied ? 'Copied ✓' : 'Tap to copy'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => shareGroupInvite(group)}
              style={({ pressed }) => [
                styles.shareInviteBtn,
                pressed && styles.btnPressed,
              ]}
            >
              <Text style={styles.shareInviteBtnText}>Share invite</Text>
            </Pressable>
          </View>
        ) : null}

        {isMember ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Recs in this group</Text>
            {recs.length === 0 ? (
              <Text style={styles.emptyText}>
                No recs yet. Rot something and send it here.
              </Text>
            ) : (
              <>
                {categoriesPresent.length > 1 ? (
                  <View style={styles.catPillRow}>
                    <CatPill
                      label="All"
                      active={categoryFilter === 'all'}
                      onPress={() => setCategoryFilter('all')}
                    />
                    {categoriesPresent.map((c) => (
                      <CatPill
                        key={c}
                        label={CATEGORY_LABEL[c]}
                        active={categoryFilter === c}
                        onPress={() => setCategoryFilter(c)}
                      />
                    ))}
                  </View>
                ) : null}
                {filteredRecs.map((r) => (
                  <RecCard
                    key={r.id}
                    rec={r}
                    onPress={() => setSelected(recToSearchResult(r))}
                  />
                ))}
              </>
            )}
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Members</Text>
          {members.map((m) => (
            <Pressable
              key={m.user_id}
              onPress={() => router.push(`/users/${m.profile.username}`)}
              style={({ pressed }) => [styles.memberRow, pressed && styles.btnPressed]}
            >
              {m.profile.avatar_url ? (
                <Image source={{ uri: m.profile.avatar_url }} style={styles.memberAvatar} />
              ) : (
                <View style={styles.memberAvatar}>
                  <Text style={styles.memberAvatarText}>
                    {(m.profile.display_name ?? m.profile.username)
                      .slice(0, 1)
                      .toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.memberName}>
                  {m.profile.display_name ?? m.profile.username}
                </Text>
                <Text style={styles.memberHandle}>@{m.profile.username}</Text>
              </View>
              {m.role === 'admin' ? (
                <View style={styles.adminBadge}>
                  <Text style={styles.adminBadgeText}>ADMIN</Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>

        {isMember ? (
          <Pressable
            style={({ pressed }) => [
              styles.leaveBtn,
              pressed && styles.btnPressed,
              leaving && styles.btnDisabled,
            ]}
            onPress={onLeave}
            disabled={leaving}
          >
            {leaving ? (
              <ActivityIndicator color="#e26d6d" />
            ) : (
              <Text style={styles.leaveBtnText}>Leave group</Text>
            )}
          </Pressable>
        ) : group.is_public ? (
          <Pressable
            style={({ pressed }) => [
              styles.joinBtn,
              pressed && styles.btnPressed,
              joining && styles.btnDisabled,
            ]}
            onPress={onJoinPublic}
            disabled={joining}
          >
            {joining ? (
              <ActivityIndicator color="#1a0f0a" />
            ) : (
              <Text style={styles.joinBtnText}>Join group</Text>
            )}
          </Pressable>
        ) : null}
      </ScrollView>
      <MediaDetailSheet result={selected} onClose={() => setSelected(null)} />
    </SafeAreaView>
  );
}

function RecCard({
  rec,
  onPress,
}: {
  rec: ScoredGroupRec;
  onPress: () => void;
}) {
  const m = rec.media.metadata;
  const image = m.poster_url ?? m.cover_url ?? null;
  const who = formatRecommenders(rec.recommenders);
  const timeAgo = formatTimeAgo(rec.latestAt);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.recCard, pressed && styles.btnPressed]}
    >
      <View>
        {image ? (
          <Image source={{ uri: image }} style={styles.recPoster} />
        ) : (
          <View style={[styles.recPoster, styles.recPosterEmpty]}>
            <Text style={styles.recPosterEmptyText}>?</Text>
          </View>
        )}
        {rec.bestPosition ? (
          <View style={styles.recScoreBadge}>
            <Text style={styles.recScoreBadgeText}>
              {formatPosition(
                rec.bestPosition,
                Math.max(0, rec.withPositionCount - 1),
              )}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.recCategory}>{rec.media.category.toUpperCase()}</Text>
        <Text style={styles.recTitle} numberOfLines={2}>
          {rec.media.title}
        </Text>
        <Text style={styles.recBy}>
          {who} rotted it{timeAgo ? ` · ${timeAgo}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

function CatPill({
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
      style={[styles.catPill, active && styles.catPillActive]}
    >
      <Text style={[styles.catPillText, active && styles.catPillTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

function recToSearchResult(rec: ScoredGroupRec): SearchResult {
  return {
    source: rec.media.source,
    source_id: rec.media.source_id,
    category: rec.media.category as Category,
    title: rec.media.title,
    metadata: rec.media.metadata,
  };
}

function formatRecommenders(rs: Recommender[] | undefined): string {
  if (!rs || rs.length === 0) return '';
  const names = rs.map((r) => r.display_name ?? r.username);
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  if (names.length === 3) return `${names[0]}, ${names[1]} & ${names[2]}`;
  return `${names[0]}, ${names[1]} & ${names.length - 2} others`;
}

function formatTimeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  const now = Date.now();
  const diff = Math.max(0, now - then);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo`;
  return `${Math.floor(days / 365)}y`;
}

function TopBar({ onBack }: { onBack: () => void }) {
  return (
    <View style={styles.topBar}>
      <Pressable onPress={onBack} hitSlop={12}>
        <Text style={styles.back}>‹ Back</Text>
      </Pressable>
      <View style={{ width: 60 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a0f0a' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  back: { color: '#f5d28a', fontSize: 16, fontWeight: '600' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  error: { color: '#e26d6d', fontSize: 14, textAlign: 'center' },

  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 24, paddingBottom: 48, alignItems: 'center' },

  avatarLarge: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 16,
  },
  avatarLargeText: { color: '#f5d28a', fontSize: 36, fontWeight: '800' },

  name: {
    color: '#f5e8db',
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
  },
  badge: {
    color: '#7a6f6a',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginTop: 6,
  },
  description: {
    color: '#a89589',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 16,
  },

  section: { width: '100%', marginTop: 28 },
  sectionLabel: {
    color: '#7a6f6a',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 10,
  },

  codeBox: {
    backgroundColor: '#2a1d17',
    borderColor: '#f5d28a',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 18,
    alignItems: 'center',
  },
  code: {
    color: '#f5d28a',
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 3,
    fontFamily: 'Menlo',
  },
  copyHint: { color: '#a89589', fontSize: 12, marginTop: 6 },
  shareInviteBtn: {
    marginTop: 10, paddingVertical: 12,
    borderRadius: 10, alignItems: 'center',
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22', borderWidth: 1,
  },
  shareInviteBtnText: { color: '#f5d28a', fontSize: 15, fontWeight: '600' },

  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  memberAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  memberAvatarText: { color: '#f5d28a', fontSize: 16, fontWeight: '800' },
  memberName: { color: '#f5e8db', fontSize: 15, fontWeight: '600' },
  memberHandle: { color: '#a89589', fontSize: 13, marginTop: 2 },
  adminBadge: {
    backgroundColor: '#3a2a22',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  adminBadgeText: {
    color: '#f5d28a',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },

  leaveBtn: {
    marginTop: 32,
    backgroundColor: 'transparent',
    borderColor: '#e26d6d',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 32,
  },
  leaveBtnText: { color: '#e26d6d', fontSize: 16, fontWeight: '700' },
  joinBtn: {
    marginTop: 32,
    backgroundColor: '#f5d28a',
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 32,
    alignItems: 'center',
  },
  joinBtnText: { color: '#1a0f0a', fontSize: 16, fontWeight: '700' },

  emptyText: {
    color: '#a89589',
    fontSize: 14,
    fontStyle: 'italic',
    paddingVertical: 8,
  },
  catPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 8,
    marginBottom: 4,
  },
  catPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: '#2a1d17',
    borderWidth: 1,
    borderColor: '#3a2a22',
  },
  catPillActive: { backgroundColor: '#f5d28a', borderColor: '#f5d28a' },
  catPillText: { color: '#a89589', fontSize: 13, fontWeight: '600' },
  catPillTextActive: { color: '#1a0f0a' },
  recCard: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    marginBottom: 10,
  },
  recPoster: {
    width: 56,
    height: 84,
    borderRadius: 6,
    backgroundColor: '#1a0f0a',
  },
  recPosterEmpty: { justifyContent: 'center', alignItems: 'center' },
  recPosterEmptyText: { color: '#7a6f6a', fontSize: 20 },
  recScoreBadge: {
    position: 'absolute', top: 4, left: 4,
    backgroundColor: 'rgba(26,15,10,0.9)',
    paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: 5,
    borderColor: '#f5d28a', borderWidth: 1,
  },
  recScoreBadgeText: { color: '#f5d28a', fontSize: 10, fontWeight: '800' },
  recCategory: {
    color: '#7a6f6a',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 2,
  },
  recTitle: { color: '#f5e8db', fontSize: 15, fontWeight: '700' },
  recBy: { color: '#a89589', fontSize: 12, marginTop: 4 },
  btnPressed: { opacity: 0.85 },
  btnDisabled: { opacity: 0.5 },
});
