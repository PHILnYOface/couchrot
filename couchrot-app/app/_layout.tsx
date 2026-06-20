import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack, useNavigationContainerRef, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';

import { AuthProvider, useSession } from '@/lib/auth';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { Sentry, initSentry, sentryNavigationIntegration } from '@/lib/sentry';
import { RootErrorBoundary } from '@/components/root-error-boundary';

initSentry();

function RootLayoutNav() {
  const { session, isLoading, needsSetup } = useSession();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    const seg0 = segments[0];
    const inAuthGroup = seg0 === '(auth)';
    const onSetup = seg0 === 'setup-profile';

    if (!session) {
      if (!inAuthGroup) router.replace('/(auth)/sign-in');
      return;
    }
    if (needsSetup) {
      if (!onSetup) router.replace('/setup-profile');
      return;
    }
    if (inAuthGroup || onSetup) router.replace('/(tabs)');
  }, [session, isLoading, needsSetup, segments, router]);

  if (isLoading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1a0f0a' }}>
        <ActivityIndicator color="#f5d28a" />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="setup-profile" />
      <Stack.Screen name="edit-profile" options={{ presentation: 'modal' }} />
      <Stack.Screen name="(tabs)" />
    </Stack>
  );
}

function RootLayout() {
  const colorScheme = useColorScheme();
  const navigationRef = useNavigationContainerRef();

  useEffect(() => {
    if (navigationRef?.current) {
      sentryNavigationIntegration.registerNavigationContainer(navigationRef);
    }
  }, [navigationRef]);

  return (
    <RootErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <AuthProvider>
          <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
            <RootLayoutNav />
            <StatusBar style="auto" />
          </ThemeProvider>
        </AuthProvider>
      </GestureHandlerRootView>
    </RootErrorBoundary>
  );
}

export default Sentry.wrap(RootLayout);
