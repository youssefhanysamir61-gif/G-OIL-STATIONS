import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.jioil.stations',
  appName: 'محطات جي اويل',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    allowNavigation: [
      'ais-pre-cnce55enwgydhcncjqeo74-1035491862835.europe-west2.run.app',
      '*.firebaseapp.com',
      '*.googleapis.com',
      'accounts.google.com',
      'maps.google.com',
      'wa.me',
    ],
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#f8fafc',
  },
  plugins: {
    LocalNotifications: {
      iconColor: '#059669',
    },
  },
};

export default config;
