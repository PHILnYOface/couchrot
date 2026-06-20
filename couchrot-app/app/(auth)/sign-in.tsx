import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';

type Mode = 'sign_in' | 'sign_up';

export default function SignInScreen() {
  const [mode, setMode] = useState<Mode>('sign_in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit() {
    if (!email.trim() || !password) {
      Alert.alert('Hold up', 'Email and password are required.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'sign_up') {
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        // If email confirmation is enabled in the Supabase dashboard, the
        // user can't sign in yet. We show a friendly message either way.
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          Alert.alert(
            'Check your email',
            "We sent you a confirmation link. Click it, then come back and sign in.",
          );
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      }
    } catch (err) {
      Alert.alert('Something rotted', String((err as Error).message ?? err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <View style={styles.inner}>
          <Text style={styles.brand}>CouchRot</Text>
          <Text style={styles.tagline}>
            The group chat&apos;s rot list.
          </Text>

          <View style={styles.form}>
            <TextInput
              style={styles.input}
              placeholder="email"
              placeholderTextColor="#7a6f6a"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              editable={!busy}
            />
            <TextInput
              style={styles.input}
              placeholder="password"
              placeholderTextColor="#7a6f6a"
              autoCapitalize="none"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              editable={!busy}
            />

            <Pressable
              style={({ pressed }) => [
                styles.button,
                pressed && styles.buttonPressed,
              ]}
              onPress={onSubmit}
              disabled={busy}
            >
              {busy ? (
                <ActivityIndicator color="#1a0f0a" />
              ) : (
                <Text style={styles.buttonText}>
                  {mode === 'sign_in' ? 'Sign in' : 'Create account'}
                </Text>
              )}
            </Pressable>

            <Pressable
              onPress={() =>
                setMode((m) => (m === 'sign_in' ? 'sign_up' : 'sign_in'))
              }
              style={styles.switch}
              disabled={busy}
            >
              <Text style={styles.switchText}>
                {mode === 'sign_in'
                  ? "New here? Create an account"
                  : 'Have an account? Sign in'}
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a0f0a' },
  flex: { flex: 1 },
  inner: {
    flex: 1,
    paddingHorizontal: 28,
    justifyContent: 'center',
  },
  brand: {
    fontSize: 48,
    fontWeight: '800',
    color: '#f5d28a',
    letterSpacing: -1,
  },
  tagline: {
    fontSize: 16,
    color: '#a89589',
    marginTop: 4,
    marginBottom: 40,
    fontStyle: 'italic',
  },
  form: { gap: 12 },
  input: {
    backgroundColor: '#2a1d17',
    borderColor: '#3a2a22',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
    color: '#f5e8db',
  },
  button: {
    backgroundColor: '#f5d28a',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  buttonPressed: { opacity: 0.85 },
  buttonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1a0f0a',
  },
  switch: { alignItems: 'center', paddingVertical: 14 },
  switchText: { color: '#a89589', fontSize: 14 },
});
