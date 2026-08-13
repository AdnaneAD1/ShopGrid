import React, { useEffect } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, Platform } from 'react-native';
import { Stack, router, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  Inter_400Regular,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';

import { AuthProvider, useAuth } from '@/src/context/AuthContext';
import { Colors } from '@/lib/colors';
import { RealtimeProvider } from '@/src/context/RealtimeContext';
import { OfflineProvider } from '@/src/context/OfflineContext';
import { OfflineBanner } from '@/src/components/OfflineBanner';
import { NotificationProvider } from '@/src/context/NotificationContext';

function RootNavigator() {
  const { session, profile, boutique, loading } = useAuth();
  const segments = useSegments();

  useEffect(() => {
    if (loading) return;

    const inAuthGroup = segments[0] === 'auth';

    if (!session) {
      // Non connecté → redirection vers login
      if (!inAuthGroup) router.replace('/auth/login');
    } else if (session && profile && !profile.nom) {
      // Connecté mais sans nom → premier login, onboarding obligatoire
      if (segments.join('/') !== 'auth/onboarding') {
        router.replace('/auth/onboarding');
      }
    } else if (boutique?.statut === 'suspendue' && profile?.role !== 'admin') {
      // Boutique suspendue pour les non-admins → écran dédié
      if (segments[0] !== 'boutique-suspendue') {
        router.replace('/boutique-suspendue');
      }
    } else if (session && profile && !inAuthGroup) {
      // Si la boutique n'est plus suspendue ou si l'utilisateur est admin
      if (segments[0] === 'boutique-suspendue' && (boutique?.statut !== 'suspendue' || profile?.role === 'admin')) {
        router.replace('/');
      }
    } else if (session && inAuthGroup) {
      // Connecté mais sur auth → retour vers tabs
      router.replace('/');
    }
  }, [session, profile, boutique, loading, segments]);

  if (loading) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={Colors.marigold} />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="auth" />
      <Stack.Screen name="produit/[id]" options={{ presentation: 'card' }} />
      <Stack.Screen name="produit/nouveau" options={{ presentation: 'card' }} />
      <Stack.Screen name="stock/entree" options={{ presentation: 'card' }} />
      <Stack.Screen name="stock/ajustement" options={{ presentation: 'card' }} />
      <Stack.Screen name="historique" options={{ presentation: 'card' }} />
      <Stack.Screen name="ticket/[id]" options={{ presentation: 'card' }} />
      <Stack.Screen name="admin/creer-boutique" options={{ presentation: 'card' }} />
      <Stack.Screen name="admin/boutiques" options={{ presentation: 'card' }} />
      <Stack.Screen name="boutique-suspendue" options={{ presentation: 'modal' }} />
      <Stack.Screen name="profil" options={{ presentation: 'modal' }} />
    </Stack>
  );
}

// Sécurisation globale du Splash Screen au niveau du module
if (Platform.OS !== 'web') {
  SplashScreen.preventAutoHideAsync().catch(() => {
    /* ignore if already registered */
  });
}

import { ErrorBoundary } from '@/src/components/ErrorBoundary';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      if (Platform.OS !== 'web') {
        SplashScreen.hideAsync().catch(() => {
          /* ignore if already hidden */
        });
      }
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <ErrorBoundary>
      <AuthProvider>
        <RealtimeProvider>
          <OfflineProvider>
            <NotificationProvider>
              <View style={{ flex: 1 }}>
                <OfflineBanner />
                <RootNavigator />
              </View>
            </NotificationProvider>
          </OfflineProvider>
        </RealtimeProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.paper,
  },
});
