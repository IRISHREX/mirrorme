# Biomechasoft Android Apps — View-Only vs. Consent-Based Remote Control

Biomechasoft keeps **two separate Android apps** in this repository so both can be built, distributed, and even installed side-by-side on the same phone.

| Feature | `mobile-app/` (View-Only) | `mobile-app-control/` (Share + Control) |
| --- | --- | --- |
| App Name | **Biomechasoft** | **Biomechasoft Control** |
| Android Package | `com.biomechasoft.app` | `com.biomechasoft.control` |
| Screen & Audio Sharing | Yes (Local Wi-Fi + Online Relay) | Yes (Local Wi-Fi + Online Relay) |
| `AccessibilityService` | **No** (never requested) | Yes (opt-in, strictly consent-gated) |
| Remote Touch / Swipe / Scroll | No | Yes (after user taps **Allow Control**) |
| Back / Home / Recents / Text | No | Yes (after user taps **Allow Control**) |
| Prebuilt APK in repo | `releases/biomechasoft.apk` | Build via EAS from `mobile-app-control/` |

---

## Security & Two-Step Consent Model

`Biomechasoft Control` is designed so **enabling Accessibility alone never gives remote control**. Every gesture, global button, and text edit is blocked unless **all three** conditions are true:

1. Screen sharing is actively running (`ScreenMirrorService.isRunning == true`).
2. `BiomechasoftAccessibilityService` is enabled by the user in Android Settings.
3. The helper explicitly sent `control-request` **and** the phone user tapped **Allow Control** for the current session (`controlAllowed == true`).

### Instant Revocation Paths
Remote control immediately resets to `false` (and notifies the viewer with `control-revoked`) when any of the following happen:
- User taps **Stop Ctrl** in the red banner inside `Biomechasoft Control`.
- User taps **Stop Control** in the ongoing Android foreground notification.
- Screen sharing stops or the WebSocket disconnects.
- The helper clicks **Release Ctrl** (`control-release`).
- Android interrupts or disables the `AccessibilityService`.

> **Privacy note:** `onAccessibilityEvent` is intentionally a no-op. The service does **not** scrape, log, or transmit accessibility event streams or background screen contents.

---

## One-Time Phone Setup (Android)

1. Install **Biomechasoft Control** (`com.biomechasoft.control`).
2. Open the app and tap **Open Accessibility Settings**.
3. **Android 13+ sideloaded APK note:** If Android grays out the toggle with **"Restricted setting"**:
   - Open **Settings → Apps → Biomechasoft Control**.
   - Tap the **⋮** menu (top right) → **Allow restricted settings**.
   - Return to **Settings → Accessibility → Biomechasoft Control** and turn it **On**.
4. Return to the app — the **Remote Control (Consent)** badge will switch to **Ready**.

*(The standard view-only app in `mobile-app/` does not require any of these steps.)*

---

## Native Architecture (`mobile-app-control/`)

```text
mobile-app-control/
├── app.json                                  # Package: com.biomechasoft.control
├── package.json                              # biomechasoft-control-mobile
├── App.tsx                                   # Accessibility card, consent prompt, Stop Ctrl banner
└── modules/screen-mirror/
    ├── src/index.ts                          # JS API + events (onControlRequest, onControlStateChange)
    └── android/src/main/
        ├── AndroidManifest.xml               # Declares ScreenMirrorService + AccessibilityService
        ├── res/
        │   ├── values/strings.xml            # Service description shown in Android Settings
        │   └── xml/biomechasoft_accessibility_config.xml
        └── java/expo/modules/screenmirror/
            ├── BiomechasoftAccessibilityService.kt  # Consent-gated gesture/action/text dispatcher
            ├── ScreenMirrorModule.kt                # Expo Modules bridge & JS event emitters
            └── ScreenMirrorService.kt               # Foreground service + WS control routing + notification
```

---

## WebSocket Control Protocol

All control messages are JSON text frames sent over the existing Local Wi-Fi (`/ws`) or Online Relay (`/relay`) WebSocket connection.

### Viewer → Phone
| Message | Purpose |
| --- | --- |
| `{"type":"control-request","fromName":"Helper PC"}` | Asks phone user to allow remote control. |
| `{"type":"control-release"}` | Helper voluntarily releases control. |
| `{"type":"input","evt":{"t":"move","x":0.5,"y":0.5}}` | Updates last pointer position (normalized `0..1`). |
| `{"type":"input","evt":{"t":"down","b":"left","x":0.5,"y":0.5}}` | Starts tap/drag. `b: "right"` triggers **Back**. |
| `{"type":"input","evt":{"t":"up","b":"left","x":0.5,"y":0.5}}` | Dispatches tap (short move) or swipe (drag). |
| `{"type":"input","evt":{"t":"wheel","d":-120}}` | Smooth vertical scroll swipe (`d < 0` scrolls down). |
| `{"type":"input","evt":{"t":"key","k":"a","down":true}}` | `Escape`/`BrowserBack` → Back, `Home` → Home, `Backspace` / printable char → focused field via `ACTION_SET_TEXT`. |
| `{"type":"android-action","global":"back\|home\|recents\|notifications"}` | Runs an Android global navigation action directly. |
| `{"type":"android-action","text":"hello"}` | Sets text on the focused editable input field. |

### Phone → Viewer
| Message | Purpose |
| --- | --- |
| `{"type":"control-response","accepted":true}` | User tapped **Allow Control**. |
| `{"type":"control-response","accepted":false,"reason":"..."}` | User denied or Accessibility is disabled. |
| `{"type":"control-revoked","reason":"..."}` | Control ended (revoked from app, notification, or system). |

---

## Known Limitations

- **Protected apps (`FLAG_SECURE`):** Banking, password managers, and DRM video apps may show a black screen or block injected gestures.
- **Custom text inputs:** `ACTION_SET_TEXT` works on standard editable Android fields; some games, WebViews, or custom keyboards ignore it.
- **iOS:** Not supported. Apple does not permit third-party apps to inject system-wide touch events.

---

## Building Both APKs with EAS

### 1. View-Only App (`mobile-app/`)
```bash
cd mobile-app
npx eas-cli build --platform android --profile preview
```

### 2. Share + Control App (`mobile-app-control/`)
```bash
cd mobile-app-control
npm install
npx eas-cli init        # First time only — links to its own Expo project ID
npx eas-cli build --platform android --profile preview
```
