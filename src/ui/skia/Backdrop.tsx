import { Canvas } from '@shopify/react-native-skia';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import './canvasNumbers';

/**
 * A canvas filling the space behind a screen. On iPhone, a Skia canvas that's taken out of its parent
 * and put back forgets its drawing and stays blank, and React Native does that to any view whose
 * siblings change order (a new zIndex is enough). So the canvas sits in a view of its own: that view
 * is what gets moved, and the canvas never leaves it. `collapsable` keeps React Native from
 * optimizing the view away.
 */
export function Backdrop({ children }: { children: ReactNode }) {
  return (
    <View collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Canvas style={StyleSheet.absoluteFill}>{children}</Canvas>
    </View>
  );
}
