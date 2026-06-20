import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  getNotificationPreferences,
  updateNotificationPreferences,
  type NotificationPreferences,
} from '@/lib/api';

const TOGGLES: {
  key: keyof Pick<
    NotificationPreferences,
    'rec_to_my_group_enabled' | 'rec_from_followed_enabled' | 'new_follower_enabled'
  >;
  label: string;
  body: string;
}[] = [
  {
    key: 'rec_to_my_group_enabled',
    label: 'Recs in your groups',
    body: "When someone in a group you're in rots something to it.",
  },
  {
    key: 'rec_from_followed_enabled',
    label: 'Recs from people you follow',
    body: 'When someone you follow rots something publicly.',
  },
  {
    key: 'new_follower_enabled',
    label: 'New followers',
    body: 'When someone follows you.',
  },
];

export default function NotificationPreferencesScreen() {
  const router = useRouter();
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    getNotificationPreferences()
      .then((p) => setPrefs(p))
      .catch((e) => Alert.alert('Could not load', String((e as Error).message ?? e)))
      .finally(() => setLoading(false));
  }, []);

  async function toggle(key: keyof NotificationPreferences) {
    if (!prefs || saving) return;
    const next = !prefs[key];
    setPrefs({ ...prefs, [key]: next });
    setSaving(key);
    try {
      await updateNotificationPreferences({ [key]: next } as Partial<NotificationPreferences>);
    } catch (e) {
      setPrefs({ ...prefs, [key]: !next });
      Alert.alert('Could not save', String((e as Error).message ?? e));
    } finally {
      setSaving(null);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.back}>‹ Back</Text>
        </Pressable>
        <Text style={styles.title}>Notifications</Text>
        <View style={styles.spacer} />
      </View>

      {loading || !prefs ? (
        <View style={styles.center}><ActivityIndicator color="#f5d28a" /></View>
      ) : (
        <View style={styles.body}>
          {TOGGLES.map((t) => (
            <View key={t.key} style={styles.row}>
              <View style={styles.rowText}>
                <Text style={styles.rowLabel}>{t.label}</Text>
                <Text style={styles.rowBody}>{t.body}</Text>
              </View>
              <Switch
                value={prefs[t.key]}
                onValueChange={() => toggle(t.key)}
                disabled={saving !== null}
                trackColor={{ true: '#f5d28a', false: '#3a2a22' }}
                thumbColor={prefs[t.key] ? '#1a0f0a' : '#7a6f6a'}
              />
            </View>
          ))}
          <Text style={styles.footnote}>
            Push and email notifications coming later. Turning a toggle off stops
            new notifications of that type — existing ones stay.
          </Text>
        </View>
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
  title: { color: '#f5d28a', fontSize: 18, fontWeight: '700' },
  spacer: { width: 60 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 24, paddingTop: 12 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 16,
    paddingVertical: 16,
    borderBottomColor: '#2a1d17', borderBottomWidth: 1,
  },
  rowText: { flex: 1 },
  rowLabel: { color: '#f5e8db', fontSize: 16, fontWeight: '600' },
  rowBody: { color: '#a89589', fontSize: 13, marginTop: 3, lineHeight: 18 },
  footnote: {
    color: '#7a6f6a', fontSize: 12, fontStyle: 'italic',
    marginTop: 24, lineHeight: 18,
  },
});
