import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import type { Category, SearchResult } from '@/lib/api';
import { MediaDetailSheet } from '@/components/media-detail-sheet';

export default function MediaDeepLinkScreen() {
  const { source, id } = useLocalSearchParams<{ source: string; id: string }>();
  const router = useRouter();
  const [result, setResult] = useState<SearchResult | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!source || !id) {
      setNotFound(true);
      return;
    }
    supabase
      .from('media_items')
      .select('source, source_id, category, title, metadata')
      .eq('source', source)
      .eq('source_id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error || !data) {
          setNotFound(true);
          return;
        }
        setResult({
          source: data.source as SearchResult['source'],
          source_id: data.source_id,
          category: data.category as Category,
          title: data.title,
          metadata: data.metadata as SearchResult['metadata'],
        });
      });
  }, [source, id]);

  function onClose() {
    router.replace('/(tabs)');
  }

  if (notFound) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>Not in the catalog yet.</Text>
          <Text style={styles.emptyBody}>
            This share link points to something nobody&apos;s logged on CouchRot.
            Search for it and rot it yourself.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!result) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator color="#f5d28a" />
        </View>
      </SafeAreaView>
    );
  }

  return <MediaDetailSheet result={result} onClose={onClose} />;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a0f0a' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 8 },
  emptyTitle: { color: '#f5e8db', fontSize: 18, fontWeight: '700' },
  emptyBody: { color: '#a89589', fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
