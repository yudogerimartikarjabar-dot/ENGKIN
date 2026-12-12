import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { extractGoogleDriveFolderId } from '../utils/ekinerjaLogic';

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive'];

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
DRIVE_SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({
  prompt: 'consent',
});

// Strictly in-memory token caching (cleared on sign-out via onAuthStateChanged)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedGoogleUser: User | null = null;

export interface GoogleDriveAuthState {
  connected: boolean;
  email: string | null;
  displayName: string | null;
}

export function getGoogleDriveAuthState(): GoogleDriveAuthState {
  if (!cachedAccessToken || !cachedGoogleUser) {
    return { connected: false, email: null, displayName: null };
  }
  return {
    connected: true,
    email: cachedGoogleUser.email,
    displayName: cachedGoogleUser.displayName,
  };
}

export function initGoogleDriveAuthListener(
  onAuthChange: (state: GoogleDriveAuthState) => void,
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      cachedGoogleUser = user;
      onAuthChange({
        connected: true,
        email: user.email,
        displayName: user.displayName,
      });
    } else if (!user) {
      cachedAccessToken = null;
      cachedGoogleUser = null;
      onAuthChange({ connected: false, email: null, displayName: null });
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      cachedGoogleUser = null;
      onAuthChange({ connected: false, email: null, displayName: null });
    }
  });
}

export async function signInGoogleDrive(): Promise<{
  user: User;
  accessToken: string;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Gagal mendapatkan token akses Google Drive dari akun Google.');
    }
    cachedAccessToken = credential.accessToken;
    cachedGoogleUser = result.user;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedGoogleDriveToken(): void {
  cachedAccessToken = null;
  cachedGoogleUser = null;
}

export async function signOutGoogleDrive(): Promise<void> {
  clearCachedGoogleDriveToken();
  await auth.signOut();
}

export interface DriveUploadResult {
  fileId: string;
  name: string;
  webViewLink: string;
  folderId: string;
}

export async function uploadPdfBlobToGoogleDrive(params: {
  accessToken: string;
  blob: Blob;
  fileName: string;
  folderUrl: string;
}): Promise<DriveUploadResult> {
  const { accessToken, blob, fileName, folderUrl } = params;
  const folderId = extractGoogleDriveFolderId(folderUrl);
  if (!folderId) {
    throw new Error('ID folder Google Drive tidak ditemukan pada tautan tujuan.');
  }

  const safeName = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  const metadata: {
    name: string;
    mimeType: string;
    parents?: string[];
  } = {
    name: safeName,
    mimeType: 'application/pdf',
  };

  if (folderId !== 'root') {
    metadata.parents = [folderId];
  }

  const boundary = `ekinerja_drive_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const metadataPart = JSON.stringify(metadata);
  const multipartBody = new Blob(
    [
      `--${boundary}\r\n`,
      'Content-Type: application/json; charset=UTF-8\r\n\r\n',
      metadataPart,
      `\r\n--${boundary}\r\n`,
      'Content-Type: application/pdf\r\n\r\n',
      blob,
      `\r\n--${boundary}--`,
    ],
    { type: `multipart/related; boundary=${boundary}` },
  );

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    },
  );

  if (response.status === 401) {
    clearCachedGoogleDriveToken();
    throw new Error('Sesi otorisasi Google Drive telah berakhir. Silakan klik "Sign in with Google" kembali.');
  }

  const data = (await response.json().catch(() => ({}))) as {
    id?: string;
    name?: string;
    webViewLink?: string;
    error?: { message?: string };
  };

  if (!response.ok || !data.id) {
    throw new Error(
      data?.error?.message ||
        'Gagal mengunggah laporan PDF ke folder Google Drive tujuan. Pastikan akun Google Anda memiliki izin editor pada folder tersebut.',
    );
  }

  return {
    fileId: data.id,
    name: data.name || safeName,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
    folderId,
  };
}
