import { Platform } from 'react-native';
import { create } from 'zustand';
import app from '../../app.json';

/**
 * TCGScanFaox is shared as an APK on GitHub, so nothing updates it automatically.
 * On start it asks GitHub for the latest full release (test builds are marked
 * pre-release and skipped) and offers the newer APK if there is one.
 */
export const APP_VERSION: string = app.expo.version;
const REPO = 'cadence97/tcgscanfaox';
export const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;

interface UpdateState {
  latest: string | null;
  url: string | null;
  dismissed: boolean;
  dismiss: () => void;
}
export const useUpdate = create<UpdateState>((set) => ({
  latest: null,
  url: null,
  dismissed: false,
  dismiss: () => set({ dismissed: true }),
}));

/** true when version a is newer than b ("1.10.0" > "1.9.2") */
export function isNewer(a: string, b: string): boolean {
  const pa = a.replace(/^v/i, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.replace(/^v/i, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  }
  return false;
}

export async function checkForUpdate(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: ctl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return;
    const rel = await res.json();
    const tag: string = rel?.tag_name ?? '';
    if (!tag || !isNewer(tag, APP_VERSION)) return;
    const apk = (rel.assets ?? []).find((a: any) => typeof a?.name === 'string' && a.name.endsWith('.apk'));
    useUpdate.setState({ latest: tag.replace(/^v/i, ''), url: apk?.browser_download_url ?? rel.html_url ?? RELEASES_PAGE });
  } catch {
    // offline or rate-limited: try again next launch
  }
}
