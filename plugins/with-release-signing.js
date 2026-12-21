// Signs release builds with your own upload key when the build machine provides one
// (GitHub Actions secrets → env vars), and falls back to the public debug key otherwise,
// so test builds keep working with no setup.
const { withAppBuildGradle } = require('expo/config-plugins');

const RELEASE_CONFIG = `
        release {
            if (System.getenv("TCGSCAN_KEYSTORE")) {
                storeFile file(System.getenv("TCGSCAN_KEYSTORE"))
                storePassword System.getenv("TCGSCAN_KEYSTORE_PASSWORD")
                keyAlias System.getenv("TCGSCAN_KEY_ALIAS")
                keyPassword System.getenv("TCGSCAN_KEY_PASSWORD") ?: System.getenv("TCGSCAN_KEYSTORE_PASSWORD")
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (g.includes('TCGSCAN_KEYSTORE')) return cfg;
    // add a release signing config after the debug one
    g = g.replace(/(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/, `$1${RELEASE_CONFIG}`);
    // use it for release builds when a key is present
    g = g.replace(
      /(release\s*\{[^{}]*?)signingConfig signingConfigs\.debug/,
      '$1signingConfig System.getenv("TCGSCAN_KEYSTORE") ? signingConfigs.release : signingConfigs.debug'
    );
    if (!g.includes('signingConfigs.release : signingConfigs.debug')) {
      throw new Error('with-release-signing: could not find the release signingConfig line to patch');
    }
    cfg.modResults.contents = g;
    return cfg;
  });
};
