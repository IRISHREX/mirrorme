# AGENT.md — Biomechasoft Project Guide

This document is the single source of truth for agents and developers working on **Biomechasoft** (multi-device screen mirroring, consent-based remote control for Windows & Android, zero-install browser screen sharing, and push-to-talk walkie-talkie voice).

## Mandatory Agent Rules
1. **Keep Both Android Apps Separate:** Never overwrite or add `AccessibilityService` to `mobile-app/` (view-only, `com.biomechasoft.app`). Remote control lives exclusively in `mobile-app-control/` (`com.biomechasoft.control`).
2. **Two-Step Consent Only:** Every session starts **view-only**. OS input control (Windows `SendInput` or Android `AccessibilityService`) is strictly gated behind an explicit user **Allow Control** action and must be immediately revocable.
3. **Never Modify Untracked/Release Binaries Unasked:** Do not overwrite `releases/biomechasoft.apk` unless explicitly building the view-only app. Avoid committing large >50 MB binaries unnecessarily (GitHub hard limit is 100 MB; prefer GitHub Releases).
4. **Maintain `MEMORY.md` (≤ 500 lines):** After every task, append a concise entry describing changes, commands, and verification. If `MEMORY.md` exceeds **500 lines**, delete the oldest log lines from the top of the log section to stay ≤ 500 lines.
5. **Maintain `TASK.md`:** Log every task as a **one-liner** with date/time and state (`started`, `ongoing`, or `completed`).
6. **Verify Before Declaring Done:** Run `node -c` on edited JS files, `npx tsc --noEmit` in `mobile-app-control/`, JSON/XML checks on Expo/Android configs, and smoke-test the installed MSI / live Render endpoints when changed.

---

## Repository & Infrastructure Info

### Git
- **Repository:** `https://github.com/IRISHREX/mirrorme`
- **Active Branch:** `biomechasoft`
- **Recent Key Commits:**
  - `59a767a` — Add zero-install browser screen sharing page (`/share`)
  - `bc569de` — Add GUI presence registry, ping signaling, and viewer walkie-talkie audio
  - `26305bc` — Update `releases/Biomechasoft-Setup-1.0.0.msi` (92.94 MB)
  - `5c31f39` — Add `mobile-app-control/` (`AccessibilityService`) and `ANDROID_REMOTE_CONTROL.md`
  - `84ce669` — Enable Local Wi-Fi Android control forwarding, Android nav buttons, `.easignore`, and link EAS project

### Render (Relay Server)
- **Service Name:** `biomechasoft-relay` (`srv-dcn62pf40ujc73ab8v30`)
- **Public URL:** `https://biomechasoft-relay.onrender.com`
- **WebSocket Endpoint:** `wss://biomechasoft-relay.onrender.com/relay`
- **Browser Share Page:** `https://biomechasoft-relay.onrender.com/share?code=<ID>&pin=<PIN>`
- **Health Check Path:** `/health` (returns `{ service, status, activeSessions, onlineDevices }`)
- **Source:** Connected to `IRISHREX/mirrorme`, branch `biomechasoft`, **Root Directory:** `relay-server`
- **Build / Start:** `npm install` / `npm start` (Node runtime, Free plan, Oregon US West)
- **Note:** Auto-deploy can lag/require a **Manual Deploy → Deploy latest commit** on Render dashboard. Always verify `/health` reflects new fields after pushing.

### Expo / EAS (Android Apps)
- **Expo Account:** `irishh`
- **View-Only App (`mobile-app/`):**
  - Package: `com.biomechasoft.app`
  - Slug: `biomechasoft`
  - EAS Project ID: `2ba9ac26-2ccd-4f85-8eb4-a1a9399fcf06`
- **Control App (`mobile-app-control/`):**
  - Package: `com.biomechasoft.control`
  - Slug: `biomechasoft-control`
  - EAS Project ID: `2310abca-d839-48b3-a3da-424476f2942a`
  - Latest Build: `https://expo.dev/accounts/irishh/projects/biomechasoft-control/builds/9b8dcbcc-3a30-439e-a3a7-ffdf130ddd41`
- **Tip (Fast EAS Uploads):** The repo's `.git/` contains large `releases/*.msi` and `*.apk` binaries. Stage `mobile-app-control/` in a clean folder without `.git/` (junctioning `node_modules`) before running `eas build` so uploads stay ~3 MB instead of 130+ MB.

---

## Codebase Map

```text
mirrorme/ (branch: biomechasoft)
├── AGENT.md                         # This guide
├── MEMORY.md                        # Rolling work log (strictly <= 500 lines)
├── TASK.md                          # One-liner task tracker (date/time + state)
├── ANDROID_REMOTE_CONTROL.md        # Detailed guide for both Android apps + Accessibility setup
├── .easignore                       # Excludes releases/, laptop-gui/, relay-server/, binaries
├── render.yaml                      # Render Blueprint
│
├── laptop-gui/                      # Electron Desktop GUI (also mirrored locally at Biomechasoft-Installers/desktop-gui)
│   ├── package.json                 # Electron 35.7.5 + electron-builder MSI config (appId: com.irishrex.biomechasoft)
│   ├── electron-main.js             # Window, IPC, persistent Device ID/peers store, Win32 SendInput helper, panic hotkey
│   ├── preload.js                   # ContextBridge API (`window.biomechasoftDesktop`)
│   ├── server.js                    # Local Wi-Fi HTTP/WS server (port 4789, 4 device slots, loopback-only viewer)
│   ├── build/icon.ico               # Multi-size Windows icon (16/32/48/256)
│   └── public/
│       ├── index.html               # Retro Workstation UI (Peers, Wi-Fi, Online, Share tabs, 4-device grid, Manual `i`)
│       ├── styles.css               # Dark slate-and-amber beveled retro theme
│       ├── app.js                   # 4-slot viewer, landscape auto-crop, Ping/Presence, Remote Control, Walkie-Talkie PTT
│       └── logo.png                 # 256x256 brand icon
│
├── relay-server/                    # Zero-dependency (+ws) Node.js HTTP/WS relay deployed on Render
│   ├── package.json                 # Depends only on `ws`
│   ├── server.js                    # `/health`, `/`, `/share*`, `/relay` (viewer, sender, register presence/ping, AU audio)
│   └── public/
│       ├── share.html               # Zero-install desktop browser screen sharing page
│       ├── share.css                # Styling for /share
│       └── share.js                 # getDisplayMedia() capture, JPEG streaming, optional audio, config/stop handling
│
├── mobile-app/                      # View-only Android Expo app (DO NOT add AccessibilityService here)
│   ├── app.json                     # com.biomechasoft.app
│   ├── App.tsx                      # QR scanner, Local/Online toggle, quality & audio routing
│   ├── plugins/withScreenMirror.js  # Config plugin (usesCleartextTraffic + permissions)
│   └── modules/screen-mirror/       # Kotlin MediaProjection + AudioPlaybackCapture native module
│
├── mobile-app-control/              # Share + Consent Remote Control Android Expo app
│   ├── app.json                     # com.biomechasoft.control
│   ├── App.tsx                      # Adds Accessibility card, Allow/Deny control prompt, Stop Ctrl banner
│   ├── plugins/withScreenMirror.js  # Config plugin
│   └── modules/screen-mirror/
│       ├── src/index.ts             # JS bridge + onControlRequest / onControlStateChange / onAccessibilityChange
│       └── android/src/main/
│           ├── AndroidManifest.xml  # Declares ScreenMirrorService + BiomechasoftAccessibilityService
│           ├── res/xml/biomechasoft_accessibility_config.xml
│           ├── res/values/strings.xml
│           └── java/expo/modules/screenmirror/
│               ├── BiomechasoftAccessibilityService.kt  # Consent-gated gestures, Back/Home/Recents, ACTION_SET_TEXT
│               ├── ScreenMirrorModule.kt                # Expo Modules bridge
│               └── ScreenMirrorService.kt               # MediaProjection + WS control routing + notification actions
│
└── releases/
    ├── Biomechasoft-Setup-1.0.0.msi # Windows per-user MSI installer
    └── biomechasoft.apk             # View-only Android APK
```

---

## Architecture & Data Flow Diagram (DFD)

```mermaid
flowchart LR
    subgraph Devices["Sender Devices"]
        A1["Android View-Only\n(mobile-app / MediaProjection)"]
        A2["Android Control\n(mobile-app-control / MediaProjection + AccessibilityService)"]
        B1["Desktop Browser\n(/share getDisplayMedia)"]
        W1["Remote Windows GUI\n(desktopCapturer + Win32 SendInput)"]
    end

    subgraph Transport["Transport Layer"]
        LAN["Local Wi-Fi Server\n(laptop-gui/server.js :4789\nSlots 1..4, Loopback Viewer)"]
        RELAY["Render Relay Server\n(relay-server/server.js\nwss://.../relay + /share + /health)"]
    end

    subgraph Viewer["Biomechasoft Desktop GUI (Electron)"]
        UI["Retro 4-Device Stage\n(app.js: Auto-Landscape Crop,\nSaved Peers, Quick Manual, PTT)"]
        STORE["userData/\nbiomechasoft-peers.json\n(9-digit ID, Token, Saved Peers)"]
        WIN["electron-main.js\n(Win32 SendInput Helper +\nCtrl+Alt+Shift+Q Panic Hotkey)"]
    end

    A1 -- "JPEG + AU Audio (WS)" --> LAN
    A1 -- "JPEG + AU Audio (WSS)" --> RELAY
    A2 <-- "JPEG/AU + Consent Control JSON" --> LAN
    A2 <-- "JPEG/AU + Consent Control JSON" --> RELAY
    B1 -- "JPEG + AU Audio (WSS)" --> RELAY
    W1 <-- "Presence / Ping / JPEG / AU / Input JSON" --> RELAY

    LAN <-- "Per-Slot WS (/ws?role=viewer&slot=1..4)" --> UI
    RELAY <-- "Session WS (/relay?role=viewer) +\nPresence WS (/relay?role=register)" --> UI
    UI <--> STORE
    UI <--> WIN
```

---

## Key Design Details

1. **Landscape Video Auto-Crop (GUI-only):**
   - `detectLandscapeCandidate()` + `updateSlotAutoCrop()` in `laptop-gui/public/app.js` detects black letterbox bars inside portrait Android `VirtualDisplay` frames (and pillarbox bars in ultra-wide frames).
   - Uses hysteresis so dark movie scenes do not jitter/shrink, and returning to portrait restores full height within 2 checks.
   - Dock cycles `Land: Auto → 16:9 → Full`, plus independent `Fit / Fill` and `Rot` (90° steps).
2. **4-Device Multi-Slot Server (`MAX_DEVICES = 4`):**
   - Each slot `1..4` has its own Local token + QR, Online `code`/`pin`, audio `GainNode`, crop state, rotation, zoom, and stats.
   - If multiple phones scan the same Local QR, `server.js` auto-routes new devices to the next empty slot (rejects a 5th with close code `4004`).
3. **Saved Sessions & Ping → Allow:**
   - Permanent 9-digit Device ID + secret stored in `app.getPath('userData')/biomechasoft-peers.json`.
   - Relay tracks online GUIs under `presence` Map (`/relay?role=register`).
   - Clicking **Ping** sends `incoming-ping`; receiver pops window to front with 30s **Allow View / Deny** modal.
4. **Two-Step Remote Control:**
   - `control-request` → receiver shows 30s **Allow Control / Deny** modal.
   - Windows injects normalized `(0..1)` mouse/wheel/key events via a persistent hidden PowerShell/C# `user32.dll` helper (panic hotkey: `Ctrl+Alt+Shift+Q`).
   - Android dispatches gestures/global actions/text via `BiomechasoftAccessibilityService` (revoked via **Stop Ctrl** banner, notification action, or disconnect).
5. **Walkie-Talkie Mic (Push-to-Talk):**
   - Reuses the **existing WebSocket** (zero extra connections).
   - Streams 16 kHz mono PCM16LE packets prefixed with `'A' 'U'` (`0x41 0x55`) + `uint32LE sampleRate` + `uint8 channels` only while held. Both `relay-server` and `laptop-gui/server.js` permit *only* `'A' 'U'` binary packets in the viewer → sender direction.

---

## Versioning Policy (`MAJOR.MINOR.PATCH`)
Biomechasoft uses **Semantic Versioning** across each independently distributed component:
- **MAJOR** (`2.0.0`): Breaking WebSocket protocol changes (old APK/MSI cannot talk to new server/GUI).
- **MINOR** (`1.1.0`): New backward-compatible features (e.g., compact drawer UI, Phone-to-Laptop `PC` mode, Android consent control, walkie-talkie mic).
- **PATCH** (`1.1.1`): Bug fixes, UI polish, or small compatibility tweaks.

### Artifact Naming Convention (`releases/`)
| Component | Source Folder | Package / App ID | Release File |
| --- | --- | --- | --- |
| Windows Desktop GUI | `laptop-gui/` | `com.irishrex.biomechasoft` | `releases/Biomechasoft-Setup-<ver>.msi` |
| Android View-Only | `mobile-app/` | `com.biomechasoft.app` | `releases/biomechasoft.apk` (currently `1.0.0`) |
| Android Control + PC Viewer | `mobile-app-control/` | `com.biomechasoft.control` | `releases/biomechasoft-control-v<ver>.apk` |

*(Where to bump: `laptop-gui/package.json` `"version"`, `mobile-app-control/app.json` `"expo.version"` & `package.json` `"version"`. EAS manages Android `versionCode` remotely.)*

### Compatibility Matrix
| Desktop MSI | View-Only APK (`1.0.0`) | Control APK (`v1.1.0`) | Relay Server (`bc569de+`) |
| --- | --- | --- | --- |
| **v1.1.0** | Fully compatible (view-only, 4 devices, auto-landscape) | Fully compatible (view + consent control + Back/Home/Recents + PC mode) | Fully compatible (`/relay`, `/share`, `/health`, presence, ping, `AU` audio) |

---

## Uninstall & Reinstall Windows MSI

Always close any running `Biomechasoft.exe` process before uninstalling or upgrading.

### Method 1: PowerShell (Silent Uninstall + Reinstall)
```powershell
# 1. Stop running app
Get-Process -Name "Biomechasoft" -ErrorAction SilentlyContinue | Stop-Process -Force

# 2. Uninstall any previous version by ProductCode (WiX / MSI)
$old = Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*","HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*" -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -like "Biomechasoft*" }
if ($old) {
  foreach ($entry in $old) {
    if ($entry.PSChildName -match "^\{.*\}$") {
      Start-Process msiexec.exe -ArgumentList "/x $($entry.PSChildName) /qn /norestart" -Wait
    }
  }
}

# Or uninstall using an existing MSI file directly:
msiexec.exe /x "Biomechasoft-Setup-1.0.0.msi" /qn /norestart

# 3. Install new version
Start-Process msiexec.exe -ArgumentList "/i `"Biomechasoft-Setup-1.1.0.msi`" /qn /norestart" -Wait
```

### Method 2: Windows GUI
1. Open **Settings → Apps → Installed apps → Biomechasoft → Uninstall**.
2. Double-click **`Biomechasoft-Setup-1.1.0.msi`** (if SmartScreen appears: **More info → Run anyway**).

*(Note: Saved peers and permanent Device ID live in `%APPDATA%\biomechasoft-desktop-gui\biomechasoft-peers.json` and persist across reinstalls/upgrades.)*

---

## Local AI Connector API (Loopback-Only, Consent-Gated)
Biomechasoft Desktop GUI exposes a local-only HTTP API on `http://127.0.0.1:4789` (and CLI helper `laptop-gui/ai-connector.js`) so an AI assistant can inspect the phone screen and perform actions **only after the phone user explicitly taps Allow Control**:

- `GET /api/ai/status` — returns live status of slots `1..4` (`connected`, `device`, `width`, `height`, `hasFrame`, `controlAllowed`).
- `GET /api/ai/frame?slot=1` — returns latest raw `image/jpeg` frame from that slot.
- `POST /api/ai/action` — `{ slot, action, ... }`:
  - `request-control`, `release-control` (always permitted)
  - `tap` (`x,y` in `0..1`), `swipe` (`x1,y1,x2,y2`), `scroll` (`up|down`), `back`, `home`, `recents`, `notifications`, `text`, `key` (**strictly returns HTTP `403` until `controlAllowed == true`**).

```powershell
node ai-connector.js status
node ai-connector.js screenshot 1 phone.jpg
node ai-connector.js request-control 1
node ai-connector.js tap 1 0.5 0.5
node ai-connector.js swipe 1 0.5 0.8 0.5 0.2
node ai-connector.js back 1
node ai-connector.js text 1 "hello"
node ai-connector.js release-control 1
```

---

## Common Commands

```powershell
# Syntax checks
node -c laptop-gui\server.js
node -c laptop-gui\electron-main.js
node -c laptop-gui\preload.js
node -c laptop-gui\public\app.js
node -c relay-server\server.js

# Build Windows MSI installer
cd laptop-gui
npx --yes electron-builder --win msi

# Silent install locally
msiexec.exe /i "Biomechasoft-Setup-1.1.0.msi" /qn /norestart

# Type-check & build Android Control APK
cd mobile-app-control
npx tsc --noEmit
eas build --platform android --profile preview --non-interactive --no-wait
```
