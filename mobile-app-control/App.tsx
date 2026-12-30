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
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import ScreenMirror, {
  AudioMode,
  HostIdentity,
  MirrorStatus,
  TrustedController,
  addAccessibilityStatusListener,
  addControlRequestListener,
  addControlStateListener,
  addStatusListener,
  isNativeMirrorAvailable,
} from './modules/screen-mirror/src';
import LaptopViewer, { SavedPcSession } from './components/LaptopViewer';
import QrBox from './components/QrBox';

type Role = 'host' | 'controller';
type HostNetMode = 'wifi' | 'online';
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

interface LanPcPairing {
  mode: 'lan-pc' | 'lan-phone';
  host: string;
  port: number;
  token: string;
  name?: string;
}

type PairingTarget = LocalPairing | OnlinePairing;
type AnyScannedQr = PairingTarget | LanPcPairing;

interface SavedMirrorSession {
  id: string;
  target: PairingTarget;
  lastUsed: number;
}

const STORAGE_MIRRORS = '@biomechasoft_saved_mirrors_v1';
const STORAGE_PCS = '@biomechasoft_saved_pcs_v1';
const STORAGE_RELAY = '@biomechasoft_relay_url_v1';

const PRESETS: Record<QualityPreset, { label: string; fps: number; quality: number; maxWidth: number }> = {
  fast: { label: 'FAST', fps: 20, quality: 50, maxWidth: 540 },
  balanced: { label: 'BAL', fps: 15, quality: 65, maxWidth: 720 },
  sharp: { label: 'HD', fps: 10, quality: 70, maxWidth: 1080 },
};

const AUDIO_MODES: { key: AudioMode; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { key: 'phone', icon: 'volume-mute-outline', label: 'PHONE' },
  { key: 'laptop', icon: 'laptop-outline', label: 'PC' },
  { key: 'both', icon: 'volume-high-outline', label: 'BOTH' },
];

function parsePairingString(raw: string): AnyScannedQr | null {
  try {
    const parsed = JSON.parse(raw.trim());
    if (
      parsed &&
      (parsed.mode === 'lan-pc' || parsed.mode === 'lan-phone') &&
      typeof parsed.host === 'string' &&
      parsed.port &&
      typeof parsed.token === 'string'
    ) {
      return {
        mode: parsed.mode,
        host: parsed.host.trim(),
        port: Number(parsed.port),
        token: parsed.token.trim(),
        name: parsed.name || (parsed.mode === 'lan-phone' ? 'Host Phone' : 'Laptop'),
      };
    }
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
  const [role, setRole] = useState<Role>('host');
  const [hostNetMode, setHostNetMode] = useState<HostNetMode>('wifi');
  const [scanning, setScanning] = useState(false);
  const [pairing, setPairing] = useState<PairingTarget | null>(null);
  const [status, setStatus] = useState<MirrorStatus>('idle');
  const [statusMsg, setStatusMsg] = useState('Choose Share This Device or Connect to Device.');
  const [preset, setPreset] = useState<QualityPreset>('balanced');
  const [audioMode, setAudioMode] = useState<AudioMode>('both');
  const [accessibilityEnabled, setAccessibilityEnabled] = useState(false);
  const [controlAllowed, setControlAllowed] = useState(false);
  const [controlHelperName, setControlHelperName] = useState('');

  // Persistent Host Identity & Trusted Controllers
  const [hostIdentity, setHostIdentity] = useState<HostIdentity>({
    deviceId: '000000000',
    hostToken: '',
    deviceName: `Android ${Platform.Version}`,
    localIp: '127.0.0.1',
    lanPort: 4790,
  });
  const [trustedControllers, setTrustedControllers] = useState<TrustedController[]>([]);

  // Saved sessions (persisted in AsyncStorage)
  const [savedMirrors, setSavedMirrors] = useState<SavedMirrorSession[]>([]);
  const [savedPcs, setSavedPcs] = useState<SavedPcSession[]>([]);
  const [pendingLanPc, setPendingLanPc] = useState<LanPcPairing | null>(null);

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

  // Load saved sessions on startup
  useEffect(() => {
    (async () => {
      try {
        const [mRaw, pRaw, rRaw] = await Promise.all([
          AsyncStorage.getItem(STORAGE_MIRRORS),
          AsyncStorage.getItem(STORAGE_PCS),
          AsyncStorage.getItem(STORAGE_RELAY),
        ]);
        if (mRaw) {
          const parsed = JSON.parse(mRaw);
          if (Array.isArray(parsed)) setSavedMirrors(parsed);
        }
        if (pRaw) {
          const parsed = JSON.parse(pRaw);
          if (Array.isArray(parsed)) setSavedPcs(parsed);
        }
        if (rRaw) setRelayUrl(rRaw);
      } catch {}
    })();
  }, []);

  const persistMirrors = async (next: SavedMirrorSession[]) => {
    setSavedMirrors(next);
    try { await AsyncStorage.setItem(STORAGE_MIRRORS, JSON.stringify(next)); } catch {}
  };

  const persistPcs = async (next: SavedPcSession[]) => {
    setSavedPcs(next);
    try { await AsyncStorage.setItem(STORAGE_PCS, JSON.stringify(next)); } catch {}
  };

  const handleRelayUrlChange = (url: string) => {
    setRelayUrl(url);
    AsyncStorage.setItem(STORAGE_RELAY, url).catch(() => {});
  };

  const saveMirrorSession = (target: PairingTarget) => {
    const id = target.mode === 'online' ? `online:${target.code}` : `local:${target.host}:${target.port}`;
    const rest = savedMirrors.filter((s) => s.id !== id);
    const next = [{ id, target, lastUsed: Date.now() }, ...rest].slice(0, 20);
    void persistMirrors(next);
  };

  const deleteMirrorSession = (id: string) => {
    void persistMirrors(savedMirrors.filter((s) => s.id !== id));
  };

  const savePcSession = (session: SavedPcSession) => {
    const rest = savedPcs.filter((s) => s.id !== session.id);
    const next = [session, ...rest].slice(0, 20);
    void persistPcs(next);
  };

  const deletePcSession = (id: string) => {
    void persistPcs(savedPcs.filter((s) => s.id !== id));
  };

  useEffect(() => {
    const refreshNativeState = () => {
      try {
        setAccessibilityEnabled(ScreenMirror.isAccessibilityEnabled());
        setControlAllowed(ScreenMirror.isRemoteControlAllowed());
        setHostIdentity(ScreenMirror.getHostIdentity());
        setTrustedControllers(ScreenMirror.getTrustedControllers());
      } catch {}
    };
    refreshNativeState();

    const sub = addStatusListener((event) => {
      setStatus(event.state);
      if (event.message) setStatusMsg(event.message);
    });
    const reqSub = addControlRequestListener((event) => {
      const fromName = event.fromName || 'Controller';
      Alert.alert(
        'Allow Remote Control? (One-Time)',
        `${fromName} wants to control this phone (taps, swipes, Back/Home, typing).\n\nIf allowed, it stays trusted until you tap Revoke.`,
        [
          { text: 'Deny', style: 'cancel', onPress: () => void ScreenMirror.setRemoteControlAllowed(false, 'denied') },
          {
            text: 'Allow & Save',
            style: 'destructive',
            onPress: () => {
              setControlHelperName(fromName);
              void ScreenMirror.setRemoteControlAllowed(true, 'allowed').then(() => {
                try { setTrustedControllers(ScreenMirror.getTrustedControllers()); } catch {}
              });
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
      try { setTrustedControllers(ScreenMirror.getTrustedControllers()); } catch {}
    });
    const a11ySub = addAccessibilityStatusListener((event) => setAccessibilityEnabled(event.enabled));
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') refreshNativeState();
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
      try { await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS); } catch {}
    }
    if (needsAudio) {
      try { await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO); } catch {}
    }
  };

  const triggerAllowAndMirror = async (target: PairingTarget) => {
    saveMirrorSession(target);
    if (!isNativeMirrorAvailable()) {
      Alert.alert('Native build required', 'Install the Biomechasoft Control EAS APK.');
      return;
    }

    await ensurePermissions(audioMode !== 'phone');
    const cfg = PRESETS[preset];
    const deviceName = `Android ${Platform.Version}`;

    setPairing(target);
    setStatus('requesting');
    setStatusMsg('Tap "Start now" / "Allow" on prompt…');

    try {
      if (target.mode === 'online') {
        const wsUrl = buildOnlineWsUrl(target.relayUrl, target.code, target.pin, deviceName);
        await ScreenMirror.startMirroring({
          wsUrl, deviceName, fps: cfg.fps, quality: cfg.quality, maxWidth: cfg.maxWidth, audioMode,
        });
      } else {
        await ScreenMirror.startMirroring({
          host: target.host, port: target.port, token: target.token,
          deviceName, fps: cfg.fps, quality: cfg.quality, maxWidth: cfg.maxWidth, audioMode,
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

    if (parsed.mode === 'lan-pc' || parsed.mode === 'lan-phone') {
      setRole('controller');
      setPendingLanPc(parsed);
      return;
    }

    const mirrorTarget = parsed as PairingTarget;
    setRole('host');
    setHostNetMode(mirrorTarget.mode === 'online' ? 'online' : 'wifi');
    setPairing(mirrorTarget);
    if (mirrorTarget.mode === 'online') {
      handleRelayUrlChange(mirrorTarget.relayUrl);
      setSessionCode(mirrorTarget.code);
      setSessionPin(mirrorTarget.pin);
    }
    setStatus('connected');
    setStatusMsg(`Paired (${mirrorTarget.mode === 'online' ? 'Online' : 'Wi-Fi'}). Starting…`);
    void triggerAllowAndMirror(mirrorTarget);
  };

  const startLanPhoneHost = async () => {
    if (!isNativeMirrorAvailable()) {
      Alert.alert('Native build required', 'Install the Biomechasoft Control EAS APK.');
      return;
    }
    await ensurePermissions(audioMode !== 'phone');
    const idInfo = ScreenMirror.getHostIdentity();
    setHostIdentity(idInfo);
    const cfg = PRESETS[preset];
    setStatus('requesting');
    setStatusMsg('Tap "Start now" / "Allow" to start Wi-Fi Host…');
    try {
      await ScreenMirror.startMirroring({
        hostMode: 'lan-server',
        port: idInfo.lanPort || 4790,
        token: idInfo.hostToken,
        deviceName: idInfo.deviceName || `Android ${Platform.Version}`,
        fps: cfg.fps,
        quality: cfg.quality,
        maxWidth: cfg.maxWidth,
        audioMode,
      });
    } catch (err: any) {
      setStatus('error');
      setStatusMsg(err?.message || 'Could not start Wi-Fi host.');
    }
  };

  const handleRevokeController = async (peerId: string) => {
    await ScreenMirror.revokeTrustedController(peerId);
    try { setTrustedControllers(ScreenMirror.getTrustedControllers()); } catch {}
  };

  const handleRemoveController = async (peerId: string) => {
    await ScreenMirror.removeTrustedController(peerId);
    try { setTrustedControllers(ScreenMirror.getTrustedControllers()); } catch {}
  };

  const lanPhoneQrPayload = JSON.stringify({
    v: 1,
    mode: 'lan-phone',
    host: hostIdentity.localIp,
    port: hostIdentity.lanPort || 4790,
    token: hostIdentity.hostToken,
    deviceId: hostIdentity.deviceId,
    name: hostIdentity.deviceName || `Android ${Platform.Version}`,
  });

  const handleLocalManualConnect = () => {
    if (!manualHost.trim() || !manualToken.trim()) {
      Alert.alert('Missing Details', 'Enter IP and token.');
      return;
    }
    const target: LocalPairing = {
      mode: 'local', host: manualHost.trim(), port: Number(manualPort.trim()) || 4789,
      token: manualToken.trim(), name: manualHost.trim(),
    };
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
      mode: 'online', relayUrl: relayUrl.trim(), code: cleanCode, pin: sessionPin.trim(),
      name: `Session ${cleanCode}`,
    };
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
    status === 'mirroring' ? '#38c98a'
    : status === 'requesting' || status === 'paused' || status === 'connected' ? '#e6a832'
    : status === 'error' ? '#d9534f' : '#5c6577';

  const statusLabel =
    status === 'mirroring' ? 'LIVE'
    : status === 'paused' ? 'PAUSE'
    : status === 'requesting' ? 'ALLOW'
    : status === 'connected' ? 'LINK'
    : status === 'error' ? 'ERR'
    : status === 'stopped' ? 'STOP' : 'IDLE';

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
          <Text style={styles.scannerHint}>Works for LAN, Relay, and LAN PC Control QR codes</Text>
          <Pressable style={styles.cancelScanBtn} onPress={() => setScanning(false)}>
            <Ionicons name="close" size={16} color="#e8ecf2" />
            <Text style={styles.cancelScanText}>CANCEL</Text>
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
            <Text style={styles.subtitle}>CONTROL v1.3.0</Text>
          </View>
        </View>
        <View style={styles.statusPill}>
          <View style={[styles.led, { backgroundColor: statusColor }]} />
          <Text style={styles.statusText}>{statusLabel}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.container}>
        {/* Simple 2-Role Switch: SHARE THIS DEVICE / CONNECT TO DEVICE */}
        <View style={styles.modeTabs}>
          <Pressable
            style={[styles.modeTab, role === 'host' && styles.modeTabActive]}
            onPress={() => setRole('host')}
          >
            <Ionicons name="radio-outline" size={14} color={role === 'host' ? '#191408' : '#929cae'} />
            <Text style={[styles.modeTabText, role === 'host' && styles.modeTabTextActive]}>SHARE THIS DEVICE</Text>
          </Pressable>
          <Pressable
            style={[styles.modeTab, role === 'controller' && styles.modeTabActive]}
            onPress={() => setRole('controller')}
          >
            <Ionicons name="game-controller-outline" size={14} color={role === 'controller' ? '#191408' : '#929cae'} />
            <Text style={[styles.modeTabText, role === 'controller' && styles.modeTabTextActive]}>CONNECT TO DEVICE</Text>
          </Pressable>
        </View>

        {controlAllowed && (
          <View style={styles.controlBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.controlBannerTitle}>REMOTE CTRL ACTIVE</Text>
              <Text style={styles.controlBannerSub}>
                {controlHelperName || 'Controller'} can touch &amp; type
              </Text>
            </View>
            <Pressable
              style={styles.revokeBtn}
              onPress={() => void ScreenMirror.setRemoteControlAllowed(false, 'Stopped on phone')}
            >
              <Text style={styles.revokeBtnText}>STOP</Text>
            </Pressable>
          </View>
        )}

        {role === 'controller' ? (
          <LaptopViewer
            controllerId={hostIdentity.deviceId}
            controllerName={hostIdentity.deviceName || `Android ${Platform.Version}`}
            relayUrl={relayUrl}
            onChangeRelayUrl={handleRelayUrlChange}
            savedPcSessions={savedPcs}
            onSavePcSession={savePcSession}
            onDeletePcSession={deletePcSession}
            onRequestScanLanPc={openScanner}
            pendingLanPc={pendingLanPc}
            onConsumePendingLanPc={() => setPendingLanPc(null)}
          />
        ) : (
          <>
            {/* Host Network Mode Switch: Shared Wi-Fi / Online */}
            <View style={styles.subTabs}>
              <Pressable
                style={[styles.subTab, hostNetMode === 'wifi' && styles.subTabActive]}
                onPress={() => setHostNetMode('wifi')}
              >
                <Ionicons name="wifi-outline" size={14} color={hostNetMode === 'wifi' ? '#f6cf73' : '#929cae'} />
                <Text style={[styles.subTabText, hostNetMode === 'wifi' && styles.subTabTextActive]}>WI-FI (LAN)</Text>
              </Pressable>
              <Pressable
                style={[styles.subTab, hostNetMode === 'online' && styles.subTabActive]}
                onPress={() => setHostNetMode('online')}
              >
                <Ionicons name="globe-outline" size={14} color={hostNetMode === 'online' ? '#f6cf73' : '#929cae'} />
                <Text style={[styles.subTabText, hostNetMode === 'online' && styles.subTabTextActive]}>ONLINE (QR)</Text>
              </Pressable>
            </View>

            {/* Host Wi-Fi QR Card (Phone -> Phone & Laptop direct Wi-Fi!) */}
            {hostNetMode === 'wifi' && status !== 'mirroring' && status !== 'paused' && (
              <View style={styles.card}>
                <View style={styles.cardHeaderRow}>
                  <View style={styles.rowCenter}>
                    <Ionicons name="qr-code-outline" size={13} color="#e6a832" />
                    <Text style={styles.cardLabel}>WIFI HOST QR (PHONE / PC)</Text>
                  </View>
                  <Pressable
                    style={styles.delBtn}
                    onPress={() => {
                      ScreenMirror.regenerateHostToken();
                      try { setHostIdentity(ScreenMirror.getHostIdentity()); } catch {}
                    }}
                  >
                    <Ionicons name="refresh-outline" size={14} color="#929cae" />
                  </Pressable>
                </View>
                <QrBox value={lanPhoneQrPayload} size={172} />
                <Text style={styles.tinyHint}>
                  Scan from another phone&apos;s <Text style={{ color: '#e6a832', fontWeight: '700' }}>CONTROLLER → WI-FI</Text> tab, then tap Start Sharing below.
                </Text>
                <Pressable style={styles.primaryBtn} onPress={() => void startLanPhoneHost()}>
                  <Ionicons name="radio-outline" size={15} color="#191408" />
                  <Text style={styles.btnTextDark}>START WI-FI HOST</Text>
                </Pressable>
              </View>
            )}

            {/* Trusted Devices (Permission saved until Host revokes!) */}
            {trustedControllers.length > 0 && (
              <View style={styles.card}>
                <View style={styles.cardHeaderRow}>
                  <View style={styles.rowCenter}>
                    <Ionicons name="shield-checkmark-outline" size={13} color="#38c98a" />
                    <Text style={styles.cardLabel}>TRUSTED CONTROLLERS</Text>
                  </View>
                  <Text style={styles.countText}>{trustedControllers.length}</Text>
                </View>
                <View style={{ gap: 6 }}>
                  {trustedControllers.map((c) => (
                    <View key={c.peerId} style={styles.savedRow}>
                      <View style={[styles.led, { backgroundColor: c.controlGranted ? '#38c98a' : '#5c6577' }]} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.savedName} numberOfLines={1}>{c.peerName || 'Device'}</Text>
                        <Text style={styles.savedMeta}>
                          {c.controlGranted ? 'Control allowed (permanent)' : 'Revoked'}
                        </Text>
                      </View>
                      {c.controlGranted && (
                        <Pressable
                          style={[styles.revokeBtn, { paddingHorizontal: 8, paddingVertical: 5 }]}
                          onPress={() => void handleRevokeController(c.peerId)}
                        >
                          <Text style={[styles.revokeBtnText, { fontSize: 10 }]}>REVOKE</Text>
                        </Pressable>
                      )}
                      <Pressable style={styles.delBtn} onPress={() => void handleRemoveController(c.peerId)}>
                        <Ionicons name="trash-outline" size={14} color="#929cae" />
                      </Pressable>
                    </View>
                  ))}
                </View>
              </View>
            )}
            {/* Compact Status + Accessibility Chip */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardLabel}>STATUS</Text>
                <Pressable
                  style={[styles.a11yChip, accessibilityEnabled && styles.a11yChipOn]}
                  onPress={() => void ScreenMirror.openAccessibilitySettings()}
                >
                  <Ionicons
                    name={accessibilityEnabled ? 'shield-checkmark-outline' : 'settings-outline'}
                    size={12}
                    color={accessibilityEnabled ? '#38c98a' : '#e6a832'}
                  />
                  <Text style={styles.a11yChipText}>
                    {accessibilityEnabled ? 'CTRL ON' : 'ENABLE CTRL'}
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
                  Android 13+: App Info → 3 dots → Allow restricted settings → Accessibility ON
                </Text>
              )}
            </View>

            {/* Saved Mirror Sessions (1-tap reconnect, no re-scanning QR!) */}
            {status !== 'mirroring' && status !== 'paused' && savedMirrors.length > 0 && (
              <View style={styles.card}>
                <View style={styles.cardHeaderRow}>
                  <View style={styles.rowCenter}>
                    <Ionicons name="bookmark-outline" size={13} color="#e6a832" />
                    <Text style={styles.cardLabel}>SAVED SESSIONS</Text>
                  </View>
                  <Text style={styles.countText}>{savedMirrors.length}</Text>
                </View>
                <View style={{ gap: 6 }}>
                  {savedMirrors.slice(0, 5).map((s) => (
                    <View key={s.id} style={styles.savedRow}>
                      <Ionicons
                        name={s.target.mode === 'online' ? 'globe-outline' : 'wifi-outline'}
                        size={15}
                        color="#38c98a"
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.savedName} numberOfLines={1}>
                          {s.target.name || (s.target.mode === 'online' ? `ID ${s.target.code}` : s.target.host)}
                        </Text>
                        <Text style={styles.savedMeta}>
                          {s.target.mode === 'online'
                            ? `Relay • ${s.target.code}`
                            : `LAN • ${s.target.host}:${s.target.port}`}
                        </Text>
                      </View>
                      <Pressable
                        style={styles.connectSmallBtn}
                        onPress={() => void triggerAllowAndMirror(s.target)}
                      >
                        <Ionicons name="play" size={12} color="#191408" />
                        <Text style={styles.connectSmallText}>GO</Text>
                      </Pressable>
                      <Pressable style={styles.delBtn} onPress={() => deleteMirrorSession(s.id)}>
                        <Ionicons name="trash-outline" size={14} color="#929cae" />
                      </Pressable>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Compact Dual Row: Audio + Quality */}
            <View style={styles.compactGrid}>
              <View style={[styles.card, { flex: 1 }]}>
                <View style={styles.rowCenter}>
                  <Ionicons name="volume-medium-outline" size={12} color="#e6a832" />
                  <Text style={styles.cardLabel}>AUDIO</Text>
                </View>
                <View style={styles.pillRow}>
                  {AUDIO_MODES.map((m) => {
                    const active = audioMode === m.key;
                    return (
                      <Pressable
                        key={m.key}
                        style={[styles.miniPill, active && styles.miniPillActive]}
                        onPress={() => void handleAudioModeChange(m.key)}
                      >
                        <Ionicons name={m.icon} size={13} color={active ? '#f6cf73' : '#929cae'} />
                        <Text style={[styles.miniPillSub, active && styles.miniPillTextActive]}>
                          {m.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={[styles.card, { flex: 1 }]}>
                <View style={styles.rowCenter}>
                  <Ionicons name="speedometer-outline" size={12} color="#e6a832" />
                  <Text style={styles.cardLabel}>QUALITY</Text>
                </View>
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
                  <Ionicons name={status === 'paused' ? 'play' : 'pause'} size={14} color="#e8ecf2" />
                  <Text style={styles.secondaryBtnText}>
                    {status === 'paused' ? 'RESUME' : 'PAUSE'}
                  </Text>
                </Pressable>
                <Pressable style={[styles.dangerBtn, { flex: 1 }]} onPress={handleStop}>
                  <Ionicons name="stop" size={14} color="#fff" />
                  <Text style={styles.btnTextLight}>STOP</Text>
                </Pressable>
              </View>
            ) : hostNetMode === 'online' ? (
              <View style={styles.card}>
                <Text style={styles.cardLabel}>RELAY CONNECT</Text>
                <TextInput
                  style={styles.input}
                  placeholder="wss://biomechasoft-relay.onrender.com"
                  placeholderTextColor="#697386"
                  autoCapitalize="none"
                  value={relayUrl}
                  onChangeText={handleRelayUrlChange}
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
                    <Ionicons name="play" size={14} color="#191408" />
                    <Text style={styles.btnTextDark}>CONNECT</Text>
                  </Pressable>
                  <Pressable style={[styles.secondaryBtn, { width: 52 }]} onPress={openScanner}>
                    <Ionicons name="qr-code-outline" size={18} color="#e8ecf2" />
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={styles.actionStack}>
                <Pressable style={styles.primaryBtn} onPress={openScanner}>
                  <Ionicons name="qr-code-outline" size={16} color="#191408" />
                  <Text style={styles.btnTextDark}>SCAN LAPTOP QR</Text>
                </Pressable>

                <View style={styles.btnRow}>
                  {pairing && (
                    <Pressable
                      style={[styles.secondaryBtn, { flex: 1 }]}
                      onPress={() => void triggerAllowAndMirror(pairing)}
                    >
                      <Ionicons name="refresh-outline" size={14} color="#e8ecf2" />
                      <Text style={styles.secondaryBtnText}>RECONNECT</Text>
                    </Pressable>
                  )}
                  <Pressable
                    style={[styles.secondaryBtn, { flex: 1 }]}
                    onPress={() => setShowManual((v) => !v)}
                  >
                    <Ionicons name="create-outline" size={14} color="#e8ecf2" />
                    <Text style={styles.secondaryBtnText}>
                      {showManual ? 'HIDE IP' : 'MANUAL IP'}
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
                      <Ionicons name="play" size={14} color="#191408" />
                      <Text style={styles.btnTextDark}>CONNECT</Text>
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
  root: {
    flex: 1,
    backgroundColor: '#0b0e14',
    paddingTop: Platform.OS === 'android' ? (RNStatusBar.currentHeight || 28) + 6 : 0,
    paddingBottom: Platform.OS === 'android' ? 16 : 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#111620',
    borderBottomWidth: 1,
    borderBottomColor: '#232a37',
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandBadge: {
    width: 34, height: 34, borderRadius: 9,
    backgroundColor: '#f5b301', borderWidth: 1, borderColor: '#fde047',
    alignItems: 'center', justifyContent: 'center',
  },
  brandBadgeText: { color: '#141108', fontSize: 13, fontWeight: '900', fontFamily: 'monospace' },
  title: { color: '#f8fafc', fontSize: 14.5, fontWeight: '800', fontFamily: 'monospace', letterSpacing: 1.4 },
  subtitle: { color: '#8b94a6', fontSize: 9.5, fontFamily: 'monospace', letterSpacing: 0.7 },
  statusPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
    backgroundColor: '#161c28', borderWidth: 1, borderColor: '#2a3342',
  },
  led: { width: 7, height: 7, borderRadius: 4 },
  statusText: { color: '#f1f5f9', fontSize: 10, fontWeight: '800', fontFamily: 'monospace', letterSpacing: 0.4 },
  container: { padding: 13, paddingBottom: 46, gap: 11 },
  subTabs: {
    flexDirection: 'row', backgroundColor: '#111620', borderRadius: 10,
    padding: 4, borderWidth: 1, borderColor: '#232a37', gap: 4,
  },
  subTab: {
    flex: 1, flexDirection: 'row', gap: 6, paddingVertical: 8,
    borderRadius: 7, alignItems: 'center', justifyContent: 'center',
  },
  subTabActive: { backgroundColor: 'rgba(245, 179, 1, 0.14)', borderWidth: 1, borderColor: '#f5b301' },
  subTabText: { color: '#8b94a6', fontSize: 11, fontWeight: '700', fontFamily: 'monospace' },
  subTabTextActive: { color: '#fde047' },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  modeTabs: {
    flexDirection: 'row', backgroundColor: '#111620', borderRadius: 11,
    padding: 4, borderWidth: 1, borderColor: '#232a37', gap: 4,
  },
  modeTab: {
    flex: 1, flexDirection: 'row', gap: 5, paddingVertical: 10,
    borderRadius: 8, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'transparent',
  },
  modeTabActive: { backgroundColor: '#f5b301', borderColor: '#fde047' },
  modeTabText: { color: '#94a3b8', fontSize: 10.5, fontWeight: '800', fontFamily: 'monospace' },
  modeTabTextActive: { color: '#141108' },
  card: {
    backgroundColor: '#151b26', borderRadius: 12, borderWidth: 1, borderColor: '#252d3c',
    padding: 13, gap: 9,
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardLabel: { color: '#f5b301', fontSize: 10, fontWeight: '800', letterSpacing: 1, fontFamily: 'monospace' },
  countText: { color: '#94a3b8', fontSize: 11, fontFamily: 'monospace', fontWeight: '700' },
  a11yChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999,
    backgroundColor: '#0e131b', borderWidth: 1, borderColor: '#f5b301',
  },
  a11yChipOn: { borderColor: '#22c55e', backgroundColor: 'rgba(34, 197, 94, 0.08)' },
  a11yChipText: { color: '#f1f5f9', fontSize: 9.5, fontWeight: '800', fontFamily: 'monospace' },
  statusRow: { flexDirection: 'row', alignItems: 'center' },
  statusMessage: { color: '#e2e8f0', fontSize: 12, lineHeight: 18, flex: 1, fontFamily: 'monospace' },
  tinyHint: { color: '#8b94a6', fontSize: 10.5, lineHeight: 15 },
  savedRow: {
    flexDirection: 'row', alignItems: 'center', gap: 9,
    backgroundColor: '#0e131b', borderRadius: 9, borderWidth: 1, borderColor: '#232a37',
    paddingHorizontal: 10, paddingVertical: 9,
  },
  savedName: { color: '#f1f5f9', fontSize: 12.5, fontWeight: '700', fontFamily: 'monospace' },
  savedMeta: { color: '#8b94a6', fontSize: 10, fontFamily: 'monospace' },
  connectSmallBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#f5b301', borderRadius: 7, paddingHorizontal: 12, paddingVertical: 7,
  },
  connectSmallText: { color: '#141108', fontSize: 10.5, fontWeight: '900', fontFamily: 'monospace' },
  delBtn: { padding: 6 },
  compactGrid: { flexDirection: 'row', gap: 9 },
  pillRow: { flexDirection: 'row', gap: 5 },
  miniPill: {
    flex: 1, paddingVertical: 7, paddingHorizontal: 2, borderRadius: 7,
    borderWidth: 1, borderColor: '#232a37', backgroundColor: '#0e131b',
    alignItems: 'center', gap: 2,
  },
  miniPillActive: { borderColor: '#f5b301', backgroundColor: 'rgba(245, 179, 1, 0.14)' },
  miniPillText: { color: '#e2e8f0', fontSize: 10.5, fontWeight: '800', fontFamily: 'monospace' },
  miniPillSub: { color: '#8b94a6', fontSize: 8.5, fontFamily: 'monospace' },
  miniPillTextActive: { color: '#fde047' },
  actionStack: { gap: 9 },
  btnRow: { flexDirection: 'row', gap: 8 },
  inputRow: { flexDirection: 'row', gap: 7 },
  primaryBtn: {
    flexDirection: 'row', justifyContent: 'center', gap: 7,
    backgroundColor: '#f5b301', borderRadius: 9, borderWidth: 1, borderColor: '#fde047',
    paddingVertical: 12, alignItems: 'center',
  },
  secondaryBtn: {
    flexDirection: 'row', justifyContent: 'center', gap: 6,
    backgroundColor: '#1f2634', borderRadius: 9, borderWidth: 1, borderColor: '#313b4e',
    paddingVertical: 11, alignItems: 'center',
  },
  dangerBtn: {
    flexDirection: 'row', justifyContent: 'center', gap: 6,
    backgroundColor: '#ef4444', borderRadius: 9, borderWidth: 1, borderColor: '#f87171',
    paddingVertical: 11, alignItems: 'center',
  },
  btnTextDark: { color: '#141108', fontSize: 12, fontWeight: '900', fontFamily: 'monospace', letterSpacing: 0.7 },
  btnTextLight: { color: '#ffffff', fontSize: 12, fontWeight: '800', fontFamily: 'monospace', letterSpacing: 0.7 },
  secondaryBtnText: { color: '#f1f5f9', fontSize: 11.5, fontWeight: '800', fontFamily: 'monospace' },
  input: {
    backgroundColor: '#0e131b', borderColor: '#2c3648', borderWidth: 1, borderRadius: 8,
    paddingHorizontal: 11, paddingVertical: 9, color: '#f1f5f9', fontSize: 12, fontFamily: 'monospace',
  },
  controlBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 9,
    backgroundColor: '#351418', borderWidth: 1, borderColor: '#ef4444', borderRadius: 10, padding: 11,
  },
  controlBannerTitle: { color: '#fecaca', fontSize: 11.5, fontWeight: '800', fontFamily: 'monospace' },
  controlBannerSub: { color: '#fca5a5', fontSize: 10.5, fontFamily: 'monospace', marginTop: 1 },
  revokeBtn: {
    backgroundColor: '#ef4444', paddingHorizontal: 13, paddingVertical: 8,
    borderRadius: 7, borderWidth: 1, borderColor: '#fca5a5',
  },
  revokeBtnText: { color: '#fff', fontSize: 11, fontWeight: '900', fontFamily: 'monospace' },
  scannerRoot: { flex: 1, backgroundColor: '#000' },
  scannerOverlay: {
    flex: 1, backgroundColor: 'rgba(11,14,20,0.62)', alignItems: 'center', justifyContent: 'center', padding: 20,
  },
  scannerTitle: { color: '#f5b301', fontSize: 16, fontWeight: '800', fontFamily: 'monospace', marginBottom: 20, letterSpacing: 1.2 },
  scannerFrame: { width: 228, height: 228, borderRadius: 16, borderWidth: 2, borderColor: '#f5b301' },
  scannerHint: { color: '#e2e8f0', fontSize: 11.5, fontFamily: 'monospace', textAlign: 'center', marginTop: 18 },
  cancelScanBtn: {
    marginTop: 22, flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 24, paddingVertical: 11, borderRadius: 9,
    backgroundColor: '#1a2130', borderWidth: 1, borderColor: '#334155',
  },
  cancelScanText: { color: '#f1f5f9', fontWeight: '800', fontFamily: 'monospace', fontSize: 12 },
});
