import type { ConfigContext, ExpoConfig } from 'expo/config';
const projectId = process.env.EXPO_PROJECT_ID;
const releaseBuild = process.env.EAS_BUILD === 'true' && ['apk','production'].includes(process.env.EAS_BUILD_PROFILE ?? '');
if (releaseBuild && !/^https:\/\/.+\/v1\/?$/.test(process.env.EXPO_PUBLIC_API_URL ?? '')) {
  throw new Error('Signed DARB builds require an HTTPS EXPO_PUBLIC_API_URL ending in /v1');
}
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config, name: 'DARB | درب', slug: 'darb', scheme: 'darb', version: '0.1.0', icon: './assets/icon.png',
  userInterfaceStyle: 'automatic', orientation: 'portrait',
  owner: process.env.EXPO_OWNER,
  ios: { bundleIdentifier: process.env.DARB_ANDROID_PACKAGE ?? 'space.elsai.darb', supportsTablet: true },
  android: {
    package: process.env.DARB_ANDROID_PACKAGE ?? 'space.elsai.darb',
    adaptiveIcon: { backgroundColor: '#D62839', foregroundImage: './assets/adaptive.png' },
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON,
    blockedPermissions: ['android.permission.RECORD_AUDIO'],
  },
  plugins: [
    'expo-router', 'expo-secure-store', 'expo-dev-client',
    ['expo-notifications', { defaultChannel: 'trips' }],
    ['expo-camera', { cameraPermission: 'Allow DARB to scan bus tickets and take document photos.', recordAudioAndroid: false }],
    ['expo-location', {
      locationAlwaysAndWhenInUsePermission: 'Share your bus location during a driver trip you have started.',
      isIosBackgroundLocationEnabled: true, isAndroidBackgroundLocationEnabled: true, isAndroidForegroundServiceEnabled: true,
    }],
  ],
  extra: { supportsRTL: true, eas: projectId ? { projectId } : undefined },
});
