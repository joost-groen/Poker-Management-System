import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Must be unique on your Apple Developer account; change before the first TestFlight upload.
  appId: 'com.pokerbank.app',
  appName: 'Poker Bank',
  webDir: 'dist',
  ios: {
    // The page handles safe areas itself (viewport-fit=cover + env(safe-area-inset-*)).
    contentInset: 'never',
  },
};

export default config;
