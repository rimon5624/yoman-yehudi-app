import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rimon.yomanyehudi',
  appName: 'יומן יהודי',
  webDir: 'dist',
  android: { allowMixedContent: false },
  plugins: {
    LocalNotifications: { smallIcon: 'ic_stat_notify', iconColor: '#1F4E8C' },
  },
};
export default config;
