import { DarkTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import 'react-native-reanimated';

import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { BranchProvider } from '@/contexts/BranchContext';
import { TimeTrackingProvider } from '@/contexts/TimeTrackingContext';
import { Colors } from '@/constants/Colors';
import { db } from '@/config/firebase';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform, Alert } from 'react-native';

import LoginScreen from './login';
import OnboardingScreen from './onboarding';

export {
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

SplashScreen.preventAutoHideAsync();

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true
  }),
});

// Custom dark theme matching our design system
const AgentFlowDark = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: '#6C5CE7',
    background: '#0D0D0F',
    card: '#1A1A2E',
    text: '#FFFFFF',
    border: '#2A2A40',
    notification: '#FF4757',
  },
};

function RootNavigator() {
  const { user, loading: authLoading } = useAuth();
  const [checkingOnboarding, setCheckingOnboarding] = useState(true);
  const [onboardingDone, setOnboardingDone] = useState(false);

  useEffect(() => {
    if (!user) {
      setCheckingOnboarding(false);
      setOnboardingDone(false);
      return;
    }
    const unsub = onSnapshot(doc(db, 'users', user.uid), (snap) => {
      if (snap.exists() && snap.data().onboarding_completado) {
        setOnboardingDone(true);
      }
      setCheckingOnboarding(false);
    }, (err) => {
      console.error('Error checking onboarding:', err);
      setCheckingOnboarding(false);
    });
    return unsub;
  }, [user]);

  // Request Notification Permissions & token
  useEffect(() => {
    async function registerForPushNotificationsAsync() {
      try {
        if (!user) return;
        // Skip entirely on web — push tokens are mobile-only
        if (Platform.OS === 'web') return;

        let token;

        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync('default', {
            name: 'default',
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: '#FF231F7C',
          });
        }

        if (!Device.isDevice) {
          console.log('Must use physical device for Push Notifications');
          return;
        }

        const { status: existingStatus } = await Notifications.getPermissionsAsync();
        let finalStatus = existingStatus;
        if (existingStatus !== 'granted') {
          const { status } = await Notifications.requestPermissionsAsync();
          finalStatus = status;
        }
        if (finalStatus !== 'granted') {
          console.log('Push notifications permission not granted');
          return;
        }

        try {
          const projectId =
            Constants?.expoConfig?.extra?.eas?.projectId ??
            (Constants as any)?.easConfig?.projectId;
          token = await Notifications.getExpoPushTokenAsync({
            projectId: projectId || undefined,
          });
        } catch (e: any) {
          console.warn('Could not get push token (expected in dev):', e?.message);
          return;
        }

        if (token?.data) {
          await setDoc(doc(db, 'users', user.uid), {
            pushTokens: token.data
          }, { merge: true });
        }
      } catch (e) {
        // Silently fail — notifications are non-critical
        console.warn('Notification registration skipped:', e);
      }
    }

    const timer = setTimeout(() => {
      registerForPushNotificationsAsync();
    }, 2000);

    return () => clearTimeout(timer);
  }, [user]);

  if (authLoading || checkingOnboarding) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator color={Colors.primary} size="large" />
      </View>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  if (!onboardingDone) {
    return <OnboardingScreen />;
  }

  return (
    <Stack>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen
        name="meeting-detail"
        options={{
          presentation: 'modal',
          headerShown: false,
        }}
      />
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return (
    <AuthProvider>
      <BranchProvider>
        <TimeTrackingProvider>
          <ThemeProvider value={AgentFlowDark}>
            <StatusBar style="light" />
            <RootNavigator />
          </ThemeProvider>
        </TimeTrackingProvider>
      </BranchProvider>
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
