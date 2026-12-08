# Firebase Push Notifications Setup

Native push notifications use **Firebase Cloud Messaging (FCM)** via Capacitor Push Notifications.

Web/PWA does not use Firebase env vars — only native Android/iOS builds.

---

## Project (configured)

- Project ID: `sec-nightlife-55ed4`
- Android package / iOS bundle: `com.secnightlife.app`
- Config files: `android/app/google-services.json`, `ios/App/App/GoogleService-Info.plist`

---

## Client (native app)

Push registration is in `src/lib/pushNotifications.js` — runs only on Capacitor native platforms.

Called from `src/main.jsx` after app mount:

1. Requests notification permission
2. Registers FCM/APNs token → `POST /api/users/push-token`
3. On logout → `DELETE /api/users/push-token`
4. On notification tap → navigates via `data.path` deep link

---

## What reaches the phone

`createInAppNotification` sends a phone push as well as the in-app row. Settings are checked first (`backend/src/lib/pushPrefs.js`). Payments, tickets, and account alerts still send when discovery alerts are off. The master “Enable notifications” switch turns every phone push off.

Listing alerts (`backend/src/lib/discoveryPush.js`) go out once per person when something first goes live:

- A venue publishes a ticket or table event: people inside their saved radius, plus anyone who follows that venue
- A party-goer publishes a house party, or a public table or community event: friends inside their saved radius. Private tables are not broadcast
- A venue is compliance-approved: people inside their saved radius. The owner gets a separate “your venue is live” or “not approved” push

Someone with location turned off, or with no saved place, does not get area alerts. Radius is the one already in Settings (5–100 km, default 25 km). A second save of the same listing does not send another alert. The saved-event reminder about three hours before the start is also a phone push.

## Backend delivery

When `FIREBASE_SERVICE_ACCOUNT_JSON` is set on the **backend** Vercel project:

1. Firebase Admin SDK initializes (`backend/src/lib/pushDelivery.js`)
2. Each in-app notification (`createInAppNotification`) also sends FCM to the user's registered tokens
3. Apply the `discovery_push` migration so listing alerts can be recorded

### Get service account JSON

1. Firebase Console → Project Settings → **Service accounts**
2. **Generate new private key** → download JSON
3. In Vercel backend → Environment Variables → add:

   ```
   FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
   ```

   Paste the **entire JSON on one line** (or use Vercel's multiline secret).

4. Redeploy backend

Without this variable, tokens are stored but push is not sent (in-app notifications still work).

---

## iOS — APNs (requires Apple Developer)

1. Apple Developer → Keys → create **APNs Auth Key**
2. Firebase Console → Project Settings → Cloud Messaging → Apple app → upload APNs key
3. Xcode → Signing & Capabilities → enable **Push Notifications**

---

## Android

1. `google-services.json` at `android/app/google-services.json`
2. Google Services plugin applied in `android/app/build.gradle` after `cap sync`

---

## Founder checklist

Push will not arrive until the live backend and a new app build are wired.

1. Firebase Console, project `sec-nightlife-55ed4`: Project Settings → Cloud Messaging → Apple app → upload the APNs auth key from Apple Developer → Keys.
2. Xcode → Signing & Capabilities → Push Notifications is on (`App.entitlements` already sets `aps-environment` to production).
3. Android: `android/app/google-services.json` is present. The Google Services plugin applies when that file is there.
4. Vercel backend: set `FIREBASE_SERVICE_ACCOUNT_JSON` to the Firebase service-account JSON (Project Settings → Service accounts → Generate new private key). Paste the whole JSON. Redeploy the backend. Without this, tokens are saved and no phone push is sent.
5. Run the new Prisma migration (`20261208170000_discovery_push`) against the production database.
6. Rebuild the iOS and Android apps (`npm run build:mobile` from `sec-night-life`), install on a physical phone, and allow notifications. Simulators are not a reliable test.
7. On each test account, turn location on and save a place. Alerts use that saved radius.
8. With two accounts inside that radius, and those accounts friends: publish a venue event, publish a friend’s public table or party, and approve a venue. Each person should get one in-app alert and one phone banner. Saving the same listing again should not send another.

## Test

1. `npm run build:mobile`
2. Run on a **physical device** (simulators are unreliable for push)
3. Accept notification permission and save a location
4. Trigger an in-app notification (e.g. friend request) — should receive push if backend env is set
5. Or send a test from Firebase Console → Cloud Messaging

---

## Related

- Deep links: `public/.well-known/README.md`
- Founder setup: `docs/FOUNDER_SOFTWARE_SETUP.md`
