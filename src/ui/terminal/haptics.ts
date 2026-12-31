import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

export type HapticKind = 'light' | 'rigid' | 'warning' | 'success' | 'none';

// Runs on the JS thread; from a worklet, call it through scheduleOnRN.
export function haptic(kind: HapticKind): void {
  if (kind === 'none' || Platform.OS === 'web') return;
  const played =
    kind === 'warning' || kind === 'success'
      ? Haptics.notificationAsync(kind === 'warning' ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success)
      : Haptics.impactAsync(kind === 'rigid' ? Haptics.ImpactFeedbackStyle.Rigid : Haptics.ImpactFeedbackStyle.Light);
  // A device without haptics isn't an error worth showing.
  played.catch(() => {});
}
