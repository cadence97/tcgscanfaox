// Beta: ads are off, so the Google Mobile Ads native SDK is left out of the build.
// Delete this exclusion (and restore docs/ads-plugin.json into app.json plugins) to bring ads back.
module.exports = {
  dependencies: {
    'react-native-google-mobile-ads': { platforms: { android: null, ios: null } },
  },
};
