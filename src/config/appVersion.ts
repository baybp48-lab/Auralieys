export type ChangelogTag = 'Perbaikan' | 'Fitur Baru' | 'Peningkatan' | 'Dihapus';

export interface ChangelogItem {
  tag: ChangelogTag;
  text: string;
}

export interface StructuredChangelog {
  fixed: string[];
  added: string[];
  removed: string[];
}

export interface ReleaseEntry {
  version: string;
  versionCode: number;
  releaseDate: string;
  title: string;
  summary: string;
  apkSizeLabel?: string;
  changelog: StructuredChangelog;
  items: ChangelogItem[];
}

// Automatically matches CI build versionCode when built in GitHub Actions
const envVersionCode =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_APP_VERSION_CODE
    ? Number(import.meta.env.VITE_APP_VERSION_CODE)
    : NaN;

export const APP_VERSION =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_APP_VERSION
    ? String(import.meta.env.VITE_APP_VERSION)
    : '2.5.0';

export const APP_VERSION_CODE =
  Number.isFinite(envVersionCode) && envVersionCode > 0 ? Math.round(envVersionCode) : 250;

export const APP_BUILD_DATE = '2027-01-02';
export const APP_PACKAGE_ID = 'com.zynova.studio';
export const GITHUB_RELEASES_REPO = 'baybp48-lab/Auralieys';

export const CHANGELOG_HISTORY: ReleaseEntry[] = [
  {
    version: '2.5.0',
    versionCode: 250,
    releaseDate: '2027-01-02',
    title: 'Ruang & Obrolan Umum Estetik, Foto Profil & In-App Update',
    summary:
      'Dengar Bersama dan Obrolan Umum kini menyatu dengan tampilan kaca gelap yang lebih rapi, perbaikan bug pembuatan ruang baru, edit foto profil dari galeri, serta sistem update APK langsung dari dalam aplikasi.',
    changelog: {
      fixed: [
        'Memperbaiki bug saat membuat ruang Dengar Bersama baru agar tidak tercampur dengan data ruang sebelumnya.',
        'Menjaga konsistensi applicationId (com.zynova.studio), kenaikan versionCode otomatis, dan signing keystore agar APK baru bisa menimpa versi lama tanpa uninstall.',
        'Menyediakan endpoint pembaruan /api/app-version dan fallback rilis GitHub agar cek update lebih stabil.',
      ],
      added: [
        'Tab terpadu "Ruang" dan "Obrolan Umum" di bagian atas Dengar Bersama dengan desain kaca gelap yang lebih estetik.',
        'Fitur Edit Foto Profil menggunakan foto sendiri dari galeri (terkompresi otomatis & ringan).',
        'Undangan ruang lewat Link, Kode Ruang, dan Kode QR lengkap dengan Scan QR dari gambar serta pengaturan host (nama ruang, tampil di ruang aktif, kontrol musik, dan permintaan lagu).',
        'Obrolan Umum real-time dengan info jumlah online, stiker, gambar, video, bagikan ruang, aturan obrolan, hapus otomatis, dan sistem bisukan akun.',
        'Changelog terstruktur 3 bagian (Diperbarui / Diperbaiki, Ditambahkan, Dihapus) di modal In-App Update.',
      ],
      removed: [],
    },
    items: [
      {
        tag: 'Perbaikan',
        text: 'Perbaikan race condition saat membuat ruang baru dan sinkronisasi versionCode otomatis di APK.',
      },
      {
        tag: 'Fitur Baru',
        text: 'Tab terpadu Ruang & Obrolan Umum dengan desain kaca gelap estetik, stiker, media, dan moderasi otomatis.',
      },
      {
        tag: 'Fitur Baru',
        text: 'Edit foto profil dari galeri, kode QR undangan/scan ruang, dan pengaturan host lengkap.',
      },
    ],
  },
  {
    version: '2.4.0',
    versionCode: 240,
    releaseDate: '2027-01-01',
    title: 'Audio Halus, Island iPhone, Update APK & Dengar Bersama Live',
    summary:
      'Pembaruan besar untuk kenyamanan audio di Android APK, tampilan Dynamic Island yang bisa diedit bebas, sistem pembaruan dalam aplikasi, serta ruang Dengar Bersama real-time.',
    changelog: {
      fixed: [
        'Hilangkan suara patah-patah di awal lagu dengan buffer anti-klik dan pencegahan pergantian sumber mendadak.',
      ],
      added: [
        'Notifikasi pembaruan dan catatan rilis langsung di dalam aplikasi Zynova.',
        'Dengar Bersama real-time dengan sinkronisasi lagu dan obrolan langsung.',
      ],
      removed: [],
    },
    items: [
      {
        tag: 'Perbaikan',
        text: 'Hilangkan suara patah-patah di awal lagu dengan buffer anti-klik.',
      },
      {
        tag: 'Fitur Baru',
        text: 'Dengar Bersama real-time dan pengecek pembaruan APK.',
      },
    ],
  },
];

export interface RemoteVersionManifest {
  version: string;
  versionCode: number;
  releaseDate: string;
  title: string;
  summary: string;
  apkSizeBytes?: number;
  apkSizeLabel?: string;
  changelog?: Partial<StructuredChangelog>;
  highlights: ChangelogItem[];
  apkUrl?: string;
  releaseUrl?: string;
  forceUpdate?: boolean;
}

export function formatApkSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function getStructuredChangelog(
  remote?: RemoteVersionManifest | null,
  fallback?: ReleaseEntry
): StructuredChangelog {
  if (remote?.changelog) {
    return {
      fixed: Array.isArray(remote.changelog.fixed) ? remote.changelog.fixed.filter(Boolean) : [],
      added: Array.isArray(remote.changelog.added) ? remote.changelog.added.filter(Boolean) : [],
      removed: Array.isArray(remote.changelog.removed) ? remote.changelog.removed.filter(Boolean) : [],
    };
  }
  if (remote?.highlights && remote.highlights.length > 0) {
    const fixed: string[] = [];
    const added: string[] = [];
    const removed: string[] = [];
    for (const item of remote.highlights) {
      if (!item?.text) continue;
      if (item.tag === 'Fitur Baru') added.push(item.text);
      else if (item.tag === 'Dihapus') removed.push(item.text);
      else fixed.push(item.text);
    }
    return { fixed, added, removed };
  }
  return fallback?.changelog || { fixed: [], added: [], removed: [] };
}

export function isUpdateAvailable(remote: RemoteVersionManifest | null): boolean {
  if (!remote) return false;
  const rCode = Number(remote.versionCode);
  if (Number.isFinite(rCode) && rCode > APP_VERSION_CODE) return true;
  // Also allow semantic version comparison if versionCode wasn't bumped yet on manual release JSON
  const parseSemver = (v: string) =>
    (v || '')
      .replace(/^v/i, '')
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const rv = parseSemver(remote.version || '');
  const av = parseSemver(APP_VERSION || '');
  for (let i = 0; i < 3; i++) {
    if ((rv[i] || 0) > (av[i] || 0)) return true;
    if ((rv[i] || 0) < (av[i] || 0)) return false;
  }
  return false;
}
