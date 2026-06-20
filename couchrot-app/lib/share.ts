import { Share } from 'react-native';
import type { Group, PublicProfile, SearchResult } from './api';

const HOST = 'https://couchrot.app';

// Where "Invite a friend" sends people. Defaults to the website host;
// during Expo Go dogfooding, set EXPO_PUBLIC_INVITE_URL to the active
// `expo start --tunnel` URL so testers can deep-link straight into the
// running app.
const INVITE_URL = process.env.EXPO_PUBLIC_INVITE_URL?.trim() || HOST;

export function mediaShareUrl(source: string, source_id: string): string {
  return `${HOST}/m/${encodeURIComponent(source)}/${encodeURIComponent(source_id)}`;
}

export function profileShareUrl(username: string): string {
  return `${HOST}/users/${encodeURIComponent(username)}`;
}

export async function shareMedia(result: SearchResult): Promise<void> {
  const url = mediaShareUrl(result.source, result.source_id);
  await Share.share({
    title: result.title,
    message: `${result.title} on CouchRot\n${url}`,
  });
}

export async function shareProfile(profile: PublicProfile): Promise<void> {
  const url = profileShareUrl(profile.username);
  const name = profile.display_name?.trim() || profile.username;
  await Share.share({
    title: `${name} on CouchRot`,
    message: `Follow @${profile.username} on CouchRot\n${url}`,
  });
}

export async function shareGroupInvite(group: Group): Promise<void> {
  await Share.share({
    title: group.name,
    message: `Join "${group.name}" on CouchRot — code: ${group.join_code}`,
  });
}

export async function shareAppInvite(): Promise<void> {
  await Share.share({
    title: 'CouchRot',
    message: `Come rot with me on CouchRot — recs from real friends, not the algorithm.\n${INVITE_URL}`,
  });
}
