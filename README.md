# Biomechasoft

**Biomechasoft** is a view-only screen and audio sharing suite for **Windows** and **Android**.  
Share your phone screen (with internal audio) or another laptop screen over **Local Wi-Fi** or across the **Internet**—with **no remote mouse/keyboard control**.

> **Pre-configured Relay Server:** `wss://biomechasoft-relay.onrender.com` (ready to use out of the box—see [Self-Hosting Your Own Relay Server](#self-hosting-your-own-relay-server) if you want your own).

---

## Features

- **Phone → Laptop (Local Wi-Fi):** Scan a QR code and tap **Allow** on Android to mirror screen + internal audio over the same Wi-Fi network.
- **Phone → Laptop (Online / Internet):** Works across different Wi-Fi networks or mobile data using a TeamViewer-style **9-digit Session ID + 6-digit PIN** (or Online QR code).
- **GUI → GUI (Laptop → Laptop):** Share a full monitor or specific window from one Biomechasoft desktop app to another over **Local Wi-Fi** or **Online Relay** (view-only).
- **Audio Sharing (Android 10+):** Stream internal app audio (`AudioPlaybackCapture`) with **Phone / Laptop / Both** routing plus live **Mute** & **Volume** controls.
- **Simple, Clean Controls:**
  - Exact frame display (no forced auto-zoom or auto-cropping)
  - Manual **Zoom (`−` / `100%` / `+`)**, **Rotate 90°**, **Landscape** toggle, and **Fullscreen**
  - **Screenshot (`.png`)** and **Screen Record (`.webm`)** saved locally
  - Collapsible **Connect** sidebar and a clean **Settings** modal
- **Strict Security:**
  - **View-only** everywhere (senders cannot be controlled remotely)
  - In **Local Wi-Fi** mode, the GUI only accepts loopback (`127.0.0.1`) so other laptops on the same Wi-Fi cannot view your QR code or stream, and the phone must be on the **exact same private Wi-Fi subnet**
  - In **Online** mode, sessions require a matching **9-digit Session ID + 6-digit PIN**, and the relay server never stores or logs frames

---

## Downloads

Download the latest installers directly from GitHub (`biomechasoft` branch):

| Platform | File | Direct Download |
| --- | --- | --- |
| **Windows (x64)** | `Biomechasoft-Setup-1.0.0.msi` | [Download MSI](https://github.com/IRISHREX/mirrorme/raw/biomechasoft/releases/Biomechasoft-Setup-1.0.0.msi) |
| **Android (10+)** | `biomechasoft.apk` | [Download APK](https://github.com/IRISHREX/mirrorme/raw/biomechasoft/releases/biomechasoft.apk) |

---

## Installation

### Windows Desktop App (`Biomechasoft-Setup-1.0.0.msi`)
1. Download **`Biomechasoft-Setup-1.0.0.msi`** from Releases.
2. Double-click to install. *(Because the installer is unsigned, Windows SmartScreen may show a warning—click **More info → Run anyway**.)*
3. Launch **Biomechasoft** from your Desktop or Start Menu.
4. On first launch, if **Windows Defender Firewall** prompts, allow **Private networks** only *(do not check Public networks)*.

### Android App (`biomechasoft.apk`)
1. Download **`biomechasoft.apk`** onto your Android phone.
2. Open the file and allow **"Install unknown apps"** if prompted.
3. Launch **Biomechasoft** and grant permissions when requested:
   - **Camera** (to scan pairing QR codes)
   - **Microphone / Record Audio** (required by Android 10+ for internal playback audio capture)
   - **Notifications** (for the persistent sharing notification & Stop button)

---

## How to Use

### 1. Local Wi-Fi (Phone → Laptop)
1. Connect both your Windows laptop and Android phone to the **same Wi-Fi network**.
2. Open **Biomechasoft** on your laptop (defaults to the **Local Wi-Fi** tab showing a QR code).
3. Open **Biomechasoft** on your phone → **Local Wi-Fi** → choose **Audio Output** (`Both`, `Laptop`, or `Phone`) → tap **Scan QR Code on Laptop**.
4. Tap **Start now / Allow** on the Android system prompt.

> **Manual fallback:** Copy the **IP**, **Port** (`4789`), and **Token** shown under the QR code and enter them in the phone app's **Enter Local IP & Token Manually** section.

### 2. Online / Internet (Phone → Laptop)
1. Open **Biomechasoft** on your laptop → switch to the **Online** tab.
   - The Relay URL is already pre-filled (`wss://biomechasoft-relay.onrender.com`). You can view or change it anytime in **Settings → Online Relay Server URL**.
2. Click **Start Online**. You will see a **9-digit Session ID**, **6-digit PIN**, and an **Online QR code**.
3. On your Android phone → open the **Online (Internet)** tab → scan the **Online QR code** (or type the ID & PIN) → tap **Start now / Allow**.

> *Free Render tip:* The default relay sleeps after ~15 minutes of inactivity, so the first connection after being idle may take ~30–50 seconds to wake up.

### 3. GUI → GUI (Laptop → Laptop, View-Only)
1. On the **Receiver** laptop: open **Local Wi-Fi** (note IP, Port, Token) or **Online** (click **Start Online** and note the 9-digit ID + 6-digit PIN).
2. On the **Sender** laptop: open the **Share GUI** tab.
   - Click **Refresh** and choose a **Screen** or **Window**.
   - Pick **Local Wi-Fi** (enter receiver IP, Port, Token) or **Online Relay** (enter 9-digit ID + 6-digit PIN).
   - Click **Start Sharing**.

### Controls & Settings
- **Bottom Dock:** `Rotate`, `Landscape`, manual zoom (`−` / `100%` / `+`), `Audio: ON/OFF`, `Shot` (PNG screenshot), `Record` (`.webm` video), `Full` (fullscreen), `Stop`.
- **Settings (top right):**
  - **Stream Quality:** `Fast` (540p / 20fps), `Balanced` (720p / 15fps), `Safe HD` (1080p / 10fps), or custom sliders
  - **Phone Audio Output:** `Both` / `Laptop Only` / `Phone Only` + Volume slider
  - **Network:** Local Wi-Fi interface selector & **Online Relay Server URL**
  - **Live Stats:** Device, Resolution, FPS, Bandwidth

---

## Self-Hosting Your Own Relay Server

You can keep using the built-in relay (`wss://biomechasoft-relay.onrender.com`), **or** deploy your own private copy on **Render** in ~2 minutes.

### Which Files to Copy
Copy only the **`relay-server/`** folder from the **`biomechasoft`** branch (plus `render.yaml` if using a Render Blueprint):

```text
relay-server/
├── package.json    # Node.js metadata & ws dependency
├── server.js       # WebSocket relay server (ID + PIN gated, zero storage)
└── Dockerfile      # Optional container build file
```

### Deploy on Render (Manual Web Service)
1. Push your repo (with `relay-server/` in it) to your own GitHub account.
2. Go to [render.com](https://render.com) → **New + → Web Service** → connect your repository.
3. Use these exact settings:
   - **Branch:** `biomechasoft` *(or `main` if you copied `relay-server/` there)*
   - **Root Directory:** `relay-server`
   - **Runtime:** `Node`
   - **Plan:** `Free`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
4. Click **Create Web Service**. Once live, Render gives you a URL like:
   ```text
   https://your-service-name.onrender.com
   ```
5. Convert `https://` to **`wss://`**:
   ```text
   wss://your-service-name.onrender.com
   ```
6. Verify it works by opening `https://your-service-name.onrender.com/health` in a browser—it should return:
   ```json
   {"service":"Biomechasoft Relay Server","status":"ok","activeSessions":0}
   ```
7. Paste `wss://your-service-name.onrender.com` into **Settings → Online Relay Server URL** in the **Biomechasoft** desktop app (and into the **Online** tab on your Android phone if connecting manually).

### Deploy on Render (Blueprint via `render.yaml`)
If you forked this repo, `render.yaml` is already in the root of branch **`biomechasoft`**. In Render, click **New + → Blueprint**, select your fork, and Render configures everything automatically.

---

## Repository Branches

| Branch | Contents |
| --- | --- |
| **`biomechasoft`** | Latest **Biomechasoft** desktop app (`laptop-gui/`), Android app with audio & online mode (`mobile-app/`), and `relay-server/` |
| **`distribution`** | Earlier **Phone Mirror** Windows `.msi` edition (strict local Wi-Fi only) |
| **`main`** | Initial **Phone Mirror** source code |

---

## Building From Source (Optional)

### Windows Desktop MSI
```powershell
cd laptop-gui
npm install
npm run dist:msi
# Output: laptop-gui/dist/Biomechasoft-Setup-1.0.0.msi
```

### Android APK (Expo Cloud — No Local Android Studio Needed)
```powershell
cd mobile-app
npm install
npm install -g eas-cli
eas login
eas build --platform android --profile preview
```

---

## Troubleshooting

- **Phone cannot connect in Local Wi-Fi mode:** Make sure both devices are on the **exact same Wi-Fi** (not Guest Wi-Fi / mobile data), and verify Windows Firewall allows **Biomechasoft** on **Private networks**.
- **No sound from certain apps (e.g., Netflix, banking apps):** Android allows individual apps to block `AudioPlaybackCapture` for DRM/privacy reasons—video continues normally.
- **Online mode takes long on first connect:** Free Render instances sleep after 15 minutes of idle time; wait ~30–50 seconds and retry.
- **MSI install fails:** Close any running **Biomechasoft** window from Task Manager before reinstalling or upgrading.
