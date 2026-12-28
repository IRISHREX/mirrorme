# Biomechasoft (v1.3.0)

**Biomechasoft** is a compact, retro-styled screen sharing, audio streaming, and consent-based remote control suite for **Windows** and **Android** — plus zero-install desktop browser screen sharing (`/share`).

> **Live Relay Server:** `https://biomechasoft-relay.onrender.com` (`wss://biomechasoft-relay.onrender.com/relay`)

---

## Downloads (`biomechasoft` branch)

| Component | Version | File | Purpose |
| --- | --- | --- | --- |
| **Windows Desktop GUI** | `v1.3.0` | `Biomechasoft-Setup-1.3.0.msi` (92.95 MB, attach via [GitHub Releases](https://github.com/IRISHREX/mirrorme/releases/new)) | Simplified **Controller / Host** UI, persistent slot tokens (no `4001` on restart), ask-once **Trusted Devices** with Host-only Revoke, 4-device grid, landscape auto-crop, walkie-talkie mic, Quick Manual (`i`), loopback AI Connector API |
| **Android Control + PC/Phone Viewer** | `v1.3.0` | `biomechasoft-control-v1.3.0.apk` (87.85 MB, [EAS build](https://expo.dev/accounts/irishh/projects/biomechasoft-control/builds/c061d02e-14ca-4b47-842d-d11916971fff)) | Simplified **HOST (Share) / CONTROLLER** UI, Android top/bottom safe margins, embedded Wi-Fi Host WebSocket server (port `4790`) + offline QR for **Phone → Phone** control, ask-once **Trusted Controllers** with Revoke, fullscreen landscape mode, `Ionicons` vector icons |
| **Android View-Only** | `v1.0.0` | [`releases/biomechasoft.apk`](https://github.com/IRISHREX/mirrorme/raw/biomechasoft/releases/biomechasoft.apk) | View-only phone screen & audio sharing (no `AccessibilityService`) |

> Both Android APKs use different package names (`com.biomechasoft.app` and `com.biomechasoft.control`), so they can be installed side-by-side.

---

## What's New in v1.2.0

- **Fullscreen Landscape PC Control (Android):** Dedicated 90° rotated fullscreen **Landscape Modal** in `LaptopViewer` with accurate inverse contain-rect touch mapping.
- **Taller Portrait PC Viewport (Android):** Increased normal portrait height to `max(360px, 48% of screen height)`.
- **Local Network (LAN Wi-Fi) PC Control:** Share your laptop directly over LAN Wi-Fi (`LAN Host` QR card in **Share** tab, persistent `lanShareToken`, same-subnet `role=lan-viewer`).
- **Saved Sessions Persistence:** `AsyncStorage` on Android saves mirror sessions, PC sessions, and Relay URL (scan `lan-pc` / `local` / `online` QRs once and reconnect in 1 tap); `localStorage` on Desktop GUI saves `Share` tab inputs.
- **Vector Icons Everywhere:** Replaced emojis with `Ionicons` on Android and crisp inline SVG stroke icons on the Desktop GUI.
- **Loopback AI Connector API (Windows):** Consent-gated `GET /api/ai/status`, `GET /api/ai/frame?slot=1`, and `POST /api/ai/action` on `127.0.0.1:4789` plus `desktop-gui/ai-connector.js` CLI helper (requires user Allow Control before any action).

## Also Included (from v1.0.0–v1.1.0)

- **Compact Retro Drawer GUI (Windows & Android):** Sleek dark slate-and-amber workstation styling, icon-first controls, slide-over `☰` drawer on desktop for maximum video stage space, and built-in **Quick Manual (`i`)**.
- **Up to 4 Devices Simultaneously:** `A / 1 / 2 / 4` grid layout across Local Wi-Fi and Online Relay with per-tile controls.
- **Automatic Landscape Video Fix:** Detects and crops black letterbox/pillarbox bars from landscape videos inside portrait phone streams (`▭ Auto → 16:9 → Full` + `Fit / Fill`).
- **Saved Sessions & Direct Ping → Allow:** Permanent 9-digit Device ID, live online LEDs, and one-click **Ping** to request view access.
- **Two-Step Consent Remote Control:**
  - **Windows → Windows:** Win32 `SendInput` helper with red safety banner & **`Ctrl+Alt+Shift+Q`** panic revoke hotkey.
  - **Windows → Android:** Consent-gated `AccessibilityService` with **Back (`◀`) / Home (`●`) / Recents (`■`)** dock buttons and notification **Stop Control**.
  - **Android → Windows (`PC` tab):** View your laptop live on your phone and control mouse/right-click/scroll/keyboard after clicking **Allow Control** on the laptop.
- **Walkie-Talkie Mic (`🎙`):** Push-to-talk 16 kHz mono audio over the existing WebSocket connection (zero extra connections, low lag).
- **Zero-Install Browser Share Link (`/share`):** Share `https://biomechasoft-relay.onrender.com/share?code=<ID>&pin=<PIN>` with any desktop browser to view their screen with no app install.

---

## Quick Setup & Guides

- **Full Developer/Agent Guide, DFD, Versioning & MSI Uninstall/Reinstall:** [`AGENT.md`](AGENT.md)
- **Android Apps & Android 13+ Restricted Settings Fix:** [`ANDROID_REMOTE_CONTROL.md`](ANDROID_REMOTE_CONTROL.md)
- **Work Log:** [`MEMORY.md`](MEMORY.md) | **Task Tracker:** [`TASK.md`](TASK.md)

### Android 13+ Accessibility Note (for `Biomechasoft Control`)
If **Biomechasoft Control** is grayed out in **Settings → Accessibility → Downloaded apps**:
1. Tap it once → tap **OK**.
2. Open **Settings → Apps → App management → Biomechasoft Control**.
3. Tap **⋮** (top right) → **Allow restricted settings** and confirm PIN/fingerprint.
4. Return to **Accessibility → Downloaded apps → Biomechasoft Control** and turn it **On**.

### Uninstall / Reinstall Windows MSI
```powershell
Get-Process -Name "Biomechasoft" -ErrorAction SilentlyContinue | Stop-Process -Force
msiexec.exe /x "Biomechasoft-Setup-1.1.0.msi" /qn /norestart
msiexec.exe /i "Biomechasoft-Setup-1.2.0.msi" /qn /norestart
```

---

## Compatibility

- **Desktop MSI `v1.2.0`** ↔ **View-Only APK `v1.0.0`**: Full view-only, audio, 4-device, and auto-landscape support.
- **Desktop MSI `v1.2.0`** ↔ **Control APK `v1.2.0`**: Full bidirectional view & consent-based remote control (Local Wi-Fi and Online Relay), LAN PC share, landscape PC mode, Android `◀ ● ■` nav buttons, and loopback AI Connector.
- **Render Relay (`biomechasoft-relay`)**: Supports `/health`, `/share`, `/relay` (viewer/sender/register presence/ping), and viewer → sender `'A' 'U'` audio.
