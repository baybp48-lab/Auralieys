import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  RefreshCw,
  Sparkles,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  APP_VERSION,
  CHANGELOG_HISTORY,
  ChangelogTag,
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

const TAG_STYLE: Record<ChangelogTag, { cls: string; icon: typeof Sparkles }> = {
  'Fitur Baru': {
    cls: 'bg-[#1ed760]/15 text-[#1ed760] border-[#1ed760]/30',
    icon: Sparkles,
  },
  Perbaikan: {
    cls: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
    icon: Wrench,
  },
  Peningkatan: {
    cls: 'bg-sky-400/15 text-sky-300 border-sky-400/30',
    icon: Zap,
  },
};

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

  if (!open) return null;

  const hasUpdate = isUpdateAvailable(remote);
  const isNative = isNativeOverlaySupported();
  const activeRelease = remote && hasUpdate
    ? {
        version: remote.version,
        releaseDate: remote.releaseDate,
        title: remote.title,
        summary: remote.summary,
        items: remote.highlights || [],
      }
    : CHANGELOG_HISTORY[0];

  const handleApplyUpdate = async () => {
    setUpdating(true);
    try {
      const targetUrl = remote?.apkUrl || remote?.releaseUrl || '';
      if (isNative && targetUrl && /^https?:\/\//i.test(targetUrl)) {
        const ok = await openExternalUrlNative(targetUrl);
        if (ok) {
          onToast('Membuka pengunduh pembaruan APK Zynova...');
        } else {
          window.location.href = targetUrl;
        }
        return;
      }

      if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
        window.location.href = targetUrl;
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
      window.setTimeout(() => window.location.reload(), 550);
    } catch {
      onToast('Gagal menjalankan pembaruan otomatis — coba ulang beberapa saat lagi.');
    } finally {
      window.setTimeout(() => setUpdating(false), 700);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/70 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pembaruan & Catatan Rilis Zynova"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[88vh] flex flex-col bg-[var(--bg-card)] border border-[var(--border-subtle)] sm:rounded-[28px] rounded-t-[28px] shadow-[0_24px_80px_rgba(0,0,0,0.65)] overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-[var(--border-subtle)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.06em] border ${
                  hasUpdate
                    ? 'bg-[#1ed760]/18 text-[#1ed760] border-[#1ed760]/35'
                    : 'bg-sky-400/15 text-sky-300 border-sky-400/30'
                }`}
              >
                {hasUpdate ? 'Pembaruan Tersedia' : 'Versi Terpasang'}
              </span>
              <span className="text-[11px] font-bold text-[var(--text-secondary)] tabular-nums">
                v{APP_VERSION}
                {hasUpdate && remote ? ` → v${remote.version}` : ''}
              </span>
            </div>
            <h2 className="text-[18px] font-extrabold tracking-tight text-[var(--text-primary)] mt-1.5 leading-snug">
              {activeRelease.title}
            </h2>
            <p className="text-[12px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
              {activeRelease.summary}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-4 space-y-4">
          {/* Status card */}
          <div className="rounded-2xl p-3.5 bg-[var(--bg-main)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  hasUpdate
                    ? 'bg-[#1ed760]/20 text-[#1ed760]'
                    : 'bg-emerald-500/12 text-emerald-400'
                }`}
              >
                {hasUpdate ? (
                  <Download className="w-4.5 h-4.5" />
                ) : (
                  <CheckCircle2 className="w-4.5 h-4.5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-bold text-[var(--text-primary)] truncate">
                  {hasUpdate
                    ? `Versi ${remote?.version} siap diunduh`
                    : 'Zynova sudah versi terbaru'}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] tabular-nums truncate">
                  Rilis {activeRelease.releaseDate}
                  {lastCheckedAt ? ` · Dicek ${lastCheckedAt}` : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={checking}
              onClick={onCheckNow}
              className="tap-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-bold text-[var(--text-primary)] shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>Cek</span>
            </button>
          </div>

          {/* Highlight list */}
          <div className="space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              Apa yang Baru &amp; Diperbaiki
            </h3>
            <div className="space-y-2">
              {activeRelease.items.map((item, idx) => {
                const st = TAG_STYLE[item.tag] || TAG_STYLE.Peningkatan;
                const Icon = st.icon;
                return (
                  <div
                    key={`${item.tag}-${idx}`}
                    className="rounded-2xl p-3 bg-[var(--bg-main)] border border-[var(--border-subtle)] flex items-start gap-2.5"
                  >
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 mt-0.5 ${st.cls}`}
                    >
                      <Icon className="w-2.5 h-2.5" />
                      <span>{item.tag}</span>
                    </span>
                    <p className="text-[12.5px] text-[var(--text-primary)] leading-snug">
                      {item.text}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Previous versions summary */}
          {!hasUpdate && CHANGELOG_HISTORY.length > 1 && (
            <div className="space-y-2 pt-1">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                Riwayat Versi Sebelumnya
              </h3>
              {CHANGELOG_HISTORY.slice(1).map((rel) => (
                <div
                  key={rel.version}
                  className="rounded-2xl p-3 bg-[var(--bg-main)]/65 border border-[var(--border-subtle)] space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-bold text-[var(--text-primary)]">
                      v{rel.version} · {rel.title}
                    </span>
                    <span className="text-[10px] text-[var(--text-secondary)] tabular-nums">
                      {rel.releaseDate}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[var(--text-secondary)] leading-snug">
                    {rel.summary}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-[var(--border-subtle)] space-y-2">
          {isNative && (
            <p className="text-[10.5px] text-[var(--text-secondary)] text-center leading-snug">
              Update langsung menimpa APK lama tanpa menghapus playlist atau lagu offline (selama tanda tangan APK sama).
            </p>
          )}
          <div className="flex items-center gap-2.5">
          {hasUpdate ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="tap-press flex-1 py-2.5 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] text-xs font-bold cursor-pointer"
              >
                Nanti
              </button>
              <button
                type="button"
                disabled={updating}
                onClick={() => void handleApplyUpdate()}
                className="tap-press flex-[1.6] inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold cursor-pointer shadow-[0_8px_24px_rgba(30,215,96,0.3)] disabled:opacity-70"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {updating
                    ? 'Memproses...'
                    : isNative && (remote?.apkUrl || remote?.releaseUrl)
                    ? 'Unduh & Update APK'
                    : 'Update Sekarang'}
                </span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="tap-press w-full py-2.5 rounded-full bg-[var(--text-primary)] text-[var(--bg-main)] text-xs font-extrabold cursor-pointer"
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
