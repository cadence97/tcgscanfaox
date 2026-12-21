import { create } from 'zustand';
import { GMA } from './gma';

/**
 * Ad SDK start-up, in the order Google requires:
 *   1. ask for consent (shows Google's form only where the law needs it: EEA, UK, Switzerland…)
 *   2. set request configuration (this app isn't for children; teen-rated ads max)
 *   3. initialise the SDK, which starts warming up an ad
 */
interface AdsState {
  native: boolean; // real ads module present in this build
  ready: boolean; // consent done and SDK initialised
  canRequest: boolean;
  privacyOptionsRequired: boolean;
}
export const useAds = create<AdsState>(() => ({ native: !!GMA, ready: false, canRequest: false, privacyOptionsRequired: false }));

let started = false;
export async function initAds() {
  if (started || !GMA) return;
  started = true;
  const { AdsConsent, AdsConsentPrivacyOptionsRequirementStatus, MaxAdContentRating } = GMA;
  const mobileAds = GMA.default;
  let canRequest = true;
  let privacy = false;
  try {
    const info = await AdsConsent.gatherConsent();
    canRequest = info.canRequestAds;
    privacy = info.privacyOptionsRequirementStatus === AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;
  } catch {
    // consent service unreachable: only proceed if a previous answer allows it
    try {
      canRequest = (await AdsConsent.getConsentInfo()).canRequestAds;
    } catch {
      canRequest = false;
    }
  }
  useAds.setState({ canRequest, privacyOptionsRequired: privacy });
  if (!canRequest) return;
  try {
    await mobileAds().setRequestConfiguration({
      maxAdContentRating: MaxAdContentRating.T,
      tagForChildDirectedTreatment: false,
      tagForUnderAgeOfConsent: false,
    });
    await mobileAds().initialize();
    useAds.setState({ ready: true });
  } catch {
    useAds.setState({ ready: false });
  }
}

/** "Ad privacy choices" button in Profile (required where consent applies). */
export async function showAdPrivacyOptions() {
  if (!GMA) return;
  try {
    const info = await GMA.AdsConsent.showPrivacyOptionsForm();
    useAds.setState({ canRequest: info.canRequestAds });
  } catch {}
}
