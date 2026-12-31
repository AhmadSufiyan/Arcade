# Soldier Of Galaxy — Google Play Store Submission Pack

Use this reference sheet to fill every required Google Play Console field without guesswork and generate your signed `.aab` upload bundle.

---

## 1. Store Listing Copy

- **App Name:** `Soldier Of Galaxy`
- **Package Name:** `com.soldierofgalaxy.sog`
- **Category:** Games → Arcade
- **Short Description** *(66 / 80 characters)*:
  `Neon arcade space shooter: 50 waves, epic bosses & Phase Dash.`
- **Full Description**:
  ```text
  Pilot elite cyber-starfighters through 50 intense galactic sector waves in SOLDIER OF GALAXY — a fast, arcade-pure vertical space shooter built for silky-smooth 60 FPS mobile combat.

  GAMEPLAY HIGHLIGHTS
  • 50 Campaign Sectors + Endless, Boss Rush & Seeded Daily Op modes
  • Multi-Phase Boss Encounters with bullet-curtain telegraphs & weakpoint mechanics
  • Phase Dash (Double-Tap or Button): Invulnerable dodge through enemy fire with shockwave & EMP synergies
  • Weapons & Superweapons: Type A Bullet, Type B Plasma Laser, Type C Scatter Flak, Type D Homing Seeker, plus Atom Core bombs & Tsar Bombs
  • Four Upgradeable Hull Chassis: Cyan Striker, Gold High-Roller, Crimson Sentinel, Void Phantom
  • Responsive Mobile Controls: Thumb drag steering, optional auto-fire, customizable HUD/button layout, and full offline play
  • Optional Zero-Ad Gameplay: Clean arcade action with optional in-app VIP & Scrap packs powered natively by Google Play Billing

  FAIR ECONOMY
  Every campaign wave, boss, and reward unlocks through skill and salvage scrap. Optional purchases speed up hangar upgrades without paywalling progression.
  ```
- **Privacy Policy URL (Required in Play Console → App content → Privacy policy):**
  `https://soldier-of-galaxy.onrender.com/privacy.html`

---

## 2. Store Graphics Checklist (`store-assets/`)

| Asset | File | Dimensions |
|---|---|---|
| App Icon | `store-assets/app-icon-512x512.png` | `512 × 512` PNG |
| Feature Graphic | `store-assets/feature-graphic-1024x500.png` | `1024 × 500` PNG |
| Phone Screenshots | `store-assets/screenshots/01-*.png` ... `05-*.png` | Portrait `1080 × 1920` (9:16) |

---

## 3. In-App Purchase (IAP) Products (`Monetization → Products → In-app products`)

Create these **exact Product IDs** before publishing:

| Product ID | Product Type | Suggested Price | Title | Description |
|---|---|---|---|---|
| `remove_ads_vip` | Non-consumable (One-time purchase) | `$1.99` | `VIP Pack + 2,500 Scrap` | Permanently unlocks VIP status and immediately grants +2,500 Salvage Scrap for Hangar upgrades. |
| `scrap_pack_small` | Consumable | `$0.99` | `Small Scrap Pack (3,000)` | Grants +3,000 Salvage Scrap for ships, weapons, and Hangar upgrades. |
| `scrap_pack_mega` | Consumable | `$2.99` | `Mega Scrap Pack (12,000)` | Grants +12,000 Salvage Scrap for ships, weapons, and Hangar upgrades. |

Note: Third-party AdMob SDKs and `AD_ID` are **disabled (`ADMOB_ENABLED = false`)** for clean v1.0 review. If you enable AdMob later, update `privacy.html` and Data Safety first.

---

## 4. Google Play Console Declarations (`App content`)

- **Ads:** `No, my app does not contain ads`
- **Advertising ID (`AD_ID`):** `No`
- **App access:** `All functionality is available without special access` (no login required)
- **IARC Content Rating Questionnaire:**
  - Category: `Game`
  - Fantasy / Sci-fi animated violence (`Mild / Fantasy`, no blood or gore)
  - No user-generated content / chat / real-world gambling
  - Digital purchases: `Yes` (In-app purchases)
- **Data safety Form:**
  - Does your app collect or share user data? `Yes` *(if telemetry host is active; optional anonymous session/score metrics)* OR declare:
    - **App activity / App info and performance:** App interactions / Game telemetry (optional anonymous random session ID, score, wave; not linked to personal identity; encrypted in transit via HTTPS).
    - **Financial info:** Purchases handled natively by Google Play Billing (`Purchase history` managed by Play).
    - **Location / Contacts / Camera / Microphone / Personal info:** `Not collected`.

---

## 5. Signing & Building the Signed Release `.aab`

### Option A — Build in GitHub Actions (Recommended, Android SDK 35 already installed in CI)

1. Generate your Play Upload Keystore locally (keep `soldier-galaxy-upload.jks` safely backed up offline; **never commit it**):
   ```powershell
   keytool -genkeypair -v -keystore soldier-galaxy-upload.jks -alias soldier_galaxy_upload -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Convert it to Base64 for GitHub Secrets:
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("soldier-galaxy-upload.jks")) | Set-Clipboard
   ```
3. In GitHub Repository → **Settings → Secrets and variables → Actions**, add:
   - `AETHER_KEYSTORE_BASE64`: pasted Base64 string
   - `AETHER_KEYSTORE_PASSWORD`: keystore password
   - `AETHER_KEY_ALIAS`: `soldier_galaxy_upload`
   - `AETHER_KEY_PASSWORD`: key password
4. Push to `main` (or run **Actions → CI/CD Pipeline → Run workflow**) and download the **`aether-drift-aab`** artifact (`aether-drift-release.aab`).

### Option B — Build Signed `.aab` Locally (if Android Studio / SDK 35 is installed)

Create a gitignored `android/keystore.properties` file:
```properties
storeFile=../soldier-galaxy-upload.jks
storePassword=YOUR_KEYSTORE_PASSWORD
keyAlias=soldier_galaxy_upload
keyPassword=YOUR_KEY_PASSWORD
```
Then run:
```powershell
npm run aab:release
```
Output bundle path: `android/app/build/outputs/bundle/playRelease/app-play-release.aab`

---

## 6. Recommended Rollout Sequence

1. Upload signed `app-play-release.aab` to **Closed testing** track first.
2. Add test accounts under **License testing** in Play Console to verify `remove_ads_vip`, `scrap_pack_small`, `scrap_pack_mega`, and **Restore Purchases** end-to-end.
3. Verify Play Store listing graphics, Privacy Policy URL, Data Safety, and Target API (`35`).
4. Promote verified release to **Production**!
