# Android App Update Release Process

The website and Android app use the same game source. `index.html`, `style.css`, `src/`, `assets/`, and `version.json` are maintained at the repository root.

## Build and publish

1. Make the game change in the root source only.
2. Run `npm run test:all`.
3. Increment `versionCode` and `versionName` in both `android/app/build.gradle` and root `version.json` for every Android release. `versionCode` must always increase.
4. Update `src/main.js` fallback version constants to match the Android Gradle version.
5. Update `version.json` release notes and keep `apkUrl` on the approved GitHub Releases path:
   `https://github.com/AhmadSufiyan/Arcade/releases/download/<tag>/...apk`
6. Run `npm run cap:sync` (or `node scripts/sync-www.mjs` followed by `npx cap sync android`).
7. Build and sign the Android App Bundle/APK, upload it to the same Google Play application, and publish the matching APK release asset if the fallback download is required.
8. Deploy the web publish bundle generated in `www/`.

## Update behavior

- Web and PWA visitors receive normal web/service-worker asset updates. They never receive the Android binary-update modal.
- Native Android checks Google Play In-App Updates first. Optional updates use the flexible flow when supported; mandatory updates use the immediate flow.
- The version manifest is a fallback/update-notice channel. The native bridge only opens HTTPS APK URLs on the approved `github.com/AhmadSufiyan/Arcade/releases/download/` path; otherwise it falls back to the Play Store listing.
- Set `minSupportedVersionCode` to the lowest Android build that is still allowed to run. A device below this value is offered a mandatory update.
- A manifest update notice does not itself publish an APK to Google Play. Upload and rollout must happen separately.

## Important

Do not edit the generated `www/` or `android/app/src/main/assets/public/` copies by hand. Regenerate them from the root source with Capacitor sync so the web and app versions stay aligned.
