// Refuses a hosting build without a complete Firebase web configuration, so a deploy never ships an
// admin that cannot sign in. Usage: node scripts/check-hosting-env.mjs [mode], default "hosting".
import { loadEnv } from 'vite'

const mode = process.argv[2] ?? 'hosting'
const env = loadEnv(mode, process.cwd(), 'VITE_')
const required = ['VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_APP_ID', 'VITE_FIREBASE_STORAGE_BUCKET']
const missing = required.filter((name) => !env[name]?.trim())

if (env.VITE_BACKEND !== 'firebase') missing.unshift('VITE_BACKEND=firebase')
if (missing.length) {
  console.error(`Firebase-Konfiguration für "${mode}" unvollständig: ${missing.join(', ')}.`)
  console.error(`Werte aus der Firebase-Konsole (Projekteinstellungen -> Meine Apps -> Web-App) in .env.${mode} oder .env.${mode}.local eintragen.`)
  process.exit(1)
}
console.log(`Firebase-Konfiguration für "${mode}": Projekt ${env.VITE_FIREBASE_PROJECT_ID}.`)
