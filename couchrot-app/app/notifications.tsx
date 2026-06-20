import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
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
import {
  getNotifications,
  markAllNotificationsRead,
  type Category,
  type Notification,
  type SearchResult,
} from '@/lib/api';
import { MediaDetailSheet } from '@/components/media-detail-sheet';

export default function NotificationsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SearchResult | null>(null);

  const load = useCallback(async (showSpinner: boolean) => {
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const rows = await getNotifications();
      setItems(rows);
      // Fire-and-forget: mark all currently-unread as read.
      if (rows.some((r) => !r.read_at)) {
        void markAllNotificationsRead().catch(() => {});
      }
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load(items.length === 0);
    }, [load, items.length]),
  );

  function onPressItem(n: Notification) {
    if (n.type === 'new_follower' && n.actor) {
      router.push(`/users/${n.actor.username}`);
      return;
    }
    const media = n.recommendation?.media ?? null;
    if (media) {
      setSelected({
        source: media.source,
        source_id: media.source_id,
        category: media.category as Category,
        title: media.title,
        metadata: media.metadata,
      });
      return;
    }
    if (n.group) {
      router.push(`/groups/${n.group.id}`);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.back}>‹ Back</Text>
        </Pressable>
        <Text style={styles.title}>Notifications</Text>
        <Pressable
          onPress={() => router.push('/notification-preferences')}
          hitSlop={12}
        >
          <Ionicons name="settings-outline" size={22} color="#a89589" />
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator color="#f5d28a" /></View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : items.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>Nothing yet.</Text>
          <Text style={styles.emptyBody}>
            When someone follows you or recs to you, it&apos;ll land here.
          </Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          renderItem={({ item }) => (
            <NotificationRow item={item} onPress={() => onPressItem(item)} />
          )}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load(false);
              }}
              tintColor="#f5d28a"
            />
          }
        />
      )}

      <MediaDetailSheet result={selected} onClose={() => setSelected(null)} />
    </SafeAreaView>
  );
}

function NotificationRow({
  item,
  onPress,
}: {
  item: Notification;
  onPress: () => void;
}) {
  const unread = !item.read_at;
  const actorName =
    item.actor?.display_name?.trim() || item.actor?.username || 'Someone';
  const mediaTitle = item.recommendation?.media?.title ?? 'something';
  const mediaImage =
    item.recommendation?.media?.metadata.poster_url ??
    item.recommendation?.media?.metadata.cover_url ??
    null;

  let line: React.ReactNode;
  switch (item.type) {
    case 'rec_to_my_group':
      line = (
        <Text style={styles.line} numberOfLines={3}>
          <Text style={styles.bold}>{actorName}</Text> rec&apos;d{' '}
          <Text style={styles.bold}>{mediaTitle}</Text>
          {item.group ? <> to <Text style={styles.bold}>{item.group.name}</Text></> : null}
        </Text>
      );
      break;
    case 'rec_from_followed':
      line = (
        <Text style={styles.line} numberOfLines={3}>
          <Text style={styles.bold}>{actorName}</Text> rec&apos;d{' '}
          <Text style={styles.bold}>{mediaTitle}</Text>
        </Text>
      );
      break;
    case 'new_follower':
      line = (
        <Text style={styles.line} numberOfLines={2}>
          <Text style={styles.bold}>{actorName}</Text> followed you
        </Text>
      );
      break;
    case 'group_invite':
      line = (
        <Text style={styles.line} numberOfLines={2}>
          <Text style={styles.bold}>{actorName}</Text> invited you to{' '}
          <Text style={styles.bold}>{item.group?.name ?? 'a group'}</Text>
        </Text>
      );
      break;
    case 'consumed_your_rec':
      line = (
        <Text style={styles.line} numberOfLines={3}>
          <Text style={styles.bold}>{actorName}</Text> rotted{' '}
          <Text style={styles.bold}>{mediaTitle}</Text> from your rec
        </Text>
      );
      break;
  }

  const initials = (item.actor?.display_name?.trim() || item.actor?.username || '?')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={[styles.dot, !unread && styles.dotRead]} />
      {item.actor?.avatar_url ? (
        <Image source={{ uri: item.actor.avatar_url }} style={styles.avatar} />
      ) : (
        <View style={[styles.avatar, styles.fallback]}>
          <Text style={styles.initials}>{initials}</Text>
        </View>
      )}
      <View style={styles.body}>
        {line}
        <Text style={styles.time}>{formatTimeAgo(item.created_at)}</Text>
      </View>
      {mediaImage ? (
        <Image source={{ uri: mediaImage }} style={styles.poster} />
      ) : null}
    </Pressable>
  );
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a0f0a' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8,
  },
  back: { color: '#a89589', fontSize: 16 },
  title: { color: '#f5d28a', fontSize: 18, fontWeight: '700' },
  spacer: { width: 60 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 8 },
  empty: { color: '#f5e8db', fontSize: 18, fontWeight: '600' },
  emptyBody: { color: '#a89589', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  errorText: { color: '#e26d6d', fontSize: 14, textAlign: 'center' },
  list: { paddingHorizontal: 20, paddingBottom: 32 },
  sep: { height: 6 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12, paddingHorizontal: 6,
  },
  pressed: { opacity: 0.6 },
  dot: {
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: '#f5d28a',
  },
  dotRead: { backgroundColor: 'transparent' },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#2a1d17' },
  fallback: {
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#3a2a22',
  },
  initials: { color: '#a89589', fontSize: 14, fontWeight: '800' },
  body: { flex: 1, minWidth: 0 },
  line: { color: '#d8c8bc', fontSize: 14, lineHeight: 19 },
  bold: { color: '#f5e8db', fontWeight: '700' },
  time: { color: '#7a6f6a', fontSize: 12, marginTop: 4 },
  poster: { width: 36, height: 52, borderRadius: 4, backgroundColor: '#2a1d17' },
});
