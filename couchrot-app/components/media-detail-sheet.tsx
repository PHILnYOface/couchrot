import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  getLibraryItemForMedia,
  getRankedList,
  imageUrlFor,
  logItem,
  removeLibraryItem,
  subtitleFor,
  updateLibraryItemTags,
  type LibraryRow,
  type RankItemResult,
  type SearchResult,
} from '@/lib/api';
import { formatScore, rankToScore } from '@/lib/score';
import { shareMedia } from '@/lib/share';
import { RankingFlow, type RankingTarget } from './ranking-flow';
import { TagEditor } from './tag-editor';

type Props = {
  result: SearchResult | null;
  onClose: () => void;
  onRotted?: (result: RankItemResult) => void;
  onRemoved?: () => void;
};

type SaveState =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved'; alreadyExisted: boolean }
  | { kind: 'error'; message: string };

type LibState =
  | { kind: 'loading' }
  | { kind: 'not_in_library' }
  | { kind: 'in_library'; row: LibraryRow };

export function MediaDetailSheet({ result, onClose, onRotted, onRemoved }: Props) {
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });
  const [lib, setLib] = useState<LibState>({ kind: 'loading' });
  const [myScore, setMyScore] = useState<{ score: number; position: number; total: number } | null>(null);
  const [rankingOpen, setRankingOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [editingTags, setEditingTags] = useState(false);
  const [tagsDraft, setTagsDraft] = useState<string[]>([]);
  const [savingTags, setSavingTags] = useState(false);
  const rankingSucceeded = useRef(false);

  // Reset state + fetch library status every time a new result is opened.
  useEffect(() => {
    if (!result) return;
    setSave({ kind: 'idle' });
    setRankingOpen(false);
    setRemoving(false);
    setEditingTags(false);
    setTagsDraft([]);
    setSavingTags(false);
    rankingSucceeded.current = false;
    setLib({ kind: 'loading' });
    setMyScore(null);

    let cancelled = false;
    (async () => {
      const row = await getLibraryItemForMedia(result.source, result.source_id).catch(
        () => null,
      );
      if (cancelled) return;
      setLib(row ? { kind: 'in_library', row } : { kind: 'not_in_library' });

      if (row?.status === 'consumed' && row.rank_in_category != null) {
        const ranked = await getRankedList(result.category).catch(() => []);
        if (cancelled) return;
        const idx = ranked.findIndex((r) => r.id === row.id);
        if (idx >= 0) {
          const position = idx + 1;
          const total = ranked.length;
          setMyScore({ score: rankToScore(position, total), position, total });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [result]);

  if (!result) return null;

  const image = imageUrlFor(result);
  const subtitle = subtitleFor(result);
  const m = result.metadata;
  const description = m.overview ?? m.description ?? null;
  const genres = m.genres ?? [];
  const rating = m.vote_average ?? m.rating ?? m.average_rating ?? null;

  function startEditTags() {
    if (lib.kind !== 'in_library') return;
    setTagsDraft(lib.row.tags);
    setEditingTags(true);
  }

  function cancelEditTags() {
    setEditingTags(false);
    setTagsDraft([]);
  }

  async function saveTags() {
    if (lib.kind !== 'in_library' || savingTags) return;
    setSavingTags(true);
    try {
      await updateLibraryItemTags(lib.row.id, tagsDraft);
      setLib({
        kind: 'in_library',
        row: { ...lib.row, tags: tagsDraft },
      });
      setEditingTags(false);
    } catch (e) {
      Alert.alert('Could not save tags', String((e as Error).message ?? e));
    } finally {
      setSavingTags(false);
    }
  }

  async function onAdd() {
    if (!result) return;
    setSave({ kind: 'saving' });
    try {
      const res = await logItem(result, 'want_to_consume');
      setSave({ kind: 'saved', alreadyExisted: res.already_existed });
      setTimeout(onClose, 1100);
    } catch (e) {
      setSave({ kind: 'error', message: String((e as Error).message ?? e) });
    }
  }

  function onRemove() {
    if (lib.kind !== 'in_library' || !result) return;
    const libraryItemId = lib.row.id;
    const wasConsumed = lib.row.status === 'consumed';
    Alert.alert(
      `Remove ${result.title}?`,
      wasConsumed
        ? "You'll lose its ranking. You can re-add and re-rank it later."
        : "This will remove it from your Rot list.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setRemoving(true);
            try {
              await removeLibraryItem(libraryItemId);
              onRemoved?.();
              onClose();
            } catch (e) {
              setRemoving(false);
              Alert.alert('Could not remove', String((e as Error).message ?? e));
            }
          },
        },
      ],
    );
  }

  return (
    <Modal
      visible={result !== null}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.topBar}>
          <Pressable onPress={onClose} hitSlop={12}>
            <Text style={styles.close}>Close</Text>
          </Pressable>
          <Text style={styles.kicker}>{result.category.toUpperCase()}</Text>
          <Pressable
            onPress={() => result && shareMedia(result)}
            hitSlop={12}
            style={({ pressed }) => [pressed && { opacity: 0.5 }]}
          >
            <Ionicons name="share-outline" size={22} color="#f5d28a" />
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
        >
          {image ? (
            <Image source={{ uri: image }} style={styles.poster} />
          ) : (
            <View style={[styles.poster, styles.posterEmpty]}>
              <Text style={styles.posterEmptyText}>?</Text>
            </View>
          )}

          <Text style={styles.title}>{result.title}</Text>
          {m.subtitle ? (
            <Text style={styles.subtitle}>{m.subtitle}</Text>
          ) : null}
          {subtitle ? <Text style={styles.metaLine}>{subtitle}</Text> : null}

          {rating !== null && rating > 0 ? (
            <Text style={styles.rating}>
              {rating.toFixed(1)}
              <Text style={styles.ratingMax}> / 10</Text>
            </Text>
          ) : null}

          {myScore ? (
            <View style={styles.myScoreWrap}>
              <Text style={styles.myScoreLabel}>YOUR ROT</Text>
              <Text style={styles.myScoreValue}>
                {formatScore(myScore.score)}
                <Text style={styles.myScoreMax}> / 10</Text>
              </Text>
              <Text style={styles.myScoreSub}>
                #{myScore.position} of {myScore.total} in {result.category.toUpperCase()}
              </Text>
            </View>
          ) : null}

          {lib.kind === 'in_library' ? (
            <View style={styles.section}>
              <View style={styles.tagsHeader}>
                <Text style={styles.sectionLabel}>Your tags</Text>
                {!editingTags ? (
                  <Pressable onPress={startEditTags} hitSlop={8}>
                    <Text style={styles.editLink}>
                      {lib.row.tags.length === 0 ? 'Add' : 'Edit'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {editingTags ? (
                <>
                  <TagEditor value={tagsDraft} onChange={setTagsDraft} />
                  <View style={styles.tagsEditActions}>
                    <Pressable onPress={cancelEditTags} disabled={savingTags} hitSlop={8}>
                      <Text style={styles.cancelLink}>Cancel</Text>
                    </Pressable>
                    <Pressable onPress={saveTags} disabled={savingTags} hitSlop={8}>
                      <Text style={styles.saveLink}>
                        {savingTags ? 'Saving…' : 'Save'}
                      </Text>
                    </Pressable>
                  </View>
                </>
              ) : lib.row.tags.length === 0 ? (
                <Text style={styles.tagsEmpty}>
                  Tag the vibe — when, who with, when not.
                </Text>
              ) : (
                <View style={styles.tagsRow}>
                  {lib.row.tags.map((t) => (
                    <View key={t} style={styles.tagChip}>
                      <Text style={styles.tagChipText}>{t}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          ) : null}

          {genres.length > 0 ? (
            <View style={styles.chipRow}>
              {genres.map((g) => (
                <View key={g} style={styles.chip}>
                  <Text style={styles.chipText}>{g}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {description ? (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Overview</Text>
              <Text style={styles.body}>{description}</Text>
            </View>
          ) : null}

          <TypeSpecificDetails result={result} />
        </ScrollView>

        <View style={styles.footer}>
          {save.kind === 'error' ? (
            <Text style={styles.error}>{save.message}</Text>
          ) : null}
          <ActionFooter
            lib={lib}
            save={save}
            removing={removing}
            onAdd={onAdd}
            onRank={() => setRankingOpen(true)}
            onRemove={onRemove}
          />
        </View>

        <RankingFlow
          target={
            rankingOpen
              ? lib.kind === 'in_library'
                ? ({ kind: 'library', row: lib.row } as RankingTarget)
                : ({ kind: 'search', result } as RankingTarget)
              : null
          }
          onClose={() => {
            setRankingOpen(false);
            if (rankingSucceeded.current) {
              rankingSucceeded.current = false;
              onClose();
            }
          }}
          onComplete={(r) => {
            rankingSucceeded.current = true;
            onRotted?.(r);
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

function TypeSpecificDetails({ result }: { result: SearchResult }) {
  const m = result.metadata;

  const rows: { label: string; value: string }[] = [];

  switch (result.category) {
    case 'books':
      if (m.authors && m.authors.length > 0) {
        rows.push({ label: 'Authors', value: m.authors.join(', ') });
      }
      if (m.publisher) rows.push({ label: 'Publisher', value: m.publisher });
      if (m.published_date) {
        rows.push({ label: 'Published', value: m.published_date });
      }
      if (m.page_count) {
        rows.push({ label: 'Pages', value: String(m.page_count) });
      }
      break;
    case 'movies':
      if (m.release_date) {
        rows.push({ label: 'Released', value: m.release_date });
      }
      if (m.original_language) {
        rows.push({
          label: 'Language',
          value: m.original_language.toUpperCase(),
        });
      }
      break;
    case 'shows':
      if (m.first_air_date) {
        rows.push({ label: 'First aired', value: m.first_air_date });
      }
      if (m.original_language) {
        rows.push({
          label: 'Language',
          value: m.original_language.toUpperCase(),
        });
      }
      break;
    case 'games':
      if (m.released) rows.push({ label: 'Released', value: m.released });
      if (m.platforms && m.platforms.length > 0) {
        rows.push({ label: 'Platforms', value: m.platforms.join(', ') });
      }
      if (m.metacritic) {
        rows.push({ label: 'Metacritic', value: String(m.metacritic) });
      }
      break;
  }

  if (rows.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>Details</Text>
      {rows.map((r) => (
        <View key={r.label} style={styles.detailRow}>
          <Text style={styles.detailLabel}>{r.label}</Text>
          <Text style={styles.detailValue}>{r.value}</Text>
        </View>
      ))}
    </View>
  );
}

function ActionFooter({
  lib,
  save,
  removing,
  onAdd,
  onRank,
  onRemove,
}: {
  lib: LibState;
  save: SaveState;
  removing: boolean;
  onAdd: () => void;
  onRank: () => void;
  onRemove: () => void;
}) {
  if (lib.kind === 'loading') {
    return (
      <View style={[styles.buttonRow, { justifyContent: 'center' }]}>
        <ActivityIndicator color="#a89589" />
      </View>
    );
  }

  if (lib.kind === 'in_library' && lib.row.status === 'consumed') {
    return (
      <View>
        <View style={styles.statusBanner}>
          <Text style={styles.statusBannerText}>Already rotted ✓</Text>
        </View>
        <Pressable
          style={({ pressed }) => [
            styles.button,
            styles.buttonSecondary,
            pressed && styles.buttonPressed,
            removing && styles.buttonDisabled,
          ]}
          onPress={onRank}
          disabled={removing}
        >
          <Text style={styles.buttonSecondaryText}>Re-rank</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.button,
            styles.buttonDestructive,
            pressed && styles.buttonPressed,
            removing && styles.buttonDisabled,
          ]}
          onPress={onRemove}
          disabled={removing}
        >
          {removing ? (
            <ActivityIndicator color="#e26d6d" />
          ) : (
            <Text style={styles.buttonDestructiveText}>Remove from rot list</Text>
          )}
        </Pressable>
      </View>
    );
  }

  if (lib.kind === 'in_library' && lib.row.status === 'want_to_consume') {
    return (
      <View>
        <View style={styles.statusBanner}>
          <Text style={styles.statusBannerText}>On your Rot list ✓</Text>
        </View>
        <Pressable
          style={({ pressed }) => [
            styles.button,
            styles.buttonPrimary,
            pressed && styles.buttonPressed,
            removing && styles.buttonDisabled,
          ]}
          onPress={onRank}
          disabled={removing}
        >
          <Text style={styles.buttonText}>I rotted it</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.button,
            styles.buttonDestructive,
            pressed && styles.buttonPressed,
            removing && styles.buttonDisabled,
          ]}
          onPress={onRemove}
          disabled={removing}
        >
          {removing ? (
            <ActivityIndicator color="#e26d6d" />
          ) : (
            <Text style={styles.buttonDestructiveText}>Remove from rot list</Text>
          )}
        </Pressable>
      </View>
    );
  }

  // not_in_library
  return (
    <View style={styles.buttonRow}>
      <Pressable
        style={({ pressed }) => [
          styles.button,
          styles.buttonInRow,
          styles.buttonSecondary,
          save.kind === 'saved' && styles.buttonSaved,
          pressed && styles.buttonPressed,
          save.kind === 'saving' && styles.buttonDisabled,
        ]}
        onPress={onAdd}
        disabled={save.kind === 'saving' || save.kind === 'saved'}
      >
        {save.kind === 'saving' ? (
          <ActivityIndicator color="#f5e8db" />
        ) : save.kind === 'saved' ? (
          <Text style={styles.buttonSecondaryText}>
            {save.alreadyExisted ? 'Already added' : 'Added ✓'}
          </Text>
        ) : (
          <Text style={styles.buttonSecondaryText}>+ Rot list</Text>
        )}
      </Pressable>
      <Pressable
        style={({ pressed }) => [
          styles.button,
          styles.buttonInRow,
          styles.buttonPrimary,
          pressed && styles.buttonPressed,
        ]}
        onPress={onRank}
      >
        <Text style={styles.buttonText}>I rotted it</Text>
      </Pressable>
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
  close: { color: '#a89589', fontSize: 16 },
  kicker: {
    color: '#7a6f6a',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 24, paddingBottom: 32 },
  poster: {
    width: 180,
    height: 260,
    borderRadius: 8,
    backgroundColor: '#2a1d17',
    alignSelf: 'center',
    marginTop: 8,
    marginBottom: 20,
  },
  posterEmpty: { justifyContent: 'center', alignItems: 'center' },
  posterEmptyText: { color: '#7a6f6a', fontSize: 36 },
  title: {
    color: '#f5e8db',
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    color: '#a89589',
    fontSize: 16,
    textAlign: 'center',
    marginTop: 4,
    fontStyle: 'italic',
  },
  metaLine: {
    color: '#a89589',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 6,
  },
  rating: {
    color: '#f5d28a',
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 12,
  },
  ratingMax: { fontSize: 14, color: '#7a6f6a', fontWeight: '500' },
  myScoreWrap: {
    alignItems: 'center',
    marginTop: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: '#2a1d17',
    borderColor: '#f5d28a',
    borderWidth: 1,
    borderRadius: 12,
    alignSelf: 'center',
  },
  myScoreLabel: {
    color: '#7a6f6a', fontSize: 10, fontWeight: '800', letterSpacing: 2,
  },
  myScoreValue: {
    color: '#f5d28a', fontSize: 28, fontWeight: '800', marginTop: 4,
  },
  myScoreMax: { color: '#7a6f6a', fontSize: 13, fontWeight: '500' },
  myScoreSub: { color: '#a89589', fontSize: 12, marginTop: 4 },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 14,
    justifyContent: 'center',
  },
  chip: {
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipText: { color: '#a89589', fontSize: 12 },
  section: { marginTop: 24 },
  sectionLabel: {
    color: '#7a6f6a',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  body: { color: '#d4c4b3', fontSize: 15, lineHeight: 22 },
  tagsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 8,
  },
  editLink: { color: '#f5d28a', fontSize: 13, fontWeight: '700' },
  cancelLink: { color: '#a89589', fontSize: 13, fontWeight: '700' },
  saveLink: { color: '#f5d28a', fontSize: 13, fontWeight: '800' },
  tagsEditActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 24,
    marginTop: 8,
  },
  tagsEmpty: { color: '#7a6f6a', fontSize: 13, fontStyle: 'italic' },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tagChip: {
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  tagChipText: { color: '#f5e8db', fontSize: 13, fontWeight: '600' },
  detailRow: {
    flexDirection: 'row',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#2a1d17',
  },
  detailLabel: { color: '#7a6f6a', fontSize: 14, width: 110 },
  detailValue: { color: '#d4c4b3', fontSize: 14, flex: 1 },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 24,
    borderTopWidth: 1,
    borderTopColor: '#2a1d17',
  },
  statusBanner: {
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  statusBannerText: {
    color: '#7ac28a',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  buttonRow: { flexDirection: 'row', gap: 10 },
  buttonInRow: { flex: 1 },
  button: {
    borderRadius: 10,
    paddingVertical: 16,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPrimary: { backgroundColor: '#f5d28a' },
  buttonSecondary: {
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
  },
  buttonDestructive: {
    backgroundColor: 'transparent',
    borderColor: '#e26d6d',
    borderWidth: 1,
    marginTop: 10,
  },
  buttonPressed: { opacity: 0.85 },
  buttonDisabled: { opacity: 0.6 },
  buttonSaved: { backgroundColor: '#3a2a22' },
  buttonText: { color: '#1a0f0a', fontSize: 16, fontWeight: '700' },
  buttonSecondaryText: { color: '#f5e8db', fontSize: 16, fontWeight: '700' },
  buttonDestructiveText: { color: '#e26d6d', fontSize: 15, fontWeight: '600' },
  error: { color: '#e26d6d', fontSize: 13, marginBottom: 8, textAlign: 'center' },
});
