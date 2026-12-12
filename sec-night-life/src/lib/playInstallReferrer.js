import { Capacitor, registerPlugin } from '@capacitor/core';
import { storePromoterRefFromInstallReferrer } from '@/utils';

const InstallReferrer = registerPlugin('InstallReferrer');
const READ_FLAG = 'sec_install_referrer_read';

/** Remember a Play Store install that came from a promoter event link. */
export async function capturePlayInstallReferrer() {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
  try {
    if (localStorage.getItem(READ_FLAG) === '1') return;
  } catch {
    return;
  }
  try {
    const result = await InstallReferrer.getReferrer();
    try { localStorage.setItem(READ_FLAG, '1'); } catch { /* ignore */ }
    if (result?.referrer) storePromoterRefFromInstallReferrer(String(result.referrer));
  } catch {
    /* The Play service can be unavailable. The next open tries again. */
  }
}
