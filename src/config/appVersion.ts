export type ChangelogTag = 'Perbaikan' | 'Fitur Baru' | 'Peningkatan';

export interface ChangelogItem {
  tag: ChangelogTag;
  text: string;
}

export interface ReleaseEntry {
  version: string;
  versionCode: number;
  releaseDate: string;
  title: string;
  summary: string;
  items: ChangelogItem[];
}

export const APP_VERSION = '2.4.0';
export const APP_VERSION_CODE = 240;
export const APP_BUILD_DATE = '2027-01-01';

export const CHANGELOG_HISTORY: ReleaseEntry[] = [
  {
    version: '2.4.0',
    versionCode: 240,
    releaseDate: '2027-01-01',
    title: 'Audio Halus, Island iPhone, Update APK & Dengar Bersama Live',
    summary:
      'Pembaruan besar untuk kenyamanan audio di Android APK, tampilan Dynamic Island yang bisa diedit bebas, sistem pembaruan dalam aplikasi, serta ruang Dengar Bersama real-time lengkap dengan obrolan langsung.',
    items: [
      {
        tag: 'Perbaikan',
        text: 'Hilangkan suara patah-patah di awal lagu dengan buffer anti-klik dan pencegahan pergantian sumber mendadak.',
      },
      {
        tag: 'Peningkatan',
        text: 'Pilihan kualitas audio (96k / 160k / 320k / Hi-Fi) dan tombol Bypass Manual kini benar-benar terasa berbeda pada jalur suara.',
      },
      {
        tag: 'Peningkatan',
        text: 'Desain ulang Dynamic Island bergaya iPhone dengan sampul lagu, bar visualizer animasi, progress bar, dan pengaturan tampilan lengkap.',
      },
      {
        tag: 'Fitur Baru',
        text: 'Notifikasi pembaruan & catatan rilis langsung di dalam aplikasi Zynova, lengkap dengan tombol unduh pembaruan APK.',
      },
      {
        tag: 'Fitur Baru',
        text: 'Dengar Bersama kini terhubung secara real-time: sinkronisasi lagu & posisi putar, daftar pendengar aktif, serta chat/komentar langsung di dalam ruang.',
      },
    ],
  },
  {
    version: '2.3.0',
    versionCode: 230,
    releaseDate: '2026-12-20',
    title: 'Media Session Android & Overlay Sistem',
    summary:
      'Integrasi penuh kontrol media notifikasi Android, layar kunci, serta perbaikan izin Dynamic Island di luar aplikasi.',
    items: [
      {
        tag: 'Fitur Baru',
        text: 'Kartu pemutar MediaStyle Android & MediaSession API muncul di notifikasi, layar kunci, dan perangkat Bluetooth.',
      },
      {
        tag: 'Perbaikan',
        text: 'Stream audio penuh kini selalu mengarah ke backend utama dengan diagnosa cadangan bila terjadi kendala jaringan.',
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
  highlights: ChangelogItem[];
  apkUrl?: string;
  releaseUrl?: string;
  forceUpdate?: boolean;
}

export function isUpdateAvailable(remote: RemoteVersionManifest | null): boolean {
  if (!remote) return false;
  return Number(remote.versionCode) > APP_VERSION_CODE;
}
