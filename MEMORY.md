# MEMORY.md — Biomechasoft Rolling Work Log (Max 500 Lines)

> **Rule:** Strictly keep this file at **≤ 500 lines**. Whenever adding new entries would exceed 500 lines, delete the oldest log lines from the top of the **Log** section first.

---

## Log

### 2026-12-25 22:51–23:15 IST — Landscape Video Fix & 4-Device Desktop GUI
- Located target installers folder (`Biomechasoft-Installers`) containing `Biomechasoft-Setup-1.0.0.msi` and `biomechasoft.apk`; extracted editable desktop GUI source from installed `app.asar` into `desktop-gui/`.
- Compared old `Phone Mirror` vs `Biomechasoft` `app.js` and verified Android `biomechasoft.apk` (read-only) sends portrait `VirtualDisplay` frames that letterbox landscape video with black top/bottom bars.
- Rewrote `desktop-gui/server.js` for 4 independent concurrent device slots (`MAX_DEVICES = 4`), unique slot tokens, per-slot `/ws?role=viewer&slot=1..4`, auto-slot assignment when multiple phones scan the same QR, and close code `4004` when full. Fixed `requestedPort` handling for `port: 0`.
- Rewrote `desktop-gui/public/index.html`, `styles.css`, and `app.js` with:
  - Auto landscape letterbox/pillarbox detection (`detectLandscapeCandidate` + `updateSlotAutoCrop`) with dark-scene hysteresis, plus `Land: Auto → 16:9 → Full`, `Fit / Fill`, and independent `Rot` (90°).
  - 4-device grid (`Auto / 1 / 2 / 4`), **Show All 4** QR setup cards, **Start All 4 / Stop All 4** Online sessions, and per-tile audio/landscape/focus/disconnect controls.
  - Caught & fixed `showSlotMirror()` not calling `syncDockAndSettings()` via headless Edge CDP screenshot inspection.
- Generated multi-size `build/icon.ico` from `public/logo.png`, built `Biomechasoft-Setup-1.0.0.msi` with `electron-builder --win msi`, installed via `msiexec /qn`, and verified live `/api/session` (`maxDevices=4, slots=4`).

### 2026-12-26 09:27–09:46 IST — Zero-Install Browser Share Link (`/share`) & Render Deploy
- Explained browser capability limits: desktop browsers support `getDisplayMedia()` (with mandatory native prompt), mobile browsers block system screen capture.
- Built `relay-server/public/share.html`, `share.css`, and `share.js` (auto-reads `?code=&pin=`, JPEG streaming + optional `'A' 'U'` audio, responds to `config`/`stop`, shows friendly message for mobile/4001/4004).
- Added **Copy Browser Share Link** button to Desktop GUI **Online** tab, rebuilt & reinstalled MSI (`hasCopyShareLinkBtn=True`).
- Inspected Render dashboard (`biomechasoft-relay`), found repo `https://github.com/IRISHREX/mirrorme` branch `biomechasoft`, root `relay-server`, health check `/health`.
- Cloned repo, preserved existing pure-Node `http` + `ws` `relay-server/server.js`, added static routes for `/share`, `/share.css`, `/share.js`, pushed commit `59a767a`.
- Confirmed Render deploy `dep-dcnju42vcj2c73dv9lc0` went **Live**; verified HTTP 200 on `/health`, `/share`, `/share.css`, `/share.js`.

### 2026-12-26 09:50–10:16 IST — Retro GUI, Saved Sessions, Ping → Allow, Windows Remote Control & Walkie-Talkie
- Extended `mirrorme_repo/relay-server/server.js` with persistent presence registry (`/relay?role=register`), `check-presence`, `ping-peer`, `ping-response`, `rename`, and viewer → sender `'A' 'U'` walkie-talkie binary audio forwarding (blocking non-`'A' 'U'` binary).
- Updated `desktop-gui/electron-main.js` and `preload.js` with persistent 9-digit Device ID + token + saved peers store (`userData/biomechasoft-peers.json`), `window:focus`, global panic hotkey `Ctrl+Alt+Shift+Q`, and consent-gated persistent PowerShell/C# Win32 `SendInput` helper (`user32.dll`).
- Restyled `desktop-gui/public/index.html`, `styles.css`, and `app.js` in a dark slate-and-amber **Retro Workstation** theme with:
  - **Peers** tab (My Workstation ID/name, Ping & Save Peer, Saved Sessions with live online LEDs).
  - Incoming **Ping (Allow View / Deny)** and **Control (Allow Control / Deny)** 30s consent modals.
  - Red **REMOTE CONTROL ACTIVE** banner with **Stop Control** button.
  - Bidirectional **Hold Mic** push-to-talk walkie-talkie (16 kHz mono PCM16LE over existing WebSocket).
  - Built-in **Quick Manual** modal (`i` button). Caught & fixed `.manual-step strong` breaking inline `<strong>` tags via Edge CDP screenshot inspection.
- Tested presence, ping, ping-response, and `'A' 'U'` audio forwarding end-to-end; pushed relay commit `bc569de` and triggered Render manual deploy (`dep-dcnk6559fdbs73e95s4g`), verified `/health` returned `onlineDevices: 0`.
- Rebuilt & silently installed MSI (`maxDevices=4, manual=True, ping=True, ctrl=True, ptt=True`).
- Pushed updated `releases/Biomechasoft-Setup-1.0.0.msi` (92.94 MB) to `origin biomechasoft` as commit `26305bc`.

### 2026-12-26 20:20–20:33 IST — Android Consent-Based `AccessibilityService` App, GUI Local Control Fix & EAS Build
- Kept view-only `mobile-app/` (`com.biomechasoft.app`) and `releases/biomechasoft.apk` completely untouched.
- Created separate `mobile-app-control/` (`com.biomechasoft.control`, **Biomechasoft Control**) with:
  - `BiomechasoftAccessibilityService.kt` (consent-gated tap/long-press/swipe/scroll, Back/Home/Recents/Notifications, `ACTION_SET_TEXT`; `onAccessibilityEvent` is a no-op).
  - Updated `ScreenMirrorService.kt` (`controlAllowed` gate, `control-request`/`control-release`/`input`/`android-action` routing, notification **Stop Control** action).
  - Updated `ScreenMirrorModule.kt` and `src/index.ts` with `isAccessibilityEnabled`, `openAccessibilitySettings`, `setRemoteControlAllowed`, `isRemoteControlAllowed`, and control events.
  - Updated `App.tsx` with Accessibility setup card (including Android 13+ restricted settings note), **Allow Control / Deny** prompt, and red **Stop Ctrl** banner.
  - Added `ANDROID_REMOTE_CONTROL.md`. Validated JSON/XML configs and pushed commit `5c31f39`.
- Caught & fixed missing Local Wi-Fi control forwarding in `desktop-gui/server.js` (`control-request`, `control-release`, `control-response`, `control-revoked`, `input`, `android-action`, `'A' 'U'` audio) and enabled **Take Ctrl** for Local Wi-Fi + added Android **Back / Home / Recents** nav buttons in dock.
- Rebuilt & installed MSI (`maxDevices=4, androidNav=True, back=True`).
- Linked Expo project `@irishh/biomechasoft-control` (`2310abca-d839-48b3-a3da-424476f2942a`), passed `npx tsc --noEmit`, added `.easignore`, staged clean copy without `.git/` binaries (3.3 MB upload in 12s), and queued EAS APK build (`9b8dcbcc-3a30-439e-a3a7-ffdf130ddd41`).
- Pushed commit `84ce669` to `IRISHREX/mirrorme` (`biomechasoft` branch).

### 2026-12-26 20:33–21:14 IST — Project Docs & Biomechasoft Control APK Download
- Created `AGENT.md` (rules, code map, Mermaid DFD, Git/Render/Expo info, protocols, commands), `MEMORY.md` (rolling 500-line log), and `TASK.md` (one-liner task tracker with date/time and state).
- Fixed `ScreenMirrorModule.kt:193` (`return@AsyncFunction` type mismatch in `openAccessibilitySettings`, commit `ddc7dc7`), rebuilt on EAS (`5ec125f2-7e08-4f7f-80ef-2c517e95d694`, `FINISHED`), and downloaded `biomechasoft-control.apk` (`85.37 MB`) to `Biomechasoft-Installers\biomechasoft-control.apk`.

### 2026-12-27 07:01–07:04 IST — Phone Control Laptop Mode & Compact Retro UI
- Added `mobile-app-control/components/LaptopViewer.tsx` (connects to relay as `role=viewer`, renders live JPEG frames with `fadeDuration={0}`, exact `contain` touch-to-normalized coordinate mapping, two-step consent `CTRL / REL`, left/right click toggle, long-press right-click, scroll buttons, and compact keyboard drawer with `ESC/TAB/WIN/BKSP/ENTER` + typing input).
- Redesigned `mobile-app-control/App.tsx` in a compact dark slate-and-amber retro workstation theme matching the Desktop GUI, with icon tabs (`LAN` / `RELAY` / `PC`), compact Audio & Quality rows, and inline Accessibility status chip. Verified with `npx tsc --noEmit` (0 errors).

### 2026-12-27 07:11–07:19 IST — v1.1.0 Compact Drawer Desktop GUI, Uninstall/Reinstall & Versioned Release Push
- Upgraded `desktop-gui/public/index.html`, `styles.css`, and `app.js` with a compact retro topbar (`v1.1.0`), icon-first tabs & dock, and collapsible slide-over `☰` drawer.
- Bumped `desktop-gui/package.json` and `mobile-app-control/{app.json,package.json}` to `1.1.0` (view-only `mobile-app/` untouched at `1.0.0`).
- Verified protocol parity across GUI and Android (`control-request`, `control-response`, `control-release`, `control-revoked`, `android-action`, `frame-meta`: all `True`).
- Downloaded `biomechasoft-control-v1.1.0.apk` (`85.39 MB`, build `f2cf7595-3e44-4279-ad40-c20b17f5f08c`).
- Built `Biomechasoft-Setup-1.1.0.msi`, uninstalled `1.0.0` (`exit 0`), installed `1.1.0` (`exit 0`), smoke-tested (`maxDevices=4, hasDrawer=True, hasV110=True, hasAndroidNav=True`).
- Updated `AGENT.md` (added Versioning Policy, Compatibility Matrix, and MSI Uninstall/Reinstall guide) and `README.md` for `v1.1.0`.

### 2026-12-27 09:18–09:24 IST — v1.2.0 Landscape PC Control, LAN PC Share, Vector Icons, Saved Sessions & AI Connector
- Installed `@expo/vector-icons` (`Ionicons`) and `@react-native-async-storage/async-storage` in `mobile-app-control/`.
- Upgraded `mobile-app-control/components/LaptopViewer.tsx`:
  - True full-screen **90° rotated Landscape Mode** modal with accurate touch mapping.
  - Increased normal (portrait) viewport height from `230px` to `max(360px, 48% of screen height)`.
  - Added **LAN / Relay** toggle (phone can now view & control laptop directly over Local Wi-Fi via `role=lan-viewer`).
  - Replaced all emojis with crisp `Ionicons` vector icons; added 1-tap Saved Laptops list.
- Upgraded `mobile-app-control/App.tsx` with `AsyncStorage` persistence for mirror sessions, PC control sessions, and Relay URL (supports scanning `lan-pc` QR codes); replaced all emojis with `Ionicons`.
- Added persistent `lanShareToken`, `/api/share-session`, `role=lan-sender`, and `role=lan-viewer` to `desktop-gui/server.js` + `electron-main.js` (E2E verified: `LAN PC SHARE E2E TEST PASSED!`).
- Replaced Desktop GUI emojis with uniform inline SVG stroke icons and persisted `Share` tab inputs in `localStorage`.
- Added loopback-only **AI Connector API** (`/api/ai/status`, `/api/ai/frame`, `/api/ai/action`, consent-gated by `slot.controlAllowed`) + `desktop-gui/ai-connector.js` CLI (E2E verified: `403` before consent, `200` after Allow Control).
- Bumped Desktop & Control APK to `v1.2.0`, passed `tsc --noEmit` & `node -c`, queued EAS build `b6fde466-3222-4bc1-8ca5-7ad101ee9ea4` (3.3 MB in 4s), and started `Biomechasoft-Setup-1.2.0.msi` build.

### 2026-12-27 09:27–09:32 IST — v1.2.0 MSI Install, Smoke Test & Control APK Download
- Built `Biomechasoft-Setup-1.2.0.msi` (92.95 MB), copied to `Biomechasoft-Installers\`, uninstalled `1.1.0` (`exit 0`), and installed `1.2.0` (`exit 0`).
- Smoke-tested installed `Biomechasoft.exe` on port `4789`: `/api/session` (`maxDevices=4`), `/api/share-session` (`hasQr=True`), `/api/ai/status` (`ok=True, slots=4`), `/` (`hasV120=True, hasShareLanHostFields=True`).
- EAS build `b6fde466-3222-4bc1-8ca5-7ad101ee9ea4` (`v1.2.0`) finished (`455s`); downloaded `biomechasoft-control-v1.2.0.apk` (`87.81 MB`) to `Biomechasoft-Installers\biomechasoft-control-v1.2.0.apk`.
- Updated `README.md`, `TASK.md`, and `MEMORY.md` (kept well under 500 lines) and synced docs to `Biomechasoft-Installers\`.

### 2026-12-27–28 — v1.3.0 Host/Controller UI, Persistent Tokens, Trust Pairing, Phone-to-Phone Control & Safe Margins
- Persisted desktop `slotTokens` in `userData/biomechasoft-peers.json` (fixes `4001 Invalid token` across restarts) + added `trustedControllers` / `trustedHosts` IPC (`trust:get`, `grantController`, `revokeController`, `removeController`, `saveHost`).
- Simplified Desktop GUI (`v1.3.0`) with **CONTROLLER / HOST** role switch and **TRUSTED DEVICES** card with Host-only **Revoke**.
- Added Android `TrustStore.kt` (`SharedPreferences`) + embedded `org.java-websocket:Java-WebSocket:1.5.7` Wi-Fi Host server (port `4790`) + offline `QrBox.tsx` for **Phone → Phone** direct Wi-Fi control.
- Simplified Android `App.tsx` (`v1.3.0`) with **HOST (SHARE) / CONTROLLER** switch, **WI-FI (LAN) / ONLINE (QR)** modes, **Back/Home/Recents** buttons for Phone Hosts, and Android top/bottom screen safe margins.
- Pushed `v1.3.0` source as `8b95fd2`; built/installed/smoke-tested `Biomechasoft-Setup-1.3.0.msi` (`92.95 MB`, `hasV130=True, hasRoleSwitch=True, hasTrustedDevices=True`); EAS build `c061d02e-14ca-4b47-842d-d11916971fff` finished (`471s`) and downloaded `biomechasoft-control-v1.3.0.apk` (`87.85 MB`).
- Verified live AI Connector control on slot 1 (`Android 34`): navigated Home → Phone app → searched `wife` and paused before dialing because 2 matching contacts were found.

### 2026-12-30 — AI Connector & GUI Enhancements
- Added atomic `tap-and-grab` endpoint (`/api/ai/tap-and-grab`) and CLI command (`node ai-connector.js tap-and-grab <slot> <x> <y>`) to perform tap actions and instantly retrieve the updated screen frame in a single round-trip.
- Fixed touch/swipe/drag responder handlers in `mobile-app-control/components/LaptopViewer.tsx` (removed `< 0.03` distance drop check) and updated mobile role/device labels (`SHARE THIS DEVICE`, `CONNECT TO DEVICE`, `SAVED DEVICES`).
- Fixed 3 renderer runtime bugs in `laptop-gui/public/app.js` before packaging (`drawClickFeedback` undefined `slot`, invalid `slot.phoneSocket`/`slot.controlAllowed` check in `mousedown`, and `setImmediate` + shared global `bufferQueue` replaced with per-slot latest-frame-only decode).
- Verified `node -c` on all JS files and `npx tsc --noEmit` in `mobile-app-control/` (0 errors).
- Built `laptop-gui/dist/Biomechasoft-Setup-1.3.0.msi`, uninstalled old `1.3.0.0` & `1.0.0.0` MSIs (`exit 0`), silently installed new MSI (`exit 0`), and smoke-tested `http://127.0.0.1:4789` (`maxDevices=4, slots=4, aiOk=True, aiSlots=4, tapAndGrabStatus=409, hasV130=True`).
- Upgraded `mobile-app-control/components/LaptopViewer.tsx` & `App.tsx`:
  - Transparent floating **Mouse Pad** overlay toggle in toolbar (relative drag cursor, **Left/Right Click** buttons, right-edge vertical **Scroll Strip**).
  - Added **CTRL** modifier chip & clear (`×`) button in key drawer; pressing **CTRL** or **ENT** clears the input text box while keeping the keyboard drawer open.
  - Added **Auto-Fallback Online** toggle on Wi-Fi LAN connect card (optional Backup Relay ID/PIN) that automatically switches to Online Relay if Wi-Fi drops unexpectedly (`LAN→RELAY` badge).
  - Polished mobile UI in an obsidian + slate + amber theme (`#0b0e14`, `#151b26`, `#f5b301`); verified `npx tsc --noEmit` (0 errors).
- EAS Android Control APK build (`ad0a7d76-ddd1-4c8b-9045-914c5e3555d4`) **FINISHED** (`455s`): downloaded to `releases/biomechasoft-control-v1.3.0.apk` (`87.86 MB`, URL: `https://expo.dev/artifacts/eas/j5u7M6jZ5D9pop6-ePgHPqkK-hTRiXVKGcJcM5_Utv4.apk`).
- Updated `README.md` with full v1.3.0 feature notes, EAS download link, AI `tap-and-grab` usage, and clean MSI reinstall snippet; pushed docs to `origin biomechasoft`.
- Consulted Gemini directly on user's connected phone (`slot 1`, `Android 34`) via AI Connector, then replaced the boxy mouse pad in `mobile-app-control/components/LaptopViewer.tsx` with a draggable **Butterfly Floating Mouse**:
  - Curved **Left/Right Click wings** with active press glow, tactile **Center Scroll Ball** with rolling `Animated` ridges, drag-anywhere **MOVE** antenna pill using `Animated.ValueXY` (60Hz direct cursor follow), and idle auto-dim opacity (`0.52` → `0.96`). Passed `npx tsc --noEmit` (0 errors).
- Queued EAS Android Control APK build with Butterfly Floating Mouse (`0ae1f406-cafa-4cda-8c27-d4c9637fb2dd`, 3.3 MB uploaded in 3s).
- Implemented Gemini #5 (**Semantic Accessibility UI Tree + Deterministic Tap-by-Label**):
  - `BiomechasoftAccessibilityService.kt`: added consent-gated `dumpUiTree(maxNodes=90)` (returns compact `text`, `desc`, `id`, `cls`, `clickable`, `editable`, `scrollable`, normalized `cx`, `cy`) + `Enter` key (`ACTION_IME_ENTER`).
  - `ScreenMirrorService.kt`: handled `dumpUi: true` inside `android-action` and returned `{ type: "ui-tree", nodes, ts }`.
  - `laptop-gui/server.js` + `ai-connector.js`: added `GET /api/ai/ui-tree?slot=1&refresh=1`, `POST /api/ai/tap-node`, and CLI commands `ui-tree` / `tap-node`. Verified `node -c` (0 errors).
- Implemented Gemini #4, #2, and #1 groundwork (intentionally skipped #3 per user request):
  - **#4 Clipboard Sync / Paste-to-Remote:** Electron `clipboard:readText`/`writeText` IPC (`electron-main.js` + `preload.js`), `POST /api/ai/clipboard` + `ai-connector.js paste`, `clipboard-sync` forwarding in `server.js` (8 KB cap), and Android `ClipboardManager` + `autoPaste` in `ScreenMirrorService.kt`.
  - **#2 Symmetric Relay + Signaling:** `relay-server/server.js` now lets `role=sender` create & wait for `viewer` (no more `4004`), forwards `hostType`/`hostId`, advertises `webrtcSignaling`/`clipboardSync`/`codecNegotiation`, and caps signaling/clipboard JSON payloads at 64 KB.
  - **#1 Codec Negotiation:** `ScreenMirrorService.kt` advertises `codec: "jpeg"` and `audioCodec: "pcm16"` in `hello`, tracked by `laptop-gui/server.js` for backward-compatible WebCodecs H.264 / Opus upgrades. Verified `node -c` across all JS files (`ALL JS SYNTAX OK`).
- Implemented Gemini Round-2 **#1–#5**:
  - **#1 Butterfly Sniper Mode (`0.25×`) & Quick Action Ring:** Toggleable cyan precision mode + long-press wing quick strip (`ESC | BACK | TAB | ENT`) in `LaptopViewer.tsx`.
  - **#2 Semantic Macro Record & Replay Engine:** `/api/ai/macro/{start,stop,list,play}` in `laptop-gui/server.js` + CLI commands (`macro-start/stop/list/play`) in `ai-connector.js`.
  - **#3 4-Device Broadcast Mode:** `Ctrl+Shift+B` toggles mirroring inputs across all control-granted slots in `laptop-gui/public/app.js`.
  - **#4 Zero-Latency Local Cursor + Idle-Aware Adaptive FPS:** Glowing local cursor dot inside `LaptopViewer.tsx` + `ScreenMirrorService.kt` throttles capture to `3 FPS` after `2.5s` idle and snaps back to `targetFps` on input.
  - **#5 Privacy Curtain hook & Fixed-Scale Zoom:** `privacyCurtain` flag handled in `ScreenMirrorService.kt` + `Z1 / Z1.5 / Z2` fixed-scale canvas zoom pill on Butterfly Mouse. Verified `node -c` & `npx tsc --noEmit` (0 errors).
- Implemented Gemini Round-3 **#1–#3**:
  - **#1 Unified QR Pairing:** Added `relayUrl` to Desktop `/api/session` QR payloads in `laptop-gui/server.js`.
  - **#2 Disconnect Cleanup Failsafe:** Added `flushStuckInputs()` in `laptop-gui/electron-main.js` (releases L/R/M mouse buttons + Ctrl/Shift/Alt/Meta keys on disconnect/panic) and automatic `privacyCurtainEnabled = false` cleanup in `ScreenMirrorService.kt` on stop/disconnect.
  - **#3 1-Tap Soft-Resync:** Live `WI-FI ↻` / `ONLINE ↻` / `LAN→RELAY ↻` pill in `LaptopViewer.tsx` sends `{ type: 'control', action: 'resync' }`; `ScreenMirrorService.kt` wakes FPS and forces an immediate fresh frame. Verified `node -c` & `npx tsc --noEmit` (0 errors).
- Implemented Dev/IT/SecOps **#1–#4**:
  - **#1 ADB-Less UI Selector Exporter:** `GET /api/ai/selectors?slot=1` + `ai-connector.js selectors` (exports `tap-node`, Appium, and Maestro selectors).
  - **#2 Device Telemetry & Incident Bundle:** Non-root `collectDeviceTelemetry()` in `ScreenMirrorService.kt` (`model`, `androidVersion`, `foregroundPkg`, `ramAvailMb/Total`, `batteryPct`, `localIp`), `GET /api/ai/telemetry`, and `POST /api/ai/incident-bundle` (`screenshot.jpg`, `ui-tree.json`, `telemetry.json`, `audit-tail.jsonl`).
  - **#3 Tamper-Evident SHA-256 Hash-Chained Audit Log:** `~/.biomechasoft/audit.jsonl` with automatic password/secret/token/text redaction, `GET /api/ai/audit`, and `GET /api/ai/audit/verify` (CLI: `audit`, `audit-verify`).
  - **#4 Zero-Root AppSec & Proxy Triage:** Reports `vpnActive`, `proxyHost/Port`, and `userCaCertCount` (`AndroidCAStore`) via `GET /api/ai/appsec` + `ai-connector.js appsec`. Verified `node -c` (0 errors).
- Full EAS Android Control APK (`2711cf0b-8b8d-4340-8e6b-3e6fe722b410`) **FINISHED** (`416s`): downloaded to `releases/biomechasoft-control-v1.3.0.apk` (`87.87 MB`, URL: `https://expo.dev/artifacts/eas/8bik2PQShBqaKBamia1CK-Zi3RSb4xCJj06slPPZ9Z0.apk`).
- Built & clean-reinstalled updated `Biomechasoft-Setup-1.3.0.msi` (uninstall `exit 0`, install `exit 0`); smoke-tested `http://127.0.0.1:4789` (`maxDevices=4, hasRelayInQr=True, auditValid=True, macroOk=True, selectorsOk=True`).
