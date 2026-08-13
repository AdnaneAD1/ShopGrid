import { BlurView } from 'expo-blur';
import { Tabs } from 'expo-router';
import { StyleSheet, Platform, View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/src/context/AuthContext';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

import { useRealtime } from '@/src/context/RealtimeContext';

export default function TabsLayout() {
  const { profile } = useAuth();
  const { stockRefreshSignal } = useRealtime();
  const insets = useSafeAreaInsets();
  const isAdmin = profile?.role === 'admin';
  const bottomInset = insets.bottom > 0 ? insets.bottom : (Platform.OS === 'ios' ? 20 : 12);

  const [stockAlerte, setStockAlerte] = useState(0);

  useEffect(() => {
    if (!profile?.boutique_id) return;
    supabase.from('produits').select('id, stock, seuil_alerte')
      .eq('boutique_id', profile.boutique_id)
      .then(({ data }) => {
        setStockAlerte((data ?? []).filter(p => p.stock <= p.seuil_alerte).length);
      });
  }, [profile?.boutique_id, stockRefreshSignal]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#F59E0B',
        tabBarInactiveTintColor: '#94A3B8',
        tabBarBackground: () => (
          <BlurView
            tint="dark"
            intensity={85}
            style={[StyleSheet.absoluteFill, styles.glassTabBarFill]}
          />
        ),
        tabBarStyle: {
          backgroundColor: 'transparent',
          borderTopWidth: 0,
          elevation: 16,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: -4 },
          shadowOpacity: 0.3,
          shadowRadius: 10,
          height: 58 + bottomInset,
          paddingBottom: bottomInset > 10 ? bottomInset - 4 : bottomInset,
          paddingTop: 6,
        },
        tabBarItemStyle: {
          justifyContent: 'center',
          alignItems: 'center',
        },
        tabBarLabelStyle: {
          fontSize: 10,
          fontFamily: 'Inter_700Bold',
          textTransform: 'uppercase',
          letterSpacing: 0.6,
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Vente',
          tabBarIcon: ({ focused, color }) => (
            <View style={focused ? styles.activeIconContainer : styles.iconContainer}>
              <Ionicons
                name={focused ? 'receipt' : 'receipt-outline'}
                size={20}
                color={color}
              />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="stock"
        options={{
          title: 'Stock',
          tabBarIcon: ({ focused, color }) => (
            <View style={focused ? styles.activeIconContainer : styles.iconContainer}>
              <Ionicons name={focused ? 'cube' : 'cube-outline'} size={20} color={color} />
              {stockAlerte > 0 && (
                <View style={styles.alertBadge}>
                  <Text style={styles.alertBadgeText}>{stockAlerte > 9 ? '9+' : stockAlerte}</Text>
                </View>
              )}
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="bilan"
        options={{
          title: 'Bilan',
          tabBarIcon: ({ focused, color }) => (
            <View style={focused ? styles.activeIconContainer : styles.iconContainer}>
              <Ionicons
                name={focused ? 'stats-chart' : 'stats-chart-outline'}
                size={20}
                color={color}
              />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="admin"
        options={{
          href: isAdmin ? '/(tabs)/admin' : null,
          title: 'Admin',
          tabBarIcon: ({ focused, color }) => (
            <View style={focused ? styles.activeIconContainer : styles.iconContainer}>
              <Ionicons
                name={focused ? 'shield-checkmark' : 'shield-outline'}
                size={20}
                color={color}
              />
            </View>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  glassTabBarFill: {
    backgroundColor: Platform.OS === 'ios' ? 'rgba(15, 23, 42, 0.75)' : 'rgba(15, 23, 42, 0.92)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
  },
  iconContainer: {
    width: 44,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeIconContainer: {
    width: 44,
    height: 28,
    backgroundColor: 'rgba(245, 158, 11, 0.22)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertBadge: {
    position: 'absolute', top: -4, right: -4,
    minWidth: 16, height: 16, borderRadius: 8,
    backgroundColor: '#EF4444', alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 3, borderWidth: 1.5, borderColor: '#1E293B',
  },
  alertBadgeText: { fontFamily: 'Inter_700Bold', fontSize: 9, color: '#FFF' },
});
