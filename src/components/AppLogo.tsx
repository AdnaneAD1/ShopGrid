import React from 'react';
import { Image, ImageSourcePropType, ImageStyle } from 'react-native';
import { APP_LOGO_IMAGE, APP_LOGO_ICON_ONLY } from '@/lib/config';

interface AppLogoProps {
  size?: number;
  width?: number;
  height?: number;
  color?: string;
  variant?: 'iconOnly' | 'withText';
  imageSource?: ImageSourcePropType | null;
  style?: ImageStyle;
}

/**
 * Composant centralisé pour l'affichage du logo ShopGrid.
 * Par défaut :
 * - `variant="iconOnly"` ➔ Symbole seul sans background (logo_sbg_st.png)
 * - `variant="withText"` ➔ Logo complet avec texte (logo_sbg_at.png)
 */
export default function AppLogo({
  size = 40,
  width,
  height,
  variant = 'iconOnly',
  imageSource,
  style,
}: AppLogoProps) {
  const source = imageSource ?? (variant === 'withText' ? APP_LOGO_IMAGE : APP_LOGO_ICON_ONLY);
  const targetWidth = width ?? (variant === 'withText' ? size * 3 : size);
  const targetHeight = height ?? size;

  return (
    <Image
      source={source}
      style={[{ width: targetWidth, height: targetHeight }, style]}
      resizeMode="contain"
    />
  );
}
