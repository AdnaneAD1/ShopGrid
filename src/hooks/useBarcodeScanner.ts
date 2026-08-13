import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

/**
 * Custom hook qui écoute les saisies ultra-rapides des douchettes code-barres (USB / Bluetooth HID)
 * Les douchettes émulent un clavier ultra-rapide (< 80ms pour 6+ caractères) terminé par "Enter".
 */
export function useBarcodeScanner(onScan: (barcode: string) => void, enabled: boolean = true) {
  const bufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);

  useEffect(() => {
    if (!enabled) return;

    if (Platform.OS === 'web') {
      const handleKeyDown = (e: KeyboardEvent) => {
        // Ignorer si l'utilisateur est en train d'écrire dans une zone de texte normale
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
          return;
        }

        const now = Date.now();
        const timeDiff = now - lastKeyTimeRef.current;
        lastKeyTimeRef.current = now;

        if (e.key === 'Enter') {
          if (bufferRef.current.length >= 3) {
            const scannedCode = bufferRef.current.trim();
            bufferRef.current = '';
            onScan(scannedCode);
          } else {
            bufferRef.current = '';
          }
          return;
        }

        // Si la saisie est trop lente (> 100ms entre deux touches), c'est une frappe humaine, on réinitialise
        if (timeDiff > 100) {
          bufferRef.current = '';
        }

        if (e.key.length === 1) {
          bufferRef.current += e.key;
        }
      };

      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [onScan, enabled]);
}
