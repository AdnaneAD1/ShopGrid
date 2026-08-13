import React from 'react';
import { View, ActivityIndicator } from 'react-native';
import AdminBoutiquesScreen from '@/src/app/admin/boutiques';
import { useAuth } from '@/src/context/AuthContext';
import { Colors } from '@/lib/colors';

export default function AdminTabScreen() {
  const { loading } = useAuth();

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.paper }}>
        <ActivityIndicator size="large" color={Colors.marigold} />
      </View>
    );
  }

  return <AdminBoutiquesScreen />;
}
