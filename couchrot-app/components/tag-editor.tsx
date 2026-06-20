import { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { normalizeTags, TAG_MAX_COUNT, TAG_MAX_LENGTH } from '@/lib/api';

const DEFAULT_SUGGESTIONS = [
  'rainy day',
  'friday night',
  'hungover sunday',
  'date night',
  'girls night',
  'watch alone',
  'background watch',
  'needs full attention',
  'comfort rot',
  'rewatchable',
  'rough watch',
  'family safe',
];

type Props = {
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
};

export function TagEditor({ value, onChange, suggestions = DEFAULT_SUGGESTIONS }: Props) {
  const [draft, setDraft] = useState('');

  const tagSet = useMemo(() => new Set(value), [value]);
  const atCap = value.length >= TAG_MAX_COUNT;

  function addTag(raw: string) {
    if (atCap) return;
    const next = normalizeTags([...value, raw]);
    onChange(next);
  }

  function removeTag(t: string) {
    onChange(value.filter((x) => x !== t));
  }

  function toggleSuggestion(s: string) {
    if (tagSet.has(s)) removeTag(s);
    else addTag(s);
  }

  function commitDraft() {
    const trimmed = draft.trim();
    if (!trimmed) return;
    addTag(trimmed);
    setDraft('');
  }

  const unusedSuggestions = suggestions.filter((s) => !tagSet.has(s));

  return (
    <View style={styles.root}>
      {value.length > 0 ? (
        <View style={styles.activeRow}>
          {value.map((t) => (
            <Pressable
              key={t}
              onPress={() => removeTag(t)}
              style={styles.activeChip}
              accessibilityLabel={`Remove ${t}`}
            >
              <Text style={styles.activeChipText}>{t}</Text>
              <Text style={styles.activeChipX}>×</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.inputRow}>
        <TextInput
          style={[styles.input, atCap && styles.inputDisabled]}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={commitDraft}
          placeholder={atCap ? `Max ${TAG_MAX_COUNT} tags` : 'Add your own tag…'}
          placeholderTextColor="#7a6f6a"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={TAG_MAX_LENGTH}
          returnKeyType="done"
          editable={!atCap}
        />
        <Pressable
          onPress={commitDraft}
          disabled={atCap || draft.trim().length === 0}
          style={({ pressed }) => [
            styles.addBtn,
            (atCap || draft.trim().length === 0) && styles.addBtnDisabled,
            pressed && styles.addBtnPressed,
          ]}
        >
          <Text style={styles.addBtnText}>Add</Text>
        </Pressable>
      </View>

      {unusedSuggestions.length > 0 ? (
        <View style={styles.suggestRow}>
          {unusedSuggestions.map((s) => (
            <Pressable
              key={s}
              onPress={() => toggleSuggestion(s)}
              disabled={atCap}
              style={[styles.suggestChip, atCap && styles.suggestChipDisabled]}
            >
              <Text style={styles.suggestChipText}>+ {s}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Text style={styles.count}>
        {value.length} / {TAG_MAX_COUNT}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  activeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: '#f5d28a',
  },
  activeChipText: {
    color: '#1a0f0a',
    fontSize: 13,
    fontWeight: '700',
  },
  activeChipX: {
    color: '#1a0f0a',
    fontSize: 18,
    fontWeight: '700',
    marginLeft: 2,
    marginTop: -2,
  },
  inputRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: '#f5e8db',
  },
  inputDisabled: { opacity: 0.5 },
  addBtn: {
    backgroundColor: '#f5d28a',
    borderRadius: 10,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addBtnDisabled: { opacity: 0.4 },
  addBtnPressed: { opacity: 0.85 },
  addBtnText: { color: '#1a0f0a', fontWeight: '700', fontSize: 14 },
  suggestRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  suggestChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: '#2a1d17',
    borderWidth: 1,
    borderColor: '#3a2a22',
  },
  suggestChipDisabled: { opacity: 0.4 },
  suggestChipText: {
    color: '#a89589',
    fontSize: 12,
    fontWeight: '600',
  },
  count: {
    color: '#7a6f6a',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    textAlign: 'right',
  },
});
