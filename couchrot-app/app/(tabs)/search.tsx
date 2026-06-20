import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  imageUrlFor,
  search,
  searchUsers,
  subtitleFor,
  type Category,
  type PublicProfile,
  type SearchResult,
} from '@/lib/api';
import { MediaDetailSheet } from '@/components/media-detail-sheet';
import { UserRow } from '@/components/user-row';

type Mode = Category | 'all' | 'people';

const CHIPS: { value: Mode; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'movies', label: 'Movies' },
  { value: 'shows', label: 'Shows' },
  { value: 'books', label: 'Books' },
  { value: 'games', label: 'Games' },
  { value: 'people', label: 'People' },
];

const CATEGORY_LABEL: Record<Category, string> = {
  movies: 'MOVIE',
  shows: 'SHOW',
  books: 'BOOK',
  games: 'GAME',
};

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<Mode>('all');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [users, setUsers] = useState<PublicProfile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SearchResult | null>(null);

  const runSearch = useCallback(async () => {
    if (!query.trim()) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'people') {
        const r = await searchUsers(query);
        setUsers(r);
        setResults([]);
      } else {
        const r = await search(query, mode);
        setResults(r);
        setUsers([]);
      }
    } catch (e) {
      setError(String((e as Error).message ?? e));
      setResults([]);
      setUsers([]);
    } finally {
      setBusy(false);
    }
  }, [query, mode]);

  const placeholder =
    mode === 'people'
      ? 'Search users…'
      : mode === 'all'
        ? 'Search everything…'
        : `Search ${mode}...`;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>What did you rot?</Text>

        <View style={styles.chipRow}>
          {CHIPS.map((c) => (
            <Pressable
              key={c.value}
              onPress={() => {
                setMode(c.value);
                setResults([]);
                setUsers([]);
              }}
              style={[styles.chip, mode === c.value && styles.chipActive]}
            >
              <Text
                style={[styles.chipText, mode === c.value && styles.chipTextActive]}
              >
                {c.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.searchRow}>
          <TextInput
            style={styles.input}
            placeholder={placeholder}
            placeholderTextColor="#7a6f6a"
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={runSearch}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize={mode === 'people' ? 'none' : 'sentences'}
          />
          <Pressable
            style={({ pressed }) => [
              styles.searchBtn,
              pressed && styles.searchBtnPressed,
            ]}
            onPress={runSearch}
            disabled={busy}
          >
            {busy ? (
              <ActivityIndicator color="#1a0f0a" size="small" />
            ) : (
              <Text style={styles.searchBtnText}>Go</Text>
            )}
          </Pressable>
        </View>

        {error && <Text style={styles.error}>{error}</Text>}
      </View>

      {mode === 'people' ? (
        <FlatList
          data={users}
          keyExtractor={(u) => u.id}
          renderItem={({ item }) => <UserRow profile={item} showBio />}
          ItemSeparatorComponent={() => <View style={styles.userSep} />}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            !busy && query ? <Text style={styles.empty}>No people found.</Text> : null
          }
        />
      ) : (
        <FlatList
          data={results}
          keyExtractor={(item) => `${item.source}_${item.source_id}`}
          renderItem={({ item }) => (
            <ResultRow
              item={item}
              showCategoryTag={mode === 'all'}
              onPress={() => setSelected(item)}
            />
          )}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            !busy && query ? <Text style={styles.empty}>No results.</Text> : null
          }
        />
      )}

      <MediaDetailSheet result={selected} onClose={() => setSelected(null)} />
    </SafeAreaView>
  );
}

function ResultRow({
  item,
  showCategoryTag,
  onPress,
}: {
  item: SearchResult;
  showCategoryTag: boolean;
  onPress: () => void;
}) {
  const image = imageUrlFor(item);
  const subtitle = subtitleFor(item);
  const genres = (item.metadata.genres ?? []).slice(0, 3).join(' · ');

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
        {showCategoryTag ? (
          <Text style={styles.rowCategory}>{CATEGORY_LABEL[item.category]}</Text>
        ) : null}
        <Text style={styles.rowTitle} numberOfLines={2}>
          {item.title}
        </Text>
        {subtitle ? <Text style={styles.rowSub}>{subtitle}</Text> : null}
        {genres ? <Text style={styles.rowGenres}>{genres}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a0f0a' },
  header: { paddingHorizontal: 24, paddingTop: 8 },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#f5d28a',
    marginBottom: 16,
  },
  chipRow: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#2a1d17',
    borderWidth: 1,
    borderColor: '#3a2a22',
  },
  chipActive: { backgroundColor: '#f5d28a', borderColor: '#f5d28a' },
  chipText: { color: '#a89589', fontSize: 14, fontWeight: '600' },
  chipTextActive: { color: '#1a0f0a' },
  searchRow: { flexDirection: 'row', gap: 10, marginBottom: 8 },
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
  searchBtn: {
    backgroundColor: '#f5d28a',
    borderRadius: 10,
    paddingHorizontal: 18,
    justifyContent: 'center',
    minWidth: 56,
    alignItems: 'center',
  },
  searchBtnPressed: { opacity: 0.85 },
  searchBtnText: { color: '#1a0f0a', fontWeight: '700', fontSize: 16 },
  error: { color: '#e26d6d', marginTop: 8, fontSize: 13 },
  list: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 32 },
  row: { flexDirection: 'row', gap: 14 },
  rowPressed: { opacity: 0.6 },
  poster: { width: 70, height: 100, borderRadius: 6, backgroundColor: '#2a1d17' },
  posterEmpty: { justifyContent: 'center', alignItems: 'center' },
  posterEmptyText: { color: '#7a6f6a', fontSize: 24 },
  rowText: { flex: 1, justifyContent: 'center' },
  rowCategory: {
    color: '#7a6f6a',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  rowTitle: { color: '#f5e8db', fontSize: 16, fontWeight: '600' },
  rowSub: { color: '#a89589', fontSize: 13, marginTop: 4 },
  rowGenres: { color: '#7a6f6a', fontSize: 12, marginTop: 4 },
  separator: { height: 16 },
  userSep: { height: 4 },
  empty: { color: '#7a6f6a', textAlign: 'center', marginTop: 32 },
});
