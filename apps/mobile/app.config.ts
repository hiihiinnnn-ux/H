import type { ConfigContext, ExpoConfig } from 'expo/config';

const applicationId = 'com.darb.transport';

function assertApplicationId(value: string | undefined) {
  if (value !== undefined && value !== applicationId) {
    throw new Error(`DARB_ANDROID_PACKAGE must be ${applicationId}`);
  }
}

export function validateAndroidRelease(env: NodeJS.ProcessEnv) {
  assertApplicationId(env.DARB_ANDROID_PACKAGE);
  const api = URL.parse(env.EXPO_PUBLIC_API_URL ?? '');
  if (!api || api.protocol !== 'https:' || api.username || api.password || api.search || api.hash ||
      !/^\/v1\/?$/.test(api.pathname) || !api.hostname.includes('.') ||
      /(?:^|\.)(?:localhost|local|invalid)$/.test(api.hostname) || /^\d+\.\d+\.\d+\.\d+$/.test(api.hostname)) {
    throw new Error('Set EXPO_PUBLIC_API_URL to the approved public HTTPS API ending in /v1');
  }
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(env.EXPO_OWNER ?? '') ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(env.EXPO_PROJECT_ID ?? '')) {
    throw new Error('Set EXPO_OWNER and EXPO_PROJECT_ID to the dedicated DARB project before requesting a signed build');
  }
}

const projectId = process.env.EXPO_PROJECT_ID;
const releaseBuild = process.env.EAS_BUILD === 'true' && ['apk','production'].includes(process.env.EAS_BUILD_PROFILE ?? '');
if (releaseBuild) validateAndroidRelease(process.env);
else assertApplicationId(process.env.DARB_ANDROID_PACKAGE);
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config, name: 'DARB | درب', slug: 'darb', scheme: 'darb', version: '0.1.0', icon: './assets/icon.png',
  userInterfaceStyle: 'automatic', orientation: 'portrait',
  owner: process.env.EXPO_OWNER,
  ios: { bundleIdentifier: applicationId, supportsTablet: true },
  android: {
    package: applicationId,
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
