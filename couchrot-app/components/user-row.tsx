import { useRouter } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

export type UserRowProfile = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
  bio?: string | null;
};

function initialsFor(p: UserRowProfile): string {
  return (p.display_name?.trim() || p.username || '?')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase() || '?';
}

export function UserRow({
  profile,
  trailing,
  showBio = false,
  onPress,
}: {
  profile: UserRowProfile;
  trailing?: React.ReactNode;
  showBio?: boolean;
  onPress?: () => void;
}) {
  const router = useRouter();
  const handlePress = onPress ?? (() => router.push(`/users/${profile.username}`));
  const initials = initialsFor(profile);
  const name = profile.display_name?.trim() || profile.username;

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {profile.avatar_url ? (
        <Image source={{ uri: profile.avatar_url }} style={styles.avatar} />
      ) : (
        <View style={[styles.avatar, styles.fallback]}>
          <Text style={styles.initials}>{initials}</Text>
        </View>
      )}
      <View style={styles.identity}>
        <Text style={styles.name} numberOfLines={1}>{name}</Text>
        <Text style={styles.handle} numberOfLines={1}>@{profile.username}</Text>
        {showBio && profile.bio ? (
          <Text style={styles.bio} numberOfLines={2}>{profile.bio}</Text>
        ) : null}
      </View>
      {trailing}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  pressed: { opacity: 0.6 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#2a1d17' },
  fallback: {
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#3a2a22',
  },
  initials: { color: '#a89589', fontSize: 16, fontWeight: '800' },
  identity: { flex: 1, minWidth: 0 },
  name: { color: '#f5e8db', fontSize: 16, fontWeight: '700' },
  handle: { color: '#a89589', fontSize: 13, marginTop: 1 },
  bio: { color: '#7a6f6a', fontSize: 12, marginTop: 4 },
});
