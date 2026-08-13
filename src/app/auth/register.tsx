import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing, Radius } from '@/lib/colors';
import { APP_NAME } from '@/lib/config';

import AppLogo from '@/src/components/AppLogo';

export default function RegisterScreen() {
  const [nomBoutique, setNomBoutique] = useState('');
  const [nomProprietaire, setNomProprietaire] = useState('');
  const [email, setEmail] = useState('');
  const [telephone, setTelephone] = useState('');
  const [password, setPassword] = useState('');
  const [devise, setDevise] = useState('XOF');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    if (!nomBoutique.trim() || !nomProprietaire.trim() || !email.trim() || !password.trim()) {
      Alert.alert('Champs obligatoires', 'Veuillez remplir tous les champs marqués d\'une étoile (*)');
      return;
    }

    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: {
            nom: nomProprietaire.trim(),
            nom_boutique: nomBoutique.trim(),
            telephone: telephone.trim() || null,
            devise,
            role: 'proprietaire',
          },
        },
      });

      if (error) throw error;

      Alert.alert(
        'Compte créé avec succès !',
        'Votre boutique est prête. Vous pouvez maintenant vous connecter.',
        [{ text: 'Se connecter', onPress: () => router.replace('/auth/login') }]
      );
    } catch (err: any) {
      Alert.alert('Erreur de création', err.message ?? 'Impossible de créer le compte');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={20} color={Colors.ink} />
          </TouchableOpacity>
          <AppLogo variant="withText" width={480} height={200} style={{ alignSelf: 'center', marginBottom: 16 }} />
          <Text style={styles.title}>Créer votre boutique</Text>
          <Text style={styles.subtitle}>Commencez à gérer vos ventes sur {APP_NAME}</Text>
        </View>

        <View style={styles.card}>
          {/* Nom boutique */}
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>NOM DE LA BOUTIQUE *</Text>
            <View style={styles.inputRow}>
              <Ionicons name="storefront-outline" size={20} color={Colors.muted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                value={nomBoutique}
                onChangeText={setNomBoutique}
                placeholder="ex: Chez Aïcha"
                placeholderTextColor={Colors.muted}
              />
            </View>
          </View>

          {/* Nom du gérant */}
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>VOTRE NOM (optionnel)</Text>
            <View style={styles.inputRow}>
              <Ionicons name="person-outline" size={20} color={Colors.muted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                value={nomProprietaire}
                onChangeText={setNomProprietaire}
                placeholder="ex: Aïcha Diallo"
                placeholderTextColor={Colors.muted}
              />
            </View>
          </View>

          {/* Email */}
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>EMAIL *</Text>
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

          {/* Mot de passe */}
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>MOT DE PASSE *</Text>
            <View style={styles.inputRow}>
              <Ionicons name="lock-closed-outline" size={20} color={Colors.muted} style={styles.inputIcon} />
              <TextInput
                style={[styles.input, styles.inputPassword]}
                value={password}
                onChangeText={setPassword}
                placeholder="Minimum 8 caractères"
                placeholderTextColor={Colors.muted}
                secureTextEntry={!showPassword}
              />
              <TouchableOpacity onPress={() => setShowPassword(v => !v)} style={styles.eyeBtn}>
                <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={Colors.muted} />
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity
            style={styles.btnPrimary}
            onPress={handleRegister}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color={Colors.ink} />
            ) : (
              <>
                <Ionicons name="checkmark" size={20} color={Colors.ink} />
                <Text style={styles.btnPrimaryText}>Créer ma boutique</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Déjà un compte ? </Text>
          <TouchableOpacity onPress={() => router.push('/auth/login')}>
            <Text style={styles.footerLink}>Se connecter</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: Spacing.marginPage,
    paddingVertical: Spacing.stackLg,
  },
  header: { marginBottom: Spacing.stackMd },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.stackSm,
  },
  title: {
    fontFamily: 'SpaceGrotesk_700Bold',
    fontSize: 24,
    color: Colors.ink,
  },
  subtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    color: Colors.muted,
    marginTop: 4,
  },
  card: {
    backgroundColor: Colors.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radius.lg,
    padding: Spacing.stackMd,
    gap: Spacing.stackMd,
  },
  fieldGroup: { gap: 8 },
  label: {
    fontFamily: 'IBMPlexMono_600SemiBold',
    fontSize: 11,
    letterSpacing: 1,
    color: Colors.inkSoft,
    textTransform: 'uppercase',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    height: 48,
  },
  inputIcon: { marginRight: 8 },
  input: {
    flex: 1,
    fontFamily: 'IBMPlexMono_400Regular',
    fontSize: 14,
    color: Colors.ink,
  },
  inputPassword: { marginRight: 8 },
  eyeBtn: { padding: 4 },
  btnPrimary: {
    backgroundColor: Colors.marigold,
    borderRadius: Radius.lg,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: Colors.marigold,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 6,
    marginTop: 4,
  },
  btnPrimaryText: {
    fontFamily: 'SpaceGrotesk_700Bold',
    fontSize: 16,
    color: Colors.ink,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: Spacing.stackLg,
  },
  footerText: { fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.inkSoft },
  footerLink: {
    fontFamily: 'SpaceGrotesk_700Bold',
    fontSize: 14,
    color: Colors.ink,
    textDecorationLine: 'underline',
  },
});
