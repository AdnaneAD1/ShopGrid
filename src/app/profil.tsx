import { Colors, Radius, Spacing } from '@/lib/colors';
import { APP_NAME, DEVISES } from '@/lib/config';
import type { Invitation, Profil } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/src/context/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getPushSettings, savePushSettings, checkNotificationPermissions, requestNotificationPermissions } from '@/src/lib/notifications';

export default function ProfilScreen() {
  const insets = useSafeAreaInsets();
  const { profile, boutique, userBoutiques, setActiveBoutique, refreshBoutiques, signOut } = useAuth();

  // Modal nouvelle boutique
  const [modalBoutiqueVisible, setModalBoutiqueVisible] = useState(false);
  const [nomBoutique, setNomBoutique] = useState('');
  const [devise, setDevise] = useState('XOF');
  const [loadingAdd, setLoadingAdd] = useState(false);

  // Modal inviter membre (Gérant / Employé)
  const [modalMembreVisible, setModalMembreVisible] = useState(false);
  const [emailMembre, setEmailMembre] = useState('');
  const [roleMembre, setRoleMembre] = useState<'gerant' | 'employe'>('employe');
  const [loadingInvite, setLoadingInvite] = useState(false);

  // Équipe / Employés de la boutique active
  const [membres, setMembres] = useState<Profil[]>([]);
  const [invitationsList, setInvitationsList] = useState<Invitation[]>([]);
  const [loadingEquipe, setLoadingEquipe] = useState(false);
  const [showAllMembres, setShowAllMembres] = useState(false);

  const isProprietaire = profile?.role === 'proprietaire' || profile?.role === 'admin';
  const canManageEquipe = isProprietaire || profile?.role === 'gerant';
  const maxBoutiques = profile?.max_boutiques ?? 1;
  const countBoutiques = userBoutiques.length;
  const canAddBoutique = countBoutiques < maxBoutiques || profile?.role === 'admin';

  // Charger la liste des membres et invitations de la boutique active
  const loadEquipe = useCallback(async () => {
    if (!boutique?.id) return;
    setLoadingEquipe(true);
    try {
      const [resMembres, resInvs] = await Promise.all([
        supabase.from('profils').select('*').eq('boutique_id', boutique.id),
        supabase.from('invitations').select('*').eq('boutique_id', boutique.id).eq('utilisee', false),
      ]);
      setMembres(resMembres.data ?? []);
      setInvitationsList((resInvs.data as Invitation[]) ?? []);
    } catch (err) {
      console.log('Erreur chargement équipe', err);
    } finally {
      setLoadingEquipe(false);
    }
  }, [boutique?.id]);

  // Paramètres de notifications push & seuil d'alerte dépense
  const [pushEnabled, setPushEnabled] = useState(false);
  const [seuilDepense, setSeuilDepense] = useState('20000');

  useEffect(() => {
    if (boutique?.id) {
      Promise.all([
        getPushSettings(boutique.id),
        checkNotificationPermissions(),
      ]).then(([s, hasPerm]) => {
        // Le toggle est activé uniquement si autorisé par le système ET activé par l'utilisateur
        const active = s.pushEnabled && hasPerm;
        setPushEnabled(active);
        setSeuilDepense(s.seuilDepense.toString());
      });
    }
  }, [boutique?.id]);

  const handleTogglePush = async (val: boolean) => {
    const num = parseInt(seuilDepense, 10) || 20000;
    if (val) {
      // Demander explicitement la permission système avant d'activer le toggle
      const granted = await requestNotificationPermissions();
      if (!granted) {
        Alert.alert(
          '🔔 Permission requise',
          'L\'accès aux notifications est désactivé sur votre appareil. Veuillez l\'autoriser dans les réglages système pour pouvoir l\'activer.',
          [{ text: 'OK' }]
        );
        setPushEnabled(false);
        await savePushSettings({ pushEnabled: false, seuilDepense: num }, boutique?.id);
        return;
      }
      setPushEnabled(true);
      await savePushSettings({ pushEnabled: true, seuilDepense: num }, boutique?.id);
    } else {
      setPushEnabled(false);
      await savePushSettings({ pushEnabled: false, seuilDepense: num }, boutique?.id);
    }
  };

  const handleSaveSeuilDepense = async (valStr: string) => {
    setSeuilDepense(valStr);
    const num = parseInt(valStr, 10) || 20000;
    await savePushSettings({ pushEnabled, seuilDepense: num }, boutique?.id);
  };

  useEffect(() => {
    if (canManageEquipe && boutique?.id) {
      loadEquipe();
    }
  }, [canManageEquipe, boutique?.id, loadEquipe]);

  const handleCreateBoutique = async () => {
    if (!nomBoutique.trim()) { Alert.alert('Requis', 'Nom de la boutique obligatoire'); return; }
    setLoadingAdd(true);
    try {
      const { data, error } = await supabase.rpc('proprietaire_creer_boutique', {
        p_nom: nomBoutique.trim(),
        p_devise: devise,
      });
      if (error) throw error;

      await refreshBoutiques();
      if (data?.boutique_id) {
        await setActiveBoutique(data.boutique_id);
      }
      setModalBoutiqueVisible(false);
      setNomBoutique('');
      Alert.alert('Succès', `Boutique "${nomBoutique}" créée et activée !`);
    } catch (err: any) {
      Alert.alert('Erreur', err.message ?? 'Impossible de créer la boutique');
    } finally {
      setLoadingAdd(false);
    }
  };

  const handleInviteMembre = async () => {
    if (!emailMembre.trim() || !emailMembre.includes('@')) {
      Alert.alert('Requis', 'Adresse email valide requise'); return;
    }
    if (!boutique?.id) {
      Alert.alert('Erreur', 'Aucune boutique active sélectionnée'); return;
    }

    setLoadingInvite(true);
    try {
      const { error } = await supabase.rpc('proprietaire_inviter_membre', {
        p_boutique_id: boutique.id,
        p_email: emailMembre.trim().toLowerCase(),
        p_role: roleMembre,
      });
      if (error) throw error;

      setModalMembreVisible(false);
      const roleLabel = roleMembre === 'gerant' ? 'Gérant' : 'Employé (Caissier)';
      Alert.alert(
        'Invitation envoyée !',
        `L'adresse ${emailMembre} a été autorisée en tant que ${roleLabel} pour la boutique "${boutique.nom}". L'utilisateur n'a plus qu'à se connecter.`
      );
      setEmailMembre('');
      await loadEquipe();
    } catch (err: any) {
      Alert.alert('Erreur', err.message ?? 'Impossible d\'inviter ce membre');
    } finally {
      setLoadingInvite(false);
    }
  };

  const handleRevokerInvitation = (invId: string, email: string) => {
    Alert.alert(
      'Annuler l\'invitation ?',
      `L'adresse ${email} ne pourra plus s'inscrire ni accéder à ${boutique?.nom}.`,
      [
        { text: 'Non', style: 'cancel' },
        {
          text: 'Annuler l\'invitation',
          style: 'destructive',
          onPress: async () => {
            await supabase.from('invitations').delete().eq('id', invId);
            await loadEquipe();
          },
        },
      ]
    );
  };

  const handleChangerRoleMembre = (membre: Profil) => {
    if (membre.id === profile?.id) {
      Alert.alert('Action impossible', 'Vous ne pouvez pas modifier votre propre rôle.');
      return;
    }
    const nouveauRole = membre.role === 'gerant' ? 'employe' : 'gerant';
    const actionLabel = nouveauRole === 'gerant' ? 'Promouvoir en Gérant' : 'Rétrograder en Caissier';
    const actionDesc = nouveauRole === 'gerant'
      ? `Accorder à "${membre.nom ?? 'cet employé'}" l'accès complet à la gestion de la boutique ${boutique?.nom} ?`
      : `Restreindre "${membre.nom ?? 'ce gérant'}" au rôle de caissier pour la boutique ${boutique?.nom} ?`;

    Alert.alert(
      `${actionLabel} ?`,
      actionDesc,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: actionLabel,
          onPress: async () => {
            try {
              const { error } = await supabase.rpc('proprietaire_changer_role_membre', {
                p_profil_id: membre.id,
                p_role: nouveauRole,
              });
              if (error) {
                await supabase.from('profils').update({ role: nouveauRole }).eq('id', membre.id);
              }
              await loadEquipe();
              Alert.alert('Succès', `Le rôle de ${membre.nom ?? 'l\'utilisateur'} a été mis à jour.`);
            } catch (err: any) {
              Alert.alert('Erreur', err.message ?? 'Impossible de modifier le rôle');
            }
          },
        },
      ]
    );
  };

  const handleRetirerEmploye = (membre: Profil) => {
    if (membre.id === profile?.id) {
      Alert.alert('Action impossible', 'Vous ne pouvez pas retirer votre propre accès.');
      return;
    }
    Alert.alert(
      'Retirer cet employé ?',
      `Retirer les accès de "${membre.nom ?? 'cet employé'}" pour la boutique ${boutique?.nom} ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Retirer',
          style: 'destructive',
          onPress: async () => {
            await supabase.from('profils').update({ boutique_id: null }).eq('id', membre.id);
            await loadEquipe();
          },
        },
      ]
    );
  };

  const navigateSafely = (path: '/stock/entree' | '/stock/ajustement' | '/historique' | '/journal' | '/vendeurs') => {
    router.back();
    setTimeout(() => {
      router.push(path);
    }, 100);
  };

  const handleSignOut = async () => {
    if (Platform.OS === 'web') {
      const confirmSignOut = window.confirm('Voulez-vous vraiment vous déconnecter ?');
      if (confirmSignOut) {
        await signOut();
        router.replace('/auth/login');
      }
    } else {
      Alert.alert('Se déconnecter ?', '', [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Se déconnecter',
          style: 'destructive',
          onPress: async () => {
            await signOut();
            router.replace('/auth/login');
          },
        },
      ]);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.navBar, { paddingTop: Platform.OS === 'ios' ? 8 : (insets.top > 0 ? insets.top + 4 : 12) }]}>
        <TouchableOpacity style={styles.closeBtn} onPress={() => router.back()}>
          <Ionicons name="close" size={22} color={Colors.ink} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>Profil & Paramètres</Text>
        <View style={{ width: 36 }} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Avatar */}
        <View style={styles.avatarSection}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{(profile?.nom ?? 'P').charAt(0).toUpperCase()}</Text>
          </View>
          <Text style={styles.userName}>{profile?.nom ?? 'Utilisateur'}</Text>
          <View style={styles.roleBadge}>
            <Text style={styles.roleBadgeText}>{(profile?.role ?? 'employe').toUpperCase()}</Text>
          </View>
        </View>

        {/* Section Mes Boutiques / Annexes (Propriétaire) */}
        {isProprietaire && (
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.cardTitle}>Mes Boutiques & Annexes</Text>
                <Text style={styles.quotaText}>
                  {countBoutiques} / {profile?.role === 'admin' ? '∞' : maxBoutiques} boutique(s) créée(s)
                </Text>
              </View>
              {canAddBoutique && (
                <TouchableOpacity style={styles.addBoutiqueSmallBtn} onPress={() => setModalBoutiqueVisible(true)}>
                  <Ionicons name="add" size={18} color={Colors.ink} />
                  <Text style={styles.addBoutiqueSmallText}>Ajouter</Text>
                </TouchableOpacity>
              )}
            </View>

            {userBoutiques.map(b => {
              const isActive = b.id === boutique?.id;
              return (
                <TouchableOpacity
                  key={b.id}
                  style={[styles.boutiqueRow, isActive && styles.boutiqueRowActive]}
                  onPress={() => setActiveBoutique(b.id)}
                >
                  <View style={styles.boutiqueRowLeft}>
                    <Ionicons
                      name={isActive ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={isActive ? Colors.marigold : Colors.muted}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.boutiqueRowNom, isActive && styles.boutiqueRowNomActive]}>{b.nom}</Text>
                      <Text style={[styles.boutiqueRowSub, isActive && styles.boutiqueRowSubActive]}>
                        Devise : {b.devise} · {b.statut === 'active' ? 'En ligne' : 'Suspendue'}
                      </Text>
                    </View>
                  </View>
                  {isActive && (
                    <View style={styles.activeTag}>
                      <Text style={styles.activeTagText}>Active</Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Section Gestion de l'Équipe (Employés & Gérants) */}
        {canManageEquipe && boutique && (
          <View style={styles.card}>
            <View style={{ gap: 4, marginBottom: 4 }}>
              <Text style={styles.cardTitle} numberOfLines={1} adjustsFontSizeToFit>
                Équipe & Employés ({boutique.nom})
              </Text>
              <Text style={styles.quotaText}>
                Gestion des gérants et caissiers de cette boutique
              </Text>
              <View style={{ flexDirection: 'row', justifyContent: 'flex-start', marginTop: 6 }}>
                <TouchableOpacity style={styles.addBoutiqueSmallBtn} onPress={() => setModalMembreVisible(true)}>
                  <Ionicons name="person-add" size={14} color="#0F172A" />
                  <Text style={styles.addBoutiqueSmallText}>+ Inviter un membre</Text>
                </TouchableOpacity>
              </View>
            </View>

            {loadingEquipe ? (
              <ActivityIndicator size="small" color={Colors.marigold} style={{ marginVertical: 10 }} />
            ) : (
              <View style={{ gap: 8, marginTop: 4 }}>
                {/* Membres actifs */}
                {(showAllMembres ? membres : membres.slice(0, 5)).map(m => {
                  const isOwnerOfBoutique = m.id === boutique.proprietaire_id || m.role === 'proprietaire';
                  const initial = (m.nom ?? 'U').charAt(0).toUpperCase();

                  const avatarBg = isOwnerOfBoutique ? '#FEF3C7' : (m.role === 'gerant' ? '#EFF6FF' : '#F1F5F9');
                  const avatarTextColor = isOwnerOfBoutique ? '#B45309' : (m.role === 'gerant' ? '#1D4ED8' : '#475569');

                  const rolePillBg = isOwnerOfBoutique ? '#FEF3C7' : (m.role === 'gerant' ? '#DBEAFE' : '#F1F5F9');
                  const rolePillText = isOwnerOfBoutique ? '#92400E' : (m.role === 'gerant' ? '#1E40AF' : '#475569');
                  const roleLabel = isOwnerOfBoutique ? '👑 Propriétaire' : (m.role === 'gerant' ? '👔 Gérant' : '💳 Caissier / Employé');

                  return (
                    <View key={m.id} style={styles.memberCardRow}>
                      <View style={[styles.memberAvatarCircle, { backgroundColor: avatarBg }]}>
                        <Text style={[styles.memberAvatarText, { color: avatarTextColor }]}>{initial}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.memberNom}>{m.nom ?? 'Utilisateur'}</Text>
                        <View style={{ flexDirection: 'row', marginTop: 3 }}>
                          <View style={[styles.rolePillBadge, { backgroundColor: rolePillBg }]}>
                            <Text style={[styles.rolePillText, { color: rolePillText }]}>{roleLabel}</Text>
                          </View>
                        </View>
                      </View>
                      {m.id !== profile?.id && !isOwnerOfBoutique && (m.role === 'gerant' || m.role === 'employe') && (
                        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                          <TouchableOpacity style={[styles.btnRevokeCircle, { backgroundColor: '#F1F5F9' }]} onPress={() => handleChangerRoleMembre(m)}>
                            <Ionicons name="swap-horizontal-outline" size={16} color={Colors.marigold} />
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.btnRevokeCircle} onPress={() => handleRetirerEmploye(m)}>
                            <Ionicons name="trash-outline" size={16} color="#EF4444" />
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  );
                })}

                {membres.length > 5 && (
                  <TouchableOpacity
                    style={{ paddingVertical: 8, alignItems: 'center', marginTop: 2 }}
                    onPress={() => setShowAllMembres(prev => !prev)}
                  >
                    <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 12, color: Colors.marigold }}>
                      {showAllMembres
                        ? 'Réduire la liste ↑'
                        : `Voir les ${membres.length} membres (${membres.length - 5} autres) ↓`}
                    </Text>
                  </TouchableOpacity>
                )}

                {/* Invitations en attente */}
                {invitationsList.map(inv => (
                  <View key={inv.id} style={styles.invitationCardRow}>
                    <View style={styles.invitationIconCircle}>
                      <Ionicons name="mail-unread-outline" size={16} color="#D97706" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.invitationEmail}>{inv.email}</Text>
                      <Text style={styles.invitationStatus}>
                        ⏳ Invitation en attente ({inv.role === 'gerant' ? 'Gérant' : 'Employé'})
                      </Text>
                    </View>
                    <TouchableOpacity style={styles.btnRevokeCircle} onPress={() => handleRevokerInvitation(inv.id, inv.email)}>
                      <Ionicons name="close-circle-outline" size={18} color="#EF4444" />
                    </TouchableOpacity>
                  </View>
                ))}

                {membres.length === 0 && invitationsList.length === 0 && (
                  <Text style={styles.emptyEquipeText}>Aucun employé ou gérant rattaché pour le moment.</Text>
                )}
              </View>
            )}
          </View>
        )}

        {/* Section Notifications Push & Seuil d'Alerte */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>🔔 Notifications Push & Alertes</Text>
          <Text style={styles.quotaText}>
            Personnalisez vos alertes mobiles pour cette boutique
          </Text>

          <View style={styles.pushSettingRow}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={styles.pushSettingTitle}>Activer les notifications push</Text>
              <Text style={styles.pushSettingSub}>
                Recevez les alertes de rupture de stock, dépenses et surventes
              </Text>
            </View>
            <Switch
              value={pushEnabled}
              onValueChange={handleTogglePush}
              trackColor={{ false: '#CBD5E1', true: Colors.marigold }}
              thumbColor="#FFFFFF"
            />
          </View>

          {isProprietaire && (
            <View style={styles.seuilBox}>
              <Text style={styles.seuilBoxTitle}>💵 Seuil d'Alerte Dépense Personnalisé</Text>
              <Text style={styles.seuilBoxSub}>
                Notification push si un employé enregistre une dépense supérieure ou égale à :
              </Text>
              <View style={styles.seuilInputWrapper}>
                <TextInput
                  style={styles.seuilInput}
                  keyboardType="numeric"
                  value={seuilDepense}
                  onChangeText={handleSaveSeuilDepense}
                  placeholder="20000"
                  placeholderTextColor="#94A3B8"
                />
                <Text style={styles.seuilDeviseText}>
                  {boutique?.devise === 'XOF' ? 'FCFA' : (boutique?.devise ?? 'FCFA')}
                </Text>
              </View>
            </View>
          )}
        </View>

        {/* Raccourcis */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Raccourcis Rapides</Text>
          {canManageEquipe && (
            <>
              <TouchableOpacity style={styles.linkRow} onPress={() => navigateSafely('/vendeurs')}>
                <Ionicons name="trophy-outline" size={20} color={Colors.ink} />
                <Text style={styles.linkText}>Classement des vendeurs</Text>
                <Ionicons name="chevron-forward" size={16} color={Colors.muted} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.linkRow} onPress={() => navigateSafely('/journal')}>
                <Ionicons name="newspaper-outline" size={20} color={Colors.ink} />
                <Text style={styles.linkText}>Journal d'activité complet</Text>
                <Ionicons name="chevron-forward" size={16} color={Colors.muted} />
              </TouchableOpacity>
            </>
          )}
          {(profile?.role !== 'employe') && (
            <>
              <TouchableOpacity style={styles.linkRow} onPress={() => navigateSafely('/stock/entree')}>
                <Ionicons name="arrow-down-circle-outline" size={20} color={Colors.ink} />
                <Text style={styles.linkText}>Entrée de stock</Text>
                <Ionicons name="chevron-forward" size={16} color={Colors.muted} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.linkRow} onPress={() => navigateSafely('/stock/ajustement')}>
                <Ionicons name="swap-vertical-outline" size={20} color={Colors.ink} />
                <Text style={styles.linkText}>Ajustement d'inventaire</Text>
                <Ionicons name="chevron-forward" size={16} color={Colors.muted} />
              </TouchableOpacity>
            </>
          )}
          <TouchableOpacity style={styles.linkRow} onPress={() => navigateSafely('/historique')}>
            <Ionicons name="time-outline" size={20} color={Colors.ink} />
            <Text style={styles.linkText}>Historique des ventes</Text>
            <Ionicons name="chevron-forward" size={16} color={Colors.muted} />
          </TouchableOpacity>
        </View>

        {/* Version */}
        <Text style={styles.version}>{APP_NAME} · v1.0.0</Text>

        <TouchableOpacity style={styles.btnSignOut} onPress={handleSignOut}>
          <Ionicons name="log-out-outline" size={20} color={Colors.alert} />
          <Text style={styles.btnSignOutText}>Se déconnecter</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Modal d'ajout de boutique */}
      <Modal visible={modalBoutiqueVisible} transparent animationType="slide" onRequestClose={() => setModalBoutiqueVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setModalBoutiqueVisible(false)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Nouvelle Boutique / Surcursale</Text>
              <TouchableOpacity onPress={() => setModalBoutiqueVisible(false)}>
                <Ionicons name="close" size={22} color={Colors.ink} />
              </TouchableOpacity>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>NOM DE LA SURCURSALE *</Text>
              <TextInput
                style={styles.input}
                value={nomBoutique}
                onChangeText={setNomBoutique}
                placeholder="ex: Surcursale Akwa"
                placeholderTextColor={Colors.muted}
                autoFocus
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>DEVISE PRINCIPALE</Text>
              <View style={styles.deviseRow}>
                {DEVISES.slice(0, 3).map(d => (
                  <TouchableOpacity
                    key={d.code}
                    style={[styles.devisePill, devise === d.code && styles.devisePillActive]}
                    onPress={() => setDevise(d.code)}
                  >
                    <Text style={[styles.deviseText, devise === d.code && styles.deviseTextActive]}>{d.code}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <TouchableOpacity
              style={[styles.btnModalAdd, loadingAdd && styles.btnDisabled]}
              onPress={handleCreateBoutique}
              disabled={loadingAdd}
            >
              {loadingAdd ? (
                <ActivityIndicator color={Colors.ink} />
              ) : (
                <>
                  <Ionicons name="add-circle-outline" size={20} color={Colors.ink} />
                  <Text style={styles.btnModalAddText}>Créer et basculer dessus</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal d'invitation de membre (Gérant / Employé) */}
      <Modal visible={modalMembreVisible} transparent animationType="slide" onRequestClose={() => setModalMembreVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setModalMembreVisible(false)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Inviter un Gérant ou Caissier</Text>
              <TouchableOpacity onPress={() => setModalMembreVisible(false)}>
                <Ionicons name="close" size={22} color={Colors.ink} />
              </TouchableOpacity>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>RÔLE ATTRIBUÉ</Text>
              <View style={styles.roleSelectorRow}>
                <TouchableOpacity
                  style={[styles.roleOptPill, roleMembre === 'gerant' && styles.roleOptPillActive]}
                  onPress={() => setRoleMembre('gerant')}
                >
                  <Text style={[styles.roleOptText, roleMembre === 'gerant' && styles.roleOptTextActive]}>👔 Gérant de Boutique</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.roleOptPill, roleMembre === 'employe' && styles.roleOptPillActive]}
                  onPress={() => setRoleMembre('employe')}
                >
                  <Text style={[styles.roleOptText, roleMembre === 'employe' && styles.roleOptTextActive]}>💳 Caissier / Employé</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.roleDescText}>
                {roleMembre === 'gerant'
                  ? 'Le gérant a un accès complet à la gestion du stock et des ventes de cette boutique.'
                  : 'L\'employé peut uniquement effectuer des encaissements et consulter le catalogue.'}
              </Text>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>EMAIL DU MEMBRE *</Text>
              <TextInput
                style={styles.input}
                value={emailMembre}
                onChangeText={setEmailMembre}
                placeholder="gerant@boutique.com"
                placeholderTextColor={Colors.muted}
                autoCapitalize="none"
                keyboardType="email-address"
                autoFocus
              />
            </View>

            <TouchableOpacity
              style={[styles.btnModalAdd, loadingInvite && styles.btnDisabled]}
              onPress={handleInviteMembre}
              disabled={loadingInvite}
            >
              {loadingInvite ? (
                <ActivityIndicator color={Colors.ink} />
              ) : (
                <>
                  <Ionicons name="send-outline" size={18} color={Colors.ink} />
                  <Text style={styles.btnModalAddText}>Autoriser cet email</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.paper },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.marginPage, paddingTop: Platform.OS === 'android' ? Spacing.stackMd : 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.line, backgroundColor: Colors.surfaceContainerLowest },
  closeBtn: { width: 36, height: 36, borderRadius: Radius.full, backgroundColor: Colors.surfaceContainerHigh, alignItems: 'center', justifyContent: 'center' },
  navTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, color: Colors.ink },
  scroll: { padding: Spacing.marginPage, gap: 16, paddingBottom: 100 },
  avatarSection: { alignItems: 'center', gap: 8, paddingVertical: 12 },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: Colors.primaryContainer, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 28, color: Colors.marigold },
  userName: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 20, color: Colors.ink },
  roleBadge: { backgroundColor: Colors.surfaceContainerHigh, borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 4 },
  roleBadgeText: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, letterSpacing: 1, color: Colors.inkSoft },
  card: { backgroundColor: Colors.surfaceContainerLowest, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.lg, padding: Spacing.stackMd, gap: 10 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  cardTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15, color: Colors.ink },
  quotaText: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 11, color: Colors.muted, marginTop: 2 },
  addBoutiqueSmallBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.marigold, borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 6 },
  addBoutiqueSmallText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 12, color: Colors.ink },
  boutiqueRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surface },
  boutiqueRowActive: { borderColor: Colors.marigold, backgroundColor: '#16213E' },
  boutiqueRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  boutiqueRowNom: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.inkSoft },
  boutiqueRowNomActive: { color: '#FFFFFF', fontFamily: 'Inter_700Bold' },
  boutiqueRowSub: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 11, color: Colors.muted, marginTop: 2 },
  boutiqueRowSubActive: { color: 'rgba(255, 255, 255, 0.75)' },
  activeTag: { backgroundColor: Colors.marigold, borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  activeTagText: { fontFamily: 'Inter_700Bold', fontSize: 11, color: Colors.ink },
  memberCardRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: Radius.md, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E2E8F0' },
  memberAvatarCircle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  memberAvatarText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16 },
  memberNom: { fontFamily: 'Inter_700Bold', fontSize: 14, color: '#0F172A' },
  rolePillBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
  rolePillText: { fontFamily: 'Inter_600SemiBold', fontSize: 11 },
  btnRevokeCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#FEE2E2', alignItems: 'center', justifyContent: 'center' },

  invitationCardRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: Radius.md, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FCD34D' },
  invitationIconCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#FEF3C7', alignItems: 'center', justifyContent: 'center' },
  invitationEmail: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#0F172A' },
  invitationStatus: { fontFamily: 'Inter_500Medium', fontSize: 11, color: '#D97706', marginTop: 1 },
  emptyEquipeText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.muted, fontStyle: 'italic', marginVertical: 6 },
  pushSettingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: 1, borderTopColor: Colors.line, marginTop: 4 },
  pushSettingTitle: { fontFamily: 'Inter_700Bold', fontSize: 13, color: Colors.ink },
  pushSettingSub: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.muted, marginTop: 2 },
  seuilBox: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: Radius.md, padding: 12, marginTop: 8, gap: 6 },
  seuilBoxTitle: { fontFamily: 'Inter_700Bold', fontSize: 13, color: '#0F172A' },
  seuilBoxSub: { fontFamily: 'Inter_400Regular', fontSize: 11, color: '#475569' },
  seuilInputWrapper: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: Radius.md, paddingHorizontal: 12, height: 44, gap: 8, marginTop: 2 },
  seuilInput: { flex: 1, fontFamily: 'Inter_700Bold', fontSize: 15, color: '#0F172A' },
  seuilDeviseText: { fontFamily: 'Inter_700Bold', fontSize: 13, color: Colors.marigold },
  linkRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.line, gap: 12 },
  linkText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.ink },
  version: { fontFamily: 'IBMPlexMono_400Regular', fontSize: 11, color: Colors.muted, textAlign: 'center' },
  btnSignOut: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Colors.errorContainer, borderRadius: Radius.lg, height: 52 },
  btnSignOutText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.alert },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: Colors.surfaceContainerLowest, borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Spacing.stackMd, gap: Spacing.stackMd },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 18, color: Colors.ink },
  field: { gap: 6 },
  label: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 11, letterSpacing: 1, color: Colors.inkSoft, textTransform: 'uppercase' },
  input: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, height: 44, fontFamily: 'IBMPlexMono_400Regular', fontSize: 14, color: Colors.ink },
  deviseRow: { flexDirection: 'row', gap: 8 },
  devisePill: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surface },
  devisePillActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  deviseText: { fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 12, color: Colors.inkSoft },
  deviseTextActive: { color: Colors.marigold },
  roleSelectorRow: { gap: 8 },
  roleOptPill: { padding: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surface },
  roleOptPillActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  roleOptText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.inkSoft },
  roleOptTextActive: { color: Colors.marigold },
  roleDescText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.muted, marginTop: 2, lineHeight: 17 },
  btnModalAdd: { backgroundColor: Colors.marigold, borderRadius: Radius.lg, height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, shadowColor: Colors.marigold, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 8, elevation: 6, marginTop: 4 },
  btnDisabled: { opacity: 0.5 },
  btnModalAddText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15, color: Colors.ink },
});
