import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Timestamp,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function initFirestoreDb() {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = initFirestoreDb();
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionCheckInFlight = false;
async function testConnection(): Promise<void> {
  if (connectionCheckInFlight) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  connectionCheckInFlight = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    } else if (code === 'unavailable' || msg.includes('unavailable')) {
      // Transient backend reachability issue; Firestore stays in offline cache mode and retries on reconnect.
      if (typeof window !== 'undefined') {
        window.addEventListener(
          'online',
          () => {
            void testConnection();
          },
          { once: true }
        );
      }
    }
  } finally {
    connectionCheckInFlight = false;
  }
}

if (typeof window !== 'undefined') {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    window.addEventListener(
      'online',
      () => {
        void testConnection();
      },
      { once: true }
    );
  } else {
    window.setTimeout(() => {
      void testConnection();
    }, 1200);
  }
}

export interface CloudStudioPrefs {
  themeMode: 'Gelap' | 'Terang';
  accentColor: string;
  soundStyle: string;
  volumeBoost: number;
  playerLayout: string;
  likedTrackCount: number;
  playlistCount: number;
  streakDays: number;
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
}

function clampStr(raw: string, maxLen: number, fallback = ''): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function safeHexColor(raw: string): string {
  return /^#[0-9a-fA-F]{3,8}$/.test(raw) ? raw : '#1ed760';
}

function clampNum(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function buildHandleFromUser(user: User): string {
  const base =
    user.email?.split('@')[0] ||
    user.displayName?.toLowerCase().replace(/\s+/g, '') ||
    'zynova';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 28) || 'zynova';
  return `@${cleaned}`;
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

/**
 * Ensures /users/{uid} and isolated PII /users/{uid}/private/account exist and stay current.
 * Writes parent first so hasValidParentUser() passes in firestore.rules.
 */
export async function upsertGoogleUserDocs(user: User): Promise<{
  displayName: string;
  handle: string;
  photoUrl?: string;
} | null> {
  const uid = sanitizeId(user.uid);
  if (!uid || !user.emailVerified) return null;

  const userPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/account`;
  const userRef = doc(db, 'users', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'account');

  const defaultName = clampStr(user.displayName || 'Zynova User', 60, 'Zynova User');
  const defaultHandle = clampStr(buildHandleFromUser(user), 32, '@zynova');
  const photoUrl =
    user.photoURL && user.photoURL.length <= 500 ? user.photoURL : undefined;

  let resolvedProfile = { displayName: defaultName, handle: defaultHandle, photoUrl };

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        displayName: defaultName,
        handle: defaultHandle,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoUrl) payload.photoUrl = photoUrl;
      await setDoc(userRef, payload);
    } else {
      const data = snap.data() as {
        displayName?: string;
        handle?: string;
        photoUrl?: string;
      };
      resolvedProfile = {
        displayName: data.displayName || defaultName,
        handle: data.handle || defaultHandle,
        photoUrl: data.photoUrl || photoUrl,
      };
      const updatePayload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (photoUrl && photoUrl !== data.photoUrl) {
        updatePayload.photoUrl = photoUrl;
      }
      await updateDoc(userRef, updatePayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  try {
    const email = clampStr(user.email || 'user@zynova.app', 160, 'user@zynova.app');
    const providerId = clampStr(
      user.providerData?.[0]?.providerId || 'google.com',
      40,
      'google.com'
    );
    const privSnap = await getDoc(privateRef);
    if (!privSnap.exists()) {
      await setDoc(privateRef, {
        uid,
        email,
        emailVerified: Boolean(user.emailVerified),
        providerId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privateRef, {
        email,
        emailVerified: Boolean(user.emailVerified),
        providerId,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, privatePath);
  }

  return resolvedProfile;
}

export async function updateUserProfileInCloud(
  user: User,
  profile: { displayName: string; handle: string }
): Promise<void> {
  const uid = sanitizeId(user.uid);
  if (!uid || !user.emailVerified) return;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    const cleanName = clampStr(profile.displayName, 60, 'Zynova User');
    const rawHandle = profile.handle.trim().replace(/\s+/g, '');
    const cleanHandle = clampStr(
      rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`,
      32,
      '@zynova'
    );

    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName: cleanName,
        handle: cleanHandle,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName: cleanName,
        handle: cleanHandle,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export async function fetchStudioPrefsFromCloud(
  user: User
): Promise<CloudStudioPrefs | null> {
  const uid = sanitizeId(user.uid);
  if (!uid || !user.emailVerified) return null;
  const prefsPath = `users/${uid}/preferences/studio`;
  const prefsRef = doc(db, 'users', uid, 'preferences', 'studio');

  try {
    const snap = await getDoc(prefsRef);
    if (!snap.exists()) return null;
    const d = snap.data() as Partial<CloudStudioPrefs> & { updatedAt?: Timestamp };
    return {
      themeMode: d.themeMode === 'Terang' ? 'Terang' : 'Gelap',
      accentColor: safeHexColor(String(d.accentColor || '#1ed760')),
      soundStyle: clampStr(String(d.soundStyle || 'asli'), 24, 'asli'),
      volumeBoost: clampNum(Number(d.volumeBoost ?? 100), 50, 250, 100),
      playerLayout: clampStr(String(d.playerLayout || 'klasik'), 24, 'klasik'),
      likedTrackCount: clampNum(Number(d.likedTrackCount ?? 0), 0, 100000, 0),
      playlistCount: clampNum(Number(d.playlistCount ?? 0), 0, 10000, 0),
      streakDays: clampNum(Number(d.streakDays ?? 0), 0, 36500, 0),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, prefsPath);
  }
}

export async function syncStudioPrefsToCloud(
  user: User,
  prefs: CloudStudioPrefs
): Promise<void> {
  const uid = sanitizeId(user.uid);
  if (!uid || !user.emailVerified) return;
  const prefsPath = `users/${uid}/preferences/studio`;
  const prefsRef = doc(db, 'users', uid, 'preferences', 'studio');

  const safeData = {
    themeMode: prefs.themeMode === 'Terang' ? 'Terang' : 'Gelap',
    accentColor: safeHexColor(prefs.accentColor),
    soundStyle: clampStr(prefs.soundStyle, 24, 'asli'),
    volumeBoost: clampNum(prefs.volumeBoost, 50, 250, 100),
    playerLayout: clampStr(prefs.playerLayout, 24, 'klasik'),
    likedTrackCount: clampNum(prefs.likedTrackCount, 0, 100000, 0),
    playlistCount: clampNum(prefs.playlistCount, 0, 10000, 0),
    streakDays: clampNum(prefs.streakDays, 0, 36500, 0),
  };

  try {
    const snap = await getDoc(prefsRef);
    if (!snap.exists()) {
      await setDoc(prefsRef, {
        uid,
        ...safeData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(prefsRef, {
        ...safeData,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, prefsPath);
  }
}
