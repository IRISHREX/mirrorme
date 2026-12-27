import { EventEmitter, requireOptionalNativeModule } from 'expo-modules-core';

export type MirrorStatus =
  | 'idle'
  | 'connected'
  | 'requesting'
  | 'mirroring'
  | 'paused'
  | 'stopped'
  | 'error';

export type AudioMode = 'phone' | 'laptop' | 'both';

export interface StartMirrorOptions {
  host?: string;
  port?: number;
  token?: string;
  wsUrl?: string;
  hostMode?: 'client' | 'lan-server';
  deviceName?: string;
  fps?: number;
  quality?: number;
  maxWidth?: number;
  audioMode?: AudioMode;
}

export interface HostIdentity {
  deviceId: string;
  hostToken: string;
  deviceName: string;
  localIp: string;
  lanPort: number;
}

export interface TrustedController {
  peerId: string;
  peerName: string;
  trustToken: string;
  controlGranted: boolean;
  lastSeenAt: number;
}

export interface MirrorStatusEvent {
  state: MirrorStatus;
  message?: string;
}

export interface ControlRequestEvent {
  fromName: string;
  peerId?: string;
  trustToken?: string;
}

export interface ControlStateEvent {
  allowed: boolean;
  reason?: string;
}

export interface AccessibilityStatusEvent {
  enabled: boolean;
}

interface NativeScreenMirrorModule {
  startMirroring(options: StartMirrorOptions): Promise<boolean>;
  stopMirroring(): Promise<void>;
  pauseMirroring(): Promise<void>;
  resumeMirroring(): Promise<void>;
  updateConfig(fps: number, quality: number, maxWidth: number): Promise<void>;
  setAudioMode(mode: AudioMode): Promise<void>;
  isMirroring(): boolean;
  isAccessibilityEnabled(): boolean;
  openAccessibilitySettings(): Promise<void>;
  setRemoteControlAllowed(allowed: boolean, reason?: string): Promise<void>;
  isRemoteControlAllowed(): boolean;
  getHostIdentity(): HostIdentity;
  regenerateHostToken(): string;
  getTrustedControllers(): TrustedController[];
  revokeTrustedController(peerId: string): Promise<void>;
  removeTrustedController(peerId: string): Promise<void>;
}

const NativeModule = requireOptionalNativeModule<NativeScreenMirrorModule>('ScreenMirror');
const emitter = NativeModule ? new EventEmitter(NativeModule as any) : null;

export function isNativeMirrorAvailable(): boolean {
  return NativeModule !== null;
}

export function addStatusListener(listener: (event: MirrorStatusEvent) => void) {
  if (!emitter) return null;
  return (emitter as any).addListener('onStatusChange', listener) as { remove: () => void };
}

export function addControlRequestListener(listener: (event: ControlRequestEvent) => void) {
  if (!emitter) return null;
  return (emitter as any).addListener('onControlRequest', listener) as { remove: () => void };
}

export function addControlStateListener(listener: (event: ControlStateEvent) => void) {
  if (!emitter) return null;
  return (emitter as any).addListener('onControlStateChange', listener) as { remove: () => void };
}

export function addAccessibilityStatusListener(listener: (event: AccessibilityStatusEvent) => void) {
  if (!emitter) return null;
  return (emitter as any).addListener('onAccessibilityChange', listener) as { remove: () => void };
}

const ScreenMirror: NativeScreenMirrorModule = NativeModule ?? {
  async startMirroring() {
    throw new Error(
      'Native ScreenMirror module is unavailable. Please install the Biomechasoft Control EAS APK build.'
    );
  },
  async stopMirroring() {},
  async pauseMirroring() {},
  async resumeMirroring() {},
  async updateConfig() {},
  async setAudioMode() {},
  isMirroring() {
    return false;
  },
  isAccessibilityEnabled() {
    return false;
  },
  async openAccessibilitySettings() {},
  async setRemoteControlAllowed() {},
  isRemoteControlAllowed() {
    return false;
  },
  getHostIdentity() {
    return { deviceId: '000000000', hostToken: '', deviceName: 'Android Phone', localIp: '127.0.0.1', lanPort: 4790 };
  },
  regenerateHostToken() {
    return '';
  },
  getTrustedControllers() {
    return [];
  },
  async revokeTrustedController() {},
  async removeTrustedController() {},
};

export default ScreenMirror;
