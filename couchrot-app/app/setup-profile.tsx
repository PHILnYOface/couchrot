import { useRouter } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileForm } from '@/components/profile-form';
import { useSession } from '@/lib/auth';

export default function SetupProfileScreen() {
  const { profile, refreshProfile } = useSession();
  const router = useRouter();

  if (!profile) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loading}>
          <ActivityIndicator color="#f5d28a" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Set up your profile</Text>
        <Text style={styles.subtitle}>
          Pick a handle so your friends can find you. Add a photo and bio if you like.
        </Text>
      </View>
      <ProfileForm
        mode="setup"
        initial={profile}
        onSaved={async () => {
          await refreshProfile();
          router.replace('/(tabs)');
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a0f0a' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 4 },
  title: { fontSize: 28, fontWeight: '800', color: '#f5d28a' },
  subtitle: { color: '#a89589', fontSize: 14, marginTop: 6 },
});
