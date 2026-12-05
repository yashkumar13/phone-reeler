import { Platform, ToastAndroid } from 'react-native';

export function toast(msg: string) {
  if (Platform.OS === 'android') ToastAndroid.show(msg, ToastAndroid.SHORT);
  else console.log('[toast]', msg);
}
