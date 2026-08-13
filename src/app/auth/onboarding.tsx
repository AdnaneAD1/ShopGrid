import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, Alert, ActivityIndicator, SafeAreaView, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius } from '@/lib/colors';
import { useAuth } from '@/src/context/AuthContext';
import { APP_NAME, DEVISES } from '@/lib/config';

/**
 * Écran de première connexion (invitation en attente) :
 * 1. L'utilisateur invité entre son nom complet
 * 2. Définit son mot de passe
 * 3. Si propriétaire : configure sa 1ère boutique (Nom + Devise)
 */
import AppLogo from '@/src/components/AppLogo';

export default function OnboardingScreen() {
  const params = useLocalSearchParams<{
    email?: string;
    role?: string;
    maxBoutiques?: string;
    boutiqueId?: string;
  }>();

  const { refreshProfile } = useAuth();
  const userEmail = params.email ?? '';
  const isEmploye = params.role === 'employe';

  const [nom, setNom] = useState('');
  const [nomBoutique, setNomBoutique] = useState('');
  const [devise, setDevise] = useState('XOF');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const handleComplete = async () => {
    if (!nom.trim()) { Alert.alert('Requis', 'Entrez votre nom complet'); return; }
    if (!isEmploye && !nomBoutique.trim()) {
      Alert.alert('Requis', 'Entrez le nom de votre première boutique'); return;
    }
    if (!password || password.length < 8) {
      Alert.alert('Mot de passe', 'Le mot de passe doit comporter au moins 8 caractères'); return;
    }
    if (password !== passwordConfirm) {
      Alert.alert('Erreur', 'Les mots de passe ne correspondent pas'); return;
    }

    setLoading(true);
    try {
      // 1. Créer le compte utilisateur Supabase Auth
      const { data: authData, error: authErr } = await supabase.auth.signUp({
        email: userEmail.toLowerCase(),
        password,
        options: {
          data: {
            nom: nom.trim(),
            role: params.role ?? 'proprietaire',
            boutique_id: params.boutiqueId || null,
            max_boutiques: parseInt(params.maxBoutiques ?? '1', 10),
          },
        },
      });
      if (authErr) {
        if (authErr.status === 422 || authErr.message?.toLowerCase().includes('already registered')) {
          const { error: signInErr } = await supabase.auth.signInWithPassword({
            email: userEmail.toLowerCase(),
            password,
          });
          if (signInErr) {
            throw new Error("Un compte existe déjà avec cet e-mail. Si vous avez déjà défini votre mot de passe, connectez-vous directement.");
          }
        } else {
          throw authErr;
        }
      }

      // 2. Si propriétaire : créer sa première boutique
      if (!isEmploye && authData.user) {
        const { error: boutErr } = await supabase.rpc('proprietaire_creer_boutique', {
          p_nom: nomBoutique.trim(),
          p_devise: devise,
        });
        if (boutErr) throw boutErr;
      }

      // 3. Valider l'invitation en base
      await supabase.rpc('valider_invitation', { p_email: userEmail });

      // 4. Connecter l'utilisateur s'il ne l'est pas encore
      if (!authData.session) {
        const { error: loginErr } = await supabase.auth.signInWithPassword({
          email: userEmail.toLowerCase(),
          password,
        });
        if (loginErr && !loginErr.message.includes('Email not confirmed')) {
          throw loginErr;
        }
      }

      await refreshProfile();
      setDone(true);
    } catch (err: any) {
      Alert.alert('Erreur', err.message ?? 'Une erreur est survenue lors de la configuration');
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.doneContent}>
          <View style={styles.doneIcon}>
            <Ionicons name="checkmark-circle" size={56} color={Colors.marketGreen} />
          </View>
          <Text style={styles.doneTitle}>Compte configuré !</Text>
          <Text style={styles.doneSub}>Votre compte est prêt. Bienvenue sur {APP_NAME}.</Text>
          <TouchableOpacity style={styles.btnPrimary} onPress={() => router.replace('/')}>
            <Text style={styles.btnPrimaryText}>Accéder à mon espace</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Header */}
        <View style={styles.header}>
          <AppLogo variant="withText" width={480} height={200} style={{ marginBottom: 16 }} />
          <Text style={styles.title}>Première connexion</Text>
          <Text style={styles.subtitle}>Définissez votre mot de passe et vos informations</Text>
        </View>

        {/* Section 1 : Informations personnelles */}
        <View style={styles.card}>
          <Text style={styles.cardSectionTitle}>1. VOS INFORMATIONS</Text>

          <View style={styles.field}>
            <Text style={styles.label}>EMAIL</Text>
            <View style={[styles.inputRow, styles.inputReadonly]}>
              <Ionicons name="mail-outline" size={18} color={Colors.muted} style={styles.inputIcon} />
              <Text style={styles.inputReadonlyText}>{userEmail}</Text>
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>VOTRE NOM COMPLET *</Text>
            <View style={styles.inputRow}>
              <Ionicons name="person-outline" size={18} color={Colors.muted} style={styles.inputIcon} />
              <TextInput style={styles.input} value={nom} onChangeText={setNom} placeholder="ex: Aïcha Diallo" placeholderTextColor={Colors.muted} autoFocus />
            </View>
          </View>
        </View>

        {/* Section 2 : Boutique (si propriétaire) */}
        {!isEmploye && (
          <View style={styles.card}>
            <Text style={styles.cardSectionTitle}>2. CONFIGURATION BOUTIQUE PRINCIPALE</Text>

            <View style={styles.field}>
              <Text style={styles.label}>NOM DE VOTRE PREMIÈRE BOUTIQUE *</Text>
              <View style={styles.inputRow}>
                <Ionicons name="storefront-outline" size={18} color={Colors.muted} style={styles.inputIcon} />
                <TextInput style={styles.input} value={nomBoutique} onChangeText={setNomBoutique} placeholder="ex: Boutique Centrale" placeholderTextColor={Colors.muted} />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>DEVISE PRINCIPALE</Text>
              <View style={styles.deviseRow}>
                {DEVISES.slice(0, 3).map(d => (
                  <TouchableOpacity key={d.code} style={[styles.devisePill, devise === d.code && styles.devisePillActive]} onPress={() => setDevise(d.code)}>
                    <Text style={[styles.deviseText, devise === d.code && styles.deviseTextActive]}>{d.code}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </View>
        )}

        {/* Section 3 : Création du mot de passe */}
        <View style={styles.card}>
          <Text style={styles.cardSectionTitle}>{isEmploye ? '2. CRÉATION DE MOT DE PASSE' : '3. CRÉATION DE MOT DE PASSE'}</Text>

          <View style={styles.field}>
            <Text style={styles.label}>DÉFINIR VOTRE MOT DE PASSE *</Text>
            <View style={styles.inputRow}>
              <Ionicons name="lock-closed-outline" size={18} color={Colors.muted} style={styles.inputIcon} />
              <TextInput style={[styles.input, { marginRight: 8 }]} value={password} onChangeText={setPassword} placeholder="Minimum 8 caractères" placeholderTextColor={Colors.muted} secureTextEntry={!showPwd} />
              <TouchableOpacity onPress={() => setShowPwd(v => !v)}>
                <Ionicons name={showPwd ? 'eye-off-outline' : 'eye-outline'} size={18} color={Colors.muted} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>CONFIRMER LE MOT DE PASSE *</Text>
            <View style={styles.inputRow}>
              <Ionicons name="lock-closed-outline" size={18} color={Colors.muted} style={styles.inputIcon} />
              <TextInput style={styles.input} value={passwordConfirm} onChangeText={setPasswordConfirm} placeholder="Répétez le mot de passe" placeholderTextColor={Colors.muted} secureTextEntry={!showPwd} />
            </View>
          </View>

          <TouchableOpacity style={styles.btnPrimary} onPress={handleComplete} disabled={loading}>
            {loading ? <ActivityIndicator color={Colors.ink} /> : (
              <>
                <Ionicons name="checkmark-circle" size={22} color={Colors.ink} />
                <Text style={styles.btnPrimaryText}>Valider et accéder à l'app</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  scroll: { flexGrow: 1, paddingHorizontal: Spacing.marginPage, paddingVertical: Spacing.stackLg, gap: Spacing.stackMd },
  header: { alignItems: 'center', marginBottom: Spacing.stackSm },
  logoBox: { width: 64, height: 64, borderRadius: Radius.lg, backgroundColor: Colors.primaryContainer, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.stackSm },
  title: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 24, color: Colors.ink },
  subtitle: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.muted, marginTop: 2, textAlign: 'center' },
  card: { backgroundColor: Colors.surfaceContainerLowest, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: Spacing.stackMd, gap: Spacing.stackSm },
  cardSectionTitle: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, letterSpacing: 1, color: Colors.marigold, textTransform: 'uppercase', marginBottom: 4 },
  field: { gap: 6 },
  label: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 10, letterSpacing: 1, color: Colors.inkSoft, textTransform: 'uppercase' },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 44 },
  inputIcon: { marginRight: 8 },
  input: { flex: 1, fontFamily: 'IBMPlexMono_400Regular', fontSize: 14, color: Colors.ink },
  inputReadonly: { backgroundColor: Colors.surfaceContainerHigh },
  inputReadonlyText: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 13, color: Colors.muted, flex: 1 },
  deviseRow: { flexDirection: 'row', gap: 8 },
  devisePill: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surface },
  devisePillActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  deviseText: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 12, color: Colors.inkSoft },
  deviseTextActive: { color: Colors.marigold },
  btnPrimary: { backgroundColor: Colors.marigold, borderRadius: Radius.lg, height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, shadowColor: Colors.marigold, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 8, elevation: 6, marginTop: 8 },
  btnPrimaryText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, color: Colors.ink },
  doneContent: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.marginPage, gap: 16 },
  doneIcon: { width: 96, height: 96, borderRadius: 48, backgroundColor: 'rgba(47,125,92,0.1)', alignItems: 'center', justifyContent: 'center' },
  doneTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 26, color: Colors.ink },
  doneSub: { fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.muted, textAlign: 'center', lineHeight: 22 },
});
