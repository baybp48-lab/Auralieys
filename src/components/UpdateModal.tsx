import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  MinusCircle,
  Package,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  APP_PACKAGE_ID,
  APP_VERSION,
  APP_VERSION_CODE,
  CHANGELOG_HISTORY,
  formatApkSize,
  getStructuredChangelog,
  isUpdateAvailable,
  RemoteVersionManifest,
} from '../config/appVersion';
import { isNativeOverlaySupported, openExternalUrlNative } from '../services/dynamicIslandBridge';

interface UpdateModalProps {
  open: boolean;
  remote: RemoteVersionManifest | null;
  checking: boolean;
  lastCheckedAt: string | null;
  onClose: () => void;
  onCheckNow: () => void;
  onToast: (msg: string) => void;
}

function isSafeHttpsUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function UpdateModal({
  open,
  remote,
  checking,
  lastCheckedAt,
  onClose,
  onCheckNow,
  onToast,
}: UpdateModalProps) {
  const [updating, setUpdating] = useState(false);
  const reloadTimerRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
    };
  }, []);

  if (!open) return null;

  const hasUpdate = isUpdateAvailable(remote);
  const isNative = isNativeOverlaySupported();
  const latestLocal = CHANGELOG_HISTORY[0];

  const activeVersion = hasUpdate && remote ? remote.version : APP_VERSION;
  const activeVersionCode =
    hasUpdate && remote && Number.isFinite(Number(remote.versionCode))
      ? Math.round(Number(remote.versionCode))
      : APP_VERSION_CODE;
  const activeTitle = hasUpdate && remote?.title ? remote.title : latestLocal.title;
  const activeSummary = hasUpdate && remote?.summary ? remote.summary : latestLocal.summary;
  const activeReleaseDate =
    hasUpdate && remote?.releaseDate ? remote.releaseDate : latestLocal.releaseDate;

  const apkSizeText =
    remote?.apkSizeLabel || formatApkSize(remote?.apkSizeBytes) || latestLocal.apkSizeLabel || '';

  const structured = hasUpdate && remote
    ? getStructuredChangelog(remote, latestLocal)
    : latestLocal.changelog;

  const safeDownloadUrl = isSafeHttpsUrl(remote?.apkUrl)
    ? remote!.apkUrl!
    : isSafeHttpsUrl(remote?.releaseUrl)
    ? remote!.releaseUrl!
    : '';

  const handleApplyUpdate = async () => {
    setUpdating(true);
    try {
      if (isNative && safeDownloadUrl) {
        const ok = await openExternalUrlNative(safeDownloadUrl);
        if (ok) {
          onToast('Membuka pengunduh pembaruan APK Zynova...');
        } else {
          window.location.href = safeDownloadUrl;
        }
        return;
      }

      if (safeDownloadUrl) {
        window.location.href = safeDownloadUrl;
        return;
      }

      // Web / PWA safe refresh update
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
      onToast('Memuat ulang Zynova ke versi terbaru...');
      if (reloadTimerRef.current !== null) window.clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = window.setTimeout(() => {
        reloadTimerRef.current = null;
        window.location.reload();
      }, 550);
    } catch {
      onToast('Gagal menjalankan pembaruan otomatis — coba ulang beberapa saat lagi.');
    } finally {
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = window.setTimeout(() => {
        resetTimerRef.current = null;
        setUpdating(false);
      }, 700);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/72 backdrop-blur-lg flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pembaruan & Catatan Rilis Zynova"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full sm:max-w-lg max-h-[89vh] flex flex-col bg-[#0b1016]/90 backdrop-blur-2xl border border-white/[0.12] sm:rounded-[30px] rounded-t-[30px] shadow-[0_28px_90px_rgba(0,0,0,0.75)] overflow-hidden"
      >
        {/* Subtle top ambient emerald glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-[340px] h-[140px] rounded-full bg-[#1ed760]/18 blur-3xl"
        />

        {/* Header */}
        <div className="relative flex items-start justify-between gap-3 px-5 pt-5 pb-3.5 border-b border-white/[0.08]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.06em] border ${
                  hasUpdate
                    ? 'bg-[#1ed760]/18 text-[#1ed760] border-[#1ed760]/40'
                    : 'bg-sky-400/15 text-sky-300 border-sky-400/35'
                }`}
              >
                {hasUpdate ? 'Update Tersedia' : 'Versi Terpasang'}
              </span>
              <span className="text-[11px] font-bold text-zinc-300 tabular-nums">
                v{APP_VERSION}
                {hasUpdate && remote ? ` → v${remote.version}` : ''}
              </span>
              {apkSizeText && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.07] border border-white/[0.1] text-[10px] font-semibold text-zinc-200 tabular-nums">
                  <Package className="w-2.5 h-2.5 text-[#1ed760]" />
                  <span>{apkSizeText}</span>
                </span>
              )}
            </div>
            <h2 className="text-[18px] font-extrabold tracking-tight text-white mt-2 leading-snug">
              {activeTitle}
            </h2>
            <p className="text-[12px] text-zinc-300/85 mt-1 leading-relaxed">
              {activeSummary}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="tap-press w-8 h-8 rounded-full bg-white/[0.08] border border-white/[0.1] text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="relative flex-1 overflow-y-auto no-scrollbar px-5 py-4 space-y-3.5">
          {/* Status Card */}
          <div className="rounded-2xl p-3.5 bg-white/[0.045] border border-white/[0.09] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  hasUpdate
                    ? 'bg-[#1ed760]/18 text-[#1ed760] border-[#1ed760]/35'
                    : 'bg-emerald-500/12 text-emerald-400 border-emerald-400/25'
                }`}
              >
                {hasUpdate ? (
                  <Download className="w-4.5 h-4.5" />
                ) : (
                  <CheckCircle2 className="w-4.5 h-4.5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-bold text-white truncate">
                  {hasUpdate
                    ? `Versi ${activeVersion} (build #${activeVersionCode}) siap diunduh`
                    : 'Zynova sudah versi terbaru'}
                </div>
                <div className="text-[11px] text-zinc-400 tabular-nums truncate">
                  Rilis {activeReleaseDate}
                  {lastCheckedAt ? ` · Dicek ${lastCheckedAt}` : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={checking}
              onClick={onCheckNow}
              className="tap-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.09] border border-white/[0.12] text-[11px] font-bold text-white shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin text-[#1ed760]' : ''}`} />
              <span>Cek</span>
            </button>
          </div>

          {/* 3-Section Structured Changelog */}
          <div className="space-y-2.5">
            {/* 1. Diperbarui / Diperbaiki */}
            <div className="rounded-2xl p-3.5 bg-sky-500/[0.07] border border-sky-400/25 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.06em] text-sky-300">
                <Wrench className="w-3.5 h-3.5" />
                <span>Diperbarui / Diperbaiki</span>
              </div>
              {structured.fixed.length > 0 ? (
                <ul className="space-y-1.5 text-[12px] text-zinc-100/95 leading-snug list-disc pl-4">
                  {structured.fixed.map((item, idx) => (
                    <li key={`fix-${idx}`}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11.5px] text-zinc-400">
                  Tidak ada perbaikan khusus pada versi ini.
                </p>
              )}
            </div>

            {/* 2. Ditambahkan */}
            <div className="rounded-2xl p-3.5 bg-[#1ed760]/[0.07] border border-[#1ed760]/25 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.06em] text-[#1ed760]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Ditambahkan</span>
              </div>
              {structured.added.length > 0 ? (
                <ul className="space-y-1.5 text-[12px] text-zinc-100/95 leading-snug list-disc pl-4">
                  {structured.added.map((item, idx) => (
                    <li key={`add-${idx}`}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11.5px] text-zinc-400">
                  Tidak ada fitur baru pada versi ini.
                </p>
              )}
            </div>

            {/* 3. Dihapus */}
            <div className="rounded-2xl p-3.5 bg-rose-500/[0.06] border border-rose-400/20 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.06em] text-rose-300">
                <MinusCircle className="w-3.5 h-3.5" />
                <span>Dihapus</span>
              </div>
              {structured.removed.length > 0 ? (
                <ul className="space-y-1.5 text-[12px] text-zinc-100/95 leading-snug list-disc pl-4">
                  {structured.removed.map((item, idx) => (
                    <li key={`rem-${idx}`}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11.5px] text-zinc-300/80">
                  Tidak ada fitur yang dihapus
                </p>
              )}
            </div>
          </div>

          {/* Previous versions summary */}
          {!hasUpdate && CHANGELOG_HISTORY.length > 1 && (
            <div className="space-y-2 pt-1">
              <h3 className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-zinc-400 px-0.5">
                Riwayat Versi Sebelumnya
              </h3>
              {CHANGELOG_HISTORY.slice(1).map((rel) => (
                <div
                  key={rel.version}
                  className="rounded-2xl p-3 bg-white/[0.03] border border-white/[0.07] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-bold text-white truncate">
                      v{rel.version} · {rel.title}
                    </span>
                    <span className="text-[10px] text-zinc-400 tabular-nums shrink-0">
                      {rel.releaseDate}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-snug">
                    {rel.summary}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="relative px-5 py-4 border-t border-white/[0.08] bg-black/25 space-y-2.5">
          <div className="flex items-center justify-center gap-1.5 text-[10px] text-zinc-400 text-center leading-snug">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1ed760] shrink-0" />
            <span>
              {isNative
                ? 'Menimpa APK lama langsung tanpa uninstall & tanpa menghapus playlist.'
                : `Paket: ${APP_PACKAGE_ID} · Build #${APP_VERSION_CODE}`}
            </span>
          </div>
          {isNative && (
            <div className="text-[9.5px] text-zinc-500 text-center tabular-nums">
              Kode paket: {APP_PACKAGE_ID} · Build #{APP_VERSION_CODE}
            </div>
          )}
          <div className="flex items-center gap-2.5">
            {hasUpdate ? (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="tap-press flex-1 py-2.5 rounded-full bg-white/[0.09] border border-white/[0.1] text-white text-xs font-bold cursor-pointer"
                >
                  Nanti
                </button>
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void handleApplyUpdate()}
                  className="tap-press flex-[1.6] inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold cursor-pointer shadow-[0_8px_28px_rgba(30,215,96,0.35)] disabled:opacity-70"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{updating ? 'Memproses...' : 'Update Sekarang'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="tap-press w-full py-2.5 rounded-full bg-white text-[#070b0f] text-xs font-extrabold cursor-pointer"
              >
                Tutup
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
