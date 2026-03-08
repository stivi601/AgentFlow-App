import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { Platform } from 'react-native';

const firebaseConfig = {
  apiKey: 'AIzaSyArD0_y7kgHOOvFOff6W3RFLSYc6zqVEng',
  authDomain: 'agentflow-saas.firebaseapp.com',
  projectId: 'agentflow-saas',
  storageBucket: 'agentflow-saas.firebasestorage.app',
  messagingSenderId: '1047134120780',
  appId: '1:1047134120780:web:c1ff64fb5233f2b43dfde9',
};

const app = initializeApp(firebaseConfig);

let auth: ReturnType<typeof getAuth>;

if (Platform.OS === 'web') {
  auth = getAuth(app);
} else {
  const firebaseAuth = require('firebase/auth');
  const AsyncStorage = require('@react-native-async-storage/async-storage').default;

  if (firebaseAuth.initializeAuth && firebaseAuth.getReactNativePersistence) {
    auth = firebaseAuth.initializeAuth(app, {
      persistence: firebaseAuth.getReactNativePersistence(AsyncStorage),
    });
  } else {
    // Fallback if specific native persist is not found in this SDK version
    auth = getAuth(app);
  }
}

export { auth };
export const db = getFirestore(app);
export const storage = getStorage(app);

export default app;
