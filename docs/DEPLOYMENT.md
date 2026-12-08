# Bereitstellung auf Firebase (Testumgebung `zoobros-dev`)

Admin und Besucherkarte sind statische Websites; Daten, Medien und Veröffentlichung liegen in Firebase
(Firestore, Storage, Cloud Functions). Firebase Hosting dient vorerst als Testhosting. Ein anderer
Hoster (z. B. IONOS) oder eine eigene Domain lässt sich später anschließen, ohne Code zu ändern.

| Teil | Repository | Hosting-Ziel | Adresse |
|---|---|---|---|
| Admin | ZooBrooAdmin | `admin` → Site `zoobros-dev-admin` | https://zoobros-dev-admin.web.app |
| Besucherkarte | ZoobrooClient | `map` → Site `zoobros-dev` | https://zoobros-dev.web.app/{slug} |

## Einmalig

1. **Anmelden:** `npx firebase login` (im Ordner ZooBrooAdmin).
2. **Web-App registrieren:** Firebase-Konsole → Projekteinstellungen → Meine Apps → Web-App hinzufügen.
   `apiKey` und `appId` in `.env.hosting` (oder `.env.hosting.local`) eintragen. Die Werte sind nicht geheim.
   **API-Schlüssel einschränken** (Google Cloud → APIs & Dienste → Anmeldedaten → „Browser key (auto created by
   Firebase)“): Websites `https://zoobros-dev-admin.web.app/*`, `https://zoobros-dev-admin.firebaseapp.com/*`,
   `https://zoobros-dev.firebaseapp.com/*` (später die eigene Domain); APIs: Identity Toolkit, Token Service,
   Cloud Firestore, Cloud Storage for Firebase, Firebase Installations. Der Schlüssel ist öffentlich (er steht im
   ausgelieferten JavaScript); GitHubs Secret Scanning meldet ihn trotzdem – Warnung als „False positive“ schließen.
3. **Anmeldung aktivieren:** Authentication → Anmeldemethode → E-Mail/Passwort.
4. **Admin-Site anlegen:** `npx firebase hosting:sites:create zoobros-dev-admin`.
   Prüfen: Authentication → Einstellungen → Autorisierte Domains enthält `zoobros-dev-admin.web.app` (sonst hinzufügen).
5. **Backend bereitstellen:** `npx firebase deploy --only firestore,storage,functions`
   (Regeln, Indizes und die Funktionen `createZoo`, `createInvite`, `describeInvite`, `acceptInvite`, `publishMap`).
6. **CORS des Buckets** (Admin liest Medien, Karte lädt `manifest.json` und `map.json` per `fetch`):
   ```
   gcloud storage buckets update gs://zoobros-dev.firebasestorage.app --cors-file=cors.json
   ```
   (z. B. in Cloud Shell; alternativ `gsutil cors set cors.json gs://zoobros-dev.firebasestorage.app`).
   `cors.json` erlaubt nur `GET`/`HEAD`; wer was lesen darf, entscheiden weiterhin die Storage-Regeln.
7. **Plattformadministrator:** zuerst das Konto anlegen (Authentication → Users → Add user; eine freie
   Registrierung gibt es nicht). Die Custom Claim `platformAdmin` setzt nur das Admin SDK, z. B. in Cloud Shell
   (firebase-admin ab Version 12 nur noch modular, `admin.auth()` gibt es nicht mehr):
   ```
   mkdir -p ~/zoobroo-admin && cd ~/zoobroo-admin && npm init -y >/dev/null && npm install firebase-admin
   node -e "const {initializeApp}=require('firebase-admin/app');const {getAuth}=require('firebase-admin/auth');initializeApp({projectId:'zoobros-dev'});const auth=getAuth();auth.getUserByEmail('<E-Mail>').then(u=>auth.setCustomUserClaims(u.uid,{platformAdmin:true})).then(()=>console.log('platformAdmin gesetzt'))"
   ```
   Danach einmal ab- und wieder anmelden.

## Jede Version

- **Admin:** `npm run deploy:admin` (baut mit `npm run build:hosting`; bricht ab, wenn `apiKey`/`appId` fehlen).
  Große Entwicklungsdateien (`zoo-maps/`, `map-icons/`, `startup-template.json` …) werden nicht hochgeladen.
- **Besucherkarte:** im Ordner ZoobrooClient `npm run deploy:map` (baut mit `npm run build:hosting`:
  Basis `/`, ohne gebündelte Entwicklungskarte).
- **Funktionen/Regeln** nur bei Änderungen: `npx firebase deploy --only functions` bzw. `--only firestore,storage`.

## Nach dem ersten Deploy prüfen

- `curl -I https://zoobros-dev.web.app/assets/<Datei>.js` → `Cache-Control: public,max-age=31536000,immutable`;
  `curl -I https://zoobros-dev.web.app/testzoo` → `Cache-Control: no-cache`, Inhalt = `index.html`.
  (Der Hosting-Emulator wendet `headers` nicht an; nur rewrites sind lokal geprüft.)
- Admin: anmelden, Karte hochladen, veröffentlichen → `https://zoobros-dev.web.app/<slug>` zeigt die Karte.
- PWA in einem normalen Browser (Chrome/Safari): Service Worker aktiv, zweiter Aufruf offline startet.
  Der eingebaute Browser von Claude Desktop registriert keine Service Worker.

## Lokal wie in Produktion (Emulatoren)

ZooBrooAdmin: `npm run build:emulators`, dann `npm run emulators` (Admin-Hosting auf http://127.0.0.1:5002) und
`npm run emulators:seed`. ZoobrooClient: `npm run build:emulators`, dann
`npx firebase emulators:start --only hosting --project demo-zoobros` (Karte auf http://127.0.0.1:5003/{slug}).

## Eigene Domain / anderer Hoster

- Domain bei IONOS, Hosting bei Firebase: in Firebase Hosting „Benutzerdefinierte Domain hinzufügen“ und die
  angezeigten DNS-Einträge bei IONOS setzen; Zertifikat stellt Firebase aus. Domain in den autorisierten
  Domains von Authentication ergänzen.
- Neue Adresse der Besucherkarte: `VITE_PUBLIC_MAP_URL` in `.env.hosting` anpassen und die Admin neu
  ausliefern. Die Admin zeigt im Fenster „Veröffentlichen“ den öffentlichen Link `{VITE_PUBLIC_MAP_URL}/{slug}`.
- Hosting bei IONOS: `dist/` hochladen; nötig sind dieselben Regeln wie in `firebase.json`
  (alle Pfade → `index.html`, `assets/` ein Jahr cachen, `index.html`/`sw.js` nicht cachen), bei Apache per `.htaccess`.
  Die Kartendaten kommen weiterhin aus Firebase Storage.
