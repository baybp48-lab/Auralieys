import { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={async () => {
          if (isInstallable) {
            const ok = await install();
            if (!ok) setGuideOpen(true);
          } else {
            setGuideOpen(true);
          }
        }}
        className="tap-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-[#07110c] text-xs font-extrabold cursor-pointer whitespace-nowrap shadow-[0_6px_18px_rgba(255,255,255,0.2)]"
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5" />
        ) : (
          <Smartphone className="w-3.5 h-3.5" />
        )}
        <span>{isInstallable ? 'Pasang App' : 'APK / Pasang'}</span>
      </button>

      {guideOpen && (
        <div
          onClick={() => setGuideOpen(false)}
          className="fixed inset-0 z-[95] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[26px] bg-[#161a20] border border-white/15 p-5 text-white space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-full bg-[#1ed760]/20 text-[#1ed760] flex items-center justify-center">
                  <Smartphone className="w-4 h-4" />
                </span>
                <h3 className="text-base font-extrabold">Pasang Auvalys di HP</h3>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Tutup"
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white/75 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="text-xs text-white/80 space-y-2 leading-relaxed">
                <p>1. Ketuk ikon <strong>Bagikan (Share)</strong> di Safari.</p>
                <p>2. Pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong> agar berjalan penuh seperti aplikasi native.</p>
              </div>
            ) : (
              <div className="text-xs text-white/80 space-y-2.5 leading-relaxed">
                <div className="p-3 rounded-2xl bg-white/[0.06] border border-white/10 space-y-1">
                  <div className="font-bold text-[#1ed760]">Cara 1 — Instan di HP (Tanpa PC)</div>
                  <p>Buka link aplikasi di Chrome Android lalu pilih menu <strong>⋮ &gt; Tambahkan ke Layar Utama / Install app</strong>.</p>
                </div>
                <div className="p-3 rounded-2xl bg-white/[0.06] border border-white/10 space-y-1">
                  <div className="font-bold text-sky-400">Cara 2 — Compile File .APK Native</div>
                  <p>Project ini sudah dilengkapi konfigurasi <strong>Capacitor Android</strong> &amp; workflow otomatis GitHub untuk mengemas file <code className="text-white">.apk</code> sungguhan.</p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="tap-press w-full py-2.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[85] flex items-center gap-2 rounded-full bg-amber-500/95 px-3.5 py-1.5 text-[11px] font-bold text-[#1a1100] shadow-lg backdrop-blur-md">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Mode Offline · Menggunakan musik &amp; cache lokal</span>
    </div>
  );
}
