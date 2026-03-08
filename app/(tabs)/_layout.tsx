import React from 'react';
import { Tabs } from 'expo-router';
import { View, StyleSheet } from 'react-native';
import { Colors } from '@/constants/Colors';

function TabIcon({ name, color, focused }: { name: string; color: string; focused: boolean }) {
  const icons: Record<string, string> = {
    hoy: '📋',
    asistente: '🤖',
    ramas: '🌳',
    calendario: '📅',
    reunion: '🎙️',
    config: '⚙️',
  };

  return (
    <View style={[styles.iconContainer, focused && styles.iconFocused]}>
      <View style={styles.iconText}>
        <View style={{ alignItems: 'center' }}>
          <View style={styles.emojiWrap}>
            <React.Fragment>
              {React.createElement(
                require('react-native').Text,
                { style: { fontSize: 22 } },
                icons[name] || '📋'
              )}
            </React.Fragment>
          </View>
        </View>
      </View>
    </View>
  );
}

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.textMuted,
        tabBarStyle: styles.tabBar,
        tabBarLabelStyle: styles.tabLabel,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Hoy',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="hoy" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="asistente"
        options={{
          title: 'Asistente',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="asistente" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="ramas"
        options={{
          title: 'Ramas',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="ramas" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="calendario"
        options={{
          title: 'Calendario',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="calendario" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="reunion"
        options={{
          title: 'Reunión',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="reunion" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="config"
        options={{
          title: 'Config',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="config" color={color} focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: Colors.surface,
    borderTopColor: Colors.border,
    borderTopWidth: 1,
    height: 70,
    paddingBottom: 8,
    paddingTop: 8,
    elevation: 0,
    shadowOpacity: 0,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 40,
    height: 32,
  },
  iconFocused: {
    transform: [{ scale: 1.1 }],
  },
  iconText: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiWrap: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
