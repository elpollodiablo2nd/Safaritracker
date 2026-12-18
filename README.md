# SafariTracker — Tanzania 🦁

Safari-app specialiseret i **vilde dyr i Tanzania**. Log billeder + GPS-lokation af dine iagttagelser, se hvilke nationalparker der er bedst til hvilke dyr, slå dyr op i et lokalt field guide med fakta og swahili-navne, og kryds dem af når du har set dem (Big Five tracker).

**Alt data gemmes lokalt på din device** — appen virker 100 % offline.

## Funktioner

- **Explore** — Safari Atlas over Tanzanias nationalparker (Serengeti, Ngorongoro, Tarangire, Lake Manyara, Ruaha, Nyerere m.fl.) med areal, højdepunkt og hvilke dyr parken er bedst til.
- **Map** — stiliseret kort over Tanzania, vælg park, se loger/camps med favorit-markering.
- **Wildlife** — Field Guide med 50 arter (pattedyr, fugle, krybdyr): søgning, latin + swahili-navn, bevaringsstatus, fakta og bedste parker. "Kryds af som set".
- **Journal** — Daily Log med dine iagttagelser (foto, tid, park, GPS-koordinater, noter), statistik (arter set, Big Five x/5) og eksport til JSON.
- **Ny iagttagelse** — vælg dyr, tag billede med kamera eller vælg fra galleri, automatisk GPS-position (nærmeste park foreslås), noter. Gemmes i localStorage + IndexedDB.

## Struktur

- `www/` — web-appen (single source of truth): `index.html`, `styles.css`, `data.js` (parker/dyr), `app.js`
- `capacitor.config.json` — Capacitor-konfiguration (appId `com.safaritracker.tanzania`)
- `android/` — genereret Capacitor Android-projekt
- `app-debug.apk` — debug APK klar til installation

## Byg APK lokalt

```bash
npm install
npx cap add android        # første gang
npx cap sync android
cd android && ./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

Kræver JDK 21 og Android SDK (platform android-35, build-tools 35.0.0).
