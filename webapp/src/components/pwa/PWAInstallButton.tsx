import React, { useState } from 'react';
import { usePWAInstall } from '@/lib/pwa/usePWAInstall';
import { Download, Smartphone, X, CheckCircle2 } from 'lucide-react';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // If already running standalone
  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-md">
        <CheckCircle2 className="w-3.5 h-3.5" />
        PWA Installed
      </span>
    );
  }

  return (
    <>
      {isInstallable ? (
        <button
          onClick={install}
          type="button"
          aria-label="Install PWA Application"
          className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium text-xs sm:text-sm px-3 py-1.5 transition shadow-sm cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>{compact ? 'Install' : 'Install App'}</span>
        </button>
      ) : isIOS ? (
        <button
          onClick={() => setShowIOSGuide(true)}
          type="button"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-300 font-medium text-xs px-2.5 py-1.5 transition cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
          <span>Install iOS</span>
        </button>
      ) : null}

      {/* iOS Safari Guide Modal */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-xl bg-slate-900 border border-slate-800 p-5 shadow-2xl text-slate-200 animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-cyan-400" />
                Install on iPhone & iPad
              </h3>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="text-slate-400 hover:text-white p-1 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs sm:text-sm text-slate-300">
              <p className="flex items-start gap-2">
                <span className="flex-shrink-0 w-5 h-5 rounded-full bg-cyan-950 text-cyan-400 border border-cyan-800 flex items-center justify-center font-bold text-xs">1</span>
                Tap the <strong>Share</strong> icon in the Safari navigation toolbar.
              </p>
              <p className="flex items-start gap-2">
                <span className="flex-shrink-0 w-5 h-5 rounded-full bg-cyan-950 text-cyan-400 border border-cyan-800 flex items-center justify-center font-bold text-xs">2</span>
                Scroll down and tap <strong>"Add to Home Screen"</strong>.
              </p>
              <p className="flex items-start gap-2">
                <span className="flex-shrink-0 w-5 h-5 rounded-full bg-cyan-950 text-cyan-400 border border-cyan-800 flex items-center justify-center font-bold text-xs">3</span>
                Sygkro will launch in standalone native display mode with barcode camera access!
              </p>
            </div>
            <button
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-lg bg-cyan-600 hover:bg-cyan-500 py-2 text-xs sm:text-sm font-semibold text-white transition"
            >
              Got it
            </button>
          </div>
        </div>
      )}

    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const { useOnlineStatus } = require('@/lib/pwa/usePWAInstall');
  // Or direct import
  return null;
};
