import React, { useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  Image,
  LayoutChangeEvent,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const len = bytes.length;
  let result = '';
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i];
    const b = i + 1 < len ? bytes[i + 1] : 0;
    const c = i + 2 < len ? bytes[i + 2] : 0;
    result += B64_CHARS[a >> 2];
    result += B64_CHARS[((a & 3) << 4) | (b >> 4)];
    result += i + 1 < len ? B64_CHARS[((b & 15) << 2) | (c >> 6)] : '=';
    result += i + 2 < len ? B64_CHARS[c & 63] : '=';
  }
  return result;
}

function generateCode(): string {
  return String(Math.floor(100000000 + Math.random() * 900000000));
}

function generatePin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function formatCode(code: string): string {
  const clean = code.replace(/\D/g, '');
  if (clean.length === 9) return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6)}`;
  return clean;
}

function buildRelayViewerUrl(relayUrl: string, code: string, pin: string): string {
  const base = relayUrl.trim().replace(/\/+$/, '');
  const withScheme = base.startsWith('ws://') || base.startsWith('wss://') ? base : `wss://${base}`;
  const path = withScheme.endsWith('/relay') ? withScheme : `${withScheme}/relay`;
  return `${path}?role=viewer&code=${encodeURIComponent(code.replace(/\D/g, ''))}&pin=${encodeURIComponent(pin.trim())}`;
}

export interface SavedPcSession {
  id: string;
  mode: 'lan' | 'lan-phone' | 'relay';
  hostType?: 'laptop' | 'phone';
  name: string;
  host?: string;
  port?: number;
  token?: string;
  relayUrl?: string;
  code?: string;
  pin?: string;
  trustToken?: string;
  controlGranted?: boolean;
  lastUsed: number;
}

interface Props {
  controllerId: string;
  controllerName: string;
  relayUrl: string;
  onChangeRelayUrl: (url: string) => void;
  savedPcSessions: SavedPcSession[];
  onSavePcSession: (session: SavedPcSession) => void;
  onDeletePcSession: (id: string) => void;
  onRequestScanLanPc: () => void;
  pendingLanPc?: { mode?: 'lan-pc' | 'lan-phone'; host: string; port: number; token: string; name?: string } | null;
  onConsumePendingLanPc?: () => void;
}

export default function LaptopViewer({
  controllerId,
  controllerName,
  relayUrl,
  onChangeRelayUrl,
  savedPcSessions,
  onSavePcSession,
  onDeletePcSession,
  onRequestScanLanPc,
  pendingLanPc,
  onConsumePendingLanPc,
}: Props) {
  const win = Dimensions.get('window');
  const portraitStageHeight = Math.max(360, Math.round(win.height * 0.48));

  const [pcMode, setPcMode] = useState<'lan' | 'relay'>('lan');
  const [lanHost, setLanHost] = useState('');
  const [lanPort, setLanPort] = useState('4789');
  const [lanToken, setLanToken] = useState('');
  const [lanName, setLanName] = useState('');

  const [sessionCode, setSessionCode] = useState(() => generateCode());
  const [sessionPin, setSessionPin] = useState(() => generatePin());

  const [wsState, setWsState] = useState<'idle' | 'waiting' | 'connected' | 'error'>('idle');
  const [statusMsg, setStatusMsg] = useState('Connect via LAN Wi-Fi or Relay.');
  const [remoteName, setRemoteName] = useState('');
  const [frameUri, setFrameUri] = useState<string | null>(null);
  const [frameSize, setFrameSize] = useState({ w: 1280, h: 720 });
  const [stageSize, setStageSize] = useState({ w: Math.max(300, win.width - 28), h: portraitStageHeight });
  const [landscapeMode, setLandscapeMode] = useState(false);
  const [fps, setFps] = useState(0);

  const [ctrlGranted, setCtrlGranted] = useState(false);
  const [ctrlPending, setCtrlPending] = useState(false);
  const [hostType, setHostType] = useState<'laptop' | 'phone'>('laptop');
  const [rightClickMode, setRightClickMode] = useState(false);
  const [showKeys, setShowKeys] = useState(false);
  const [typeText, setTypeText] = useState('');

  const activeSessionRef = useRef<SavedPcSession | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const framesRef = useRef(0);
  const touchStartRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMoveSentRef = useRef(0);
  const lastTypedRef = useRef('');

  useEffect(() => {
    const timer = setInterval(() => {
      setFps(framesRef.current);
      framesRef.current = 0;
    }, 1000);
    return () => {
      clearInterval(timer);
      disconnect();
    };
  }, []);

  useEffect(() => {
    if (pendingLanPc) {
      setPcMode('lan');
      setLanHost(pendingLanPc.host);
      setLanPort(String(pendingLanPc.port));
      setLanToken(pendingLanPc.token);
      setLanName(pendingLanPc.name || pendingLanPc.host);
      connectLan(
        pendingLanPc.host,
        pendingLanPc.port,
        pendingLanPc.token,
        pendingLanPc.name,
        pendingLanPc.mode === 'lan-phone' ? 'lan-phone' : 'lan'
      );
      onConsumePendingLanPc?.();
    }
  }, [pendingLanPc]);

  const sendJson = (obj: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(obj));
    return true;
  };

  const sendInput = (evt: Record<string, unknown>) => {
    if (!ctrlGranted) return;
    sendJson({ type: 'input', evt });
  };

  const openViewerSocket = (url: string, label: string, onOpenMsg: string) => {
    disconnect();
    setWsState('waiting');
    setStatusMsg(`Connecting to ${label}…`);

    const ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    wsRef.current = ws;

    ws.onopen = () => {
      setStatusMsg(onOpenMsg);
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'relay-ready') {
            setWsState('waiting');
            setStatusMsg(onOpenMsg);
          } else if (msg.type === 'phone-connected') {
            setWsState('connected');
            setRemoteName(msg.device || label);
            if (msg.hostType === 'phone' || msg.hostType === 'laptop') setHostType(msg.hostType);
            if (msg.width && msg.height) setFrameSize({ w: msg.width, h: msg.height });
            setStatusMsg(`Viewing ${msg.device || label}`);
            const cur = activeSessionRef.current;
            if (cur?.trustToken && cur?.controlGranted) {
              setCtrlPending(true);
              ws.send(JSON.stringify({
                type: 'control-request',
                fromName: controllerName,
                peerId: controllerId,
                trustToken: cur.trustToken,
              }));
            }
          } else if (msg.type === 'frame-meta') {
            if (msg.width && msg.height) setFrameSize({ w: msg.width, h: msg.height });
          } else if (msg.type === 'control-response') {
            setCtrlPending(false);
            if (msg.accepted) {
              setCtrlGranted(true);
              setStatusMsg(msg.autoGranted ? 'Trusted control active' : 'Control active (saved)');
              const cur = activeSessionRef.current;
              if (cur && msg.trustToken) {
                const updated: SavedPcSession = {
                  ...cur,
                  trustToken: msg.trustToken,
                  controlGranted: true,
                  name: msg.hostName || cur.name,
                  lastUsed: Date.now(),
                };
                activeSessionRef.current = updated;
                onSavePcSession(updated);
              }
            } else {
              setCtrlGranted(false);
              setStatusMsg(msg.reason || 'Control denied');
            }
          } else if (msg.type === 'control-revoked') {
            setCtrlGranted(false);
            setCtrlPending(false);
            setStatusMsg(msg.reason || 'Control revoked by host');
            const cur = activeSessionRef.current;
            if (cur) {
              const updated: SavedPcSession = { ...cur, controlGranted: false, lastUsed: Date.now() };
              activeSessionRef.current = updated;
              onSavePcSession(updated);
            }
          } else if (msg.type === 'phone-disconnected') {
            setCtrlGranted(false);
            setCtrlPending(false);
            setWsState('waiting');
            setFrameUri(null);
            setRemoteName('');
            setStatusMsg('Host stopped sharing.');
          }
        } catch {}
        return;
      }

      if (ev.data instanceof ArrayBuffer) {
        const u8 = new Uint8Array(ev.data);
        if (u8.length > 7 && u8[0] === 0x41 && u8[1] === 0x55) return;
        framesRef.current += 1;
        setFrameUri(`data:image/jpeg;base64,${arrayBufferToBase64(ev.data)}`);
        setWsState('connected');
      }
    };

    ws.onerror = () => {
      setWsState('error');
      setStatusMsg('Connection failed. Check IP/URL & sharing status.');
    };

    ws.onclose = (ev) => {
      if (wsRef.current === ws) {
        wsRef.current = null;
        setCtrlGranted(false);
        setCtrlPending(false);
        setWsState('idle');
        if (ev.code === 4001) setStatusMsg('Invalid token or PIN.');
        else if (ev.code === 4003) setStatusMsg('Blocked: must be on same Wi-Fi network.');
      }
    };
  };

  const connectLan = (
    h = lanHost,
    p = Number(lanPort) || 4789,
    tok = lanToken,
    name = lanName,
    kind: 'lan' | 'lan-phone' = 'lan'
  ) => {
    const cleanHost = h.trim();
    const cleanTok = tok.trim();
    if (!cleanHost || !cleanTok) {
      setWsState('error');
      setStatusMsg('Enter Host IP & token (or scan QR).');
      return;
    }
    const label = (name || cleanHost).trim();
    const id = `${kind}:${cleanHost}:${p}`;
    const existing = savedPcSessions.find((s) => s.id === id);
    const session: SavedPcSession = {
      id,
      mode: kind,
      hostType: kind === 'lan-phone' ? 'phone' : 'laptop',
      name: label,
      host: cleanHost,
      port: p,
      token: cleanTok,
      trustToken: existing?.trustToken,
      controlGranted: existing?.controlGranted,
      lastUsed: Date.now(),
    };
    activeSessionRef.current = session;
    setHostType(kind === 'lan-phone' ? 'phone' : 'laptop');
    onSavePcSession(session);
    const url =
      kind === 'lan-phone'
        ? `ws://${cleanHost}:${p}/?token=${encodeURIComponent(cleanTok)}&device=${encodeURIComponent(controllerName)}`
        : `ws://${cleanHost}:${p}/ws?role=lan-viewer&token=${encodeURIComponent(cleanTok)}&device=${encodeURIComponent(controllerName)}`;
    openViewerSocket(
      url,
      label,
      kind === 'lan-phone' ? 'Connecting to Host Phone over Wi-Fi…' : 'Waiting for laptop to start Host → Wi-Fi…'
    );
  };

  const connectRelay = (rUrl = relayUrl, code = sessionCode, pin = sessionPin) => {
    const cleanCode = code.replace(/\D/g, '');
    if (cleanCode.length < 6 || pin.trim().length < 4 || !rUrl.trim()) {
      setWsState('error');
      setStatusMsg('Valid Relay URL, ID & PIN required.');
      return;
    }
    const id = `relay:${cleanCode}`;
    const existing = savedPcSessions.find((s) => s.id === id);
    const session: SavedPcSession = {
      id,
      mode: 'relay',
      hostType: existing?.hostType || 'laptop',
      name: existing?.name || `Host ${formatCode(cleanCode)}`,
      relayUrl: rUrl.trim(),
      code: cleanCode,
      pin: pin.trim(),
      trustToken: existing?.trustToken,
      controlGranted: existing?.controlGranted,
      lastUsed: Date.now(),
    };
    activeSessionRef.current = session;
    onSavePcSession(session);
    const url = buildRelayViewerUrl(rUrl, cleanCode, pin);
    openViewerSocket(
      url,
      formatCode(cleanCode),
      `Waiting for Host (${formatCode(cleanCode)})…`
    );
  };

  const reconnectSaved = (s: SavedPcSession) => {
    if ((s.mode === 'lan' || s.mode === 'lan-phone') && s.host && s.token) {
      setPcMode('lan');
      setLanHost(s.host);
      setLanPort(String(s.port || (s.mode === 'lan-phone' ? 4790 : 4789)));
      setLanToken(s.token);
      setLanName(s.name);
      connectLan(s.host, s.port || (s.mode === 'lan-phone' ? 4790 : 4789), s.token, s.name, s.mode);
    } else if (s.mode === 'relay' && s.relayUrl && s.code && s.pin) {
      setPcMode('relay');
      onChangeRelayUrl(s.relayUrl);
      setSessionCode(s.code);
      setSessionPin(s.pin);
      connectRelay(s.relayUrl, s.code, s.pin);
    }
  };

  const disconnect = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    const old = wsRef.current;
    wsRef.current = null;
    if (old) {
      try { old.send(JSON.stringify({ type: 'control-release' })); } catch {}
      try { old.close(1000, 'Stopped'); } catch {}
    }
    setCtrlGranted(false);
    setCtrlPending(false);
    setFrameUri(null);
    setRemoteName('');
    setLandscapeMode(false);
    setWsState('idle');
    setFps(0);
    setStatusMsg('Connect via LAN Wi-Fi or Relay.');
  };

  const toggleControl = () => {
    if (ctrlGranted) {
      sendJson({ type: 'control-release' });
      setCtrlGranted(false);
      setCtrlPending(false);
      setStatusMsg('View-only mode');
    } else if (wsState === 'connected') {
      setCtrlPending(true);
      const savedTok = activeSessionRef.current?.trustToken || '';
      sendJson({
        type: 'control-request',
        fromName: controllerName,
        peerId: controllerId,
        trustToken: savedTok,
      });
      setStatusMsg(savedTok ? 'Reconnecting with saved permission…' : 'Waiting for Allow on host (one-time)…');
    }
  };

  const sendKeyTap = (key: string) => {
    sendInput({ t: 'key', k: key, down: true });
    sendInput({ t: 'key', k: key, down: false });
  };

  const handleTypeChange = (next: string) => {
    const prev = lastTypedRef.current;
    setTypeText(next);
    lastTypedRef.current = next;
    if (!ctrlGranted) return;
    if (next.length > prev.length) {
      for (const ch of next.slice(prev.length)) sendKeyTap(ch);
    } else if (next.length < prev.length) {
      for (let i = 0; i < prev.length - next.length; i += 1) sendKeyTap('Backspace');
    }
  };

  // Exact contain-rect touch mapping (works identically for portrait AND 90deg rotated landscape!)
  const mapPoint = (lx: number, ly: number, boxW: number, boxH: number) => {
    const sw = Math.max(1, boxW);
    const sh = Math.max(1, boxH);
    const fw = Math.max(1, frameSize.w);
    const fh = Math.max(1, frameSize.h);
    const scale = Math.min(sw / fw, sh / fh);
    const drawW = fw * scale;
    const drawH = fh * scale;
    const offsetX = (sw - drawW) / 2;
    const offsetY = (sh - drawH) / 2;
    return {
      x: Math.max(0, Math.min(1, (lx - offsetX) / Math.max(1, drawW))),
      y: Math.max(0, Math.min(1, (ly - offsetY) / Math.max(1, drawH))),
    };
  };

  const makeResponderHandlers = (boxW: number, boxH: number) => ({
    onStartShouldSetResponder: () => ctrlGranted,
    onMoveShouldSetResponder: () => ctrlGranted,
    onResponderGrant: (e: any) => {
      if (!ctrlGranted) return;
      const pos = mapPoint(e.nativeEvent.locationX, e.nativeEvent.locationY, boxW, boxH);
      touchStartRef.current = { x: pos.x, y: pos.y, t: Date.now() };
      sendInput({ t: 'move', x: pos.x, y: pos.y });
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = setTimeout(() => {
        longPressTimerRef.current = null;
        if (touchStartRef.current) {
          sendInput({ t: 'down', b: 'right', x: touchStartRef.current.x, y: touchStartRef.current.y });
          sendInput({ t: 'up', b: 'right', x: touchStartRef.current.x, y: touchStartRef.current.y });
          touchStartRef.current = null;
        }
      }, 500);
    },
    onResponderMove: (e: any) => {
      if (!ctrlGranted) return;
      const now = Date.now();
      if (now - lastMoveSentRef.current < 35) return;
      lastMoveSentRef.current = now;
      const pos = mapPoint(e.nativeEvent.locationX, e.nativeEvent.locationY, boxW, boxH);
      if (touchStartRef.current && Math.hypot(pos.x - touchStartRef.current.x, pos.y - touchStartRef.current.y) > 0.025) {
        if (longPressTimerRef.current) { clearTimeout(longPressTimerRef.current); longPressTimerRef.current = null; }
      }
      sendInput({ t: 'move', x: pos.x, y: pos.y });
    },
    onResponderRelease: (e: any) => {
      if (!ctrlGranted) return;
      if (longPressTimerRef.current) { clearTimeout(longPressTimerRef.current); longPressTimerRef.current = null; }
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!start) return;
      const pos = mapPoint(e.nativeEvent.locationX, e.nativeEvent.locationY, boxW, boxH);
      if (Math.hypot(pos.x - start.x, pos.y - start.y) < 0.03) {
        const btn = rightClickMode ? 'right' : 'left';
        sendInput({ t: 'down', b: btn, x: pos.x, y: pos.y });
        sendInput({ t: 'up', b: btn, x: pos.x, y: pos.y });
      }
    },
  });

  const onStageLayout = (e: LayoutChangeEvent) => {
    setStageSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  };

  const renderToolbar = (compact = false) => (
    <View style={[styles.toolbar, compact && styles.toolbarLandscape]}>
      <Pressable
        style={[styles.toolBtn, ctrlGranted ? styles.toolDanger : styles.toolAmber]}
        onPress={toggleControl}
        disabled={wsState !== 'connected'}
      >
        <Ionicons
          name={ctrlGranted ? 'hand-left' : 'hand-left-outline'}
          size={15}
          color={ctrlGranted ? '#fff' : '#191408'}
        />
        <Text style={[styles.toolText, ctrlGranted ? { color: '#fff' } : { color: '#191408' }]}>
          {ctrlGranted ? 'REL' : ctrlPending ? '...' : 'CTRL'}
        </Text>
      </Pressable>

      <Pressable
        style={[styles.toolBtn, rightClickMode && styles.toolActive]}
        onPress={() => setRightClickMode((v) => !v)}
        disabled={!ctrlGranted}
      >
        <Ionicons name="radio-button-on-outline" size={14} color="#e8ecf2" />
        <Text style={styles.toolTextLight}>{rightClickMode ? 'R' : 'L'}</Text>
      </Pressable>

      <Pressable style={styles.toolBtn} onPress={() => sendInput({ t: 'wheel', d: 180 })} disabled={!ctrlGranted}>
        <Ionicons name="chevron-up" size={16} color="#e8ecf2" />
      </Pressable>
      <Pressable style={styles.toolBtn} onPress={() => sendInput({ t: 'wheel', d: -180 })} disabled={!ctrlGranted}>
        <Ionicons name="chevron-down" size={16} color="#e8ecf2" />
      </Pressable>

      <Pressable
        style={[styles.toolBtn, showKeys && styles.toolActive]}
        onPress={() => setShowKeys((v) => !v)}
        disabled={!ctrlGranted}
      >
        <Ionicons name="keypad-outline" size={15} color="#e8ecf2" />
      </Pressable>

      {hostType === 'phone' && (
        <>
          <Pressable
            style={styles.toolBtn}
            onPress={() => sendJson({ type: 'android-action', global: 'back' })}
            disabled={!ctrlGranted}
          >
            <Ionicons name="chevron-back" size={15} color="#e8ecf2" />
          </Pressable>
          <Pressable
            style={styles.toolBtn}
            onPress={() => sendJson({ type: 'android-action', global: 'home' })}
            disabled={!ctrlGranted}
          >
            <Ionicons name="ellipse-outline" size={13} color="#e8ecf2" />
          </Pressable>
          <Pressable
            style={styles.toolBtn}
            onPress={() => sendJson({ type: 'android-action', global: 'recents' })}
            disabled={!ctrlGranted}
          >
            <Ionicons name="square-outline" size={12} color="#e8ecf2" />
          </Pressable>
        </>
      )}

      <Pressable
        style={[styles.toolBtn, landscapeMode && styles.toolActive]}
        onPress={() => setLandscapeMode((v) => !v)}
      >
        <Ionicons
          name={landscapeMode ? 'contract-outline' : 'phone-landscape-outline'}
          size={15}
          color="#e8ecf2"
        />
      </Pressable>
    </View>
  );

  const renderKeyDrawer = () =>
    showKeys && ctrlGranted ? (
      <View style={styles.keyDrawer}>
        <View style={styles.keyRow}>
          {[
            { label: 'ESC', k: 'Escape' },
            { label: 'TAB', k: 'Tab' },
            { label: 'WIN', k: 'Meta' },
            { label: 'BKSP', k: 'Backspace' },
            { label: 'ENT', k: 'Enter' },
          ].map((item) => (
            <Pressable key={item.k} style={styles.keyChip} onPress={() => sendKeyTap(item.k)}>
              <Text style={styles.keyChipText}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          style={styles.input}
          placeholder="Type keys to send to laptop…"
          placeholderTextColor="#697386"
          value={typeText}
          onChangeText={handleTypeChange}
          autoCorrect={false}
          autoCapitalize="none"
        />
      </View>
    ) : null;

  const ledColor =
    wsState === 'connected' ? '#38c98a' : wsState === 'waiting' ? '#e6a832' : wsState === 'error' ? '#d9534f' : '#5c6577';

  // Fullscreen dedicated landscape dimensions (rotated 90deg inside portrait screen)
  const landW = Math.max(300, win.height - 70);
  const landH = Math.max(200, win.width - 12);

  return (
    <View style={styles.wrap}>
      {/* Saved PC Sessions (1-tap reconnect!) */}
      {wsState === 'idle' && savedPcSessions.length > 0 && (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.rowCenter}>
              <Ionicons name="bookmark-outline" size={13} color="#e6a832" />
              <Text style={styles.cardLabel}>SAVED LAPTOPS</Text>
            </View>
            <Text style={styles.countText}>{savedPcSessions.length}</Text>
          </View>
          <View style={{ gap: 6 }}>
            {savedPcSessions.map((s) => (
              <View key={s.id} style={styles.savedRow}>
                <Ionicons
                  name={s.mode === 'lan' ? 'wifi-outline' : 'globe-outline'}
                  size={15}
                  color="#38c98a"
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.savedName} numberOfLines={1}>{s.name}</Text>
                  <Text style={styles.savedMeta}>
                    {s.mode === 'lan' ? `${s.host}:${s.port}` : `ID ${formatCode(s.code || '')}`}
                  </Text>
                </View>
                <Pressable style={styles.connectSmallBtn} onPress={() => reconnectSaved(s)}>
                  <Ionicons name="play" size={12} color="#191408" />
                  <Text style={styles.connectSmallText}>GO</Text>
                </Pressable>
                <Pressable style={styles.delBtn} onPress={() => onDeletePcSession(s.id)}>
                  <Ionicons name="trash-outline" size={14} color="#929cae" />
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Connect Card */}
      {wsState === 'idle' || wsState === 'error' ? (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.rowCenter}>
              <View style={[styles.led, { backgroundColor: ledColor }]} />
              <Text style={styles.cardLabel}>CONNECT TO PC</Text>
            </View>
            <View style={styles.subTabs}>
              <Pressable
                style={[styles.subTab, pcMode === 'lan' && styles.subTabActive]}
                onPress={() => setPcMode('lan')}
              >
                <Ionicons name="wifi-outline" size={12} color={pcMode === 'lan' ? '#191408' : '#929cae'} />
                <Text style={[styles.subTabText, pcMode === 'lan' && styles.subTabTextActive]}>LAN</Text>
              </Pressable>
              <Pressable
                style={[styles.subTab, pcMode === 'relay' && styles.subTabActive]}
                onPress={() => setPcMode('relay')}
              >
                <Ionicons name="globe-outline" size={12} color={pcMode === 'relay' ? '#191408' : '#929cae'} />
                <Text style={[styles.subTabText, pcMode === 'relay' && styles.subTabTextActive]}>RELAY</Text>
              </Pressable>
            </View>
          </View>

          {pcMode === 'lan' ? (
            <>
              <View style={styles.inputRow}>
                <TextInput
                  style={[styles.input, { flex: 1.5 }]}
                  placeholder="Laptop IP (192.168.x.x)"
                  placeholderTextColor="#697386"
                  value={lanHost}
                  onChangeText={setLanHost}
                  autoCapitalize="none"
                />
                <TextInput
                  style={[styles.input, { flex: 0.7 }]}
                  placeholder="4789"
                  placeholderTextColor="#697386"
                  value={lanPort}
                  onChangeText={setLanPort}
                  keyboardType="number-pad"
                />
              </View>
              <TextInput
                style={styles.input}
                placeholder="LAN Share Token"
                placeholderTextColor="#697386"
                value={lanToken}
                onChangeText={setLanToken}
                autoCapitalize="none"
              />
              <View style={styles.btnRow}>
                <Pressable style={[styles.amberBtn, { flex: 1 }]} onPress={() => connectLan()}>
                  <Ionicons name="play" size={14} color="#191408" />
                  <Text style={styles.amberBtnText}>CONNECT LAN</Text>
                </Pressable>
                <Pressable style={styles.qrBtn} onPress={onRequestScanLanPc}>
                  <Ionicons name="qr-code-outline" size={18} color="#e8ecf2" />
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <View style={styles.idBox}>
                <View style={styles.idRow}>
                  <Text style={styles.idKey}>ID</Text>
                  <Text style={styles.idVal}>{formatCode(sessionCode)}</Text>
                </View>
                <View style={styles.idRow}>
                  <Text style={styles.idKey}>PIN</Text>
                  <Text style={[styles.idVal, { color: '#38c98a' }]}>{sessionPin}</Text>
                </View>
              </View>
              <TextInput
                style={styles.input}
                placeholder="Relay URL"
                placeholderTextColor="#697386"
                autoCapitalize="none"
                value={relayUrl}
                onChangeText={onChangeRelayUrl}
              />
              <View style={styles.btnRow}>
                <Pressable style={[styles.amberBtn, { flex: 1 }]} onPress={() => connectRelay()}>
                  <Ionicons name="radio-outline" size={14} color="#191408" />
                  <Text style={styles.amberBtnText}>LISTEN RELAY</Text>
                </Pressable>
                <Pressable
                  style={styles.qrBtn}
                  onPress={() => {
                    setSessionCode(generateCode());
                    setSessionPin(generatePin());
                  }}
                >
                  <Ionicons name="refresh-outline" size={18} color="#e8ecf2" />
                </Pressable>
              </View>
            </>
          )}
          {wsState === 'error' && <Text style={styles.errText}>{statusMsg}</Text>}
        </View>
      ) : (
        /* Taller Normal Viewport */
        <View style={styles.viewerCard}>
          <View style={styles.viewerBar}>
            <View style={styles.rowCenter}>
              <View style={[styles.led, { backgroundColor: ledColor }]} />
              <Text style={styles.viewerTitle} numberOfLines={1}>
                {remoteName || (pcMode === 'lan' ? 'LAN PC' : 'RELAY PC')}
              </Text>
            </View>
            <View style={styles.rowCenter}>
              <Text style={styles.viewerMeta}>
                {frameSize.w}×{frameSize.h} · {fps}fps
              </Text>
              <Pressable style={styles.stopIconBtn} onPress={disconnect}>
                <Ionicons name="stop" size={13} color="#fff" />
              </Pressable>
            </View>
          </View>

          <View
            style={[styles.stage, { height: portraitStageHeight }, ctrlGranted && styles.stageCtrl]}
            onLayout={onStageLayout}
            {...makeResponderHandlers(stageSize.w, stageSize.h)}
          >
            {frameUri ? (
              <Image source={{ uri: frameUri }} style={styles.frame} resizeMode="contain" fadeDuration={0} />
            ) : (
              <View style={styles.waitWrap}>
                <Ionicons name="desktop-outline" size={32} color="#454f62" />
                <Text style={styles.stagePlaceholder}>{statusMsg}</Text>
              </View>
            )}
          </View>

          {renderToolbar(false)}
          {renderKeyDrawer()}
        </View>
      )}

      {/* Dedicated Full-Screen Landscape Modal (true 90deg rotated viewport) */}
      <Modal
        visible={landscapeMode && wsState !== 'idle'}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setLandscapeMode(false)}
      >
        <View style={styles.landModalRoot}>
          <View
            style={[
              styles.landRotatedContainer,
              { width: landW, height: landH },
            ]}
          >
            <View
              style={[styles.landStage, { width: landW, height: landH - 46 }, ctrlGranted && styles.stageCtrl]}
              {...makeResponderHandlers(landW, landH - 46)}
            >
              {frameUri ? (
                <Image source={{ uri: frameUri }} style={styles.frame} resizeMode="contain" fadeDuration={0} />
              ) : (
                <Text style={styles.stagePlaceholder}>{statusMsg}</Text>
              )}
            </View>
            {renderKeyDrawer()}
            {renderToolbar(true)}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 9 },
  card: {
    backgroundColor: '#21252f',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#323947',
    borderBottomWidth: 2,
    borderBottomColor: '#090a0d',
    padding: 10,
    gap: 8,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  led: { width: 8, height: 8, borderRadius: 4 },
  cardLabel: { color: '#e6a832', fontSize: 10.5, fontWeight: '800', letterSpacing: 1, fontFamily: 'monospace' },
  countText: { color: '#929cae', fontSize: 11, fontFamily: 'monospace', fontWeight: '700' },
  subTabs: {
    flexDirection: 'row',
    backgroundColor: '#14171d',
    borderRadius: 4,
    padding: 2,
    borderWidth: 1,
    borderColor: '#323947',
    gap: 2,
  },
  subTab: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 3 },
  subTabActive: { backgroundColor: '#e6a832' },
  subTabText: { color: '#929cae', fontSize: 10, fontWeight: '800', fontFamily: 'monospace' },
  subTabTextActive: { color: '#191408' },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#14171d',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#323947',
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  savedName: { color: '#e8ecf2', fontSize: 12, fontWeight: '700', fontFamily: 'monospace' },
  savedMeta: { color: '#8f99ab', fontSize: 10, fontFamily: 'monospace' },
  connectSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#e6a832',
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  connectSmallText: { color: '#191408', fontSize: 10.5, fontWeight: '900', fontFamily: 'monospace' },
  delBtn: { padding: 5 },
  idBox: {
    backgroundColor: '#14171d',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#323947',
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 4,
  },
  idRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  idKey: { color: '#929cae', fontSize: 11, fontFamily: 'monospace', fontWeight: '700' },
  idVal: { color: '#e6a832', fontSize: 15, fontFamily: 'monospace', fontWeight: '800', letterSpacing: 1 },
  inputRow: { flexDirection: 'row', gap: 6 },
  btnRow: { flexDirection: 'row', gap: 6 },
  input: {
    backgroundColor: '#14171d',
    borderWidth: 1,
    borderColor: '#454f62',
    borderRadius: 5,
    paddingHorizontal: 9,
    paddingVertical: 8,
    color: '#e8ecf2',
    fontSize: 12,
    fontFamily: 'monospace',
  },
  amberBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#e6a832',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#f6cf73',
    borderBottomWidth: 2,
    borderBottomColor: '#8f6514',
    paddingVertical: 10,
  },
  amberBtnText: { color: '#191408', fontSize: 12, fontWeight: '900', fontFamily: 'monospace', letterSpacing: 0.6 },
  qrBtn: {
    width: 44,
    borderRadius: 5,
    backgroundColor: '#2c3240',
    borderWidth: 1,
    borderColor: '#454f62',
    alignItems: 'center',
    justifyContent: 'center',
  },
  errText: { color: '#fca5a5', fontSize: 11, fontFamily: 'monospace' },
  viewerCard: {
    backgroundColor: '#191c23',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#323947',
    overflow: 'hidden',
  },
  viewerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 9,
    paddingVertical: 6,
    backgroundColor: '#252a34',
    borderBottomWidth: 1,
    borderBottomColor: '#090a0d',
  },
  viewerTitle: { color: '#f3e4b8', fontSize: 11, fontWeight: '800', fontFamily: 'monospace', maxWidth: 150 },
  viewerMeta: { color: '#e6a832', fontSize: 10, fontFamily: 'monospace' },
  stopIconBtn: {
    backgroundColor: '#d9534f',
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 4,
    marginLeft: 4,
  },
  stage: {
    width: '100%',
    backgroundColor: '#0b0d11',
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#323947',
  },
  stageCtrl: { borderWidth: 2, borderColor: '#d9534f' },
  frame: { width: '100%', height: '100%' },
  waitWrap: { alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  stagePlaceholder: { color: '#929cae', fontSize: 11.5, fontFamily: 'monospace', textAlign: 'center', lineHeight: 17 },
  toolbar: { flexDirection: 'row', gap: 4, padding: 6, backgroundColor: '#21252f' },
  toolbarLandscape: { paddingHorizontal: 8, paddingVertical: 5, backgroundColor: '#191c23' },
  toolBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 4,
    paddingVertical: 8,
    borderRadius: 4,
    backgroundColor: '#2c3240',
    borderWidth: 1,
    borderColor: '#454f62',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolAmber: { backgroundColor: '#e6a832', borderColor: '#f6cf73' },
  toolDanger: { backgroundColor: '#d9534f', borderColor: '#ea7875' },
  toolActive: { backgroundColor: '#233349', borderColor: '#3b82d6' },
  toolText: { fontSize: 10.5, fontWeight: '900', fontFamily: 'monospace' },
  toolTextLight: { color: '#e8ecf2', fontSize: 10.5, fontWeight: '800', fontFamily: 'monospace' },
  keyDrawer: { padding: 6, gap: 6, backgroundColor: '#191c23', borderTopWidth: 1, borderTopColor: '#323947' },
  keyRow: { flexDirection: 'row', gap: 4 },
  keyChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 4,
    backgroundColor: '#2c3240',
    borderWidth: 1,
    borderColor: '#454f62',
    alignItems: 'center',
  },
  keyChipText: { color: '#e6a832', fontSize: 9.5, fontWeight: '800', fontFamily: 'monospace' },
  landModalRoot: {
    flex: 1,
    backgroundColor: '#000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  landRotatedContainer: {
    transform: [{ rotate: '90deg' }],
    backgroundColor: '#0b0d11',
    justifyContent: 'space-between',
  },
  landStage: {
    backgroundColor: '#000',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
