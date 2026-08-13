import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, ScrollView, KeyboardAvoidingView, Platform,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius } from '@/lib/colors';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleReset = async () => {
    if (!email) { Alert.alert('Erreur', 'Entrez votre adresse email'); return; }
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    setLoading(false);
    if (error) { Alert.alert('Erreur', error.message); return; }
    setSent(true);
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color={Colors.ink} />
        </TouchableOpacity>

        <View style={styles.header}>
          <View style={styles.iconBox}>
            <Ionicons name="key-outline" size={32} color={Colors.marigold} />
          </View>
          <Text style={styles.title}>Récupération de compte</Text>
          <Text style={styles.subtitle}>Entrez votre email pour recevoir un lien de réinitialisation</Text>
        </View>

        {sent ? (
          <View style={styles.successBox}>
            <Ionicons name="checkmark-circle" size={40} color={Colors.marketGreen} />
            <Text style={styles.successTitle}>Email envoyé !</Text>
            <Text style={styles.successText}>Vérifiez votre boîte mail et suivez le lien reçu.</Text>
            <TouchableOpacity style={styles.btnPrimary} onPress={() => router.push('/auth/login')}>
              <Text style={styles.btnPrimaryText}>Retour à la connexion</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.card}>
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>EMAIL</Text>
              <View style={styles.inputRow}>
                <Ionicons name="mail-outline" size={20} color={Colors.muted} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="contact@boutique.com"
                  placeholderTextColor={Colors.muted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
              </View>
            </View>
            <TouchableOpacity style={styles.btnPrimary} onPress={handleReset} disabled={loading}>
              {loading ? <ActivityIndicator color={Colors.ink} /> : <Text style={styles.btnPrimaryText}>Envoyer le lien</Text>}
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  scroll: { flexGrow: 1, paddingHorizontal: Spacing.marginPage, paddingVertical: Spacing.stackLg },
  backBtn: { width: 40, height: 40, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerHigh, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.stackMd },
  header: { alignItems: 'center', marginBottom: Spacing.stackLg },
  iconBox: { width: 72, height: 72, borderRadius: Radius.lg, backgroundColor: Colors.surfaceContainerHigh, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.stackSm },
  title: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 22, color: Colors.ink, textAlign: 'center' },
  subtitle: { fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.muted, textAlign: 'center', marginTop: 8 },
  card: { backgroundColor: Colors.surfaceContainerLowest, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: Spacing.stackMd, gap: Spacing.stackMd },
  fieldGroup: { gap: 8 },
  label: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, letterSpacing: 1, color: Colors.inkSoft, textTransform: 'uppercase' },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 48 },
  inputIcon: { marginRight: 8 },
  input: { flex: 1, fontFamily: 'IBMPlexMono_400Regular', fontSize: 14, color: Colors.ink },
  btnPrimary: { backgroundColor: Colors.marigold, borderRadius: Radius.lg, height: 52, alignItems: 'center', justifyContent: 'center', shadowColor: Colors.marigold, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 8, elevation: 6 },
  btnPrimaryText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: Colors.ink },
  successBox: { alignItems: 'center', gap: Spacing.stackSm },
  successTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 20, color: Colors.ink },
  successText: { fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.muted, textAlign: 'center' },
});
