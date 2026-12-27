import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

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

function buildViewerWsUrl(relayUrl: string, code: string, pin: string): string {
  const base = relayUrl.trim().replace(/\/+$/, '');
  const withScheme = base.startsWith('ws://') || base.startsWith('wss://') ? base : `wss://${base}`;
  const path = withScheme.endsWith('/relay') ? withScheme : `${withScheme}/relay`;
  return `${path}?role=viewer&code=${encodeURIComponent(code.replace(/\D/g, ''))}&pin=${encodeURIComponent(pin.trim())}`;
}

interface Props {
  relayUrl: string;
  onChangeRelayUrl: (url: string) => void;
}

export default function LaptopViewer({ relayUrl, onChangeRelayUrl }: Props) {
  const [sessionCode, setSessionCode] = useState(() => generateCode());
  const [sessionPin, setSessionPin] = useState(() => generatePin());
  const [wsState, setWsState] = useState<'idle' | 'waiting' | 'connected' | 'error'>('idle');
  const [statusMsg, setStatusMsg] = useState('Tap Listen, then enter ID & PIN in laptop Share tab.');
  const [remoteName, setRemoteName] = useState('');
  const [frameUri, setFrameUri] = useState<string | null>(null);
  const [frameSize, setFrameSize] = useState({ w: 1280, h: 720 });
  const [stageSize, setStageSize] = useState({ w: 320, h: 200 });
  const [fps, setFps] = useState(0);

  // Remote control state
  const [ctrlGranted, setCtrlGranted] = useState(false);
  const [ctrlPending, setCtrlPending] = useState(false);
  const [rightClickMode, setRightClickMode] = useState(false);
  const [showKeys, setShowKeys] = useState(false);
  const [typeText, setTypeText] = useState('');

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

  const connectViewer = () => {
    disconnect();
    const cleanCode = sessionCode.replace(/\D/g, '');
    if (cleanCode.length < 6 || sessionPin.trim().length < 4 || !relayUrl.trim()) {
      setWsState('error');
      setStatusMsg('Valid Relay URL, 9-digit ID, and PIN required.');
      return;
    }

    const url = buildViewerWsUrl(relayUrl, cleanCode, sessionPin);
    setWsState('waiting');
    setStatusMsg('Connecting to relay…');

    const ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    wsRef.current = ws;

    ws.onopen = () => {
      setStatusMsg('Waiting for laptop to start sharing…');
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'relay-ready') {
            setWsState('waiting');
            setStatusMsg(`Ready! Enter ${formatCode(cleanCode)} / ${sessionPin} on laptop Share tab.`);
          } else if (msg.type === 'phone-connected') {
            setWsState('connected');
            setRemoteName(msg.device || 'Laptop');
            if (msg.width && msg.height) setFrameSize({ w: msg.width, h: msg.height });
            setStatusMsg(`Viewing ${msg.device || 'Laptop'} (view-only)`);
          } else if (msg.type === 'frame-meta') {
            if (msg.width && msg.height) setFrameSize({ w: msg.width, h: msg.height });
          } else if (msg.type === 'control-response') {
            setCtrlPending(false);
            if (msg.accepted) {
              setCtrlGranted(true);
              setStatusMsg('Control GRANTED — touch screen to control PC');
            } else {
              setCtrlGranted(false);
              setStatusMsg('Control denied on laptop');
            }
          } else if (msg.type === 'control-revoked') {
            setCtrlGranted(false);
            setCtrlPending(false);
            setStatusMsg(msg.reason || 'Control revoked on laptop');
          } else if (msg.type === 'phone-disconnected') {
            setCtrlGranted(false);
            setCtrlPending(false);
            setWsState('waiting');
            setFrameUri(null);
            setRemoteName('');
            setStatusMsg('Laptop disconnected. Waiting…');
          }
        } catch {}
        return;
      }

      if (ev.data instanceof ArrayBuffer) {
        const u8 = new Uint8Array(ev.data);
        // Skip 'A' 'U' audio packets on viewer display path
        if (u8.length > 7 && u8[0] === 0x41 && u8[1] === 0x55) return;
        framesRef.current += 1;
        const b64 = arrayBufferToBase64(ev.data);
        setFrameUri(`data:image/jpeg;base64,${b64}`);
        if (wsState !== 'connected') setWsState('connected');
      }
    };

    ws.onerror = () => {
      setWsState('error');
      setStatusMsg('Relay connection error.');
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
        setCtrlGranted(false);
        setCtrlPending(false);
        setWsState('idle');
      }
    };
  };

  const disconnect = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    const old = wsRef.current;
    wsRef.current = null;
    if (old) {
      try {
        old.send(JSON.stringify({ type: 'control-release' }));
      } catch {}
      try {
        old.close(1000, 'Stopped');
      } catch {}
    }
    setCtrlGranted(false);
    setCtrlPending(false);
    setFrameUri(null);
    setRemoteName('');
    setWsState('idle');
    setFps(0);
    setStatusMsg('Tap Listen, then enter ID & PIN in laptop Share tab.');
  };

  const toggleControl = () => {
    if (ctrlGranted) {
      sendJson({ type: 'control-release' });
      setCtrlGranted(false);
      setCtrlPending(false);
      setStatusMsg('Released laptop control (view-only)');
    } else if (wsState === 'connected') {
      setCtrlPending(true);
      sendJson({ type: 'control-request', fromName: 'Biomechasoft Phone' });
      setStatusMsg('Asking laptop for control…');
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
      const added = next.slice(prev.length);
      for (const ch of added) {
        sendKeyTap(ch);
      }
    } else if (next.length < prev.length) {
      const removed = prev.length - next.length;
      for (let i = 0; i < removed; i += 1) {
        sendKeyTap('Backspace');
      }
    }
  };

  // Compute exact displayed image rect inside stage (resizeMode="contain")
  const mapTouchToNormalized = (lx: number, ly: number): { x: number; y: number } => {
    const sw = Math.max(1, stageSize.w);
    const sh = Math.max(1, stageSize.h);
    const fw = Math.max(1, frameSize.w);
    const fh = Math.max(1, frameSize.h);
    const scale = Math.min(sw / fw, sh / fh);
    const drawW = fw * scale;
    const drawH = fh * scale;
    const offsetX = (sw - drawW) / 2;
    const offsetY = (sh - drawH) / 2;
    const nx = (lx - offsetX) / Math.max(1, drawW);
    const ny = (ly - offsetY) / Math.max(1, drawH);
    return {
      x: Math.max(0, Math.min(1, nx)),
      y: Math.max(0, Math.min(1, ny)),
    };
  };

  const onStageLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setStageSize({ w: width, h: height });
  };

  const handleGrant = (lx: number, ly: number) => {
    if (!ctrlGranted) return;
    const pos = mapTouchToNormalized(lx, ly);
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
    }, 520);
  };

  const handleMove = (lx: number, ly: number) => {
    if (!ctrlGranted) return;
    const now = Date.now();
    if (now - lastMoveSentRef.current < 35) return;
    lastMoveSentRef.current = now;
    const pos = mapTouchToNormalized(lx, ly);
    if (touchStartRef.current) {
      const moved = Math.hypot(pos.x - touchStartRef.current.x, pos.y - touchStartRef.current.y);
      if (moved > 0.025 && longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    }
    sendInput({ t: 'move', x: pos.x, y: pos.y });
  };

  const handleRelease = (lx: number, ly: number) => {
    if (!ctrlGranted) return;
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const pos = mapTouchToNormalized(lx, ly);
    const moved = Math.hypot(pos.x - start.x, pos.y - start.y);
    if (moved < 0.03) {
      const btn = rightClickMode ? 'right' : 'left';
      sendInput({ t: 'down', b: btn, x: pos.x, y: pos.y });
      sendInput({ t: 'up', b: btn, x: pos.x, y: pos.y });
    }
  };

  const ledColor =
    wsState === 'connected' ? '#38c98a' : wsState === 'waiting' ? '#e6a832' : wsState === 'error' ? '#d9534f' : '#5c6577';

  return (
    <View style={styles.wrap}>
      {/* Compact Session Card */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.rowCenter}>
            <View style={[styles.led, { backgroundColor: ledColor }]} />
            <Text style={styles.cardLabel}>CONTROL LAPTOP</Text>
          </View>
          {wsState === 'idle' && (
            <Pressable
              style={styles.miniBtn}
              onPress={() => {
                setSessionCode(generateCode());
                setSessionPin(generatePin());
              }}
            >
              <Text style={styles.miniBtnText}>↻ NEW</Text>
            </Pressable>
          )}
        </View>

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

        {wsState === 'idle' || wsState === 'error' ? (
          <>
            <TextInput
              style={styles.input}
              placeholder="Relay URL"
              placeholderTextColor="#697386"
              autoCapitalize="none"
              value={relayUrl}
              onChangeText={onChangeRelayUrl}
            />
            <Pressable style={styles.amberBtn} onPress={connectViewer}>
              <Text style={styles.amberBtnText}>▶ LISTEN FOR LAPTOP</Text>
            </Pressable>
          </>
        ) : (
          <View style={styles.statusRow}>
            <Text style={styles.statusText} numberOfLines={2}>
              {statusMsg}
            </Text>
            <Pressable style={styles.stopBtn} onPress={disconnect}>
              <Text style={styles.stopBtnText}>■</Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Live Laptop Viewport */}
      {wsState !== 'idle' && (
        <View style={styles.viewerCard}>
          <View style={styles.viewerBar}>
            <Text style={styles.viewerTitle} numberOfLines={1}>
              {remoteName ? `PC: ${remoteName}` : 'WAITING…'}
            </Text>
            <Text style={styles.viewerMeta}>
              {frameSize.w}×{frameSize.h} • {fps}fps
            </Text>
          </View>

          <View
            style={[styles.stage, ctrlGranted && styles.stageCtrl]}
            onLayout={onStageLayout}
            onStartShouldSetResponder={() => ctrlGranted}
            onMoveShouldSetResponder={() => ctrlGranted}
            onResponderGrant={(e) => handleGrant(e.nativeEvent.locationX, e.nativeEvent.locationY)}
            onResponderMove={(e) => handleMove(e.nativeEvent.locationX, e.nativeEvent.locationY)}
            onResponderRelease={(e) => handleRelease(e.nativeEvent.locationX, e.nativeEvent.locationY)}
          >
            {frameUri ? (
              <Image
                source={{ uri: frameUri }}
                style={styles.frame}
                resizeMode="contain"
                fadeDuration={0}
              />
            ) : (
              <Text style={styles.stagePlaceholder}>
                On laptop Share tab → Online Relay{'\n'}Enter ID {formatCode(sessionCode)} / PIN {sessionPin}
              </Text>
            )}
          </View>

          {/* Compact Control Toolbar */}
          <View style={styles.toolbar}>
            <Pressable
              style={[styles.toolBtn, ctrlGranted ? styles.toolDanger : styles.toolAmber]}
              onPress={toggleControl}
              disabled={wsState !== 'connected'}
            >
              <Text style={[styles.toolText, ctrlGranted ? { color: '#fff' } : { color: '#191408' }]}>
                {ctrlGranted ? '✕ REL' : ctrlPending ? '…' : '⊕ CTRL'}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.toolBtn, rightClickMode && styles.toolActive]}
              onPress={() => setRightClickMode((v) => !v)}
              disabled={!ctrlGranted}
            >
              <Text style={styles.toolTextLight}>{rightClickMode ? 'R-CLK' : 'L-CLK'}</Text>
            </Pressable>
            <Pressable
              style={styles.toolBtn}
              onPress={() => sendInput({ t: 'wheel', d: 180 })}
              disabled={!ctrlGranted}
            >
              <Text style={styles.toolTextLight}>▲</Text>
            </Pressable>
            <Pressable
              style={styles.toolBtn}
              onPress={() => sendInput({ t: 'wheel', d: -180 })}
              disabled={!ctrlGranted}
            >
              <Text style={styles.toolTextLight}>▼</Text>
            </Pressable>
            <Pressable
              style={[styles.toolBtn, showKeys && styles.toolActive]}
              onPress={() => setShowKeys((v) => !v)}
              disabled={!ctrlGranted}
            >
              <Text style={styles.toolTextLight}>⌨</Text>
            </Pressable>
          </View>

          {/* Compact Keyboard Drawer */}
          {showKeys && ctrlGranted && (
            <View style={styles.keyDrawer}>
              <View style={styles.keyRow}>
                {[
                  { label: 'ESC', k: 'Escape' },
                  { label: 'TAB', k: 'Tab' },
                  { label: 'WIN', k: 'Meta' },
                  { label: 'BKSP', k: 'Backspace' },
                  { label: 'ENTER', k: 'Enter' },
                ].map((item) => (
                  <Pressable key={item.k} style={styles.keyChip} onPress={() => sendKeyTap(item.k)}>
                    <Text style={styles.keyChipText}>{item.label}</Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                style={styles.input}
                placeholder="Type here to send keys to laptop…"
                placeholderTextColor="#697386"
                value={typeText}
                onChangeText={handleTypeChange}
                autoCorrect={false}
                autoCapitalize="none"
              />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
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
  miniBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#454f62',
    backgroundColor: '#14171d',
  },
  miniBtnText: { color: '#cbd5e1', fontSize: 10, fontWeight: '700', fontFamily: 'monospace' },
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
  input: {
    backgroundColor: '#14171d',
    borderWidth: 1,
    borderColor: '#454f62',
    borderRadius: 5,
    paddingHorizontal: 9,
    paddingVertical: 7,
    color: '#e8ecf2',
    fontSize: 12,
    fontFamily: 'monospace',
  },
  amberBtn: {
    backgroundColor: '#e6a832',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#f6cf73',
    borderBottomWidth: 2,
    borderBottomColor: '#8f6514',
    paddingVertical: 9,
    alignItems: 'center',
  },
  amberBtnText: { color: '#191408', fontSize: 12, fontWeight: '800', fontFamily: 'monospace', letterSpacing: 0.6 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusText: { flex: 1, color: '#cbd5e1', fontSize: 11, fontFamily: 'monospace' },
  stopBtn: {
    backgroundColor: '#d9534f',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#ea7875',
  },
  stopBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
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
    paddingVertical: 5,
    backgroundColor: '#252a34',
    borderBottomWidth: 1,
    borderBottomColor: '#090a0d',
  },
  viewerTitle: { color: '#f3e4b8', fontSize: 10.5, fontWeight: '800', fontFamily: 'monospace', maxWidth: '60%' },
  viewerMeta: { color: '#e6a832', fontSize: 10, fontFamily: 'monospace' },
  stage: {
    width: '100%',
    height: 230,
    backgroundColor: '#0b0d11',
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#323947',
  },
  stageCtrl: {
    borderWidth: 2,
    borderColor: '#d9534f',
  },
  frame: { width: '100%', height: '100%' },
  stagePlaceholder: {
    color: '#929cae',
    fontSize: 11,
    fontFamily: 'monospace',
    textAlign: 'center',
    lineHeight: 17,
    paddingHorizontal: 12,
  },
  toolbar: {
    flexDirection: 'row',
    gap: 4,
    padding: 6,
    backgroundColor: '#21252f',
  },
  toolBtn: {
    flex: 1,
    paddingVertical: 7,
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
  toolText: { fontSize: 10.5, fontWeight: '800', fontFamily: 'monospace' },
  toolTextLight: { color: '#e8ecf2', fontSize: 10.5, fontWeight: '800', fontFamily: 'monospace' },
  keyDrawer: {
    padding: 6,
    gap: 6,
    backgroundColor: '#191c23',
    borderTopWidth: 1,
    borderTopColor: '#323947',
  },
  keyRow: { flexDirection: 'row', gap: 4 },
  keyChip: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 4,
    backgroundColor: '#2c3240',
    borderWidth: 1,
    borderColor: '#454f62',
    alignItems: 'center',
  },
  keyChipText: { color: '#e6a832', fontSize: 9.5, fontWeight: '800', fontFamily: 'monospace' },
});
