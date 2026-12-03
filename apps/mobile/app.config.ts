import type { ConfigContext, ExpoConfig } from 'expo/config';

const applicationId = 'com.darb.transport';
const easOwner = 'hhnhhnii-uxs-team';
const easProjectId = 'e8a823d1-f90d-41ad-aaab-5b9d94822e03';

function assertProjectIdentity(env: NodeJS.ProcessEnv) {
  if (env.DARB_ANDROID_PACKAGE !== undefined && env.DARB_ANDROID_PACKAGE !== applicationId) {
    throw new Error(`DARB_ANDROID_PACKAGE must be ${applicationId}`);
  }
  if ((env.EXPO_OWNER && env.EXPO_OWNER !== easOwner) || (env.EXPO_PROJECT_ID && env.EXPO_PROJECT_ID !== easProjectId)) {
    throw new Error('EXPO_OWNER and EXPO_PROJECT_ID must match the dedicated DARB Expo project');
  }
}

export function validateAndroidRelease(env: NodeJS.ProcessEnv) {
  assertProjectIdentity(env);
  const api = URL.parse(env.EXPO_PUBLIC_API_URL ?? '');
  if (!api || api.protocol !== 'https:' || api.username || api.password || api.search || api.hash ||
      !/^\/v1\/?$/.test(api.pathname) || !api.hostname.includes('.') ||
      /(?:^|\.)(?:localhost|local|invalid)$/.test(api.hostname) || /^\d+\.\d+\.\d+\.\d+$/.test(api.hostname)) {
    throw new Error('Set EXPO_PUBLIC_API_URL to the approved public HTTPS API ending in /v1');
  }
}

const releaseBuild = process.env.EAS_BUILD === 'true' && ['apk','production'].includes(process.env.EAS_BUILD_PROFILE ?? '');
if (releaseBuild) validateAndroidRelease(process.env);
else assertProjectIdentity(process.env);
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config, name: 'DARB | درب', slug: 'darb', scheme: 'darb', version: '0.2.0', icon: './assets/icon.png',
  userInterfaceStyle: 'automatic', orientation: 'portrait',
  owner: easOwner,
  ios: { bundleIdentifier: applicationId, supportsTablet: true },
  android: {
    package: applicationId,
    adaptiveIcon: { backgroundColor: '#D62839', foregroundImage: './assets/adaptive.png' },
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON,
    blockedPermissions: ['android.permission.RECORD_AUDIO'],
  },
  plugins: [
    'expo-router', 'expo-secure-store', 'expo-dev-client',
    ['expo-splash-screen', { image: './assets/adaptive.png', imageWidth: 160, backgroundColor: '#202124' }],
    ['expo-notifications', { defaultChannel: 'trips' }],
    ['expo-camera', { cameraPermission: 'Allow DARB to scan bus tickets and take document photos.', recordAudioAndroid: false }],
    ['expo-location', {
      locationAlwaysAndWhenInUsePermission: 'Share your bus location during a driver trip you have started.',
      isIosBackgroundLocationEnabled: true, isAndroidBackgroundLocationEnabled: true, isAndroidForegroundServiceEnabled: true,
    }],
  ],
  extra: { supportsRTL: true, eas: { projectId: easProjectId } },
});
