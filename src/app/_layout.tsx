import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { applyUpdateNow } from '../lib/appUpdate';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { IgBridgeProvider } from '../lib/instagram/IgBridge';
import { StoreProvider } from '../lib/localStore';

export default function RootLayout() {
  useEffect(() => {
    applyUpdateNow();
  }, []);
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <IgBridgeProvider>
          <StatusBar style="light" />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000' } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="player" options={{ animation: 'slide_from_right' }} />
          </Stack>
        </IgBridgeProvider>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
