import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Sentry } from '@/lib/sentry';

// Wraps the root navigation tree so a render-time error in any screen
// doesn't leave the user staring at a white React-tree-blanked screen.
//
// Caveats inherent to React error boundaries (not specific to this one):
//   - Catches errors during render, lifecycle, and child constructors.
//   - Does NOT catch errors in event handlers, async code (Promise
//     rejections, setTimeout), or errors thrown in the boundary itself.
//   - Those still flow through Sentry's global handlers when Sentry is
//     initialized, just without the friendly recovery UI.
//
// Uses Sentry.ErrorBoundary so the captured error is automatically
// reported to Sentry (when initSentry has run and a DSN is set).
// Works as a plain boundary even if Sentry is disabled.

export function RootErrorBoundary({ children }: { children: React.ReactNode }) {
  return (
    <Sentry.ErrorBoundary
      fallback={(props) => (
        <Fallback error={props.error} resetError={props.resetError} />
      )}
    >
      {children}
    </Sentry.ErrorBoundary>
  );
}

function Fallback({
  error,
  resetError,
}: {
  error: unknown;
  resetError: () => void;
}) {
  const message =
    error instanceof Error && error.message
      ? error.message
      : String(error ?? 'Unknown error');

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <Text style={styles.title}>Something rotted.</Text>
        <Text style={styles.subtitle}>
          The app hit a snag. We&apos;ve been notified. Tap below to try again.
        </Text>
        <Pressable
          onPress={resetError}
          style={({ pressed }) => [styles.btn, pressed && styles.btnPressed]}
        >
          <Text style={styles.btnText}>Try again</Text>
        </Pressable>
        {__DEV__ ? (
          <Text style={styles.devDetail} numberOfLines={6}>
            {message}
          </Text>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a0f0a' },
  body: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    gap: 14,
  },
  title: {
    color: '#f5d28a',
    fontSize: 28,
    fontWeight: '800',
  },
  subtitle: {
    color: '#a89589',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 8,
  },
  btn: {
    backgroundColor: '#f5d28a',
    borderRadius: 10,
    paddingHorizontal: 32,
    paddingVertical: 14,
  },
  btnPressed: { opacity: 0.85 },
  btnText: { color: '#1a0f0a', fontSize: 16, fontWeight: '700' },
  devDetail: {
    color: '#7a6f6a',
    fontSize: 11,
    fontFamily: 'Menlo',
    textAlign: 'center',
    marginTop: 24,
    paddingHorizontal: 8,
  },
});
