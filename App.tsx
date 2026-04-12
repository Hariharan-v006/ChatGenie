import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { Session } from '@supabase/supabase-js';
import type { RootStackParamList } from './src/navigation/types';
import { HomeScreen } from './src/screens/HomeScreen';
import { ImportScreen } from './src/screens/ImportScreen';
import { LiveModeScreen } from './src/screens/LiveModeScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { ContactAnalysisScreen } from './src/screens/ContactAnalysisScreen';
import { SmartReplyScreen } from './src/screens/SmartReplyScreen';
import supabase from './src/utils/supabase';

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function App() {
  const [sessionReady, setSessionReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!cancelled) {
        setSession(data.session);
        setSessionReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => subscription.unsubscribe();
  }, []);

  return (
    <SafeAreaProvider>
      {!sessionReady ? (
        <View style={styles.boot}>
          <ActivityIndicator size="large" color="#6366f1" />
        </View>
      ) : !session ? (
        <LoginScreen />
      ) : (
        <NavigationContainer>
          <Stack.Navigator
            initialRouteName="Home"
            screenOptions={{
              headerShadowVisible: false,
              headerStyle: { backgroundColor: '#fafafa' },
              headerTintColor: '#18181b',
              contentStyle: { backgroundColor: '#fafafa' },
            }}
          >
            <Stack.Screen name="Home" component={HomeScreen} options={{ title: 'ChatGenie' }} />
            <Stack.Screen name="Import" component={ImportScreen} options={{ title: 'Import' }} />
            <Stack.Screen
              name="SmartReply"
              component={SmartReplyScreen}
              options={{ title: 'Smart reply' }}
            />
            <Stack.Screen
              name="LiveMode"
              component={LiveModeScreen}
              options={{ title: 'Live mode' }}
            />
            <Stack.Screen
              name="Analysis"
              component={ContactAnalysisScreen}
              options={{ title: 'Chat insights' }}
            />
          </Stack.Navigator>
        </NavigationContainer>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fafafa',
  },
});
