import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  type MyProfile,
  isUsernameAvailable,
  updateMyProfile,
  uploadAvatar,
  validateUsername,
} from '@/lib/api';

type Status = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

export type ProfileFormProps = {
  mode: 'setup' | 'edit';
  initial: {
    id: string;
    username: string;
    display_name: string | null;
    bio: string | null;
    avatar_url: string | null;
  };
  onSaved: (profile: MyProfile) => void;
};

const MAX_BIO = 160;

export function ProfileForm({ mode, initial, onSaved }: ProfileFormProps) {
  const startingUsername = mode === 'setup' ? '' : initial.username;
  const [username, setUsername] = useState(startingUsername);
  const [displayName, setDisplayName] = useState(initial.display_name ?? '');
  const [bio, setBio] = useState(initial.bio ?? '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initial.avatar_url);
  const [status, setStatus] = useState<Status>('idle');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const trimmed = username.trim().toLowerCase();
    if (!trimmed) {
      setStatus('idle');
      setStatusMsg(null);
      return;
    }
    const err = validateUsername(trimmed);
    if (err) {
      setStatus('invalid');
      setStatusMsg(err);
      return;
    }
    if (mode === 'edit' && trimmed === initial.username) {
      setStatus('available');
      setStatusMsg(null);
      return;
    }
    setStatus('checking');
    setStatusMsg(null);
    const id = setTimeout(async () => {
      try {
        const ok = await isUsernameAvailable(trimmed);
        setStatus(ok ? 'available' : 'taken');
        setStatusMsg(ok ? null : 'That username is taken.');
      } catch {
        setStatus('idle');
      }
    }, 400);
    return () => clearTimeout(id);
  }, [username, initial.username, mode]);

  async function pickAvatar() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        'No photo access',
        'Enable photo library access in Settings to add an avatar.',
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const url = await uploadAvatar(asset.uri, asset.mimeType);
      setAvatarUrl(url);
    } catch (e) {
      Alert.alert('Upload failed', String((e as Error).message ?? e));
    } finally {
      setUploading(false);
    }
  }

  function removeAvatar() {
    setAvatarUrl(null);
  }

  async function onSubmit() {
    const trimmed = username.trim().toLowerCase();
    const err = validateUsername(trimmed);
    if (err) {
      setStatus('invalid');
      setStatusMsg(err);
      return;
    }
    if (status === 'taken') return;
    setBusy(true);
    try {
      const profile = await updateMyProfile({
        username: trimmed,
        display_name: displayName,
        bio,
        avatar_url: avatarUrl,
      });
      onSaved(profile);
    } catch (e) {
      Alert.alert('Could not save', String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  const canSubmit = !busy && status === 'available' && !uploading;
  const initials = (displayName.trim() || username || initial.username || '?')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase();

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.flex}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scroll}
      >
        <Pressable onPress={pickAvatar} style={styles.avatarWrap}>
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarInitials}>{initials || '?'}</Text>
            </View>
          )}
          {uploading ? (
            <View style={styles.avatarOverlay}>
              <ActivityIndicator color="#f5d28a" />
            </View>
          ) : null}
          <Text style={styles.avatarHint}>
            {avatarUrl ? 'Change photo' : 'Add photo'}
          </Text>
        </Pressable>
        {avatarUrl ? (
          <Pressable onPress={removeAvatar} style={styles.removeAvatar}>
            <Text style={styles.removeAvatarText}>Remove photo</Text>
          </Pressable>
        ) : null}

        <Field label="Username">
          <View style={styles.usernameRow}>
            <Text style={styles.at}>@</Text>
            <TextInput
              style={styles.usernameInput}
              value={username}
              onChangeText={(v) =>
                setUsername(v.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30))
              }
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="rotgremlin"
              placeholderTextColor="#7a6f6a"
              maxLength={30}
              editable={!busy}
            />
            <View style={styles.statusDot}>
              {status === 'checking' ? <ActivityIndicator size="small" /> : null}
              {status === 'available' ? (
                <Text style={styles.checkmark}>✓</Text>
              ) : null}
              {(status === 'taken' || status === 'invalid') ? (
                <Text style={styles.x}>✕</Text>
              ) : null}
            </View>
          </View>
          {statusMsg ? <Text style={styles.error}>{statusMsg}</Text> : null}
          <Text style={styles.hint}>
            3-30 chars. Lowercase letters, numbers, and underscores.
          </Text>
        </Field>

        <Field label="Display name (optional)">
          <TextInput
            style={styles.input}
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="Your name"
            placeholderTextColor="#7a6f6a"
            maxLength={50}
            editable={!busy}
          />
        </Field>

        <Field label="Bio (optional)">
          <TextInput
            style={[styles.input, styles.bioInput]}
            value={bio}
            onChangeText={(v) => setBio(v.slice(0, MAX_BIO))}
            placeholder="The kind of rot you serve."
            placeholderTextColor="#7a6f6a"
            multiline
            editable={!busy}
          />
          <Text style={styles.charCount}>{bio.length}/{MAX_BIO}</Text>
        </Field>

        <Pressable
          style={({ pressed }) => [
            styles.submit,
            !canSubmit && styles.submitDisabled,
            pressed && canSubmit && styles.submitPressed,
          ]}
          disabled={!canSubmit}
          onPress={onSubmit}
        >
          {busy ? (
            <ActivityIndicator color="#1a0f0a" />
          ) : (
            <Text style={styles.submitText}>
              {mode === 'setup' ? 'Continue' : 'Save'}
            </Text>
          )}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { padding: 24, paddingBottom: 60 },
  avatarWrap: { alignItems: 'center', marginTop: 8, marginBottom: 8 },
  avatar: { width: 112, height: 112, borderRadius: 56, backgroundColor: '#2a1d17' },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#3a2a22' },
  avatarInitials: { fontSize: 36, fontWeight: '800', color: '#a89589' },
  avatarOverlay: {
    position: 'absolute', width: 112, height: 112, borderRadius: 56,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(26,15,10,0.7)',
  },
  avatarHint: { color: '#a89589', fontSize: 13, marginTop: 8 },
  removeAvatar: { alignItems: 'center', paddingVertical: 4, marginBottom: 12 },
  removeAvatarText: { color: '#7a6f6a', fontSize: 12 },
  field: { marginTop: 16 },
  label: { color: '#7a6f6a', fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 },
  input: {
    backgroundColor: '#2a1d17', borderColor: '#3a2a22', borderWidth: 1,
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 14,
    fontSize: 16, color: '#f5e8db',
  },
  usernameRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#2a1d17', borderColor: '#3a2a22', borderWidth: 1,
    borderRadius: 10, paddingHorizontal: 14,
  },
  at: { color: '#7a6f6a', fontSize: 16, marginRight: 4 },
  usernameInput: { flex: 1, paddingVertical: 14, fontSize: 16, color: '#f5e8db' },
  statusDot: { width: 22, alignItems: 'center' },
  checkmark: { color: '#7eb86d', fontSize: 18, fontWeight: '700' },
  x: { color: '#e26d6d', fontSize: 18, fontWeight: '700' },
  hint: { color: '#7a6f6a', fontSize: 12, marginTop: 6 },
  error: { color: '#e26d6d', fontSize: 13, marginTop: 6 },
  bioInput: { minHeight: 80, textAlignVertical: 'top' },
  charCount: { color: '#7a6f6a', fontSize: 11, marginTop: 4, textAlign: 'right' },
  submit: {
    marginTop: 28, backgroundColor: '#f5d28a', borderRadius: 10,
    paddingVertical: 14, alignItems: 'center',
  },
  submitPressed: { opacity: 0.85 },
  submitDisabled: { opacity: 0.45 },
  submitText: { fontSize: 16, fontWeight: '700', color: '#1a0f0a' },
});
