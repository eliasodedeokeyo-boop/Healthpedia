# Installation guide

## A. Use it right now (any platform)
`npm install && npm run build && npm run preview` → open the URL. It is a PWA: "Install app" in Chrome/Edge gives an offline desktop/Android app with no store.

## B. Windows installer
Automatic: push to GitHub → Actions ▸ **build** ▸ artifact **Healthpedia-Windows-Installer** (`.exe`, NSIS).
Local (on Windows): 
```
npm ci && npm run build
cd desktop && npm install && npx electron-builder --win nsis --x64     # → desktop/dist/*.exe
```

## C. Android APK
Automatic: artifact **Healthpedia-Android-debug-apk**. Local (needs JDK 17 + Android SDK):
```
npm ci && npm run build
npm install --no-save @capacitor/cli@^6 @capacitor/android@^6
npx cap add android && npx cap sync android
cd android && ./gradlew assembleDebug        # → app/build/outputs/apk/debug/app-debug.apk
```
For Play Store distribution create a signing key and run `./gradlew bundleRelease`.
Exports on Android are saved to Documents/Healthpedia and opened in the share sheet.

## D. Connect *your* Google Sheet + Drive (Mode A, optional)
1. Create a Google Sheet. **Extensions ▸ Apps Script**, replace the code with `gas/Code.gs`, save.
2. Select function **setup** ▸ Run ▸ approve permissions. Open **Execution log** and copy the *SECRET TOKEN*.
3. **Deploy ▸ New deployment ▸ Web app** — Execute as **Me**, Who has access **Anyone** ▸ Deploy. Copy the Web-app URL.
4. In the app: **Administrator ▸ Google connection** → paste URL + token ▸ Save ▸ **Test** ▸ **Initialize Sheet & Drive** ▸ **Transfer everything & verify**.
5. Leave "Automatic sync" on. Other devices: same URL + token, then *Sync now* (they download everything).

If you change `Code.gs`, create a *new version* of the deployment. To rotate the token: delete the `TOKEN` script property and run `setup()` again.

## E. Give the app to someone else (Mode B)
Administrator ▸ Backup & packages ▸ **Create package** (include media). They install the app, finish the wizard, then Settings ▸ **Import package**. They never touch your Sheet; your token is never inside the package.
