import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  getFollowing,
  getProfileByUsername,
  type PublicProfile,
} from '@/lib/api';
import { UserRow } from '@/components/user-row';

export default function FollowingScreen() {
  const { username: raw } = useLocalSearchParams<{ username: string }>();
  const username = (raw ?? '').toLowerCase();
  const router = useRouter();

  const [list, setList] = useState<PublicProfile[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = await getProfileByUsername(username);
      if (!p) {
        setList([]);
        return;
      }
      const f = await getFollowing(p.id);
      setList(f);
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => { void load(); }, [load]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.back}>‹ Back</Text>
        </Pressable>
        <Text style={styles.title}>@{username} is following</Text>
        <View style={styles.spacer} />
      </View>
      {loading ? (
        <View style={styles.center}><ActivityIndicator color="#f5d28a" /></View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(p) => p.id}
          renderItem={({ item }) => <UserRow profile={item} showBio />}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={<Text style={styles.empty}>Not following anyone yet.</Text>}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a0f0a' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8,
  },
  back: { color: '#a89589', fontSize: 16 },
  title: { color: '#f5d28a', fontSize: 16, fontWeight: '700' },
  spacer: { width: 60 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { paddingHorizontal: 20, paddingBottom: 24 },
  sep: { height: 6 },
  empty: { color: '#7a6f6a', textAlign: 'center', marginTop: 60, fontStyle: 'italic' },
});
