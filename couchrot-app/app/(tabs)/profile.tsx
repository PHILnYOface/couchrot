import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { deleteMyAccount, getFollowState } from '@/lib/api';
import { useSession } from '@/lib/auth';
import { shareAppInvite } from '@/lib/share';
import { supabase } from '@/lib/supabase';

export default function ProfileScreen() {
  const { session, profile } = useSession();
  const router = useRouter();
  const [counts, setCounts] = useState<{ followers: number; following: number } | null>(null);
  const [deleting, setDeleting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!profile) return;
      let cancelled = false;
      getFollowState(profile.id)
        .then((s) => {
          if (!cancelled) {
            setCounts({ followers: s.followerCount, following: s.followingCount });
          }
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }, [profile]),
  );

  const email = session?.user.email ?? '(unknown)';
  const displayName = profile?.display_name?.trim() || profile?.username || '—';
  const initials = (profile?.display_name?.trim() || profile?.username || '?')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase();

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) {
      Alert.alert('Could not sign out', error.message);
    }
  }

  function confirmDeleteAccount() {
    Alert.alert(
      'Delete your account?',
      'This permanently removes your profile, rot list, recommendations, follows, and notifications. Groups you created stay alive for their other members. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete forever',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteMyAccount();
              await supabase.auth.signOut();
              // The auth-state listener in lib/auth.tsx will redirect.
            } catch (e) {
              Alert.alert(
                'Could not delete account',
                String((e as Error).message ?? e),
              );
              setDeleting(false);
            }
          },
        },
      ],
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.inner}>
        <Text style={styles.title}>You</Text>

        <View style={styles.profileRow}>
          {profile?.avatar_url ? (
            <Image source={{ uri: profile.avatar_url }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.initials}>{initials}</Text>
            </View>
          )}
          <View style={styles.identity}>
            <Text style={styles.displayName} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={styles.username} numberOfLines={1}>
              @{profile?.username ?? ''}
            </Text>
          </View>
        </View>

        {profile?.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

        {profile ? (
          <View style={styles.statsRow}>
            <Pressable
              style={({ pressed }) => [styles.stat, pressed && styles.pressed]}
              onPress={() => router.push(`/users/${profile.username}/followers`)}
            >
              <Text style={styles.statNum}>{counts?.followers ?? '—'}</Text>
              <Text style={styles.statLabel}>Followers</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.stat, pressed && styles.pressed]}
              onPress={() => router.push(`/users/${profile.username}/following`)}
            >
              <Text style={styles.statNum}>{counts?.following ?? '—'}</Text>
              <Text style={styles.statLabel}>Following</Text>
            </Pressable>
          </View>
        ) : null}

        <Pressable
          style={({ pressed }) => [styles.edit, pressed && styles.pressed]}
          onPress={() => router.push('/edit-profile')}
        >
          <Text style={styles.editText}>Edit profile</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.invite, pressed && styles.pressed]}
          onPress={shareAppInvite}
        >
          <Text style={styles.inviteText}>Invite a friend</Text>
        </Pressable>

        {profile ? (
          <Pressable
            style={({ pressed }) => [styles.viewPublic, pressed && styles.pressed]}
            onPress={() => router.push(`/users/${profile.username}`)}
          >
            <Text style={styles.viewPublicText}>View public profile</Text>
          </Pressable>
        ) : null}

        <View style={styles.divider} />

        <Pressable
          style={({ pressed }) => [styles.settingsRow, pressed && styles.pressed]}
          onPress={() => router.push('/notification-preferences')}
        >
          <Text style={styles.settingsRowLabel}>Notification preferences</Text>
          <Text style={styles.chevron}>›</Text>
        </Pressable>

        <Text style={styles.label}>Signed in as</Text>
        <Text style={styles.email}>{email}</Text>

        <Pressable
          style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}
          onPress={signOut}
        >
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.deleteAccount,
            pressed && styles.pressed,
            deleting && styles.deletingDisabled,
          ]}
          onPress={confirmDeleteAccount}
          disabled={deleting}
        >
          <Text style={styles.deleteAccountText}>
            {deleting ? 'Deleting…' : 'Delete account'}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a0f0a' },
  inner: { flex: 1, paddingHorizontal: 24, paddingTop: 16 },
  title: { fontSize: 32, fontWeight: '800', color: '#f5d28a', marginBottom: 24 },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#2a1d17' },
  avatarFallback: {
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#3a2a22',
  },
  initials: { fontSize: 26, fontWeight: '800', color: '#a89589' },
  identity: { flex: 1 },
  displayName: { color: '#f5e8db', fontSize: 22, fontWeight: '700' },
  username: { color: '#a89589', fontSize: 15, marginTop: 2 },
  bio: { color: '#d8c8bc', fontSize: 14, lineHeight: 20, marginTop: 16 },
  statsRow: { flexDirection: 'row', gap: 24, marginTop: 18 },
  stat: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  statNum: { color: '#f5e8db', fontSize: 17, fontWeight: '800' },
  statLabel: { color: '#a89589', fontSize: 13 },
  edit: {
    marginTop: 18, backgroundColor: '#2a1d17',
    borderColor: '#3a2a22', borderWidth: 1, borderRadius: 10,
    paddingVertical: 12, alignItems: 'center',
  },
  editText: { color: '#f5d28a', fontSize: 15, fontWeight: '600' },
  invite: {
    marginTop: 10, backgroundColor: '#f5d28a',
    borderRadius: 10, paddingVertical: 12, alignItems: 'center',
  },
  inviteText: { color: '#1a0f0a', fontSize: 15, fontWeight: '700' },
  viewPublic: {
    marginTop: 10, paddingVertical: 10, alignItems: 'center',
  },
  viewPublicText: { color: '#a89589', fontSize: 13 },
  divider: { height: 1, backgroundColor: '#2a1d17', marginVertical: 24 },
  settingsRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 14, marginBottom: 12,
  },
  settingsRowLabel: { color: '#f5e8db', fontSize: 16 },
  chevron: { color: '#7a6f6a', fontSize: 20 },
  label: { color: '#7a6f6a', fontSize: 12, textTransform: 'uppercase', letterSpacing: 1 },
  email: { color: '#f5e8db', fontSize: 16, marginTop: 6, marginBottom: 24 },
  signOut: {
    backgroundColor: '#2a1d17', borderColor: '#3a2a22', borderWidth: 1,
    borderRadius: 10, paddingVertical: 14, alignItems: 'center',
  },
  signOutText: { color: '#e26d6d', fontSize: 16, fontWeight: '600' },
  deleteAccount: { marginTop: 14, paddingVertical: 10, alignItems: 'center' },
  deleteAccountText: { color: '#7a6f6a', fontSize: 13, fontWeight: '500' },
  deletingDisabled: { opacity: 0.5 },
  pressed: { opacity: 0.7 },
});
