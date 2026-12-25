# Phone Mirror (Laptop GUI + React Native Expo Android App)

Mirror your Android phone screen to your laptop over Wi-Fi:
1. Open the **Laptop GUI** — it displays a pairing **QR code**.
2. Open the **Phone Mirror** Expo app on Android and tap **Scan QR Code on Laptop**.
3. Android asks **"Start recording or casting?"** — tap **Start now / Allow**.
4. Your phone screen mirrors live in the laptop GUI.

---

## Project Structure

- `laptop-gui/` — Node.js + Express + WebSocket + QR code server & browser GUI
- `mobile-app/` — React Native + Expo app with a custom local Kotlin Expo module (`modules/screen-mirror/`) using Android `MediaProjection`

---

## 1. Start the Laptop GUI

```powershell
cd laptop-gui
npm install
npm start
```

This starts the server on port `4789` and automatically opens `http://localhost:4789` in your browser.

> **Firewall note:** Allow Node.js / port `4789` (TCP) on your Private Wi-Fi network in Windows Firewall so your phone can connect over LAN.

---

## 2. Build the Android APK in Expo Cloud (No Local Build Needed)

Because Android screen capture (`MediaProjection`) requires native Android code, **Expo Go cannot run it**. Use **EAS Build** to compile the APK in Expo's cloud (no Android Studio or local Gradle required):

```powershell
cd mobile-app
npm install
npm install -g eas-cli
eas login
eas build:configure
eas build --platform android --profile preview
```

When the cloud build finishes, EAS gives you a **QR code / download link** to install the `.apk` directly on your Android phone.

---

## Controls & Features

- **Laptop GUI:**
  - Network interface switcher (pick your Wi-Fi IP if you have VPN/WSL adapters)
  - Regenerate QR code / copy pairing JSON
  - Live FPS, resolution, and bandwidth display
  - Pause / Resume, Stop Mirroring, Rotate 90°, Screenshot (PNG), Fullscreen
  - Live sliders for Target FPS, JPEG Quality, and Max Width
- **Android App:**
  - QR scanner (`expo-camera`)
  - Manual IP & Token fallback
  - Immediate system **"Start now / Allow"** prompt after scanning
  - Quality presets (Fast / Balanced / Sharp HD)
  - Persistent Android foreground notification with a **Stop** button
