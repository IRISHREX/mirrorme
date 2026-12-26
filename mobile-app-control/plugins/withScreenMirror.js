const { withAndroidManifest } = require('@expo/config-plugins');

/**
 * Configures AndroidManifest.xml so the app can:
 *  - Connect to local LAN WebSocket servers (ws://192.168.x.x:4789)
 *  - Run a mediaProjection foreground service on Android 10–15+
 */
module.exports = function withScreenMirror(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;

    if (!Array.isArray(manifest['uses-permission'])) {
      manifest['uses-permission'] = [];
    }

    const ensurePermission = (name) => {
      const exists = manifest['uses-permission'].some((p) => p.$?.['android:name'] === name);
      if (!exists) {
        manifest['uses-permission'].push({ $: { 'android:name': name } });
      }
    };

    ensurePermission('android.permission.INTERNET');
    ensurePermission('android.permission.FOREGROUND_SERVICE');
    ensurePermission('android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION');
    ensurePermission('android.permission.POST_NOTIFICATIONS');
    ensurePermission('android.permission.WAKE_LOCK');

    const application = manifest.application?.[0];
    if (application) {
      application.$ = application.$ || {};
      // Allow plain ws:// connections to the laptop on local Wi-Fi
      application.$['android:usesCleartextTraffic'] = 'true';
    }

    return modConfig;
  });
};
