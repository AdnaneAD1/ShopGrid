import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY_PUSH_ENABLED = '@boutique_saas_push_enabled';
const KEY_SEUIL_DEPENSE = '@boutique_saas_seuil_depense';

// Configuration de l'affichage des notifications en avant-plan (Sécurisé pour Android APK & Web)
if (Platform.OS !== 'web') {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
  } catch (err) {
    console.warn('Notification handler init warning:', err);
  }
}

export interface PushSettings {
  pushEnabled: boolean;
  seuilDepense: number;
}

export async function getPushSettings(boutiqueId?: string): Promise<PushSettings> {
  try {
    const keyEnabled = boutiqueId ? `${KEY_PUSH_ENABLED}_${boutiqueId}` : KEY_PUSH_ENABLED;
    const keySeuil = boutiqueId ? `${KEY_SEUIL_DEPENSE}_${boutiqueId}` : KEY_SEUIL_DEPENSE;

    const rawEnabled = await AsyncStorage.getItem(keyEnabled);
    const rawSeuil = await AsyncStorage.getItem(keySeuil);

    const pushEnabled = rawEnabled !== null ? JSON.parse(rawEnabled) : true; // Par défaut actif
    const seuilDepense = rawSeuil !== null ? parseInt(rawSeuil, 10) : 20000; // 20 000 FCFA par défaut

    return { pushEnabled, seuilDepense };
  } catch (err) {
    console.warn('Erreur lecture reglages push:', err);
    return { pushEnabled: true, seuilDepense: 20000 };
  }
}

export async function savePushSettings(settings: PushSettings, boutiqueId?: string): Promise<void> {
  try {
    const keyEnabled = boutiqueId ? `${KEY_PUSH_ENABLED}_${boutiqueId}` : KEY_PUSH_ENABLED;
    const keySeuil = boutiqueId ? `${KEY_SEUIL_DEPENSE}_${boutiqueId}` : KEY_SEUIL_DEPENSE;

    await AsyncStorage.setItem(keyEnabled, JSON.stringify(settings.pushEnabled));
    await AsyncStorage.setItem(keySeuil, settings.seuilDepense.toString());
  } catch (err) {
    console.warn('Erreur sauvegarde reglages push:', err);
  }
}

export async function checkNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  try {
    const perm: any = await Notifications.getPermissionsAsync();
    return !!(perm?.granted || perm?.status === 'granted');
  } catch (err) {
    return false;
  }
}

export async function requestNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  try {
    const perm: any = await Notifications.getPermissionsAsync();
    if (perm?.granted || perm?.status === 'granted') return true;
    const req: any = await Notifications.requestPermissionsAsync();
    return !!(req?.granted || req?.status === 'granted');
  } catch (err) {
    console.warn('Erreur demande permission notification:', err);
    return false;
  }
}

export interface TriggerNotificationParams {
  title: string;
  body: string;
  targetScreen: string; // Ex: '/stock', '/depenses', '/journal', '/boutique-suspendue'
  targetParams?: Record<string, string>;
  boutiqueId?: string;
}

export async function triggerNotification(params: TriggerNotificationParams): Promise<void> {
  try {
    const settings = await getPushSettings(params.boutiqueId);
    if (!settings.pushEnabled) {
      console.log('Notifications désactivées par l\'utilisateur.');
      return;
    }

    if (Platform.OS === 'web') {
      console.log(`[Notification WEB] ${params.title} - ${params.body}`);
      return;
    }

    const hasPermission = await requestNotificationPermissions();
    if (!hasPermission) return;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: params.title,
        body: params.body,
        sound: true,
        data: {
          screen: params.targetScreen,
          params: params.targetParams ?? {},
        },
      },
      trigger: null, // Immédiat
    });
  } catch (err) {
    console.warn('Erreur envoi notification:', err);
  }
}
