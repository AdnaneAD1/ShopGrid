# Idées de Design UI — Liquid Glass (iOS Style)

- **Composants floutés (Frosted Glass)** :
  - Utiliser `<BlurView intensity={80} tint="light">` de `expo-blur`
  - Style de capsule pilule : `borderRadius: 30`, `borderColor: 'rgba(255, 255, 255, 0.4)'`, `borderWidth: 1`
  - Bords arrondis translucides pour la barre de navigation du bas (`Tab Bar`) et les boutons d'action du header.
  - Boutons actifs en cercle plein (`width: 44`, `height: 44`, `borderRadius: 22`).
