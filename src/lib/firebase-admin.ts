import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { OAuth2Client } from "google-auth-library";

function crearApp(): App {
  const existente = getApps()[0];
  if (existente) return existente;

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const storageBucket = process.env.FIREBASE_STORAGE_BUCKET;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (process.env.FIRESTORE_EMULATOR_HOST || !clientEmail || !privateKey) {
    // Emuladores locales (o credenciales por defecto de Google)
    return initializeApp({ projectId, storageBucket });
  }

  return initializeApp({
    credential: cert({ projectId, clientEmail, privateKey }),
    projectId,
    storageBucket,
  });
}

// El login (firebase-admin/auth) se importa solo en lib/auth.ts, para que las páginas
// públicas no carguen sus dependencias.
export const app = crearApp();

export const db = getFirestore(app);
// En Cloudflare Workers no hay gRPC: Firestore va por su API REST.
// (Las escuchas en tiempo real no funcionan así, pero el sitio no las usa.)
db.settings({ preferRest: true, ...(process.env.FIRESTORE_EMULATOR_HOST ? { authClient: authEmulador() } : {}) });

/** Con REST, el emulador igual pide credenciales: se le pasa un token cualquiera ("owner" = admin en el emulador). */
function authEmulador() {
  const c = new OAuth2Client();
  c.setCredentials({ access_token: "owner", expiry_date: Date.now() + 365 * 24 * 3600 * 1000 });
  return c;
}
export const bucket = () => getStorage(app).bucket();
