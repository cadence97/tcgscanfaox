// Ask Google Play services to download ML Kit's text-recognition model when the
// app is installed, so the very first scan doesn't wait for a download.
// expo-camera already declares "barcode_ui" under the same key, so we declare
// both and mark ours as the one to keep (otherwise the manifest merge fails).
const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

const KEY = 'com.google.mlkit.vision.DEPENDENCIES';

module.exports = function withMlkitOcr(config) {
  return withAndroidManifest(config, (c) => {
    const manifest = c.modResults.manifest;
    manifest.$ = manifest.$ || {};
    manifest.$['xmlns:tools'] = manifest.$['xmlns:tools'] || 'http://schemas.android.com/tools';
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    app['meta-data'] = (app['meta-data'] || []).filter((m) => m.$['android:name'] !== KEY);
    app['meta-data'].push({ $: { 'android:name': KEY, 'android:value': 'barcode_ui,ocr,ocr_japanese,ocr_korean,ocr_chinese', 'tools:replace': 'android:value' } });
    return c;
  });
};
