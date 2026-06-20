import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  followUser,
  getFollowState,
  getProfileByUsername,
  getUserPublicRecs,
  getUserRotList,
  unfollowUser,
  type Category,
  type FollowState,
  type LibraryRow,
  type PublicProfile,
  type SearchResult,
  type UserPublicRec,
} from '@/lib/api';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSession } from '@/lib/auth';
import { formatScore, rankToScore } from '@/lib/score';
import { shareProfile } from '@/lib/share';
import { MediaDetailSheet } from '@/components/media-detail-sheet';

export default function UserProfileScreen() {
  const { username: raw } = useLocalSearchParams<{ username: string }>();
  const username = (raw ?? '').toLowerCase();
  const router = useRouter();
  const { profile: me } = useSession();

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [state, setState] = useState<FollowState | null>(null);
  const [recs, setRecs] = useState<UserPublicRec[]>([]);
  const [rotList, setRotList] = useState<LibraryRow[]>([]);
  const [activeCat, setActiveCat] = useState<Category | null>(null);
  const [loading, setLoading] = useState(true);
  const [followBusy, setFollowBusy] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [selected, setSelected] = useState<SearchResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    try {
      const p = await getProfileByUsername(username);
      if (!p) {
        setNotFound(true);
        setProfile(null);
        setState(null);
        setRecs([]);
        setRotList([]);
        return;
      }
      setProfile(p);
      const [s, r, list] = await Promise.all([
        getFollowState(p.id),
        getUserPublicRecs(p.id).catch(() => [] as UserPublicRec[]),
        getUserRotList(p.id).catch(() => [] as LibraryRow[]),
      ]);
      setState(s);
      setRecs(r);
      setRotList(list);
    } catch (e) {
      Alert.alert('Could not load', String((e as Error).message ?? e));
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    void load();
  }, [load]);

  const isMe = me?.id === profile?.id;

  const byCategory = useMemo(() => {
    const map = new Map<Category, LibraryRow[]>();
    for (const row of rotList) {
      const cat = row.media.category as Category;
      const list = map.get(cat) ?? [];
      list.push(row);
      map.set(cat, list);
    }
    return map;
  }, [rotList]);

  const availableCats = useMemo(() => {
    const order: Category[] = ['movies', 'shows', 'books', 'games'];
    return order.filter((c) => (byCategory.get(c)?.length ?? 0) > 0);
  }, [byCategory]);

  useEffect(() => {
    if (availableCats.length === 0) {
      if (activeCat !== null) setActiveCat(null);
      return;
    }
    if (!activeCat || !availableCats.includes(activeCat)) {
      setActiveCat(availableCats[0]);
    }
  }, [availableCats, activeCat]);

  const activeRows = activeCat ? byCategory.get(activeCat) ?? [] : [];

  async function toggleFollow() {
    if (!profile || !state || followBusy) return;
    setFollowBusy(true);
    const prev = state;
    // Optimistic update.
    setState({
      ...state,
      iFollow: !state.iFollow,
      followerCount: state.followerCount + (state.iFollow ? -1 : 1),
    });
    try {
      if (prev.iFollow) await unfollowUser(profile.id);
      else await followUser(profile.id);
    } catch (e) {
      setState(prev);
      Alert.alert('Could not update', String((e as Error).message ?? e));
    } finally {
      setFollowBusy(false);
    }
  }

  if (loading && !profile) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <Header onBack={() => router.back()} />
        <View style={styles.center}><ActivityIndicator color="#f5d28a" /></View>
      </SafeAreaView>
    );
  }

  if (notFound || !profile) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <Header onBack={() => router.back()} />
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>No such user.</Text>
          <Text style={styles.emptyHint}>That handle isn&apos;t taken — yet.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const initials = (profile.display_name?.trim() || profile.username || '?')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase();

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Header
        onBack={() => router.back()}
        onShare={() => shareProfile(profile)}
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.heroRow}>
          {profile.avatar_url ? (
            <Image source={{ uri: profile.avatar_url }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.fallback]}>
              <Text style={styles.initials}>{initials}</Text>
            </View>
          )}
          <View style={styles.identity}>
            <Text style={styles.displayName} numberOfLines={1}>
              {profile.display_name?.trim() || profile.username}
            </Text>
            <Text style={styles.handle} numberOfLines={1}>@{profile.username}</Text>
          </View>
        </View>

        {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

        <View style={styles.statsRow}>
          <Pressable
            style={({ pressed }) => [styles.stat, pressed && styles.statPressed]}
            onPress={() => router.push(`/users/${profile.username}/followers`)}
          >
            <Text style={styles.statNum}>{state?.followerCount ?? 0}</Text>
            <Text style={styles.statLabel}>Followers</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.stat, pressed && styles.statPressed]}
            onPress={() => router.push(`/users/${profile.username}/following`)}
          >
            <Text style={styles.statNum}>{state?.followingCount ?? 0}</Text>
            <Text style={styles.statLabel}>Following</Text>
          </Pressable>
        </View>

        {state?.followsMe && !isMe ? (
          <Text style={styles.followsYou}>Follows you</Text>
        ) : null}

        {isMe ? (
          <Pressable
            style={({ pressed }) => [styles.editBtn, pressed && styles.btnPressed]}
            onPress={() => router.push('/edit-profile')}
          >
            <Text style={styles.editBtnText}>Edit profile</Text>
          </Pressable>
        ) : (
          <Pressable
            style={({ pressed }) => [
              state?.iFollow ? styles.unfollowBtn : styles.followBtn,
              pressed && styles.btnPressed,
              followBusy && styles.btnDisabled,
            ]}
            onPress={toggleFollow}
            disabled={followBusy}
          >
            {followBusy ? (
              <ActivityIndicator color={state?.iFollow ? '#f5e8db' : '#1a0f0a'} />
            ) : (
              <Text style={state?.iFollow ? styles.unfollowText : styles.followText}>
                {state?.iFollow ? 'Following' : 'Follow'}
              </Text>
            )}
          </Pressable>
        )}

        {availableCats.length > 0 ? (
          <View style={styles.recsSection}>
            <Text style={styles.sectionLabel}>Rot list</Text>
            <View style={styles.catChipRow}>
              {availableCats.map((c) => {
                const on = c === activeCat;
                const count = byCategory.get(c)?.length ?? 0;
                return (
                  <Pressable
                    key={c}
                    onPress={() => setActiveCat(c)}
                    style={[styles.catChip, on && styles.catChipActive]}
                  >
                    <Text style={[styles.catChipText, on && styles.catChipTextActive]}>
                      {c} · {count}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recsRow}
            >
              {activeRows.map((row, idx) => (
                <RotPoster
                  key={row.id}
                  row={row}
                  rank={idx + 1}
                  total={activeRows.length}
                  onPress={() => setSelected(libraryRowToSearchResult(row))}
                />
              ))}
            </ScrollView>
          </View>
        ) : null}

        <View style={styles.recsSection}>
          <Text style={styles.sectionLabel}>Recently rotted publicly</Text>
          {recs.length === 0 ? (
            <Text style={styles.emptyRecs}>
              {isMe
                ? "Rot something and tag 'My followers' to fill this out."
                : 'Nothing rotted publicly yet.'}
            </Text>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recsRow}
            >
              {recs.map((r) => (
                <RecPoster
                  key={r.id}
                  rec={r}
                  onPress={() => setSelected(recToSearchResult(r))}
                />
              ))}
            </ScrollView>
          )}
        </View>
      </ScrollView>

      <MediaDetailSheet result={selected} onClose={() => setSelected(null)} />
    </SafeAreaView>
  );
}

function RecPoster({
  rec,
  onPress,
}: {
  rec: UserPublicRec;
  onPress: () => void;
}) {
  const m = rec.media.metadata;
  const image = m.poster_url ?? m.cover_url ?? null;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.recPoster, pressed && styles.btnPressed]}
    >
      {image ? (
        <Image source={{ uri: image }} style={styles.recPosterImage} />
      ) : (
        <View style={[styles.recPosterImage, styles.recPosterEmpty]}>
          <Text style={styles.recPosterEmptyText}>?</Text>
        </View>
      )}
      <Text style={styles.recPosterTitle} numberOfLines={2}>
        {rec.media.title}
      </Text>
    </Pressable>
  );
}

function RotPoster({
  row,
  rank,
  total,
  onPress,
}: {
  row: LibraryRow;
  rank: number;
  total: number;
  onPress: () => void;
}) {
  const m = row.media.metadata;
  const image = m.poster_url ?? m.cover_url ?? null;
  const score = formatScore(rankToScore(rank, total));
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.recPoster, pressed && styles.btnPressed]}
    >
      <View>
        {image ? (
          <Image source={{ uri: image }} style={styles.recPosterImage} />
        ) : (
          <View style={[styles.recPosterImage, styles.recPosterEmpty]}>
            <Text style={styles.recPosterEmptyText}>?</Text>
          </View>
        )}
        <View style={styles.scorePosterBadge}>
          <Text style={styles.scorePosterBadgeText}>{score}</Text>
        </View>
      </View>
      <Text style={styles.recPosterTitle} numberOfLines={2}>
        {row.media.title}
      </Text>
    </Pressable>
  );
}

function libraryRowToSearchResult(row: LibraryRow): SearchResult {
  return {
    source: row.media.source,
    source_id: row.media.source_id,
    category: row.media.category as Category,
    title: row.media.title,
    metadata: row.media.metadata,
  };
}

function recToSearchResult(rec: UserPublicRec): SearchResult {
  return {
    source: rec.media.source,
    source_id: rec.media.source_id,
    category: rec.media.category as Category,
    title: rec.media.title,
    metadata: rec.media.metadata,
  };
}

function Header({
  onBack,
  onShare,
}: {
  onBack: () => void;
  onShare?: () => void;
}) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={12}>
        <Text style={styles.back}>‹ Back</Text>
      </Pressable>
      {onShare ? (
        <Pressable
          onPress={onShare}
          hitSlop={12}
          style={({ pressed }) => [pressed && { opacity: 0.5 }]}
        >
          <Ionicons name="share-outline" size={22} color="#f5d28a" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a0f0a' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4,
  },
  back: { color: '#a89589', fontSize: 16 },
  scroll: { padding: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  emptyTitle: { color: '#f5e8db', fontSize: 18, fontWeight: '700' },
  emptyHint: { color: '#7a6f6a', fontSize: 13, fontStyle: 'italic' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  avatar: { width: 88, height: 88, borderRadius: 44, backgroundColor: '#2a1d17' },
  fallback: {
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#3a2a22',
  },
  initials: { color: '#a89589', fontSize: 28, fontWeight: '800' },
  identity: { flex: 1, minWidth: 0 },
  displayName: { color: '#f5e8db', fontSize: 24, fontWeight: '800' },
  handle: { color: '#a89589', fontSize: 15, marginTop: 2 },
  bio: { color: '#d8c8bc', fontSize: 14, lineHeight: 20, marginTop: 16 },
  statsRow: { flexDirection: 'row', gap: 24, marginTop: 20 },
  stat: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  statPressed: { opacity: 0.6 },
  statNum: { color: '#f5e8db', fontSize: 18, fontWeight: '800' },
  statLabel: { color: '#a89589', fontSize: 13 },
  followsYou: { color: '#7a6f6a', fontSize: 12, marginTop: 12, fontStyle: 'italic' },
  followBtn: {
    marginTop: 20, backgroundColor: '#f5d28a',
    borderRadius: 10, paddingVertical: 14, alignItems: 'center',
  },
  followText: { color: '#1a0f0a', fontSize: 16, fontWeight: '700' },
  unfollowBtn: {
    marginTop: 20, backgroundColor: '#2a1d17',
    borderColor: '#3a2a22', borderWidth: 1,
    borderRadius: 10, paddingVertical: 14, alignItems: 'center',
  },
  unfollowText: { color: '#f5e8db', fontSize: 16, fontWeight: '700' },
  editBtn: {
    marginTop: 20, backgroundColor: '#2a1d17',
    borderColor: '#3a2a22', borderWidth: 1,
    borderRadius: 10, paddingVertical: 14, alignItems: 'center',
  },
  editBtnText: { color: '#f5d28a', fontSize: 15, fontWeight: '600' },
  btnPressed: { opacity: 0.85 },
  btnDisabled: { opacity: 0.6 },
  recsSection: { marginTop: 32, marginHorizontal: -24 },
  sectionLabel: {
    color: '#7a6f6a', fontSize: 11, fontWeight: '800',
    letterSpacing: 1.5, marginBottom: 12, paddingHorizontal: 24,
  },
  emptyRecs: {
    color: '#7a6f6a', fontSize: 13, fontStyle: 'italic',
    paddingHorizontal: 24,
  },
  recsRow: { paddingHorizontal: 24, gap: 12 },
  recPoster: { width: 96 },
  recPosterImage: {
    width: 96, height: 144, borderRadius: 6, backgroundColor: '#2a1d17',
  },
  recPosterEmpty: { justifyContent: 'center', alignItems: 'center' },
  recPosterEmptyText: { color: '#7a6f6a', fontSize: 28 },
  recPosterTitle: {
    color: '#f5e8db', fontSize: 12, fontWeight: '600',
    marginTop: 6, lineHeight: 15,
  },
  catChipRow: {
    flexDirection: 'row', gap: 8, flexWrap: 'wrap',
    paddingHorizontal: 24, marginBottom: 12,
  },
  catChip: {
    paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22', borderWidth: 1,
  },
  catChipActive: { backgroundColor: '#f5d28a', borderColor: '#f5d28a' },
  catChipText: {
    color: '#a89589', fontSize: 12, fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: 0.5,
  },
  catChipTextActive: { color: '#1a0f0a' },
  scorePosterBadge: {
    position: 'absolute', top: 6, left: 6,
    backgroundColor: 'rgba(26,15,10,0.9)',
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 6,
    borderColor: '#f5d28a', borderWidth: 1,
  },
  scorePosterBadgeText: {
    color: '#f5d28a', fontSize: 13, fontWeight: '800',
  },
});
