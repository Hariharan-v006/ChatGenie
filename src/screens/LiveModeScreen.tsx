import { useCallback, useEffect, useRef, useState } from 'react';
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
  hideNativeReplyBubble,
  isAccessibilityBridgeAvailable,
  onWhatsAppMessage,
  openAccessibilitySettings,
  openOverlayPermissionSettings,
  showNativeReplyBubble,
} from '../native/accessibilityBridge';
import type { LiveModeScreenProps } from '../navigation/types';
import type { ContactKnowledge } from '../types';
import { generateLiveReply } from '../utils/gemini';
import { inferAppUserNameInChat } from '../utils/participantNames';
import { getContact, getKnowledge, getRecentMessages } from '../utils/supabase';
import { resetLiveModeDebounce, shouldProcessMessage } from '../live/liveModeManager';

export function LiveModeScreen({ route }: LiveModeScreenProps) {
  const { contactId } = route.params;

  const [contactName, setContactName] = useState('');
  const [appUserChatName, setAppUserChatName] = useState('You');
  const [profile, setProfile] = useState<ContactKnowledge | null>(null);
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [a11yEnabled, setA11yEnabled] = useState<boolean | null>(null);
  const [overlayOk, setOverlayOk] = useState<boolean | null>(null);

  const inFlight = useRef(false);

  const load = useCallback(async () => {
    const [c, k, msgs] = await Promise.all([
      getContact(contactId),
      getKnowledge(contactId),
      getRecentMessages(contactId, 200),
    ]);
    const nm = c?.name ?? '';
    setContactName(nm);
    setAppUserChatName(
      (c?.viewer_chat_label && c.viewer_chat_label.trim()) || inferAppUserNameInChat(msgs, nm)
    );
    setProfile(k);
  }, [contactId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !isAccessibilityBridgeAvailable()) return;
    let cancelled = false;
    (async () => {
      const [a, o] = await Promise.all([getIsAccessibilityServiceEnabled(), getCanDrawOverlays()]);
      if (!cancelled) {
        setA11yEnabled(a);
        setOverlayOk(o);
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
        const reply = await generateLiveReply(rawText, contactName, appUserChatName, profile);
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
  }, [started, profile, contactName, appUserChatName]);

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
      Alert.alert('Unavailable', 'Native bridge not loaded. Use a development build.');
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

    setStarted((s) => !s);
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
