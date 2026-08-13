import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius } from '@/lib/colors';
import { useAuth } from '@/src/context/AuthContext';
import { APP_NAME } from '@/lib/config';

export default function BoutiqueSuspenduScreen() {
  const { boutique, signOut, refreshBoutiques } = useAuth();
  const [refreshing, setRefreshing] = React.useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshBoutiques();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <View style={styles.iconBox}>
          <Ionicons name="lock-closed" size={40} color={Colors.alert} />
        </View>
        <Text style={styles.titre}>Boutique suspendue</Text>
        <Text style={styles.message}>
          L'accès à <Text style={styles.nomBoutique}>{boutique?.nom ?? 'votre boutique'}</Text> a été suspendu temporairement par l'administration.
          {'\n\n'}
          Veuillez contacter le support {APP_NAME} pour réactiver votre accès.
        </Text>
        
        <View style={{ gap: 10, width: '100%', alignItems: 'center', marginTop: 10 }}>
          <TouchableOpacity style={styles.btnRefresh} onPress={handleRefresh} disabled={refreshing}>
            <Ionicons name="refresh-outline" size={20} color={Colors.ink} />
            <Text style={styles.btnRefreshText}>{refreshing ? 'Vérification...' : 'Vérifier à nouveau'}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.btnDeconnexion} onPress={signOut}>
            <Ionicons name="log-out-outline" size={20} color={Colors.alert} />
            <Text style={styles.btnDeconnexionText}>Se déconnecter</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper, justifyContent: 'center' },
  content: { paddingHorizontal: Spacing.marginPage, alignItems: 'center', gap: 20 },
  iconBox: { width: 88, height: 88, borderRadius: Radius.xl, backgroundColor: Colors.errorContainer, alignItems: 'center', justifyContent: 'center' },
  titre: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 26, color: Colors.ink, textAlign: 'center' },
  message: { fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.muted, textAlign: 'center', lineHeight: 24 },
  nomBoutique: { fontFamily: 'SpaceGrotesk_700Bold', color: Colors.ink },
  btnRefresh: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.marigold, borderRadius: Radius.lg, paddingHorizontal: 24, paddingVertical: 14, width: '100%', justifyContent: 'center' },
  btnRefreshText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15, color: Colors.ink },
  btnDeconnexion: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.surfaceContainerHigh, borderRadius: Radius.lg, paddingHorizontal: 24, paddingVertical: 14, borderWidth: 1, borderColor: Colors.line, width: '100%', justifyContent: 'center' },
  btnDeconnexionText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.alert },
});
