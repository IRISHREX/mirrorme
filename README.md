# Biomechasoft (v1.3.0)

**Biomechasoft** is a modern, consent-based multi-device screen sharing, audio streaming, and remote control suite for **Windows** and **Android** — plus zero-install desktop browser screen sharing (`/share`).

> **Live Relay Server:** `https://biomechasoft-relay.onrender.com` (`wss://biomechasoft-relay.onrender.com/relay`)

---

## Downloads (`biomechasoft` branch)

| Component | Version | Artifact / Build | Purpose |
| --- | --- | --- | --- |
| **Windows Desktop GUI** | `v1.3.0` | `Biomechasoft-Setup-1.3.0.msi` (attach via [GitHub Releases](https://github.com/IRISHREX/mirrorme/releases/new)) | 4-device grid, persistent slot tokens, ask-once **Trusted Devices** with Revoke, per-slot latest-frame decode, click feedback ripple, landscape auto-crop, walkie-talkie mic, Quick Manual (`i`), loopback AI Connector API + atomic `tap-and-grab` |
| **Android Control + PC/Phone Viewer** | `v1.3.0` | `biomechasoft-control-v1.3.0.apk` ([Latest EAS Build `2711cf0b`](https://expo.dev/accounts/irishh/projects/biomechasoft-control/builds/2711cf0b-8b8d-4340-8e6b-3e6fe722b410) · [Prior APK `ad0a7d76`](https://expo.dev/artifacts/eas/j5u7M6jZ5D9pop6-ePgHPqkK-hTRiXVKGcJcM5_Utv4.apk)) | Obsidian & amber UI, **Butterfly Floating Mouse** (L/R wings, rolling scroll ball, Sniper `0.25×`, Quick Action Ring, `Z1/Z1.5/Z2` zoom, local cursor), `CTRL` clear-while-open key drawer, Wi-Fi→Relay auto-failover, 1-Tap Soft-Resync, Semantic UI Tree (`dumpUiTree` + `Enter`), Clipboard Sync, Adaptive FPS, Privacy Curtain cleanup, non-root Telemetry & AppSec/Proxy/CA Triage |
| **Android View-Only** | `v1.0.0` | [`releases/biomechasoft.apk`](https://github.com/IRISHREX/mirrorme/raw/biomechasoft/releases/biomechasoft.apk) | View-only phone screen & audio sharing (no `AccessibilityService`) |

> Both Android APKs use different package names (`com.biomechasoft.app` and `com.biomechasoft.control`), so they can be installed side-by-side. *(EAS artifact link expires `2027-01-13`.)*

---

## What's New in v1.3.0

### Android Control App (`mobile-app-control/`)
- **Professional Obsidian & Amber UI:** Refined dark palette (`#0b0e14`, `#151b26`, `#f5b301`), rounded cards/pills, balanced spacing, and crisp `Ionicons` across Portrait and Landscape views.
- **Transparent Floating Mouse Pad Overlay:** One toolbar button toggles a semi-transparent trackpad directly over the live screen with **drag-to-move** relative cursor, tap-to-click, dedicated **Left Click** & **Right Click** buttons, and a right-edge vertical **Scroll Strip**.
- **`CTRL` Clear-While-Open Keyboard Drawer:** Added a **CTRL** modifier chip (`ESC | TAB | CTRL | WIN | BKSP | ENT`) and a clear (`×`) button beside the text box. Pressing **CTRL** or **ENT** sends the key to the remote device and clears the local input box while keeping the keyboard drawer open.
- **Wi-Fi → Online Relay Auto-Failover:** Toggle **Auto-Fallback Online** right on the Wi-Fi connect card (with optional backup Relay ID & PIN). If the local Wi-Fi connection drops unexpectedly, the viewer automatically switches to the Online Relay without closing the session (`LAN→RELAY` badge) and preserves your trust token.
- **Smooth Swipe & Drag Gestures:** Fixed responder handlers in `LaptopViewer.tsx` (removed restrictive distance drop threshold) so drags and swipes forward reliably.
- **Symmetric Labels & Phone-to-Phone Wi-Fi Host:** Updated labels to **Share This Device**, **Connect to Device**, and **Saved Devices**. Embedded `Java-WebSocket` server on port `4790` + offline QR allows direct Phone → Phone Wi-Fi sharing and control with Android safe margins.

### Windows Desktop GUI (`laptop-gui/`)
- **Atomic AI Connector `tap-and-grab`:** Added `POST /api/ai/tap-and-grab` and `node ai-connector.js tap-and-grab <slot> <x> <y>` to send a tap and return the updated JPEG frame in a single round-trip (still strictly consent-gated — returns HTTP `403` until `controlAllowed == true`).
- **Low-Latency Per-Slot Frame Decoding:** Replaced shared frame queue decoding with a per-slot latest-frame-only `createImageBitmap` loop to prevent lag buildup and cross-slot glitches.
- **Click Feedback Ripple & Visual Polish:** Added a properly scaled canvas click ripple on remote control clicks and updated `styles.css` surfaces/spacing.
- **Persistent Tokens & Ask-Once Trust:** `slotTokens` persist across restarts in `%APPDATA%\biomechasoft-desktop-gui\biomechasoft-peers.json` (no `4001 Invalid token` after restart), alongside **Trusted Devices** with Host-only Revoke.

---

## Core Features (v1.0.0 – v1.3.0)

- **Up to 4 Devices Simultaneously:** `A / 1 / 2 / 4` grid layout across Local Wi-Fi and Online Relay with per-tile audio, landscape, focus, and disconnect controls.
- **Automatic Landscape Video Fix:** Detects and crops black letterbox/pillarbox bars from landscape videos inside portrait phone streams (`Auto → 16:9 → Full` + `Fit / Fill`).
- **Saved Sessions & Direct Ping → Allow:** Permanent 9-digit Device ID, live online LEDs, and one-click **Ping** to request view access.
- **Two-Step Consent Remote Control:**
  - **Windows → Windows:** Win32 `SendInput` helper with red safety banner & **`Ctrl+Alt+Shift+Q`** panic revoke hotkey.
  - **Windows → Android:** Consent-gated `AccessibilityService` with **Back / Home / Recents** dock buttons and notification **Stop Control**.
  - **Android → Windows / Phone:** Live viewer with fullscreen 90° Landscape mode, transparent Mouse Pad, and keyboard drawer after Host clicks **Allow Control**.
- **Walkie-Talkie Mic:** Push-to-talk 16 kHz mono PCM16LE audio over the existing WebSocket connection (zero extra connections).
- **Zero-Install Browser Share Link (`/share`):** Share `https://biomechasoft-relay.onrender.com/share?code=<ID>&pin=<PIN>` with any desktop browser to view their screen with no app install.

---

## Local AI Connector API (Loopback-Only)

Exposed on `http://127.0.0.1:4789` (CLI helper: `laptop-gui/ai-connector.js`):

```powershell
node laptop-gui/ai-connector.js status
node laptop-gui/ai-connector.js screenshot 1 phone.jpg
node laptop-gui/ai-connector.js request-control 1
node laptop-gui/ai-connector.js tap-and-grab 1 0.5 0.5 phone_after.jpg
node laptop-gui/ai-connector.js swipe 1 0.5 0.8 0.5 0.2
node laptop-gui/ai-connector.js back 1
node laptop-gui/ai-connector.js text 1 "hello"
node laptop-gui/ai-connector.js release-control 1
```

---

## Quick Setup & Maintenance

- **Developer / Agent Guide, Architecture DFD & Versioning:** [`AGENT.md`](AGENT.md)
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
$old = Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*","HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*" -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -like "Biomechasoft*" }
if ($old) {
  foreach ($entry in $old) {
    if ($entry.PSChildName -match "^\{.*\}$") {
      Start-Process msiexec.exe -ArgumentList "/x $($entry.PSChildName) /qn /norestart" -Wait
    }
  }
}
Start-Process msiexec.exe -ArgumentList "/i `"Biomechasoft-Setup-1.3.0.msi`" /qn /norestart" -Wait
```

---

## Compatibility

- **Desktop MSI `v1.3.0`** ↔ **View-Only APK `v1.0.0`**: Full view-only, audio, 4-device, and auto-landscape support.
- **Desktop MSI `v1.3.0`** ↔ **Control APK `v1.3.0`**: Full bidirectional view & consent-based remote control (Local Wi-Fi and Online Relay), transparent Mouse Pad, LAN→Relay auto-failover, LAN PC share, Android nav buttons, and loopback AI Connector (`tap-and-grab`).
- **Render Relay (`biomechasoft-relay`)**: Supports `/health`, `/share`, `/relay` (viewer/sender/register presence/ping), and viewer → sender `'A' 'U'` audio.
