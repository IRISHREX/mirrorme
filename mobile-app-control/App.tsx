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
import LaptopViewer from './components/LaptopViewer';

type AppMode = 'local' | 'online' | 'pc';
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
  fast: { label: 'FAST', fps: 20, quality: 50, maxWidth: 540 },
  balanced: { label: 'BAL', fps: 15, quality: 65, maxWidth: 720 },
  sharp: { label: 'HD', fps: 10, quality: 70, maxWidth: 1080 },
};

const AUDIO_MODES: { key: AudioMode; icon: string; label: string }[] = [
  { key: 'phone', icon: '🔇', label: 'PHONE' },
  { key: 'laptop', icon: '💻', label: 'PC' },
  { key: 'both', icon: '🔊', label: 'BOTH' },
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
  const [statusMsg, setStatusMsg] = useState('Scan QR on Biomechasoft GUI or switch to PC tab.');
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
        `${fromName} wants to control your phone (taps, swipes, Back/Home, typing).\n\nRevoke anytime from app or notification.`,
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
      if (!event.allowed) setControlHelperName('');
      if (event.reason) setStatusMsg(event.reason);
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
      Alert.alert('Native build required', 'Install the Biomechasoft Control EAS APK.');
      return;
    }

    await ensurePermissions(audioMode !== 'phone');
    const cfg = PRESETS[preset];
    const deviceName = `Android ${Platform.Version}`;

    setStatus('requesting');
    setStatusMsg('Tap "Start now" / "Allow" on prompt…');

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
      setStatusMsg(err?.message || 'Could not start sharing.');
    }
  };

  const openScanner = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        Alert.alert('Camera Needed', 'Allow camera access to scan QR codes.');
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
      Alert.alert('Invalid QR', 'Scan the QR code in Biomechasoft Desktop GUI.', [
        { text: 'Retry', onPress: () => { scanLocked.current = false; } },
      ]);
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
    setStatusMsg(`Paired (${parsed.mode === 'online' ? 'Relay' : 'LAN'}). Starting…`);
    void triggerAllowAndMirror(parsed);
  };

  const handleLocalManualConnect = () => {
    if (!manualHost.trim() || !manualToken.trim()) {
      Alert.alert('Missing Details', 'Enter IP and token.');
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
      Alert.alert('Missing Details', 'Enter Relay URL, ID, and PIN.');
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
    if (next !== 'phone') await ensurePermissions(true);
    if (status === 'mirroring' || status === 'paused') {
      try { await ScreenMirror.setAudioMode(next); } catch {}
    }
  };

  const handlePresetChange = async (next: QualityPreset) => {
    setPreset(next);
    if (status === 'mirroring' || status === 'paused') {
      const cfg = PRESETS[next];
      try { await ScreenMirror.updateConfig(cfg.fps, cfg.quality, cfg.maxWidth); } catch {}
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
      if (status === 'paused') await ScreenMirror.resumeMirroring();
      else await ScreenMirror.pauseMirroring();
    } catch {}
  };

  const statusColor =
    status === 'mirroring'
      ? '#38c98a'
      : status === 'requesting' || status === 'paused' || status === 'connected'
      ? '#e6a832'
      : status === 'error'
      ? '#d9534f'
      : '#5c6577';

  const statusLabel =
    status === 'mirroring'
      ? 'LIVE'
      : status === 'paused'
      ? 'PAUSE'
      : status === 'requesting'
      ? 'ALLOW'
      : status === 'connected'
      ? 'LINK'
      : status === 'error'
      ? 'ERR'
      : status === 'stopped'
      ? 'STOP'
      : 'IDLE';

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
          <Text style={styles.scannerTitle}>SCAN BIOMECHASOFT QR</Text>
          <View style={styles.scannerFrame} />
          <Text style={styles.scannerHint}>LAN Wi-Fi or Online Relay QR code</Text>
          <Pressable style={styles.cancelScanBtn} onPress={() => setScanning(false)}>
            <Text style={styles.cancelScanText}>✕ CANCEL</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />

      {/* Retro Hardware Header */}
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View style={styles.brandBadge}>
            <Text style={styles.brandBadgeText}>BM</Text>
          </View>
          <View>
            <Text style={styles.title}>BIOMECHASOFT</Text>
            <Text style={styles.subtitle}>CONTROL TERMINAL v1.0</Text>
          </View>
        </View>
        <View style={styles.statusPill}>
          <View style={[styles.led, { backgroundColor: statusColor }]} />
          <Text style={styles.statusText}>{statusLabel}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.container}>
        {/* Compact Icon Mode Tabs */}
        <View style={styles.modeTabs}>
          <Pressable
            style={[styles.modeTab, appMode === 'local' && styles.modeTabActive]}
            onPress={() => setAppMode('local')}
          >
            <Text style={[styles.modeTabText, appMode === 'local' && styles.modeTabTextActive]}>
              📡 LAN
            </Text>
          </Pressable>
          <Pressable
            style={[styles.modeTab, appMode === 'online' && styles.modeTabActive]}
            onPress={() => setAppMode('online')}
          >
            <Text style={[styles.modeTabText, appMode === 'online' && styles.modeTabTextActive]}>
              🌐 RELAY
            </Text>
          </Pressable>
          <Pressable
            style={[styles.modeTab, appMode === 'pc' && styles.modeTabActive]}
            onPress={() => setAppMode('pc')}
          >
            <Text style={[styles.modeTabText, appMode === 'pc' && styles.modeTabTextActive]}>
              🖥 PC
            </Text>
          </Pressable>
        </View>

        {controlAllowed && (
          <View style={styles.controlBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.controlBannerTitle}>● REMOTE CTRL ACTIVE</Text>
              <Text style={styles.controlBannerSub}>
                {controlHelperName || 'Helper'} can touch &amp; type
              </Text>
            </View>
            <Pressable
              style={styles.revokeBtn}
              onPress={() => void ScreenMirror.setRemoteControlAllowed(false, 'Revoked on phone')}
            >
              <Text style={styles.revokeBtnText}>STOP</Text>
            </Pressable>
          </View>
        )}

        {appMode === 'pc' ? (
          <LaptopViewer relayUrl={relayUrl} onChangeRelayUrl={setRelayUrl} />
        ) : (
          <>
            {/* Compact Status + Accessibility Row */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardLabel}>STATUS</Text>
                <Pressable
                  style={[styles.a11yChip, accessibilityEnabled && styles.a11yChipOn]}
                  onPress={() => void ScreenMirror.openAccessibilitySettings()}
                >
                  <View
                    style={[
                      styles.ledSmall,
                      { backgroundColor: accessibilityEnabled ? '#38c98a' : '#e6a832' },
                    ]}
                  />
                  <Text style={styles.a11yChipText}>
                    {accessibilityEnabled ? '⚙ CTRL ON' : '⚙ ENABLE CTRL'}
                  </Text>
                </Pressable>
              </View>
              <View style={styles.statusRow}>
                {status === 'requesting' && (
                  <ActivityIndicator color="#e6a832" size="small" style={{ marginRight: 8 }} />
                )}
                <Text style={styles.statusMessage}>{statusMsg}</Text>
              </View>
              {!accessibilityEnabled && (
                <Text style={styles.tinyHint}>
                  Android 13+: App Info → ⋮ → Allow restricted settings → Accessibility ON
                </Text>
              )}
              {pairing && (
                <Text style={styles.metaText}>
                  TARGET:{' '}
                  <Text style={styles.metaVal}>
                    {pairing.mode === 'online' ? `ID ${pairing.code}` : `${pairing.host}:${pairing.port}`}
                  </Text>
                </Text>
              )}
            </View>

            {/* Compact Dual Row: Audio + Quality */}
            <View style={styles.compactGrid}>
              <View style={[styles.card, { flex: 1 }]}>
                <Text style={styles.cardLabel}>🔊 AUDIO</Text>
                <View style={styles.pillRow}>
                  {AUDIO_MODES.map((m) => {
                    const active = audioMode === m.key;
                    return (
                      <Pressable
                        key={m.key}
                        style={[styles.miniPill, active && styles.miniPillActive]}
                        onPress={() => void handleAudioModeChange(m.key)}
                      >
                        <Text style={[styles.miniPillText, active && styles.miniPillTextActive]}>
                          {m.icon}
                        </Text>
                        <Text style={[styles.miniPillSub, active && styles.miniPillTextActive]}>
                          {m.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={[styles.card, { flex: 1 }]}>
                <Text style={styles.cardLabel}>⚡ QUALITY</Text>
                <View style={styles.pillRow}>
                  {(Object.keys(PRESETS) as QualityPreset[]).map((key) => {
                    const active = preset === key;
                    return (
                      <Pressable
                        key={key}
                        style={[styles.miniPill, active && styles.miniPillActive]}
                        onPress={() => void handlePresetChange(key)}
                      >
                        <Text style={[styles.miniPillText, active && styles.miniPillTextActive]}>
                          {PRESETS[key].label}
                        </Text>
                        <Text style={[styles.miniPillSub, active && styles.miniPillTextActive]}>
                          {PRESETS[key].maxWidth}p
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>

            {status === 'mirroring' || status === 'paused' ? (
              <View style={styles.btnRow}>
                <Pressable style={[styles.secondaryBtn, { flex: 1 }]} onPress={handlePauseToggle}>
                  <Text style={styles.secondaryBtnText}>
                    {status === 'paused' ? '▶ RESUME' : '⏸ PAUSE'}
                  </Text>
                </Pressable>
                <Pressable style={[styles.dangerBtn, { flex: 1 }]} onPress={handleStop}>
                  <Text style={styles.btnTextLight}>■ STOP</Text>
                </Pressable>
              </View>
            ) : appMode === 'online' ? (
              <View style={styles.card}>
                <Text style={styles.cardLabel}>🌐 RELAY CONNECT</Text>
                <TextInput
                  style={styles.input}
                  placeholder="wss://biomechasoft-relay.onrender.com"
                  placeholderTextColor="#697386"
                  autoCapitalize="none"
                  value={relayUrl}
                  onChangeText={setRelayUrl}
                />
                <View style={styles.inputRow}>
                  <TextInput
                    style={[styles.input, { flex: 1.4 }]}
                    placeholder="9-digit ID"
                    placeholderTextColor="#697386"
                    keyboardType="number-pad"
                    value={sessionCode}
                    onChangeText={setSessionCode}
                  />
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    placeholder="PIN"
                    placeholderTextColor="#697386"
                    keyboardType="number-pad"
                    secureTextEntry
                    value={sessionPin}
                    onChangeText={setSessionPin}
                  />
                </View>
                <View style={styles.btnRow}>
                  <Pressable style={[styles.primaryBtn, { flex: 1 }]} onPress={handleOnlineConnect}>
                    <Text style={styles.btnTextDark}>▶ CONNECT</Text>
                  </Pressable>
                  <Pressable style={[styles.secondaryBtn, { flex: 0.7 }]} onPress={openScanner}>
                    <Text style={styles.secondaryBtnText}>⊞ QR</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={styles.actionStack}>
                <Pressable style={styles.primaryBtn} onPress={openScanner}>
                  <Text style={styles.btnTextDark}>⊞ SCAN LAPTOP QR</Text>
                </Pressable>

                <View style={styles.btnRow}>
                  {pairing && (
                    <Pressable
                      style={[styles.secondaryBtn, { flex: 1 }]}
                      onPress={() => void triggerAllowAndMirror(pairing)}
                    >
                      <Text style={styles.secondaryBtnText}>↻ RECONNECT</Text>
                    </Pressable>
                  )}
                  <Pressable
                    style={[styles.secondaryBtn, { flex: 1 }]}
                    onPress={() => setShowManual((v) => !v)}
                  >
                    <Text style={styles.secondaryBtnText}>
                      {showManual ? '▲ HIDE IP' : '⌨ MANUAL IP'}
                    </Text>
                  </Pressable>
                </View>

                {showManual && (
                  <View style={styles.card}>
                    <Text style={styles.cardLabel}>LOCAL IP PAIRING</Text>
                    <View style={styles.inputRow}>
                      <TextInput
                        style={[styles.input, { flex: 1.6 }]}
                        placeholder="192.168.x.x"
                        placeholderTextColor="#697386"
                        value={manualHost}
                        onChangeText={setManualHost}
                        autoCapitalize="none"
                      />
                      <TextInput
                        style={[styles.input, { flex: 0.7 }]}
                        placeholder="4789"
                        placeholderTextColor="#697386"
                        keyboardType="number-pad"
                        value={manualPort}
                        onChangeText={setManualPort}
                      />
                    </View>
                    <TextInput
                      style={styles.input}
                      placeholder="Session Token"
                      placeholderTextColor="#697386"
                      autoCapitalize="none"
                      value={manualToken}
                      onChangeText={setManualToken}
                    />
                    <Pressable style={styles.primaryBtn} onPress={handleLocalManualConnect}>
                      <Text style={styles.btnTextDark}>▶ CONNECT</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121418' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#1f232c',
    borderBottomWidth: 2,
    borderBottomColor: '#090a0d',
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandBadge: {
    width: 30,
    height: 30,
    borderRadius: 5,
    backgroundColor: '#e6a832',
    borderWidth: 1,
    borderColor: '#f6cf73',
    borderBottomWidth: 2,
    borderBottomColor: '#8f6514',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandBadgeText: { color: '#191408', fontSize: 12, fontWeight: '900', fontFamily: 'monospace' },
  title: { color: '#f3e4b8', fontSize: 14, fontWeight: '800', fontFamily: 'monospace', letterSpacing: 1.4 },
  subtitle: { color: '#8f99ab', fontSize: 9.5, fontFamily: 'monospace', letterSpacing: 0.6 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 4,
    backgroundColor: '#14171d',
    borderWidth: 1,
    borderColor: '#323947',
  },
  led: { width: 7, height: 7, borderRadius: 4 },
  ledSmall: { width: 6, height: 6, borderRadius: 3 },
  statusText: { color: '#e8ecf2', fontSize: 10.5, fontWeight: '800', fontFamily: 'monospace' },
  container: { padding: 11, gap: 9 },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: '#14171d',
    borderRadius: 6,
    padding: 3,
    borderWidth: 1,
    borderColor: '#323947',
    gap: 3,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 4,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  modeTabActive: {
    backgroundColor: '#e6a832',
    borderColor: '#f6cf73',
  },
  modeTabText: { color: '#929cae', fontSize: 11.5, fontWeight: '800', fontFamily: 'monospace' },
  modeTabTextActive: { color: '#191408' },
  card: {
    backgroundColor: '#21252f',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#323947',
    borderBottomWidth: 2,
    borderBottomColor: '#090a0d',
    padding: 10,
    gap: 7,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardLabel: { color: '#e6a832', fontSize: 10, fontWeight: '800', letterSpacing: 1, fontFamily: 'monospace' },
  a11yChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: '#14171d',
    borderWidth: 1,
    borderColor: '#e6a832',
  },
  a11yChipOn: { borderColor: '#38c98a' },
  a11yChipText: { color: '#e8ecf2', fontSize: 9.5, fontWeight: '800', fontFamily: 'monospace' },
  statusRow: { flexDirection: 'row', alignItems: 'center' },
  statusMessage: { color: '#e8ecf2', fontSize: 12, lineHeight: 17, flex: 1, fontFamily: 'monospace' },
  tinyHint: { color: '#929cae', fontSize: 10, lineHeight: 14 },
  metaText: { color: '#929cae', fontSize: 10.5, fontFamily: 'monospace' },
  metaVal: { color: '#8ec1ff', fontWeight: '700' },
  compactGrid: { flexDirection: 'row', gap: 8 },
  pillRow: { flexDirection: 'row', gap: 4 },
  miniPill: {
    flex: 1,
    paddingVertical: 6,
    paddingHorizontal: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#323947',
    backgroundColor: '#14171d',
    alignItems: 'center',
    gap: 1,
  },
  miniPillActive: { borderColor: '#e6a832', backgroundColor: '#2e2615' },
  miniPillText: { color: '#e8ecf2', fontSize: 10.5, fontWeight: '800', fontFamily: 'monospace' },
  miniPillSub: { color: '#8f99ab', fontSize: 8.5, fontFamily: 'monospace' },
  miniPillTextActive: { color: '#f6cf73' },
  actionStack: { gap: 8 },
  btnRow: { flexDirection: 'row', gap: 7 },
  inputRow: { flexDirection: 'row', gap: 6 },
  primaryBtn: {
    backgroundColor: '#e6a832',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#f6cf73',
    borderBottomWidth: 2,
    borderBottomColor: '#8f6514',
    paddingVertical: 11,
    alignItems: 'center',
  },
  secondaryBtn: {
    backgroundColor: '#2c3240',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#454f62',
    borderBottomWidth: 2,
    borderBottomColor: '#090a0d',
    paddingVertical: 10,
    alignItems: 'center',
  },
  dangerBtn: {
    backgroundColor: '#d9534f',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#ea7875',
    borderBottomWidth: 2,
    borderBottomColor: '#7a2220',
    paddingVertical: 10,
    alignItems: 'center',
  },
  btnTextDark: { color: '#191408', fontSize: 12.5, fontWeight: '900', fontFamily: 'monospace', letterSpacing: 0.6 },
  btnTextLight: { color: '#ffffff', fontSize: 12.5, fontWeight: '800', fontFamily: 'monospace', letterSpacing: 0.6 },
  secondaryBtnText: { color: '#e8ecf2', fontSize: 11.5, fontWeight: '800', fontFamily: 'monospace' },
  input: {
    backgroundColor: '#14171d',
    borderColor: '#454f62',
    borderWidth: 1,
    borderRadius: 5,
    paddingHorizontal: 9,
    paddingVertical: 8,
    color: '#e8ecf2',
    fontSize: 12,
    fontFamily: 'monospace',
  },
  controlBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#3d1616',
    borderWidth: 1,
    borderColor: '#d9534f',
    borderRadius: 6,
    padding: 9,
  },
  controlBannerTitle: { color: '#fecaca', fontSize: 11.5, fontWeight: '800', fontFamily: 'monospace' },
  controlBannerSub: { color: '#fca5a5', fontSize: 10.5, fontFamily: 'monospace', marginTop: 1 },
  revokeBtn: {
    backgroundColor: '#d9534f',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#ff9c99',
  },
  revokeBtnText: { color: '#fff', fontSize: 11, fontWeight: '900', fontFamily: 'monospace' },
  scannerRoot: { flex: 1, backgroundColor: '#000' },
  scannerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(18,20,24,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  scannerTitle: { color: '#e6a832', fontSize: 16, fontWeight: '800', fontFamily: 'monospace', marginBottom: 20, letterSpacing: 1 },
  scannerFrame: {
    width: 220,
    height: 220,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#e6a832',
  },
  scannerHint: { color: '#e8ecf2', fontSize: 12, fontFamily: 'monospace', textAlign: 'center', marginTop: 18 },
  cancelScanBtn: {
    marginTop: 22,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 5,
    backgroundColor: '#21252f',
    borderWidth: 1,
    borderColor: '#454f62',
  },
  cancelScanText: { color: '#e8ecf2', fontWeight: '800', fontFamily: 'monospace', fontSize: 12 },
});
