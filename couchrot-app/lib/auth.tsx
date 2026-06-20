import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { getMyProfile, isAutoUsername, type MyProfile } from './api';
import { setSentryUser } from './sentry';

type AuthContextValue = {
  session: Session | null;
  isLoading: boolean;
  profile: MyProfile | null;
  needsSetup: boolean;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue>({
  session: null,
  isLoading: true,
  profile: null,
  needsSetup: false,
  refreshProfile: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const refreshProfile = useCallback(async () => {
    setProfileLoading(true);
    try {
      const p = await getMyProfile();
      setProfile(p);
    } catch {
      setProfile(null);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (cancelled) return;
      setSession(session);
      setSentryUser(session?.user.id ?? null);
      if (session) await refreshProfile();
      if (!cancelled) setInitialLoading(false);
    })();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      setSession(newSession);
      setSentryUser(newSession?.user.id ?? null);
      if (newSession) {
        await refreshProfile();
      } else {
        setProfile(null);
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [refreshProfile]);

  // While the profile is still fetching for an active session, treat as loading
  // so the route gate doesn't flash the wrong screen.
  const isLoading = initialLoading || (!!session && profileLoading);
  const needsSetup = !!profile && isAutoUsername(profile);

  return (
    <AuthContext.Provider
      value={{ session, isLoading, profile, needsSetup, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useSession() {
  return useContext(AuthContext);
}
