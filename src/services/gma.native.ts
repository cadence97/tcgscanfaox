/**
 * The Google Mobile Ads module, loaded only if this build contains it.
 * Expo Go and the web don't, so the app falls back to the practice ad there.
 */
import { ADS_ENABLED } from '../config/ads';

let mod: typeof import('react-native-google-mobile-ads') | null = null;
if (ADS_ENABLED) try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  mod = require('react-native-google-mobile-ads');
  // touching the default export throws if the native side is missing
  if (!mod || typeof mod.default !== 'function') mod = null;
} catch {
  mod = null;
}
export const GMA = mod;
