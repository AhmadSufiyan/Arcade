# AETHER DRIFT — Render Hosting, Mobile APK & CI/CD Guide

This project follows your **chat-a-chat** deployment architecture with a complete **GitHub Actions CI/CD pipeline**, **free Render Static Site hosting**, **offline mobile PWA**, and **automated Android APK builds**.

---

## Deployment Architecture

1. **Infrastructure as Code ([`render.yaml`](./render.yaml)):** Configures Render's free Static Site (`staticPublishPath: .`, `autoDeploy: true`, PWA Service Worker headers, and `.apk` download headers).
2. **CI/CD Pipeline ([`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml)):**
   - **`validate`:** Installs dependencies, runs `npm test` (ES module & gameplay verification), and runs `npm run cap:sync`.
   - **`build-apk`:** Compiles `android/app/build/outputs/apk/debug/app-debug.apk` on GitHub's free Android SDK runner, uploads `aether-drift-apk` as a workflow artifact, and publishes `aether-drift.apk` to the `latest` GitHub Release.
   - **`deploy`:** Triggers Render deployment automatically via `RENDER_DEPLOY_HOOK_URL`.
3. **Mobile App (`android/` + PWA):** Fullscreen Capacitor Android project + installable offline PWA (`manifest.json` + `sw.js`).

---

## Setup Steps (Free Tier)

### Step 1: Push Project to GitHub
```powershell
cd c:\xampp\htdocs\Arcade
git init
git add .
git commit -m "Initial AETHER DRIFT web, APK, and CI/CD setup"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
git push -u origin main
```

### Step 2: Create the Free Site on Render
1. Log in to [dashboard.render.com](https://dashboard.render.com).
2. Click **New + → Blueprint** (or **Static Site**).
3. Connect your GitHub repository.
4. Render reads [`render.yaml`](./render.yaml) automatically:
   - **Type:** Static Site (Free — never sleeps)
   - **Build Command:** *(empty)*
   - **Publish Directory:** `.`

### Step 3: Connect GitHub CI/CD to Render (`RENDER_DEPLOY_HOOK_URL`)
1. In Render, open your **`aether-drift`** service → **Settings → Deploy Hook**.
2. Copy the Deploy Hook URL (`https://api.render.com/deploy/srv-...?key=...`).
3. In your GitHub repo, go to **Settings → Secrets and variables → Actions → New repository secret**:
   - **Name:** `RENDER_DEPLOY_HOOK_URL`
   - **Secret:** *(paste your Render Deploy Hook URL)*

---

## Testing Website & Android APK
* **Live Website & Mobile PWA:** Open `https://<your-service>.onrender.com/` on desktop or mobile (tap **Add to Home Screen** on Android/iOS for fullscreen offline play).
* **Download Android APK:**
  1. After pushing to GitHub, open **Actions → CI/CD Pipeline → `aether-drift-apk`** (or **Releases → Latest → `aether-drift.apk`**).
  2. *(Optional)* Copy the downloaded APK to `downloads/aether-drift.apk` and push — the **`APK`** download button in the top-right toolbar on your Render site will appear automatically for testers.
  3. To build locally instead, install Android Studio/SDK and run `npm run apk:debug`.
