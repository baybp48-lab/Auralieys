import { Cloud, Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { User } from 'firebase/auth';

function GoogleLogo({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.4c-.2 1.3-1.6 3.9-5.4 3.9-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.8 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path
        fill="#4285F4"
        d="M21.1 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.3-1.1 2.4-2.3 3.1l3.5 2.7c2-1.9 2.5-4.7 2.5-8.1z"
      />
      <path
        fill="#FBBC05"
        d="M6.1 14.2c-.3-.7-.4-1.4-.4-2.2s.1-1.5.4-2.2L2.6 7.1C1.9 8.5 1.5 10.2 1.5 12s.4 3.5 1.1 4.9l3.5-2.7z"
      />
      <path
        fill="#34A853"
        d="M12 21.5c2.6 0 4.8-.9 6.4-2.4l-3.5-2.7c-.9.6-2 1-2.9 1-2.6 0-4.8-1.7-5.6-4.1l-3.5 2.7C4.5 19.2 8 21.5 12 21.5z"
      />
    </svg>
  );
}

interface GoogleAuthCardProps {
  user: User | null;
  authLoading: boolean;
  syncing?: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncNow?: () => void;
  compact?: boolean;
}

export function GoogleAuthCard({
  user,
  authLoading,
  syncing = false,
  onSignIn,
  onSignOut,
  onSyncNow,
  compact = false,
}: GoogleAuthCardProps) {
  if (!user) {
    return (
      <div
        className={`rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/75 ${
          compact ? 'p-3' : 'p-3.5'
        } flex items-center justify-between gap-3`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white flex items-center justify-center shrink-0 shadow-sm">
            <GoogleLogo className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[12.5px] font-bold text-[var(--text-primary)] truncate">
              Masuk dengan Akun Google
            </div>
            <div className="text-[10.5px] text-[var(--text-secondary)] truncate">
              Amankan profil &amp; sinkronkan setelan cloud
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={authLoading}
          onClick={onSignIn}
          className="tap-press px-3.5 py-2 rounded-full bg-white text-[#111318] text-[11.5px] font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60 shadow-sm"
        >
          {authLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <GoogleLogo className="w-3.5 h-3.5" />
          )}
          <span>{authLoading ? 'Proses...' : 'Masuk'}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`rounded-[20px] border border-[#1ed760]/30 bg-[#1ed760]/[0.08] ${
        compact ? 'p-3' : 'p-3.5'
      } flex items-center justify-between gap-2.5`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt={user.displayName || 'Akun Google'}
            className="w-9 h-9 rounded-full object-cover shrink-0 border border-[#1ed760]/45"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-9 h-9 rounded-full bg-[#1ed760]/25 text-[#1ed760] font-extrabold text-sm flex items-center justify-center shrink-0">
            {(user.displayName || user.email || 'Z').charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-1 text-[12px] font-bold text-[var(--text-primary)] truncate">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1ed760] shrink-0" />
            <span className="truncate">{user.displayName || 'Akun Google Aktif'}</span>
          </div>
          <div className="text-[10.5px] text-[var(--text-secondary)] truncate">
            {user.email || 'Terhubung ke Google'}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {onSyncNow && (
          <button
            type="button"
            disabled={syncing}
            onClick={onSyncNow}
            aria-label="Sinkronkan pengaturan ke cloud"
            className="tap-press w-8 h-8 rounded-full bg-[#1ed760]/20 border border-[#1ed760]/35 text-[#1ed760] flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Cloud className="w-3.5 h-3.5" />
            )}
          </button>
        )}
        <button
          type="button"
          disabled={authLoading}
          onClick={onSignOut}
          aria-label="Keluar dari akun Google"
          className="tap-press px-2.5 h-8 rounded-full bg-[var(--bg-main)]/75 border border-[var(--border-subtle)] text-[11px] font-bold text-[var(--text-secondary)] hover:text-red-400 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
        >
          <LogOut className="w-3 h-3" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );
}
