import React, { useState } from 'react';
import { usePWAInstall } from '@/lib/pwa/usePWAInstall';
import { Download, Smartphone, X, CheckCircle2, Info } from 'lucide-react';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [showAndroidInfo, setShowAndroidInfo] = useState(false);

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
      ) : (
        <button
          onClick={() => setShowAndroidInfo(true)}
          type="button"
          title="Install as PWA or Capacitor Android APK"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 hover:bg-slate-800 text-slate-400 hover:text-slate-200 font-medium text-xs px-2.5 py-1.5 transition cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
          <span>{compact ? 'APK / PWA' : 'Android / PWA'}</span>
        </button>
      )}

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
                StockFlow will launch in standalone native display mode with barcode camera access!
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

      {/* Android & APK Instructions Modal */}
      {showAndroidInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl bg-slate-900 border border-slate-800 p-5 shadow-2xl text-slate-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-400" />
                Mobile PWA & Android APK Distribution
              </h3>
              <button
                onClick={() => setShowAndroidInfo(false)}
                className="text-slate-400 hover:text-white p-1 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs sm:text-sm text-slate-300">
              <div className="p-3 bg-slate-800/60 rounded-lg border border-slate-700/60 flex items-start gap-2.5">
                <Info className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />
                <div>
                  <strong className="text-slate-100 block mb-0.5">Direct PWA Install in Chrome:</strong>
                  Open the browser menu (⋮) and tap <strong>"Add to Home screen"</strong> or <strong>"Install app"</strong>.
                </div>
              </div>
              <div className="p-3 bg-slate-800/60 rounded-lg border border-slate-700/60">
                <strong className="text-slate-100 block mb-1">Packaging as Android APK with Capacitor:</strong>
                <p className="text-xs text-slate-400 mb-2">This applet includes <code className="text-cyan-300">capacitor.config.json</code> ready for Gradle build:</p>
                <pre className="bg-slate-950 p-2.5 rounded text-[11px] text-cyan-300 overflow-x-auto border border-slate-800">
npm run build
npx cap init
npx cap add android
npx cap sync
npx cap open android
# In Android Studio: Build &gt; Build Bundle(s) / APK(s)</pre>
              </div>
            </div>
            <button
              onClick={() => setShowAndroidInfo(false)}
              className="mt-5 w-full rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 py-2 text-xs sm:text-sm font-medium text-white transition"
            >
              Close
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
