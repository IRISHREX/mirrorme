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
  deviceName?: string;
  fps?: number;
  quality?: number;
  maxWidth?: number;
  audioMode?: AudioMode;
}

export interface MirrorStatusEvent {
  state: MirrorStatus;
  message?: string;
}

interface NativeScreenMirrorModule {
  startMirroring(options: StartMirrorOptions): Promise<boolean>;
  stopMirroring(): Promise<void>;
  pauseMirroring(): Promise<void>;
  resumeMirroring(): Promise<void>;
  updateConfig(fps: number, quality: number, maxWidth: number): Promise<void>;
  setAudioMode(mode: AudioMode): Promise<void>;
  isMirroring(): boolean;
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

const ScreenMirror: NativeScreenMirrorModule = NativeModule ?? {
  async startMirroring() {
    throw new Error(
      'Native ScreenMirror module is unavailable. Please install the Biomechasoft EAS APK build.'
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
};

export default ScreenMirror;
