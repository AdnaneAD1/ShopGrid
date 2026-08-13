import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useOffline } from '@/src/context/OfflineContext';
import { Colors, Radius, Spacing } from '@/lib/colors';

export function OfflineBanner() {
  const { isOffline, totalPendingCount, isSyncing, syncNow } = useOffline();

  if (!isOffline && totalPendingCount === 0) return null;

  return (
    <View style={[styles.container, isOffline ? styles.offlineBg : styles.syncPendingBg]}>
      <View style={styles.leftRow}>
        <Ionicons
          name={isOffline ? "cloud-offline-outline" : "sync-outline"}
          size={16}
          color={isOffline ? "#92400E" : "#047857"}
        />
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, isOffline ? styles.offlineText : styles.syncPendingText]}>
            {isOffline ? '📡 Mode Hors Ligne Actif' : '🔄 Synchronisation requise'}
          </Text>
          <Text style={styles.subtext}>
            {totalPendingCount > 0
              ? `${totalPendingCount} transaction${totalPendingCount > 1 ? 's' : ''} locale${totalPendingCount > 1 ? 's' : ''} en attente de réseau`
              : 'Les ventes sont enregistrées localement sans interruption'}
          </Text>
        </View>
      </View>

      {totalPendingCount > 0 && !isOffline && (
        <TouchableOpacity
          style={styles.syncBtn}
          onPress={syncNow}
          disabled={isSyncing}
        >
          {isSyncing ? (
            <ActivityIndicator size="small" color="#FFF" />
          ) : (
            <>
              <Ionicons name="refresh" size={14} color="#FFF" />
              <Text style={styles.syncBtnText}>Synchro ({totalPendingCount})</Text>
            </>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.marginPage,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.05)',
  },
  offlineBg: {
    backgroundColor: '#FEF3C7',
    borderBottomColor: '#FCD34D',
  },
  syncPendingBg: {
    backgroundColor: '#ECFDF5',
    borderBottomColor: '#A7F3D0',
  },
  leftRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontFamily: 'Inter_700Bold',
    fontSize: 12,
  },
  offlineText: {
    color: '#92400E',
  },
  syncPendingText: {
    color: '#047857',
  },
  subtext: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
    color: '#475569',
    marginTop: 1,
  },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#059669',
    borderRadius: Radius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginLeft: 8,
  },
  syncBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    color: '#FFF',
  },
});
