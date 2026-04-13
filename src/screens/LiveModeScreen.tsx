import { useCallback, useEffect, useRef, useState } from 'react';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  getCanDrawOverlays,
  getIsAccessibilityServiceEnabled,
  getNativeLiveModeEnabled,
  hideNativeReplyBubble,
  isAccessibilityBridgeAvailable,
  onWhatsAppMessage,
  openAccessibilitySettings,
  openOverlayPermissionSettings,
  setNativeLiveModeEnabled,
  showNativeReplyBubble,
} from '../native/accessibilityBridge';
import type { LiveModeScreenProps } from '../navigation/types';
import type { ContactKnowledge } from '../types';
import { generateLiveReply } from '../utils/gemini';
import { resolveAppUserDisplayName } from '../utils/inferChatParticipant';
import { getContact, getKnowledge } from '../utils/supabase';
import { resetLiveModeDebounce, shouldProcessMessage } from '../live/liveModeManager';

export function LiveModeScreen({ route }: LiveModeScreenProps) {
  const { contactId } = route.params;

  const [contactName, setContactName] = useState('');
  const [appUserName, setAppUserName] = useState('You');
  const [profile, setProfile] = useState<ContactKnowledge | null>(null);
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [a11yEnabled, setA11yEnabled] = useState<boolean | null>(null);
  const [overlayOk, setOverlayOk] = useState<boolean | null>(null);

  const inFlight = useRef(false);

  const load = useCallback(async () => {
    const [c, k] = await Promise.all([getContact(contactId), getKnowledge(contactId)]);
    setContactName(c?.name ?? '');
    setProfile(k);
  }, [contactId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !isAccessibilityBridgeAvailable()) return;
    let cancelled = false;
    (async () => {
      const [a, o, nativeStarted] = await Promise.all([
        getIsAccessibilityServiceEnabled(),
        getCanDrawOverlays(),
        getNativeLiveModeEnabled(),
      ]);
      if (!cancelled) {
        setA11yEnabled(a);
        setOverlayOk(o);
        setStarted(nativeStarted);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [started]);

  useEffect(() => {
    if (!started || Platform.OS !== 'android') {
      return;
    }
    if (!profile) {
      return;
    }

    const unsubscribe = onWhatsAppMessage(async (rawText) => {
      if (!shouldProcessMessage(rawText)) return;
      if (inFlight.current) return;
      inFlight.current = true;
      setBusy(true);
      try {
        const reply = await generateLiveReply(rawText, contactName, profile, appUserName);
        await showNativeReplyBubble(reply);
      } catch (e) {
        Alert.alert('Error', e instanceof Error ? e.message : 'Could not generate reply');
      } finally {
        setBusy(false);
        inFlight.current = false;
      }
    });

    return () => {
      unsubscribe();
      void hideNativeReplyBubble();
      resetLiveModeDebounce();
    };
  }, [started, profile, contactName, appUserName]);

  useEffect(() => {
    if (!started) {
      void hideNativeReplyBubble();
      resetLiveModeDebounce();
    }
  }, [started]);

  const onToggle = async () => {
    if (Platform.OS !== 'android') {
      Alert.alert('Android only', 'Live Mode uses Android Accessibility and overlay.');
      return;
    }
    if (!isAccessibilityBridgeAvailable()) {
      const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
      Alert.alert(
        'Live Mode needs a full Android build',
        inExpoGo
          ? 'Expo Go does not include ChatGenie’s accessibility features. From your project folder run:\n\nnpx expo run:android\n\nThen open the installed “ChatGenie” app (not Expo Go).'
          : 'The native accessibility module did not load. Reinstall the app with npx expo run:android, or clean and rebuild in Android Studio.'
      );
      return;
    }
    if (started) {
      await setNativeLiveModeEnabled(false);
      setStarted(false);
      return;
    }
    if (!profile) {
      Alert.alert('Import required', 'Import a chat for this contact before Live Mode.');
      return;
    }

    const [a11y, overlay] = await Promise.all([
      getIsAccessibilityServiceEnabled(),
      getCanDrawOverlays(),
    ]);
    setA11yEnabled(a11y);
    setOverlayOk(overlay);

    if (!a11y || !overlay) {
      Alert.alert(
        'Permissions',
        [
          !a11y ? 'Turn on ChatGenie in Accessibility settings.' : null,
          !overlay ? 'Allow ChatGenie to display over other apps.' : null,
        ]
          .filter(Boolean)
          .join('\n'),
        [
          { text: 'Accessibility', onPress: () => openAccessibilitySettings() },
          { text: 'Overlay', onPress: () => openOverlayPermissionSettings() },
          { text: 'OK' },
        ]
      );
      return;
    }

    await setNativeLiveModeEnabled(true);
    setStarted(true);
  };

  if (Platform.OS !== 'android') {
    return (
      <View style={styles.wrap}>
        <ScrollView contentContainerStyle={styles.inner}>
          <Text style={styles.title}>{contactName || 'Live mode'}</Text>
          <Text style={styles.note}>Live Mode is available on Android only.</Text>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <ScrollView contentContainerStyle={styles.inner}>
        <Text style={styles.title}>{contactName || 'Live mode'}</Text>
        <Text style={styles.note}>
          When Live Mode is on, ChatGenie reads WhatsApp chat content using Android Accessibility
          (WhatsApp only), generates a reply with Gemini, and shows a draggable bubble over other
          apps. Tap the bubble to copy the reply.
        </Text>

        {!isAccessibilityBridgeAvailable() ? (
          <Text style={styles.warn}>
            {Constants.executionEnvironment === ExecutionEnvironment.StoreClient
              ? 'You are in Expo Go. Live Mode only works in the ChatGenie app built on your machine. Run npx expo run:android and use that install.'
              : 'Native Live Mode support is not available in this build. Use npx expo run:android or a release APK that includes custom native code.'}
          </Text>
        ) : null}

        {a11yEnabled === false ? (
          <Text style={styles.warn}>Accessibility: off — enable ChatGenie in system settings.</Text>
        ) : null}
        {overlayOk === false ? (
          <Text style={styles.warn}>Overlay: off — allow display over other apps.</Text>
        ) : null}

        <Pressable style={[styles.btn, started && styles.btnActive]} onPress={onToggle}>
          <Text style={styles.btnText}>{started ? 'Stop Live Mode' : 'Start Live Mode'}</Text>
        </Pressable>

        <Pressable style={styles.link} onPress={() => openAccessibilitySettings()}>
          <Text style={styles.linkText}>Open Accessibility settings</Text>
        </Pressable>
        <Pressable style={styles.link} onPress={() => openOverlayPermissionSettings()}>
          <Text style={styles.linkText}>Open Display over apps settings</Text>
        </Pressable>

        {busy ? (
          <View style={styles.row}>
            <ActivityIndicator color="#6366f1" />
            <Text style={styles.working}>Generating reply…</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: '#fafafa',
  },
  inner: {
    padding: 20,
    paddingBottom: 48,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#18181b',
    marginBottom: 12,
  },
  note: {
    fontSize: 15,
    color: '#52525b',
    lineHeight: 22,
    marginBottom: 16,
  },
  warn: {
    fontSize: 14,
    color: '#b45309',
    marginBottom: 10,
    lineHeight: 20,
  },
  btn: {
    backgroundColor: '#6366f1',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  btnActive: {
    backgroundColor: '#4f46e5',
  },
  btnText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '700',
  },
  link: {
    marginTop: 14,
    paddingVertical: 6,
  },
  linkText: {
    color: '#6366f1',
    fontSize: 15,
    fontWeight: '600',
  },
  working: {
    marginLeft: 10,
    fontSize: 14,
    color: '#6366f1',
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
  },
});
