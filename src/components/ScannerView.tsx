import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Animated, Platform, TextInput, Modal,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Radius } from '@/lib/colors';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface Props {
  onScan: (code: string) => void;
  onClose: () => void;
}

import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

export default function ScannerView({ onScan, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [zoom, setZoom] = useState(0.05); // légère mise au point proche pour codes-barres
  const [manualModal, setManualModal] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const scanned = useRef(false);
  const lineAnim = useRef(new Animated.Value(0)).current;

  // Empêcher la mise en veille pendant le scan de manière sécurisée (avec catch)
  useEffect(() => {
    activateKeepAwakeAsync('scanner_awake').catch(() => {
      /* ignore if keep awake is not supported or permission denied */
    });

    return () => {
      deactivateKeepAwake('scanner_awake').catch(() => {
        /* ignore */
      });
    };
  }, []);

  useEffect(() => {
    // Animation de la ligne de scan
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(lineAnim, { toValue: 1, duration: 1600, useNativeDriver: true }),
        Animated.timing(lineAnim, { toValue: 0, duration: 1600, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [lineAnim]);

  const lineTranslateY = lineAnim.interpolate({ inputRange: [0, 1], outputRange: [-90, 90] });

  const handleManualSubmit = () => {
    if (!manualCode.trim()) return;
    setManualModal(false);
    onScan(manualCode.trim());
  };

  if (!permission) return null;

  if (!permission.granted) {
    return (
      <View style={styles.permContainer}>
        <Ionicons name="camera-outline" size={40} color={Colors.muted} />
        <Text style={styles.permText}>Accès à la caméra requis pour scanner les produits & QR codes</Text>
        <TouchableOpacity style={styles.permBtn} onPress={requestPermission}>
          <Text style={styles.permBtnText}>Autoriser la caméra</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.closePermBtn} onPress={onClose}>
          <Text style={styles.closePermText}>Annuler</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={styles.camera}
        facing="back"
        enableTorch={torch}
        zoom={zoom}
        autofocus="on"
        videoStabilizationMode="auto"
        onBarcodeScanned={({ data }) => {
          if (scanned.current || !data) return;
          scanned.current = true;
          onScan(data);
          // 300ms suffit pour éviter les doubles scans (vitesse douchette)
          setTimeout(() => { scanned.current = false; }, 300);
        }}
        barcodeScannerSettings={{
          barcodeTypes: [
            'qr', 'ean13', 'ean8', 'code128', 'upc_a', 'upc_e',
            'code39', 'code93', 'itf14', 'datamatrix', 'aztec',
          ],
        }}
      />
      {/* Overlay d'ombrage positionné en absolu */}
      <View style={styles.overlay}>
          {/* Header avec Torche, Zoom & Bouton Fermer */}
          <View style={[styles.topBar, { paddingTop: insets.top > 0 ? insets.top + 6 : (Platform.OS === 'ios' ? 44 : 20) }]}>
            <View style={styles.controlsRow}>
              {/* Torche LED */}
              <TouchableOpacity
                style={[styles.iconCircleBtn, torch && styles.iconCircleBtnActive]}
                onPress={() => setTorch(t => !t)}
              >
                <Ionicons name={torch ? 'flash' : 'flash-outline'} size={18} color={torch ? Colors.ink : '#FFF'} />
              </TouchableOpacity>

              {/* Toggle Zoom 1x / 2x */}
              <TouchableOpacity
                style={[styles.zoomPill, zoom > 0 && styles.zoomPillActive]}
                onPress={() => setZoom(z => (z === 0.05 ? 0.22 : 0.05))}
              >
                <Text style={[styles.zoomText, zoom > 0 && styles.zoomTextActive]}>
                  {zoom > 0.1 ? '2x' : '1x'}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.scannerHeaderTitle}>Scanner Code-barres ou QR</Text>

            <TouchableOpacity style={styles.closeIconBtn} onPress={onClose}>
              <Ionicons name="close" size={22} color="#FFF" />
            </TouchableOpacity>
          </View>

          {/* Viseur élargi pour QR Codes et Code-barres sous n'importe quel angle */}
          <View style={styles.viewfinderRow}>
            <View style={styles.overlaySide} />
            <View style={styles.viewfinder}>
              <View style={[styles.bracket, styles.bracketTL]} />
              <View style={[styles.bracket, styles.bracketTR]} />
              <View style={[styles.bracket, styles.bracketBL]} />
              <View style={[styles.bracket, styles.bracketBR]} />
              <Animated.View style={[styles.scanLine, { transform: [{ translateY: lineTranslateY }] }]} />
            </View>
            <View style={styles.overlaySide} />
          </View>

          {/* Footer avec astuces et Saisie Manuelle */}
          <View style={styles.overlayBottom}>
            <Text style={styles.hint}>Placez le code-barres ou QR code dans le cadre</Text>
            <Text style={styles.subHint}>
              Reflets ou faible éclairage ? Activez ⚡ Flash ou 2x Zoom
            </Text>

            <View style={styles.footerActionRow}>
              <TouchableOpacity style={styles.manualBtn} onPress={() => setManualModal(true)}>
                <Ionicons name="keypad-outline" size={16} color="#FFF" />
                <Text style={styles.manualBtnText}>Saisir le code</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.closeFullBtn} onPress={onClose}>
                <Ionicons name="close-circle-outline" size={18} color="#FFF" />
                <Text style={styles.closeFullText}>Fermer</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

      {/* Modal Saisie Manuelle si emballage froissé */}
      <Modal visible={manualModal} transparent animationType="fade" onRequestClose={() => setManualModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Saisir le code du produit</Text>
            <Text style={styles.modalSub}>Entrez les chiffres ou le code du QR du produit.</Text>
            <TextInput
              style={styles.modalInput}
              value={manualCode}
              onChangeText={setManualCode}
              placeholder="ex: 615123456789"
              placeholderTextColor={Colors.muted}
              keyboardType="numeric"
              autoFocus
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setManualModal(false)}>
                <Text style={styles.modalCancelText}>Annuler</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalSubmitBtn} onPress={handleManualSubmit}>
                <Text style={styles.modalSubmitText}>Valider</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// Viseur format paysage : optimal pour codes-barres 1D (EAN13, Code128) ET QR codes
const V_WIDTH = 300;
const V_HEIGHT = 160;
const BRACKET_SZ = 28;
const BRACKET_W = 4;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000', borderRadius: Radius.lg, overflow: 'hidden', minHeight: 320 },
  camera: { ...StyleSheet.absoluteFillObject },
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: Platform.OS === 'ios' ? 14 : 10,
    paddingBottom: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
  },
  controlsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scannerHeaderTitle: { fontFamily: 'Inter_700Bold', fontSize: 13, color: '#FFF' },
  iconCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleBtnActive: { backgroundColor: Colors.marigold },
  zoomPill: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  zoomPillActive: { backgroundColor: Colors.marigold },
  zoomText: { fontFamily: 'Inter_700Bold', fontSize: 11, color: '#FFF' },
  zoomTextActive: { color: Colors.ink },
  closeIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewfinderRow: { flexDirection: 'row', height: V_HEIGHT, alignItems: 'center' },
  overlaySide: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.75)', height: V_HEIGHT },
  viewfinder: { width: V_WIDTH, height: V_HEIGHT, position: 'relative', overflow: 'hidden' },
  bracket: { position: 'absolute', width: BRACKET_SZ, height: BRACKET_SZ, borderColor: Colors.marigold },
  bracketTL: { top: 0, left: 0, borderTopWidth: BRACKET_W, borderLeftWidth: BRACKET_W },
  bracketTR: { top: 0, right: 0, borderTopWidth: BRACKET_W, borderRightWidth: BRACKET_W },
  bracketBL: { bottom: 0, left: 0, borderBottomWidth: BRACKET_W, borderLeftWidth: BRACKET_W },
  bracketBR: { bottom: 0, right: 0, borderBottomWidth: BRACKET_W, borderRightWidth: BRACKET_W },
  scanLine: { position: 'absolute', left: 0, right: 0, top: '50%', height: 2, backgroundColor: Colors.marigold, opacity: 1 },
  overlayBottom: {
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 4,
  },
  hint: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#FFF' },
  subHint: { fontFamily: 'Inter_400Regular', fontSize: 11, color: 'rgba(255, 255, 255, 0.75)', textAlign: 'center' },
  footerActionRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  manualBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  manualBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#FFF' },
  closeFullBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  closeFullText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#FFF' },
  permContainer: { margin: 20, height: 220, backgroundColor: Colors.surfaceContainerHigh, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center', gap: 12, borderWidth: 1, borderColor: Colors.line, padding: 16 },
  permText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.muted, textAlign: 'center' },
  permBtn: { backgroundColor: Colors.marigold, borderRadius: Radius.md, paddingHorizontal: 20, paddingVertical: 10 },
  permBtnText: { fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.ink },
  closePermBtn: { paddingVertical: 6 },
  closePermText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.muted },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.65)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: { width: '100%', backgroundColor: Colors.surfaceContainerLowest, borderRadius: Radius.lg, padding: 20, gap: 12 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 17, color: Colors.ink },
  modalSub: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.muted },
  modalInput: { height: 46, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 12, fontFamily: 'IBMPlexMono_600SemiBold', fontSize: 16, color: Colors.ink, backgroundColor: Colors.paper },
  modalBtnRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 4 },
  modalCancelBtn: { paddingHorizontal: 14, paddingVertical: 10 },
  modalCancelText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.muted },
  modalSubmitBtn: { backgroundColor: Colors.marigold, paddingHorizontal: 18, paddingVertical: 10, borderRadius: Radius.md },
  modalSubmitText: { fontFamily: 'Inter_700Bold', fontSize: 13, color: Colors.ink },
});
