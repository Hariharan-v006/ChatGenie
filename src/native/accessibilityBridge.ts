import { NativeEventEmitter, NativeModules, Platform } from 'react-native';

type AccessibilityBridgeNative = {
  showReplyBubble: (text: string) => void;
  hideReplyBubble: () => void;
  openAccessibilitySettings: () => void;
  openOverlayPermissionSettings: () => void;
  canDrawOverlays: () => Promise<boolean>;
  isAccessibilityServiceEnabled: () => Promise<boolean>;
  setLiveModeEnabled: (enabled: boolean) => void;
  getLiveModeEnabled: () => Promise<boolean>;
  addListener: (event: string) => void;
  removeListeners: (count: number) => void;
};

const Native = NativeModules.AccessibilityBridge as AccessibilityBridgeNative | undefined;

const emitter = Native ? new NativeEventEmitter(Native as unknown as AccessibilityBridgeNative) : null;

export type WhatsAppMessageEvent = { text: string };

/**
 * Subscribe to WhatsApp message text detected by {@link ChatGenieAccessibilityService}.
 * @returns unsubscribe function
 */
export function onWhatsAppMessage(handler: (text: string) => void): () => void {
  if (Platform.OS !== 'android' || !emitter) {
    return () => {};
  }
  const sub = emitter.addListener('onWhatsAppMessage', (payload: WhatsAppMessageEvent | string) => {
    const text = typeof payload === 'string' ? payload : payload?.text;
    if (typeof text === 'string' && text.trim().length > 0) {
      handler(text.trim());
    }
  });
  return () => sub.remove();
}

export async function showNativeReplyBubble(text: string): Promise<void> {
  if (Platform.OS !== 'android' || !Native?.showReplyBubble) return;
  Native.showReplyBubble(text);
}

export async function hideNativeReplyBubble(): Promise<void> {
  if (Platform.OS !== 'android' || !Native?.hideReplyBubble) return;
  Native.hideReplyBubble();
}

export function openAccessibilitySettings(): void {
  Native?.openAccessibilitySettings?.();
}

export function openOverlayPermissionSettings(): void {
  Native?.openOverlayPermissionSettings?.();
}

export async function getCanDrawOverlays(): Promise<boolean> {
  if (Platform.OS !== 'android' || !Native?.canDrawOverlays) return false;
  try {
    return await Native.canDrawOverlays();
  } catch {
    return false;
  }
}

export async function getIsAccessibilityServiceEnabled(): Promise<boolean> {
  if (Platform.OS !== 'android' || !Native?.isAccessibilityServiceEnabled) return false;
  try {
    return await Native.isAccessibilityServiceEnabled();
  } catch {
    return false;
  }
}

export async function setNativeLiveModeEnabled(enabled: boolean): Promise<void> {
  if (Platform.OS !== 'android' || !Native?.setLiveModeEnabled) return;
  Native.setLiveModeEnabled(enabled);
}

export async function getNativeLiveModeEnabled(): Promise<boolean> {
  if (Platform.OS !== 'android' || !Native?.getLiveModeEnabled) return false;
  try {
    return await Native.getLiveModeEnabled();
  } catch {
    return false;
  }
}

export function isAccessibilityBridgeAvailable(): boolean {
  return Platform.OS === 'android' && Native != null;
}
