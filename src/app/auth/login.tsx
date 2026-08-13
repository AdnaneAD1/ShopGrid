import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, ActivityIndicator, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius } from '@/lib/colors';
import { APP_NAME } from '@/lib/config';
import AppLogo from '@/src/components/AppLogo';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'email' | 'password'>('email');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // Étape 1 : Vérification de l'email
  const handleCheckEmail = async () => {
    if (!email.trim() || !email.includes('@')) {
      Alert.alert('Email valide requis', 'Entrez une adresse email valide.');
      return;
    }

    setLoading(true);
    try {
      const emailClean = email.trim().toLowerCase();
      const { data, error } = await supabase.rpc('verifier_email_connexion', { p_email: emailClean });
      if (error) throw error;

      if (data?.statut === 'premiere_connexion') {
        // Redirection directe vers onboarding avec les params de l'invitation
        router.push({
          pathname: '/auth/onboarding',
          params: {
            email: emailClean,
            role: data.role,
            maxBoutiques: String(data.max_boutiques ?? 1),
            boutiqueId: data.boutique_id ?? '',
          },
        });
      } else if (data?.statut === 'login_normal') {
        setStep('password');
      } else {
        Alert.alert(
          'Accès non trouvé',
          data?.message ?? 'Aucune invitation trouvée pour cet email. Contactez votre administrateur.'
        );
      }
    } catch (err: any) {
      Alert.alert('Erreur', err.message ?? 'Impossible de vérifier l\'email');
    } finally {
      setLoading(false);
    }
  };

  // Étape 2 : Connexion normale par mot de passe
  const handleLogin = async () => {
    if (!password) {
      Alert.alert('Mot de passe requis', 'Entrez votre mot de passe.');
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    setLoading(false);

    if (error) {
      Alert.alert('Erreur de connexion', error.message === 'Invalid login credentials' ? 'Mot de passe incorrect ou compte inexistant.' : error.message);
    } else {
      router.replace('/');
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Header */}
        <View style={styles.header}>
          <AppLogo variant="withText" width={540} height={230} style={{ marginBottom: 18 }} />
          <Text style={styles.subtitle}>Gestion simplifiée pour boutiques de détail</Text>
        </View>

        {/* Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {step === 'email' ? 'Connexion à votre espace' : 'Entrez votre mot de passe'}
          </Text>

          {/* Field Email */}
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>ADRESSE EMAIL</Text>
            <View style={[styles.inputRow, step === 'password' && styles.inputReadonly]}>
              <Ionicons name="mail-outline" size={20} color={Colors.muted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="contact@boutique.com"
                placeholderTextColor={Colors.muted}
                autoCapitalize="none"
                keyboardType="email-address"
                editable={step === 'email'}
                autoFocus={step === 'email'}
              />
              {step === 'password' && (
                <TouchableOpacity onPress={() => setStep('email')}>
                  <Text style={styles.changeEmailText}>Changer</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Field Password (Étape 2) */}
          {step === 'password' && (
            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>MOT DE PASSE</Text>
                <TouchableOpacity onPress={() => router.push('/auth/forgot-password')}>
                  <Text style={styles.forgotText}>Oublié ?</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.inputRow}>
                <Ionicons name="lock-closed-outline" size={20} color={Colors.muted} style={styles.inputIcon} />
                <TextInput
                  style={[styles.input, { marginRight: 8 }]}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="••••••••"
                  placeholderTextColor={Colors.muted}
                  secureTextEntry={!showPassword}
                  autoFocus
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                  <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={Colors.muted} />
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Action Button */}
          {step === 'email' ? (
            <TouchableOpacity style={styles.btnPrimary} onPress={handleCheckEmail} disabled={loading}>
              {loading ? (
                <ActivityIndicator color={Colors.ink} />
              ) : (
                <>
                  <Text style={styles.btnPrimaryText}>Continuer</Text>
                  <Ionicons name="arrow-forward" size={18} color={Colors.ink} />
                </>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.btnPrimary} onPress={handleLogin} disabled={loading}>
              {loading ? (
                <ActivityIndicator color={Colors.ink} />
              ) : (
                <Text style={styles.btnPrimaryText}>Se connecter</Text>
              )}
            </TouchableOpacity>
          )}
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Ionicons name="shield-checkmark-outline" size={16} color={Colors.marketGreen} />
          <Text style={styles.footerText}>Espace sécurisé · Isolation multi-boutiques</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: Spacing.marginPage, paddingVertical: Spacing.stackLg },
  header: { alignItems: 'center', marginBottom: Spacing.stackLg },
  logoBox: { width: 72, height: 72, borderRadius: Radius.lg, backgroundColor: Colors.primaryContainer, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.stackSm },
  appName: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 26, color: Colors.ink },
  subtitle: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.muted, marginTop: 4, textAlign: 'center' },
  card: { backgroundColor: Colors.surfaceContainerLowest, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: Spacing.stackMd, gap: Spacing.stackMd },
  cardTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, color: Colors.ink },
  fieldGroup: { gap: 6 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, letterSpacing: 1, color: Colors.inkSoft, textTransform: 'uppercase' },
  forgotText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.marigold },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 48 },
  inputReadonly: { backgroundColor: Colors.surfaceContainerHigh },
  inputIcon: { marginRight: 8 },
  input: { flex: 1, fontFamily: 'IBMPlexMono_400Regular', fontSize: 14, color: Colors.ink },
  changeEmailText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.marigold },
  btnPrimary: { backgroundColor: Colors.marigold, borderRadius: Radius.lg, height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, shadowColor: Colors.marigold, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 8, elevation: 6 },
  btnPrimaryText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: Colors.ink },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: Spacing.stackLg },
  footerText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.muted },
});
