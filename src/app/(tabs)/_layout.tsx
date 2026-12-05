import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';

type Icon = keyof typeof Ionicons.glyphMap;
const icon = (on: Icon, off: Icon) => ({ color, focused }: { color: any; focused: boolean }) => (
  <Ionicons name={focused ? on : off} size={26} color={color} />
);

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: '#000', borderTopColor: '#1a1a1a' },
        tabBarActiveTintColor: '#fff',
        tabBarInactiveTintColor: '#777',
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Offline', tabBarIcon: icon('film', 'film-outline') }} />
      <Tabs.Screen name="saved" options={{ title: 'Saved', tabBarIcon: icon('bookmark', 'bookmark-outline') }} />
      <Tabs.Screen name="notes" options={{ title: 'Notes', tabBarIcon: icon('document-text', 'document-text-outline') }} />
      <Tabs.Screen name="library" options={{ title: 'Library', tabBarIcon: icon('heart', 'heart-outline') }} />
    </Tabs>
  );
}
