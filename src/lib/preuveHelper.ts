import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { Alert, Linking, Platform } from 'react-native';

/**
 * Ouvre ou partage un document/preuve (PDF, photo) en plein écran ou via l'application native.
 */
export async function openPreuveDocument(preuveUrl: string, fileName: string = 'Justificatif_Depense.pdf') {
  if (!preuveUrl) {
    Alert.alert('Erreur', 'Aucune preuve / justificatif rattaché.');
    return;
  }

  try {
    // 1. Si c'est un PDF encodé en base64
    if (preuveUrl.startsWith('data:application/pdf;base64,')) {
      const base64Data = preuveUrl.replace('data:application/pdf;base64,', '');
      const filePath = `${FileSystem.cacheDirectory}${Date.now()}_${fileName.replace(/[^a-zA-Z0-9\._-]/g, '_')}`;
      await FileSystem.writeAsStringAsync(filePath, base64Data, {
        encoding: FileSystem.EncodingType.Base64,
      });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(filePath, { mimeType: 'application/pdf', dialogTitle: 'Consulter le justificatif PDF' });
      } else if (Platform.OS === 'web') {
        window.open(preuveUrl, '_blank');
      } else {
        await WebBrowser.openBrowserAsync(filePath);
      }
      return;
    }

    // 2. Si c'est une image encodée en base64
    if (preuveUrl.startsWith('data:image/')) {
      const isPng = preuveUrl.includes('png');
      const base64Data = preuveUrl.split(',')[1];
      const ext = isPng ? 'png' : 'jpg';
      const filePath = `${FileSystem.cacheDirectory}preuve_${Date.now()}.${ext}`;
      await FileSystem.writeAsStringAsync(filePath, base64Data, {
        encoding: FileSystem.EncodingType.Base64,
      });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(filePath, { dialogTitle: 'Consulter l\'image du justificatif' });
      } else if (Platform.OS === 'web') {
        window.open(preuveUrl, '_blank');
      }
      return;
    }

    // 3. Fichier local (file:// ou content://)
    if (preuveUrl.startsWith('file://') || preuveUrl.startsWith('content://')) {
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(preuveUrl);
      } else {
        await Linking.openURL(preuveUrl);
      }
      return;
    }

    // 4. URL Web externe (http / https)
    if (preuveUrl.startsWith('http')) {
      await WebBrowser.openBrowserAsync(preuveUrl);
      return;
    }

    // Fallback generique
    if (Platform.OS === 'web') {
      window.open(preuveUrl, '_blank');
    } else {
      await Linking.openURL(preuveUrl);
    }
  } catch (err: any) {
    console.error('Erreur ouverture preuve:', err);
    Alert.alert('Erreur', 'Impossible d\'ouvrir la preuve PDF : ' + (err.message || 'fichier non reconnu.'));
  }
}
