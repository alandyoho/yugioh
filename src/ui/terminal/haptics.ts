import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

export type HapticKind = 'light' | 'rigid' | 'warning' | 'none';

// Runs on the JS thread; from a worklet, call it through scheduleOnRN.
export function haptic(kind: HapticKind): void {
  if (kind === 'none' || Platform.OS === 'web') return;
  const played =
    kind === 'warning'
      ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
      : Haptics.impactAsync(kind === 'rigid' ? Haptics.ImpactFeedbackStyle.Rigid : Haptics.ImpactFeedbackStyle.Light);
  // A device without haptics isn't an error worth showing.
  played.catch(() => {});
}
