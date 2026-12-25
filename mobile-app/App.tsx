import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
  MirrorStatus,
  addStatusListener,
  isNativeMirrorAvailable,
} from './modules/screen-mirror/src';

interface PairingPayload {
  v?: number;
  app?: string;
  host: string;
  port: number;
  token: string;
  name?: string;
}

type QualityPreset = 'fast' | 'balanced' | 'sharp';

const PRESETS: Record<QualityPreset, { label: string; fps: number; quality: number; maxWidth: number }> = {
  fast: { label: 'Fast (Low Lag)', fps: 20, quality: 50, maxWidth: 540 },
  balanced: { label: 'Balanced', fps: 15, quality: 65, maxWidth: 720 },
  sharp: { label: 'Sharp HD', fps: 12, quality: 80, maxWidth: 1080 },
};

function parsePairingString(raw: string): PairingPayload | null {
  try {
    const parsed = JSON.parse(raw.trim());
    if (parsed && typeof parsed.host === 'string' && parsed.port && typeof parsed.token === 'string') {
      return {
        v: parsed.v,
        app: parsed.app,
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

export default function App() {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [pairing, setPairing] = useState<PairingPayload | null>(null);
  const [status, setStatus] = useState<MirrorStatus>('idle');
  const [statusMsg, setStatusMsg] = useState('Scan the QR code on your laptop to connect.');
  const [preset, setPreset] = useState<QualityPreset>('balanced');
  const [showManual, setShowManual] = useState(false);
  const [manualHost, setManualHost] = useState('');
  const [manualPort, setManualPort] = useState('4789');
  const [manualToken, setManualToken] = useState('');
  const scanLocked = useRef(false);

  useEffect(() => {
    const sub = addStatusListener((event) => {
      setStatus(event.state);
      if (event.message) {
        setStatusMsg(event.message);
      }
    });
    return () => {
      sub?.remove();
    };
  }, []);

  const ensureNotificationPermission = async () => {
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      try {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      } catch {
        // Non-fatal
      }
    }
  };

  const triggerAllowAndMirror = async (target: PairingPayload) => {
    if (!isNativeMirrorAvailable()) {
      Alert.alert(
        'Native build required',
        'Android screen capture requires the Expo EAS APK build (it is not supported inside Expo Go). Build with: eas build --platform android --profile preview'
      );
      return;
    }

    await ensureNotificationPermission();

    const cfg = PRESETS[preset];
    setStatus('requesting');
    setStatusMsg('Waiting for you to tap "Start now" / "Allow"...');

    try {
      await ScreenMirror.startMirroring({
        host: target.host,
        port: target.port,
        token: target.token,
        deviceName: `Android ${Platform.Version}`,
        fps: cfg.fps,
        quality: cfg.quality,
        maxWidth: cfg.maxWidth,
      });
    } catch (err: any) {
      setStatus('error');
      setStatusMsg(err?.message || 'Could not start screen mirroring.');
    }
  };

  const openScanner = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        Alert.alert('Camera Permission Needed', 'Please allow camera access to scan the QR code from your laptop.');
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
        'This is not a Phone Mirror QR code. Make sure you scan the QR displayed in the laptop GUI.',
        [
          {
            text: 'Try Again',
            onPress: () => {
              scanLocked.current = false;
            },
          },
        ]
      );
      return;
    }

    scanLocked.current = true;
    setScanning(false);
    setPairing(parsed);
    setStatus('connected');
    setStatusMsg(`Paired with ${parsed.name || parsed.host}. Starting permission prompt...`);

    // Immediately prompt Android's "Start recording or casting?" dialog
    void triggerAllowAndMirror(parsed);
  };

  const handleManualConnect = () => {
    if (!manualHost.trim() || !manualToken.trim()) {
      Alert.alert('Missing Details', 'Enter both the laptop IP address and pairing token.');
      return;
    }
    const target: PairingPayload = {
      host: manualHost.trim(),
      port: Number(manualPort.trim()) || 4789,
      token: manualToken.trim(),
      name: manualHost.trim(),
    };
    setPairing(target);
    setShowManual(false);
    void triggerAllowAndMirror(target);
  };

  const handleStop = async () => {
    try {
      await ScreenMirror.stopMirroring();
      setStatus('stopped');
      setStatusMsg('Mirroring stopped.');
    } catch (err: any) {
      setStatusMsg(err?.message || 'Failed to stop mirroring.');
    }
  };

  const handlePauseToggle = async () => {
    try {
      if (status === 'paused') {
        await ScreenMirror.resumeMirroring();
      } else {
        await ScreenMirror.pauseMirroring();
      }
    } catch {
      // ignore
    }
  };

  const handlePresetChange = async (next: QualityPreset) => {
    setPreset(next);
    if (status === 'mirroring' || status === 'paused') {
      const cfg = PRESETS[next];
      try {
        await ScreenMirror.updateConfig(cfg.fps, cfg.quality, cfg.maxWidth);
      } catch {
        // ignore
      }
    }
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
      ? 'Mirroring Live'
      : status === 'paused'
      ? 'Paused'
      : status === 'requesting'
      ? 'Requesting Permission'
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
          <Text style={styles.scannerTitle}>Scan Laptop QR Code</Text>
          <View style={styles.scannerFrame} />
          <Text style={styles.scannerHint}>
            Point your camera at the QR code shown in the Phone Mirror GUI on your laptop.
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
            <Text style={styles.title}>Phone Mirror</Text>
            <Text style={styles.subtitle}>Android Companion • Wi-Fi Mirroring</Text>
          </View>
          <View style={styles.statusPill}>
            <View style={[styles.dot, { backgroundColor: statusColor }]} />
            <Text style={styles.statusText}>{statusLabel}</Text>
          </View>
        </View>

        {!isNativeMirrorAvailable() && (
          <View style={styles.warningCard}>
            <Text style={styles.warningTitle}>Running without native module</Text>
            <Text style={styles.warningBody}>
              This looks like Expo Go. Install the EAS cloud APK build so Android can capture and mirror your screen.
            </Text>
          </View>
        )}

        <View style={styles.card}>
          <Text style={styles.cardLabel}>CONNECTION STATUS</Text>
          <View style={styles.statusRow}>
            {status === 'requesting' && <ActivityIndicator color="#f59e0b" style={{ marginRight: 10 }} />}
            <Text style={styles.statusMessage}>{statusMsg}</Text>
          </View>

          {pairing && (
            <View style={styles.pairingMeta}>
              <Text style={styles.metaText}>
                Laptop: <Text style={styles.metaVal}>{pairing.name || pairing.host}</Text>
              </Text>
              <Text style={styles.metaText}>
                Address: <Text style={styles.metaVal}>{pairing.host}:{pairing.port}</Text>
              </Text>
            </View>
          )}
        </View>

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
                {status === 'paused' ? 'Resume Mirroring' : 'Pause Mirroring'}
              </Text>
            </Pressable>
            <Pressable style={styles.dangerBtn} onPress={handleStop}>
              <Text style={styles.btnText}>Stop Mirroring</Text>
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
                {showManual ? 'Hide Manual Connect' : 'Enter IP & Token Manually'}
              </Text>
            </Pressable>
          </View>
        )}

        {showManual && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>MANUAL PAIRING</Text>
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
            <Pressable style={styles.primaryBtn} onPress={handleManualConnect}>
              <Text style={styles.btnText}>Connect & Request Permission</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0b0f17',
  },
  container: {
    padding: 20,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  title: {
    color: '#f1f5f9',
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    color: '#94a3b8',
    fontSize: 12.5,
    marginTop: 2,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#151c2c',
    borderWidth: 1,
    borderColor: '#253047',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    color: '#e2e8f0',
    fontSize: 12,
    fontWeight: '600',
  },
  warningCard: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderColor: 'rgba(245, 158, 11, 0.45)',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  warningTitle: {
    color: '#fcd34d',
    fontWeight: '700',
    fontSize: 13.5,
    marginBottom: 4,
  },
  warningBody: {
    color: '#fde68a',
    fontSize: 12.5,
    lineHeight: 18,
  },
  card: {
    backgroundColor: '#151c2c',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#253047',
    padding: 16,
    gap: 10,
  },
  cardLabel: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusMessage: {
    color: '#e2e8f0',
    fontSize: 14.5,
    lineHeight: 20,
    flex: 1,
  },
  pairingMeta: {
    borderTopWidth: 1,
    borderTopColor: '#253047',
    paddingTop: 10,
    gap: 4,
  },
  metaText: {
    color: '#94a3b8',
    fontSize: 12.5,
  },
  metaVal: {
    color: '#93c5fd',
    fontWeight: '600',
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#253047',
    backgroundColor: '#0f172a',
    alignItems: 'center',
  },
  presetBtnActive: {
    borderColor: '#3b82f6',
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
  },
  presetText: {
    color: '#cbd5e1',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  presetTextActive: {
    color: '#bfdbfe',
  },
  presetSub: {
    color: '#64748b',
    fontSize: 10.5,
    marginTop: 3,
  },
  actionStack: {
    gap: 10,
  },
  primaryBtn: {
    backgroundColor: '#2563eb',
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
  },
  secondaryBtn: {
    backgroundColor: '#1e293b',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 14,
    alignItems: 'center',
  },
  dangerBtn: {
    backgroundColor: '#dc2626',
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
  },
  ghostBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  btnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtnText: {
    color: '#e2e8f0',
    fontSize: 14.5,
    fontWeight: '600',
  },
  ghostBtnText: {
    color: '#93c5fd',
    fontSize: 13.5,
    fontWeight: '600',
  },
  input: {
    backgroundColor: '#0b0f17',
    borderColor: '#253047',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#f1f5f9',
    fontSize: 14,
  },
  scannerRoot: {
    flex: 1,
    backgroundColor: '#000',
  },
  scannerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  scannerTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 24,
  },
  scannerFrame: {
    width: 240,
    height: 240,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: '#3b82f6',
    backgroundColor: 'transparent',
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
  cancelScanText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 14,
  },
});
