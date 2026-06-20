import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  createRecommendation,
  getMyFollowerCount,
  getMyGroups,
  getRankedList,
  imageUrlFor,
  rankItem,
  updateLibraryItemTags,
  type Category,
  type LibraryRow,
  type MyGroup,
  type RankItemResult,
  type SearchResult,
} from '@/lib/api';
import { TagEditor } from '@/components/tag-editor';

export type RankingTarget =
  | { kind: 'search'; result: SearchResult }
  | { kind: 'library'; row: LibraryRow };

type Bucket = 'loved' | 'liked' | 'mid';

type State =
  | { kind: 'loading' }
  | { kind: 'bucket'; sorted: LibraryRow[] }
  | {
      kind: 'comparing';
      sorted: LibraryRow[];
      lo: number;
      hi: number;
    }
  | { kind: 'committing' }
  | { kind: 'done'; result: RankItemResult; position: number; total: number }
  | { kind: 'error'; message: string };

type Props = {
  target: RankingTarget | null;
  onClose: () => void;
  onComplete?: (result: RankItemResult) => void;
};

function targetCategory(t: RankingTarget): Category {
  return t.kind === 'search' ? t.result.category : (t.row.media.category as Category);
}
function targetTitle(t: RankingTarget): string {
  return t.kind === 'search' ? t.result.title : t.row.media.title;
}
function targetImage(t: RankingTarget): string | null {
  if (t.kind === 'search') return imageUrlFor(t.result);
  const m = t.row.media.metadata;
  return m.poster_url ?? m.cover_url ?? null;
}
function targetLibraryItemId(t: RankingTarget): string | null {
  return t.kind === 'library' ? t.row.id : null;
}

function bucketBounds(bucket: Bucket, total: number): { lo: number; hi: number } {
  if (total === 0) return { lo: 0, hi: 0 };
  const third = Math.ceil(total / 3);
  if (bucket === 'loved') return { lo: 0, hi: third };
  if (bucket === 'liked') return { lo: third, hi: Math.min(2 * third, total) };
  return { lo: Math.min(2 * third, total), hi: total };
}

export function RankingFlow({ target, onClose, onComplete }: Props) {
  const [state, setState] = useState<State>({ kind: 'loading' });

  // Load the user's ranked list whenever a new target opens.
  useEffect(() => {
    if (!target) return;
    setState({ kind: 'loading' });
    const cat = targetCategory(target);
    const excludeId = targetLibraryItemId(target);
    getRankedList(cat)
      .then((rows) => {
        const sorted = excludeId ? rows.filter((r) => r.id !== excludeId) : rows;
        setState({ kind: 'bucket', sorted });
      })
      .catch((e) => setState({ kind: 'error', message: String((e as Error).message ?? e) }));
  }, [target]);

  const commit = useCallback(
    async (sorted: LibraryRow[], position: number) => {
      if (!target) return;
      setState({ kind: 'committing' });
      const better = position > 0 ? sorted[position - 1] : null;
      const worse = position < sorted.length ? sorted[position] : null;
      try {
        const args =
          target.kind === 'library'
            ? {
                libraryItemId: target.row.id,
                betterNeighborId: better?.id ?? null,
                worseNeighborId: worse?.id ?? null,
              }
            : {
                media: {
                  source: target.result.source,
                  source_id: target.result.source_id,
                  category: target.result.category,
                  title: target.result.title,
                  metadata: target.result.metadata,
                },
                betterNeighborId: better?.id ?? null,
                worseNeighborId: worse?.id ?? null,
              };
        const result = await rankItem(args);
        setState({
          kind: 'done',
          result,
          position: position + 1,
          total: sorted.length + 1,
        });
        onComplete?.(result);
      } catch (e) {
        setState({ kind: 'error', message: String((e as Error).message ?? e) });
      }
    },
    [target, onComplete],
  );

  const onBucket = useCallback(
    (bucket: Bucket) => {
      if (state.kind !== 'bucket') return;
      const { sorted } = state;
      const { lo, hi } = bucketBounds(bucket, sorted.length);
      if (lo === hi) {
        // Empty slice — just place at lo.
        void commit(sorted, lo);
        return;
      }
      setState({ kind: 'comparing', sorted, lo, hi });
    },
    [state, commit],
  );

  const onCompare = useCallback(
    (newIsBetter: boolean) => {
      if (state.kind !== 'comparing') return;
      const { sorted, lo, hi } = state;
      const mid = Math.floor((lo + hi) / 2);
      const nextLo = newIsBetter ? lo : mid + 1;
      const nextHi = newIsBetter ? mid : hi;
      if (nextLo >= nextHi) {
        void commit(sorted, nextLo);
        return;
      }
      setState({ kind: 'comparing', sorted, lo: nextLo, hi: nextHi });
    },
    [state, commit],
  );

  if (!target) return null;

  return (
    <Modal
      visible={target !== null}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.topBar}>
          <Pressable onPress={onClose} hitSlop={12} disabled={state.kind === 'committing'}>
            <Text style={[styles.close, state.kind === 'committing' && styles.disabledText]}>
              {state.kind === 'done' ? 'Done' : 'Cancel'}
            </Text>
          </Pressable>
          <Text style={styles.kicker}>{targetCategory(target).toUpperCase()}</Text>
          <View style={{ width: 60 }} />
        </View>

        <View style={styles.body}>
          {state.kind === 'loading' && (
            <View style={styles.center}>
              <ActivityIndicator color="#f5d28a" />
            </View>
          )}

          {state.kind === 'bucket' && (
            <BucketStep
              target={target}
              onPick={onBucket}
            />
          )}

          {state.kind === 'comparing' && (
            <CompareStep
              target={target}
              opponent={state.sorted[Math.floor((state.lo + state.hi) / 2)]}
              onPick={onCompare}
            />
          )}

          {state.kind === 'committing' && (
            <View style={styles.center}>
              <ActivityIndicator color="#f5d28a" />
              <Text style={styles.committingText}>Saving your rot…</Text>
            </View>
          )}

          {state.kind === 'done' && (
            <DoneStep
              target={target}
              result={state.result}
              position={state.position}
              total={state.total}
              onClose={onClose}
            />
          )}

          {state.kind === 'error' && (
            <View style={styles.center}>
              <Text style={styles.errorTitle}>Something went sideways</Text>
              <Text style={styles.errorBody}>{state.message}</Text>
              <Pressable style={styles.errorBtn} onPress={onClose}>
                <Text style={styles.errorBtnText}>Close</Text>
              </Pressable>
            </View>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function BucketStep({
  target,
  onPick,
}: {
  target: RankingTarget;
  onPick: (b: Bucket) => void;
}) {
  const image = targetImage(target);
  return (
    <View style={styles.stepWrap}>
      <View style={styles.heroRow}>
        {image ? (
          <Image source={{ uri: image }} style={styles.heroImage} />
        ) : (
          <View style={[styles.heroImage, styles.heroEmpty]}>
            <Text style={styles.heroEmptyText}>?</Text>
          </View>
        )}
        <Text style={styles.heroTitle} numberOfLines={3}>
          {targetTitle(target)}
        </Text>
      </View>

      <Text style={styles.prompt}>How was it?</Text>

      <View style={styles.bucketCol}>
        <BucketButton emoji="🔥" label="Loved it" onPress={() => onPick('loved')} />
        <BucketButton emoji="👌" label="Liked it" onPress={() => onPick('liked')} />
        <BucketButton emoji="💀" label="Mid" onPress={() => onPick('mid')} />
      </View>
    </View>
  );
}

function BucketButton({
  emoji,
  label,
  onPress,
}: {
  emoji: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.bucketBtn, pressed && styles.bucketBtnPressed]}
    >
      <Text style={styles.bucketEmoji}>{emoji}</Text>
      <Text style={styles.bucketLabel}>{label}</Text>
    </Pressable>
  );
}

function CompareStep({
  target,
  opponent,
  onPick,
}: {
  target: RankingTarget;
  opponent: LibraryRow;
  onPick: (newIsBetter: boolean) => void;
}) {
  const oppImg = opponent.media.metadata.poster_url ?? opponent.media.metadata.cover_url ?? null;
  return (
    <View style={styles.stepWrap}>
      <Text style={styles.prompt}>Which hit harder?</Text>

      <View style={styles.pairRow}>
        <CompareCard
          title={targetTitle(target)}
          image={targetImage(target)}
          onPress={() => onPick(true)}
          accent
        />
        <CompareCard
          title={opponent.media.title}
          image={oppImg}
          onPress={() => onPick(false)}
        />
      </View>
    </View>
  );
}

function CompareCard({
  title,
  image,
  onPress,
  accent,
}: {
  title: string;
  image: string | null;
  onPress: () => void;
  accent?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.compareCard,
        accent && styles.compareCardAccent,
        pressed && styles.compareCardPressed,
      ]}
    >
      {image ? (
        <Image source={{ uri: image }} style={styles.compareImage} />
      ) : (
        <View style={[styles.compareImage, styles.heroEmpty]}>
          <Text style={styles.heroEmptyText}>?</Text>
        </View>
      )}
      <Text style={styles.compareTitle} numberOfLines={3}>
        {title}
      </Text>
    </Pressable>
  );
}

function DoneStep({
  target,
  result,
  position,
  total,
  onClose,
}: {
  target: RankingTarget;
  result: RankItemResult;
  position: number;
  total: number;
  onClose: () => void;
}) {
  const [groups, setGroups] = useState<MyGroup[] | null>(null);
  const [followerCount, setFollowerCount] = useState<number | null>(null);
  const [toFollowers, setToFollowers] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const initialTags = target.kind === 'library' ? target.row.tags : [];
  const [tags, setTags] = useState<string[]>(initialTags);

  useEffect(() => {
    getMyGroups()
      .then((gs) => setGroups(gs))
      .catch(() => setGroups([]));
    getMyFollowerCount()
      .then((c) => setFollowerCount(c))
      .catch(() => setFollowerCount(0));
  }, []);

  async function persistTagsIfChanged() {
    const a = JSON.stringify(initialTags);
    const b = JSON.stringify(tags);
    if (a === b) return;
    try {
      await updateLibraryItemTags(result.library_item_id, tags);
    } catch {
      // Swallow — tag save shouldn't block the close/send flow. If the
      // user notices missing tags they can re-edit from the detail sheet.
    }
  }

  async function onCloseWithTags() {
    await persistTagsIfChanged();
    onClose();
  }

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const totalSelected = selected.size + (toFollowers ? 1 : 0);

  async function onSend() {
    if (totalSelected === 0 || sending) return;
    setSending(true);
    setRecError(null);
    try {
      await persistTagsIfChanged();
      await createRecommendation({
        libraryItemId: result.library_item_id,
        groupIds: Array.from(selected),
        toPublicProfile: toFollowers,
      });
      setSent(true);
      setTimeout(onClose, 900);
    } catch (e) {
      setRecError(String((e as Error).message ?? e));
      setSending(false);
    }
  }

  const hasGroups = groups !== null && groups.length > 0;
  const hasFollowers = (followerCount ?? 0) > 0;
  const hasAnyTargets = hasGroups || hasFollowers;
  const showSendBtn = hasAnyTargets && !sent;

  return (
    <ScrollView
      style={styles.stepWrap}
      contentContainerStyle={styles.doneContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.doneHero}>
        <Text style={styles.doneCheck}>✓</Text>
        <Text style={styles.doneTitle}>Rotted.</Text>
        <Text style={styles.donePosition}>
          #{position} of {total} in {targetCategory(target).toUpperCase()}
        </Text>
      </View>

      {!sent ? (
        <View style={styles.tagSection}>
          <Text style={styles.sectionLabel}>When to watch (optional)</Text>
          <Text style={styles.tagHint}>
            Tag the vibe — when, who with, when not. Helps you and anyone
            scrolling your rot list later.
          </Text>
          <TagEditor value={tags} onChange={setTags} />
        </View>
      ) : null}

      {sent ? (
        <View style={styles.doneHero}>
          <Text style={styles.sentText}>Sent ✓</Text>
        </View>
      ) : groups === null || followerCount === null ? (
        <ActivityIndicator color="#f5d28a" style={{ marginTop: 24 }} />
      ) : !hasAnyTargets ? (
        <View style={styles.noGroupsWrap}>
          <Text style={styles.noGroupsText}>
            No groups or followers yet. Join a group or get some followers to share recs.
          </Text>
          <Pressable style={styles.doneBtn} onPress={onCloseWithTags}>
            <Text style={styles.doneBtnText}>Done</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.recWrap}>
          <Text style={styles.recPrompt}>Rec to anyone?</Text>

          {hasFollowers ? (
            <Pressable
              onPress={() => setToFollowers((v) => !v)}
              style={({ pressed }) => [
                styles.groupRow,
                toFollowers && styles.groupRowOn,
                pressed && styles.groupRowPressed,
              ]}
            >
              <View style={[styles.checkbox, toFollowers && styles.checkboxOn]}>
                {toFollowers ? <Text style={styles.checkmark}>✓</Text> : null}
              </View>
              <Text style={styles.groupName} numberOfLines={1}>
                My followers ({followerCount})
              </Text>
              <Text style={styles.groupBadge}>PUBLIC</Text>
            </Pressable>
          ) : null}

          {groups?.map((g) => {
            const isOn = selected.has(g.id);
            return (
              <Pressable
                key={g.id}
                onPress={() => toggle(g.id)}
                style={({ pressed }) => [
                  styles.groupRow,
                  isOn && styles.groupRowOn,
                  pressed && styles.groupRowPressed,
                ]}
              >
                <View style={[styles.checkbox, isOn && styles.checkboxOn]}>
                  {isOn ? <Text style={styles.checkmark}>✓</Text> : null}
                </View>
                <Text style={styles.groupName} numberOfLines={1}>
                  {g.name}
                </Text>
                <Text style={styles.groupBadge}>
                  {g.is_public ? 'PUBLIC' : 'PRIVATE'}
                </Text>
              </Pressable>
            );
          })}

          {recError ? <Text style={styles.recError}>{recError}</Text> : null}

          <View style={styles.doneActions}>
            <Pressable
              style={({ pressed }) => [
                styles.skipBtn,
                pressed && styles.btnPressedOpacity,
              ]}
              onPress={onCloseWithTags}
              disabled={sending}
            >
              <Text style={styles.skipBtnText}>Skip</Text>
            </Pressable>
            {showSendBtn ? (
              <Pressable
                style={({ pressed }) => [
                  styles.sendBtn,
                  pressed && styles.btnPressedOpacity,
                  (sending || totalSelected === 0) && styles.sendBtnDisabled,
                ]}
                onPress={onSend}
                disabled={sending || totalSelected === 0}
              >
                {sending ? (
                  <ActivityIndicator color="#1a0f0a" />
                ) : (
                  <Text style={styles.sendBtnText}>
                    Send{totalSelected > 0 ? ` (${totalSelected})` : ''}
                  </Text>
                )}
              </Pressable>
            ) : null}
          </View>
        </View>
      )}
    </ScrollView>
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
  disabledText: { opacity: 0.4 },
  kicker: {
    color: '#7a6f6a',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  body: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  stepWrap: { flex: 1, paddingHorizontal: 24, paddingTop: 8 },

  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 28,
  },
  heroImage: { width: 90, height: 130, borderRadius: 8, backgroundColor: '#2a1d17' },
  heroEmpty: { justifyContent: 'center', alignItems: 'center' },
  heroEmptyText: { color: '#7a6f6a', fontSize: 32 },
  heroTitle: { flex: 1, color: '#f5e8db', fontSize: 22, fontWeight: '800' },

  prompt: {
    color: '#f5d28a',
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 24,
  },

  bucketCol: { gap: 12 },
  bucketBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 18,
    paddingHorizontal: 20,
  },
  bucketBtnPressed: { backgroundColor: '#3a2a22' },
  bucketEmoji: { fontSize: 28 },
  bucketLabel: { color: '#f5e8db', fontSize: 18, fontWeight: '700' },

  pairRow: { flexDirection: 'row', gap: 14, flex: 1 },
  compareCard: {
    flex: 1,
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    justifyContent: 'flex-start',
    maxHeight: 400,
  },
  compareCardAccent: { borderColor: '#f5d28a' },
  compareCardPressed: { opacity: 0.7 },
  compareImage: {
    width: '100%',
    aspectRatio: 2 / 3,
    borderRadius: 8,
    backgroundColor: '#1a0f0a',
    marginBottom: 10,
  },
  compareTitle: {
    color: '#f5e8db',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },

  committingText: { color: '#a89589', marginTop: 14, fontSize: 14 },

  doneContent: { paddingBottom: 24 },
  doneHero: { alignItems: 'center', marginTop: 8 },
  tagSection: { marginTop: 8, marginBottom: 8 },
  sectionLabel: {
    color: '#f5d28a',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  tagHint: {
    color: '#a89589',
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  doneCheck: { color: '#7ac28a', fontSize: 56, fontWeight: '800', marginBottom: 8 },
  doneTitle: { color: '#f5e8db', fontSize: 28, fontWeight: '800', marginBottom: 8 },
  donePosition: {
    color: '#f5d28a',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 24,
  },
  sentText: {
    color: '#7ac28a',
    fontSize: 22,
    fontWeight: '800',
    marginTop: 16,
  },
  noGroupsWrap: { alignItems: 'center', marginTop: 24, paddingHorizontal: 24, gap: 18 },
  noGroupsText: {
    color: '#a89589',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    fontStyle: 'italic',
  },
  doneBtn: {
    backgroundColor: '#f5d28a',
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 32,
  },
  doneBtnText: { color: '#1a0f0a', fontWeight: '700', fontSize: 16 },
  recWrap: { marginTop: 16 },
  recPrompt: {
    color: '#7a6f6a',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 12,
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    marginBottom: 8,
  },
  groupRowOn: { borderColor: '#f5d28a' },
  groupRowPressed: { opacity: 0.85 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderColor: '#7a6f6a',
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxOn: { backgroundColor: '#f5d28a', borderColor: '#f5d28a' },
  checkmark: { color: '#1a0f0a', fontSize: 14, fontWeight: '800' },
  groupName: { color: '#f5e8db', fontSize: 15, fontWeight: '700', flex: 1 },
  groupBadge: {
    color: '#7a6f6a',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  doneActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  skipBtn: {
    flex: 1,
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  skipBtnText: { color: '#f5e8db', fontWeight: '700', fontSize: 16 },
  sendBtn: {
    flex: 1.5,
    backgroundColor: '#f5d28a',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  sendBtnDisabled: { opacity: 0.5 },
  sendBtnText: { color: '#1a0f0a', fontWeight: '700', fontSize: 16 },
  recError: { color: '#e26d6d', fontSize: 13, marginTop: 6, textAlign: 'center' },
  btnPressedOpacity: { opacity: 0.85 },

  errorTitle: { color: '#e26d6d', fontSize: 18, fontWeight: '700', marginBottom: 8 },
  errorBody: { color: '#a89589', fontSize: 14, textAlign: 'center', marginBottom: 24 },
  errorBtn: {
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 28,
  },
  errorBtnText: { color: '#f5e8db', fontWeight: '700' },
});
