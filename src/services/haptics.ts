import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { DropTier } from '../types';
import { useStore } from '../store';

export function buzz(tier: DropTier | 'tap') {
  if (Platform.OS === 'web' || !useStore.getState().settings.haptics) return;
  try {
    if (tier === 'tap') Haptics.selectionAsync();
    else if (tier === 'bulk') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    else if (tier === 'rare') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy), 180);
      setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy), 360);
    }
  } catch {}
}
