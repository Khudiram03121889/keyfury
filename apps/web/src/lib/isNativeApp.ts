import { Capacitor } from '@capacitor/core';

/**
 * Detects whether the app is running in the native Capacitor Android APK
 * or in an embedded Android WebView environment.
 * Can be forced in browser using URL search params: ?apk=1 or ?native=1
 */
export const isNativeApp = (): boolean => {
  if (typeof window === 'undefined') return false;

  try {
    const search = window.location.search || '';
    if (search.includes('apk=1') || search.includes('native=1') || search.includes('app=1')) {
      return true;
    }
  } catch (_e) {}

  try {
    if (Capacitor.isNativePlatform() || Capacitor.getPlatform() === 'android' || Capacitor.getPlatform() === 'ios') {
      return true;
    }
  } catch (_e) {}

  try {
    const host = window.location.hostname || '';
    const protocol = window.location.protocol || '';
    // Capacitor on Android serves locally from https://localhost or capacitor://
    if (protocol === 'capacitor:' || (host === 'localhost' && window.location.port === '')) {
      return true;
    }
  } catch (_e) {}

  try {
    const ua = (navigator.userAgent || '').toLowerCase();
    if (
      ua.includes('capacitor') ||
      ua.includes('keyfury_app') ||
      (ua.includes('android') && (ua.includes('; wv') || ua.includes('version/4.0')))
    ) {
      return true;
    }
  } catch (_e) {}

  return false;
};
