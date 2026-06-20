import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { createGroup } from '@/lib/api';

export default function CreateGroupScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onCreate() {
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const group = await createGroup({
        name,
        description: description || null,
        is_public: isPublic,
      });
      router.dismiss();
      router.push({ pathname: '/groups/[id]', params: { id: group.id } });
    } catch (e) {
      setError(String((e as Error).message ?? e));
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={12} disabled={busy}>
          <Text style={[styles.cancel, busy && styles.disabled]}>Cancel</Text>
        </Pressable>
        <Text style={styles.kicker}>NEW GROUP</Text>
        <View style={{ width: 60 }} />
      </View>

      <View style={styles.body}>
        <Text style={styles.label}>Name</Text>
        <TextInput
          style={styles.input}
          placeholder="The group chat that started it all"
          placeholderTextColor="#7a6f6a"
          value={name}
          onChangeText={setName}
          maxLength={80}
        />

        <Text style={styles.label}>Description</Text>
        <TextInput
          style={[styles.input, styles.textarea]}
          placeholder="What's this group about?"
          placeholderTextColor="#7a6f6a"
          value={description}
          onChangeText={setDescription}
          multiline
          numberOfLines={4}
        />

        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleLabel}>Public group</Text>
            <Text style={styles.toggleSub}>
              {isPublic
                ? 'Anyone can find and join.'
                : 'Invite only — share the join code.'}
            </Text>
          </View>
          <Switch
            value={isPublic}
            onValueChange={setIsPublic}
            trackColor={{ false: '#3a2a22', true: '#f5d28a' }}
            thumbColor="#f5e8db"
          />
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          style={({ pressed }) => [
            styles.createBtn,
            pressed && styles.btnPressed,
            (busy || !name.trim()) && styles.btnDisabled,
          ]}
          onPress={onCreate}
          disabled={busy || !name.trim()}
        >
          {busy ? (
            <ActivityIndicator color="#1a0f0a" />
          ) : (
            <Text style={styles.createBtnText}>Create group</Text>
          )}
        </Pressable>
      </View>
    </SafeAreaView>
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
  cancel: { color: '#a89589', fontSize: 16 },
  disabled: { opacity: 0.4 },
  kicker: {
    color: '#7a6f6a',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  body: { flex: 1, paddingHorizontal: 24, paddingTop: 16 },
  label: {
    color: '#7a6f6a',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginTop: 8,
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: '#f5e8db',
  },
  textarea: { minHeight: 100, textAlignVertical: 'top' },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 24,
    paddingVertical: 8,
    gap: 14,
  },
  toggleLabel: { color: '#f5e8db', fontSize: 16, fontWeight: '700' },
  toggleSub: { color: '#a89589', fontSize: 13, marginTop: 2 },
  error: { color: '#e26d6d', fontSize: 13, marginTop: 12 },
  createBtn: {
    marginTop: 32,
    backgroundColor: '#f5d28a',
    borderRadius: 10,
    paddingVertical: 16,
    alignItems: 'center',
  },
  btnPressed: { opacity: 0.85 },
  btnDisabled: { opacity: 0.5 },
  createBtnText: { color: '#1a0f0a', fontSize: 16, fontWeight: '700' },
});
