import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  getMyGroups,
  joinGroupWithCode,
  searchPublicGroups,
  type Group,
  type MyGroup,
} from '@/lib/api';

export default function GroupsIndexScreen() {
  const router = useRouter();
  const [myGroups, setMyGroups] = useState<MyGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [findQuery, setFindQuery] = useState('');
  const [findResults, setFindResults] = useState<Group[]>([]);
  const [finding, setFinding] = useState(false);

  const load = useCallback(async (showSpinner: boolean) => {
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const rows = await getMyGroups();
      setMyGroups(rows);
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(myGroups.length === 0);
    }, [load, myGroups.length]),
  );

  const onJoin = useCallback(async () => {
    setJoinError(null);
    setJoining(true);
    try {
      const groupId = await joinGroupWithCode(joinCode);
      setJoinCode('');
      router.push({ pathname: '/groups/[id]', params: { id: groupId } });
      load(false);
    } catch (e) {
      setJoinError(String((e as Error).message ?? e));
    } finally {
      setJoining(false);
    }
  }, [joinCode, router, load]);

  const onFind = useCallback(async () => {
    if (!findQuery.trim()) {
      setFindResults([]);
      return;
    }
    setFinding(true);
    try {
      const results = await searchPublicGroups(findQuery);
      setFindResults(results);
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setFinding(false);
    }
  }, [findQuery]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <FlatList
        data={myGroups}
        keyExtractor={(g) => g.id}
        renderItem={({ item }) => (
          <GroupRow
            group={item}
            onPress={() =>
              router.push({ pathname: '/groups/[id]', params: { id: item.id } })
            }
          />
        )}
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
        ListHeaderComponent={
          <View>
            <Text style={styles.title}>Groups</Text>

            <View style={styles.actionsRow}>
              <Pressable
                style={({ pressed }) => [
                  styles.primaryBtn,
                  pressed && styles.btnPressed,
                ]}
                onPress={() => router.push('/groups/create')}
              >
                <Text style={styles.primaryBtnText}>+ Create</Text>
              </Pressable>
            </View>

            <Text style={styles.sectionLabel}>Join with code</Text>
            <View style={styles.joinRow}>
              <TextInput
                style={styles.input}
                placeholder="ABCD1234"
                placeholderTextColor="#7a6f6a"
                value={joinCode}
                onChangeText={(v) => setJoinCode(v.toUpperCase())}
                autoCapitalize="characters"
                autoCorrect={false}
                onSubmitEditing={onJoin}
              />
              <Pressable
                style={({ pressed }) => [
                  styles.joinBtn,
                  pressed && styles.btnPressed,
                  (joining || !joinCode.trim()) && styles.btnDisabled,
                ]}
                onPress={onJoin}
                disabled={joining || !joinCode.trim()}
              >
                {joining ? (
                  <ActivityIndicator color="#1a0f0a" size="small" />
                ) : (
                  <Text style={styles.joinBtnText}>Join</Text>
                )}
              </Pressable>
            </View>
            {joinError ? (
              <Text style={styles.error}>{joinError}</Text>
            ) : null}

            <Text style={styles.sectionLabel}>Find public groups</Text>
            <View style={styles.joinRow}>
              <TextInput
                style={styles.input}
                placeholder="Search by name…"
                placeholderTextColor="#7a6f6a"
                value={findQuery}
                onChangeText={setFindQuery}
                onSubmitEditing={onFind}
                returnKeyType="search"
              />
              <Pressable
                style={({ pressed }) => [
                  styles.joinBtn,
                  pressed && styles.btnPressed,
                ]}
                onPress={onFind}
                disabled={finding}
              >
                {finding ? (
                  <ActivityIndicator color="#1a0f0a" size="small" />
                ) : (
                  <Text style={styles.joinBtnText}>Find</Text>
                )}
              </Pressable>
            </View>
            {findResults.length > 0 && (
              <View style={styles.findResults}>
                {findResults.map((g) => (
                  <Pressable
                    key={g.id}
                    style={({ pressed }) => [
                      styles.findResultRow,
                      pressed && styles.btnPressed,
                    ]}
                    onPress={() =>
                      router.push({
                        pathname: '/groups/[id]',
                        params: { id: g.id },
                      })
                    }
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.findResultName} numberOfLines={1}>
                        {g.name}
                      </Text>
                      {g.description ? (
                        <Text style={styles.findResultDesc} numberOfLines={2}>
                          {g.description}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.chevron}>›</Text>
                  </Pressable>
                ))}
              </View>
            )}

            <Text style={styles.sectionLabel}>Your groups</Text>
            {loading ? (
              <View style={styles.spinnerWrap}>
                <ActivityIndicator color="#f5d28a" />
              </View>
            ) : error ? (
              <Text style={styles.error}>{error}</Text>
            ) : myGroups.length === 0 ? (
              <Text style={styles.empty}>
                You&apos;re not in any groups yet. Create one or join via code.
              </Text>
            ) : null}
          </View>
        }
      />
    </SafeAreaView>
  );
}

function GroupRow({ group, onPress }: { group: MyGroup; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>
          {group.name.slice(0, 1).toUpperCase()}
        </Text>
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {group.name}
        </Text>
        <Text style={styles.rowSub}>
          {group.is_public ? 'Public' : 'Private'}
          {group.role === 'admin' ? ' · Admin' : ''}
        </Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a0f0a' },
  list: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 32 },
  title: { fontSize: 32, fontWeight: '800', color: '#f5d28a', marginBottom: 14 },

  actionsRow: { flexDirection: 'row', gap: 10, marginBottom: 18 },
  primaryBtn: {
    flex: 1,
    backgroundColor: '#f5d28a',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#1a0f0a', fontWeight: '700', fontSize: 16 },
  btnPressed: { opacity: 0.85 },
  btnDisabled: { opacity: 0.5 },

  sectionLabel: {
    color: '#7a6f6a',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginTop: 18,
    marginBottom: 8,
  },

  joinRow: { flexDirection: 'row', gap: 10 },
  input: {
    flex: 1,
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: '#f5e8db',
  },
  joinBtn: {
    backgroundColor: '#f5d28a',
    borderRadius: 10,
    paddingHorizontal: 18,
    justifyContent: 'center',
    minWidth: 64,
    alignItems: 'center',
  },
  joinBtnText: { color: '#1a0f0a', fontWeight: '700', fontSize: 16 },

  findResults: { marginTop: 8, gap: 8 },
  findResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
  },
  findResultName: { color: '#f5e8db', fontSize: 15, fontWeight: '700' },
  findResultDesc: { color: '#a89589', fontSize: 13, marginTop: 2 },

  spinnerWrap: { paddingVertical: 24, alignItems: 'center' },
  empty: { color: '#a89589', fontSize: 14, lineHeight: 20, fontStyle: 'italic' },
  error: { color: '#e26d6d', fontSize: 13, marginTop: 6 },

  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 4 },
  rowPressed: { opacity: 0.6 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { color: '#f5d28a', fontSize: 20, fontWeight: '800' },
  rowText: { flex: 1 },
  rowTitle: { color: '#f5e8db', fontSize: 16, fontWeight: '700' },
  rowSub: { color: '#a89589', fontSize: 12, marginTop: 2 },
  chevron: { color: '#7a6f6a', fontSize: 24 },
  sep: { height: 10 },
});
