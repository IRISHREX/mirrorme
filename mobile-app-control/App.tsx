import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  PermissionsAndroid,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import ScreenMirror, {
  AudioMode,
  MirrorStatus,
  addAccessibilityStatusListener,
  addControlRequestListener,
  addControlStateListener,
  addStatusListener,
  isNativeMirrorAvailable,
} from './modules/screen-mirror/src';

type AppMode = 'local' | 'online';
type QualityPreset = 'fast' | 'balanced' | 'sharp';

interface LocalPairing {
  mode: 'local';
  host: string;
  port: number;
  token: string;
  name?: string;
}

interface OnlinePairing {
  mode: 'online';
  relayUrl: string;
  code: string;
  pin: string;
  name?: string;
}

type PairingTarget = LocalPairing | OnlinePairing;

const PRESETS: Record<QualityPreset, { label: string; fps: number; quality: number; maxWidth: number }> = {
  fast: { label: 'Fast', fps: 20, quality: 50, maxWidth: 540 },
  balanced: { label: 'Balanced', fps: 15, quality: 65, maxWidth: 720 },
  sharp: { label: 'Safe HD', fps: 10, quality: 70, maxWidth: 1080 },
};

const AUDIO_MODES: { key: AudioMode; label: string; desc: string }[] = [
  { key: 'phone', label: 'Phone', desc: 'Silent on laptop' },
  { key: 'laptop', label: 'Laptop', desc: 'Stream sound' },
  { key: 'both', label: 'Both', desc: 'Phone + Laptop' },
];

function parsePairingString(raw: string): PairingTarget | null {
  try {
    const parsed = JSON.parse(raw.trim());
    if (
      parsed &&
      parsed.mode === 'online' &&
      typeof parsed.relayUrl === 'string' &&
      typeof parsed.code === 'string' &&
      typeof parsed.pin === 'string'
    ) {
      return {
        mode: 'online',
        relayUrl: parsed.relayUrl.trim(),
        code: String(parsed.code).replace(/\D/g, ''),
        pin: parsed.pin.trim(),
        name: parsed.name || 'Remote Laptop',
      };
    }
    if (parsed && typeof parsed.host === 'string' && parsed.port && typeof parsed.token === 'string') {
      return {
        mode: 'local',
        host: parsed.host.trim(),
        port: Number(parsed.port),
        token: parsed.token.trim(),
        name: parsed.name || 'Laptop',
      };
    }
  } catch {
    return null;
  }
  return null;
}

function buildOnlineWsUrl(relayUrl: string, code: string, pin: string, deviceName: string): string {
  const base = relayUrl.trim().replace(/\/+$/, '');
  const withScheme = base.startsWith('ws://') || base.startsWith('wss://') ? base : `wss://${base}`;
  const path = withScheme.endsWith('/relay') ? withScheme : `${withScheme}/relay`;
  const cleanCode = code.replace(/\D/g, '');
  return `${path}?role=sender&code=${encodeURIComponent(cleanCode)}&pin=${encodeURIComponent(
    pin.trim()
  )}&device=${encodeURIComponent(deviceName)}`;
}

export default function App() {
  const [permission, requestPermission] = useCameraPermissions();
  const [appMode, setAppMode] = useState<AppMode>('local');
  const [scanning, setScanning] = useState(false);
  const [pairing, setPairing] = useState<PairingTarget | null>(null);
  const [status, setStatus] = useState<MirrorStatus>('idle');
  const [statusMsg, setStatusMsg] = useState('Scan the QR code on Biomechasoft GUI to connect.');
  const [preset, setPreset] = useState<QualityPreset>('balanced');
  const [audioMode, setAudioMode] = useState<AudioMode>('both');
  const [accessibilityEnabled, setAccessibilityEnabled] = useState(false);
  const [controlAllowed, setControlAllowed] = useState(false);
  const [controlHelperName, setControlHelperName] = useState('');

  // Local manual inputs
  const [showManual, setShowManual] = useState(false);
  const [manualHost, setManualHost] = useState('');
  const [manualPort, setManualPort] = useState('4789');
  const [manualToken, setManualToken] = useState('');

  // Online relay inputs
  const [relayUrl, setRelayUrl] = useState('wss://biomechasoft-relay.onrender.com');
  const [sessionCode, setSessionCode] = useState('');
  const [sessionPin, setSessionPin] = useState('');

  const scanLocked = useRef(false);

  useEffect(() => {
    const refreshA11y = () => {
      try {
        setAccessibilityEnabled(ScreenMirror.isAccessibilityEnabled());
        setControlAllowed(ScreenMirror.isRemoteControlAllowed());
      } catch {}
    };
    refreshA11y();

    const sub = addStatusListener((event) => {
      setStatus(event.state);
      if (event.message) setStatusMsg(event.message);
    });
    const reqSub = addControlRequestListener((event) => {
      const fromName = event.fromName || 'Helper';
      Alert.alert(
        'Remote Control Request',
        `${fromName} is asking to control your phone screen (taps, swipes, Back/Home, typing).\n\nYou can revoke control anytime from this app or the notification.`,
        [
          {
            text: 'Deny',
            style: 'cancel',
            onPress: () => {
              void ScreenMirror.setRemoteControlAllowed(false, 'denied');
            },
          },
          {
            text: 'Allow Control',
            style: 'destructive',
            onPress: () => {
              setControlHelperName(fromName);
              void ScreenMirror.setRemoteControlAllowed(true, 'allowed');
            },
          },
        ],
        { cancelable: false }
      );
    });
    const ctrlSub = addControlStateListener((event) => {
      setControlAllowed(event.allowed);
      if (!event.allowed) {
        setControlHelperName('');
      }
      if (event.reason) {
        setStatusMsg(event.reason);
      }
    });
    const a11ySub = addAccessibilityStatusListener((event) => {
      setAccessibilityEnabled(event.enabled);
    });
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') refreshA11y();
    });

    return () => {
      sub?.remove();
      reqSub?.remove();
      ctrlSub?.remove();
      a11ySub?.remove();
      appStateSub.remove();
    };
  }, []);

  const ensurePermissions = async (needsAudio: boolean) => {
    if (Platform.OS !== 'android') return;
    if (Platform.Version >= 33) {
      try {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      } catch {}
    }
    if (needsAudio) {
      try {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      } catch {}
    }
  };

  const triggerAllowAndMirror = async (target: PairingTarget) => {
    if (!isNativeMirrorAvailable()) {
      Alert.alert(
        'Native build required',
        'Install the Biomechasoft EAS APK build to use screen & audio sharing.'
      );
      return;
    }

    await ensurePermissions(audioMode !== 'phone');
    const cfg = PRESETS[preset];
    const deviceName = `Android ${Platform.Version}`;

    setStatus('requesting');
    setStatusMsg('Tap "Start now" / "Allow" on your phone to begin sharing...');

    try {
      if (target.mode === 'online') {
        const wsUrl = buildOnlineWsUrl(target.relayUrl, target.code, target.pin, deviceName);
        await ScreenMirror.startMirroring({
          wsUrl,
          deviceName,
          fps: cfg.fps,
          quality: cfg.quality,
          maxWidth: cfg.maxWidth,
          audioMode,
        });
      } else {
        await ScreenMirror.startMirroring({
          host: target.host,
          port: target.port,
          token: target.token,
          deviceName,
          fps: cfg.fps,
          quality: cfg.quality,
          maxWidth: cfg.maxWidth,
          audioMode,
        });
      }
    } catch (err: any) {
      setStatus('error');
      setStatusMsg(err?.message || 'Could not start screen sharing.');
    }
  };

  const openScanner = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        Alert.alert('Camera Permission Needed', 'Allow camera access to scan the QR code.');
        return;
      }
    }
    scanLocked.current = false;
    setScanning(true);
  };

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (scanLocked.current) return;
    const parsed = parsePairingString(result.data);
    if (!parsed) {
      scanLocked.current = true;
      Alert.alert(
        'Invalid QR Code',
        'Scan the QR code shown inside the Biomechasoft GUI on your laptop.',
        [{ text: 'Try Again', onPress: () => { scanLocked.current = false; } }]
      );
      return;
    }

    scanLocked.current = true;
    setScanning(false);
    setAppMode(parsed.mode);
    setPairing(parsed);
    if (parsed.mode === 'online') {
      setRelayUrl(parsed.relayUrl);
      setSessionCode(parsed.code);
      setSessionPin(parsed.pin);
    }
    setStatus('connected');
    setStatusMsg(`Paired (${parsed.mode === 'online' ? 'Online' : 'Local Wi-Fi'}). Requesting permission...`);
    void triggerAllowAndMirror(parsed);
  };

  const handleLocalManualConnect = () => {
    if (!manualHost.trim() || !manualToken.trim()) {
      Alert.alert('Missing Details', 'Enter both laptop IP address and token.');
      return;
    }
    const target: LocalPairing = {
      mode: 'local',
      host: manualHost.trim(),
      port: Number(manualPort.trim()) || 4789,
      token: manualToken.trim(),
      name: manualHost.trim(),
    };
    setPairing(target);
    setShowManual(false);
    void triggerAllowAndMirror(target);
  };

  const handleOnlineConnect = () => {
    const cleanCode = sessionCode.replace(/\D/g, '');
    if (!relayUrl.trim() || cleanCode.length < 6 || sessionPin.trim().length < 4) {
      Alert.alert('Missing Details', 'Enter Relay URL, 9-digit Session ID, and PIN.');
      return;
    }
    const target: OnlinePairing = {
      mode: 'online',
      relayUrl: relayUrl.trim(),
      code: cleanCode,
      pin: sessionPin.trim(),
      name: `Session ${cleanCode}`,
    };
    setPairing(target);
    void triggerAllowAndMirror(target);
  };

  const handleAudioModeChange = async (next: AudioMode) => {
    setAudioMode(next);
    if (next !== 'phone') {
      await ensurePermissions(true);
    }
    if (status === 'mirroring' || status === 'paused') {
      try {
        await ScreenMirror.setAudioMode(next);
      } catch {}
    }
  };

  const handlePresetChange = async (next: QualityPreset) => {
    setPreset(next);
    if (status === 'mirroring' || status === 'paused') {
      const cfg = PRESETS[next];
      try {
        await ScreenMirror.updateConfig(cfg.fps, cfg.quality, cfg.maxWidth);
      } catch {}
    }
  };

  const handleStop = async () => {
    try {
      await ScreenMirror.stopMirroring();
      setStatus('stopped');
      setStatusMsg('Sharing stopped.');
    } catch (err: any) {
      setStatusMsg(err?.message || 'Failed to stop.');
    }
  };

  const handlePauseToggle = async () => {
    try {
      if (status === 'paused') {
        await ScreenMirror.resumeMirroring();
      } else {
        await ScreenMirror.pauseMirroring();
      }
    } catch {}
  };

  const statusColor =
    status === 'mirroring'
      ? '#22c55e'
      : status === 'requesting' || status === 'paused' || status === 'connected'
      ? '#f59e0b'
      : status === 'error'
      ? '#ef4444'
      : '#64748b';

  const statusLabel =
    status === 'mirroring'
      ? 'Live'
      : status === 'paused'
      ? 'Paused'
      : status === 'requesting'
      ? 'Allow Prompt'
      : status === 'connected'
      ? 'Paired'
      : status === 'error'
      ? 'Error'
      : status === 'stopped'
      ? 'Stopped'
      : 'Ready';

  if (scanning) {
    return (
      <View style={styles.scannerRoot}>
        <StatusBar style="light" />
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={handleBarcodeScanned}
        />
        <View style={styles.scannerOverlay}>
          <Text style={styles.scannerTitle}>Scan Biomechasoft QR</Text>
          <View style={styles.scannerFrame} />
          <Text style={styles.scannerHint}>
            Works for both Local Wi-Fi and Online Relay QR codes.
          </Text>
          <Pressable style={styles.cancelScanBtn} onPress={() => setScanning(false)}>
            <Text style={styles.cancelScanText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Biomechasoft Control</Text>
            <Text style={styles.subtitle}>Screen Share + Consent Remote Control</Text>
          </View>
          <View style={styles.statusPill}>
            <View style={[styles.dot, { backgroundColor: statusColor }]} />
            <Text style={styles.statusText}>{statusLabel}</Text>
          </View>
        </View>

        {controlAllowed && (
          <View style={styles.controlBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.controlBannerTitle}>REMOTE CONTROL ACTIVE</Text>
              <Text style={styles.controlBannerSub}>
                {controlHelperName ? `${controlHelperName} can touch & type.` : 'Helper can touch & type.'}
              </Text>
            </View>
            <Pressable
              style={styles.revokeBtn}
              onPress={() => void ScreenMirror.setRemoteControlAllowed(false, 'Revoked on phone')}
            >
              <Text style={styles.revokeBtnText}>Stop Ctrl</Text>
            </Pressable>
          </View>
        )}

        {/* Remote Control Accessibility Setup Card */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardLabel}>REMOTE CONTROL (CONSENT)</Text>
            <View style={styles.a11yPill}>
              <View
                style={[
                  styles.dot,
                  { backgroundColor: accessibilityEnabled ? '#22c55e' : '#f59e0b' },
                ]}
              />
              <Text style={styles.a11yPillText}>
                {accessibilityEnabled ? 'Ready' : 'Disabled'}
              </Text>
            </View>
          </View>
          <Text style={styles.a11yDesc}>
            {accessibilityEnabled
              ? 'Accessibility is enabled. Mirroring still starts view-only until you tap Allow Control.'
              : 'Enable Biomechasoft Control in Settings -> Accessibility. On Android 13+, first tap App Info -> 3 dots -> Allow restricted settings.'}
          </Text>
          <Pressable
            style={styles.secondaryBtn}
            onPress={() => void ScreenMirror.openAccessibilitySettings()}
          >
            <Text style={styles.secondaryBtnText}>
              {accessibilityEnabled ? 'Manage Accessibility Setting' : 'Open Accessibility Settings'}
            </Text>
          </Pressable>
        </View>

        {/* Mode Switcher */}
        <View style={styles.modeTabs}>
          <Pressable
            style={[styles.modeTab, appMode === 'local' && styles.modeTabActive]}
            onPress={() => setAppMode('local')}
          >
            <Text style={[styles.modeTabText, appMode === 'local' && styles.modeTabTextActive]}>
              Local Wi-Fi
            </Text>
          </Pressable>
          <Pressable
            style={[styles.modeTab, appMode === 'online' && styles.modeTabActive]}
            onPress={() => setAppMode('online')}
          >
            <Text style={[styles.modeTabText, appMode === 'online' && styles.modeTabTextActive]}>
              Online (Internet)
            </Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardLabel}>STATUS</Text>
          <View style={styles.statusRow}>
            {status === 'requesting' && <ActivityIndicator color="#f59e0b" style={{ marginRight: 10 }} />}
            <Text style={styles.statusMessage}>{statusMsg}</Text>
          </View>
          {pairing && (
            <View style={styles.pairingMeta}>
              <Text style={styles.metaText}>
                Mode: <Text style={styles.metaVal}>{pairing.mode === 'online' ? 'Online Relay' : 'Local Wi-Fi'}</Text>
              </Text>
              <Text style={styles.metaText}>
                Target:{' '}
                <Text style={styles.metaVal}>
                  {pairing.mode === 'online' ? `ID ${pairing.code}` : `${pairing.host}:${pairing.port}`}
                </Text>
              </Text>
            </View>
          )}
        </View>

        {/* Audio Output Routing */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>AUDIO OUTPUT</Text>
          <View style={styles.presetRow}>
            {AUDIO_MODES.map((m) => {
              const active = audioMode === m.key;
              return (
                <Pressable
                  key={m.key}
                  style={[styles.presetBtn, active && styles.presetBtnActive]}
                  onPress={() => void handleAudioModeChange(m.key)}
                >
                  <Text style={[styles.presetText, active && styles.presetTextActive]}>{m.label}</Text>
                  <Text style={styles.presetSub}>{m.desc}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Stream Quality */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>STREAM QUALITY</Text>
          <View style={styles.presetRow}>
            {(Object.keys(PRESETS) as QualityPreset[]).map((key) => {
              const active = preset === key;
              return (
                <Pressable
                  key={key}
                  style={[styles.presetBtn, active && styles.presetBtnActive]}
                  onPress={() => void handlePresetChange(key)}
                >
                  <Text style={[styles.presetText, active && styles.presetTextActive]}>
                    {PRESETS[key].label}
                  </Text>
                  <Text style={styles.presetSub}>
                    {PRESETS[key].maxWidth}p • {PRESETS[key].fps}fps
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {status === 'mirroring' || status === 'paused' ? (
          <View style={styles.actionStack}>
            <Pressable style={styles.secondaryBtn} onPress={handlePauseToggle}>
              <Text style={styles.secondaryBtnText}>
                {status === 'paused' ? 'Resume Sharing' : 'Pause Sharing'}
              </Text>
            </Pressable>
            <Pressable style={styles.dangerBtn} onPress={handleStop}>
              <Text style={styles.btnText}>Stop Sharing</Text>
            </Pressable>
          </View>
        ) : appMode === 'online' ? (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>CONNECT OVER INTERNET</Text>
            <TextInput
              style={styles.input}
              placeholder="Relay URL (e.g. wss://your-relay.onrender.com)"
              placeholderTextColor="#64748b"
              autoCapitalize="none"
              value={relayUrl}
              onChangeText={setRelayUrl}
            />
            <TextInput
              style={styles.input}
              placeholder="9-digit Session ID"
              placeholderTextColor="#64748b"
              keyboardType="number-pad"
              value={sessionCode}
              onChangeText={setSessionCode}
            />
            <TextInput
              style={styles.input}
              placeholder="6-digit PIN"
              placeholderTextColor="#64748b"
              keyboardType="number-pad"
              secureTextEntry
              value={sessionPin}
              onChangeText={setSessionPin}
            />
            <Pressable style={styles.primaryBtn} onPress={handleOnlineConnect}>
              <Text style={styles.btnText}>Allow & Share Online</Text>
            </Pressable>
            <Pressable style={styles.secondaryBtn} onPress={openScanner}>
              <Text style={styles.secondaryBtnText}>Scan Online QR Code</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.actionStack}>
            <Pressable style={styles.primaryBtn} onPress={openScanner}>
              <Text style={styles.btnText}>Scan QR Code on Laptop</Text>
            </Pressable>

            {pairing && (
              <Pressable style={styles.secondaryBtn} onPress={() => void triggerAllowAndMirror(pairing)}>
                <Text style={styles.secondaryBtnText}>Allow & Mirror Again</Text>
              </Pressable>
            )}

            <Pressable style={styles.ghostBtn} onPress={() => setShowManual((v) => !v)}>
              <Text style={styles.ghostBtnText}>
                {showManual ? 'Hide Manual Connect' : 'Enter Local IP & Token Manually'}
              </Text>
            </Pressable>

            {showManual && (
              <View style={styles.card}>
                <Text style={styles.cardLabel}>LOCAL MANUAL PAIRING</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Laptop IP (e.g. 192.168.1.25)"
                  placeholderTextColor="#64748b"
                  value={manualHost}
                  onChangeText={setManualHost}
                  autoCapitalize="none"
                />
                <TextInput
                  style={styles.input}
                  placeholder="Port (default 4789)"
                  placeholderTextColor="#64748b"
                  keyboardType="number-pad"
                  value={manualPort}
                  onChangeText={setManualPort}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Session Token"
                  placeholderTextColor="#64748b"
                  autoCapitalize="none"
                  value={manualToken}
                  onChangeText={setManualToken}
                />
                <Pressable style={styles.primaryBtn} onPress={handleLocalManualConnect}>
                  <Text style={styles.btnText}>Connect & Request Permission</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#070a12' },
  container: { padding: 18, gap: 14 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  title: { color: '#f1f5f9', fontSize: 22, fontWeight: '700' },
  subtitle: { color: '#94a3b8', fontSize: 12, marginTop: 2 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#121a2d',
    borderWidth: 1,
    borderColor: '#253047',
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { color: '#e2e8f0', fontSize: 12, fontWeight: '600' },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: '#121a2d',
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: '#253047',
    gap: 4,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: 'center',
  },
  modeTabActive: { backgroundColor: '#2563eb' },
  modeTabText: { color: '#94a3b8', fontSize: 13.5, fontWeight: '600' },
  modeTabTextActive: { color: '#fff' },
  card: {
    backgroundColor: '#121a2d',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#253047',
    padding: 14,
    gap: 10,
  },
  cardLabel: { color: '#94a3b8', fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  statusRow: { flexDirection: 'row', alignItems: 'center' },
  statusMessage: { color: '#e2e8f0', fontSize: 14, lineHeight: 20, flex: 1 },
  pairingMeta: { borderTopWidth: 1, borderTopColor: '#253047', paddingTop: 8, gap: 4 },
  metaText: { color: '#94a3b8', fontSize: 12.5 },
  metaVal: { color: '#93c5fd', fontWeight: '600' },
  presetRow: { flexDirection: 'row', gap: 8 },
  presetBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#253047',
    backgroundColor: '#0b1120',
    alignItems: 'center',
  },
  presetBtnActive: { borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.16)' },
  presetText: { color: '#cbd5e1', fontSize: 12, fontWeight: '600' },
  presetTextActive: { color: '#bfdbfe' },
  presetSub: { color: '#64748b', fontSize: 10.5, marginTop: 3 },
  actionStack: { gap: 10 },
  primaryBtn: { backgroundColor: '#2563eb', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  secondaryBtn: {
    backgroundColor: '#1a243b',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 13,
    alignItems: 'center',
  },
  dangerBtn: { backgroundColor: '#dc2626', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  ghostBtn: { paddingVertical: 8, alignItems: 'center' },
  btnText: { color: '#ffffff', fontSize: 14.5, fontWeight: '700' },
  secondaryBtnText: { color: '#e2e8f0', fontSize: 14, fontWeight: '600' },
  ghostBtnText: { color: '#93c5fd', fontSize: 13, fontWeight: '600' },
  input: {
    backgroundColor: '#070a12',
    borderColor: '#253047',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#f1f5f9',
    fontSize: 13.5,
  },
  scannerRoot: { flex: 1, backgroundColor: '#000' },
  scannerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  scannerTitle: { color: '#fff', fontSize: 20, fontWeight: '700', marginBottom: 24 },
  scannerFrame: {
    width: 240,
    height: 240,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: '#3b82f6',
  },
  scannerHint: {
    color: '#e2e8f0',
    fontSize: 13.5,
    textAlign: 'center',
    marginTop: 22,
    maxWidth: 280,
    lineHeight: 19,
  },
  cancelScanBtn: {
    marginTop: 28,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1,
    borderColor: '#475569',
  },
  cancelScanText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  controlBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#3f1515',
    borderWidth: 1,
    borderColor: '#ef4444',
    borderRadius: 12,
    padding: 12,
  },
  controlBannerTitle: { color: '#fecaca', fontSize: 12.5, fontWeight: '800', letterSpacing: 0.6 },
  controlBannerSub: { color: '#fca5a5', fontSize: 11.5, marginTop: 2 },
  revokeBtn: {
    backgroundColor: '#dc2626',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 9,
  },
  revokeBtnText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  a11yPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#0b1120',
    borderWidth: 1,
    borderColor: '#253047',
  },
  a11yPillText: { color: '#e2e8f0', fontSize: 11, fontWeight: '600' },
  a11yDesc: { color: '#94a3b8', fontSize: 12, lineHeight: 17 },
});
