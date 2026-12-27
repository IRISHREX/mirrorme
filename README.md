# Biomechasoft (v1.1.0)

**Biomechasoft** is a compact, retro-styled screen sharing, audio streaming, and consent-based remote control suite for **Windows** and **Android** — plus zero-install desktop browser screen sharing (`/share`).

> **Live Relay Server:** `https://biomechasoft-relay.onrender.com` (`wss://biomechasoft-relay.onrender.com/relay`)

---

## Downloads (`biomechasoft` branch)

| Component | Version | File | Purpose |
| --- | --- | --- | --- |
| **Windows Desktop GUI** | `v1.1.0` | [`releases/Biomechasoft-Setup-1.1.0.msi`](https://github.com/IRISHREX/mirrorme/raw/biomechasoft/releases/Biomechasoft-Setup-1.1.0.msi) | Compact retro drawer GUI, 4-device grid, landscape auto-crop, Saved Peers/Ping, consent remote control (Windows & Android), walkie-talkie mic, Quick Manual (`i`) |
| **Android Control + PC Viewer** | `v1.1.0` | [`releases/biomechasoft-control-v1.1.0.apk`](https://github.com/IRISHREX/mirrorme/raw/biomechasoft/releases/biomechasoft-control-v1.1.0.apk) | Share phone screen + consent-based `AccessibilityService` control **AND** **`PC` tab** to view & control your laptop from your phone |
| **Android View-Only** | `v1.0.0` | [`releases/biomechasoft.apk`](https://github.com/IRISHREX/mirrorme/raw/biomechasoft/releases/biomechasoft.apk) | View-only phone screen & audio sharing (no `AccessibilityService`) |

> Both Android APKs use different package names (`com.biomechasoft.app` and `com.biomechasoft.control`), so they can be installed side-by-side.

---

## What's New in v1.1.0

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
msiexec.exe /x "Biomechasoft-Setup-1.0.0.msi" /qn /norestart
msiexec.exe /i "Biomechasoft-Setup-1.1.0.msi" /qn /norestart
```

---

## Compatibility

- **Desktop MSI `v1.1.0`** ↔ **View-Only APK `v1.0.0`**: Full view-only, audio, 4-device, and auto-landscape support.
- **Desktop MSI `v1.1.0`** ↔ **Control APK `v1.1.0`**: Full bidirectional view & consent-based remote control (Local Wi-Fi and Online Relay) + Android `◀ ● ■` nav buttons.
- **Render Relay (`biomechasoft-relay`)**: Supports `/health`, `/share`, `/relay` (viewer/sender/register presence/ping), and viewer → sender `'A' 'U'` audio.
