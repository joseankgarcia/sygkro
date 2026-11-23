import React, { useState } from 'react';
import { WorkspaceDialog } from '@/components/layout/WorkspaceDialog';
import { usePWAInstall } from '@/lib/pwa/usePWAInstall';
import { Download, Smartphone, X, CheckCircle2, Info } from 'lucide-react';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [showAndroidInfo, setShowAndroidInfo] = useState(false);
  const buttonClass = compact ? 'app-icon-button sm:flex sm:w-auto sm:gap-2 sm:px-2.5' : 'app-button-secondary';
  const labelClass = compact ? 'sr-only sm:not-sr-only sm:text-xs' : undefined;

  // If already running standalone
  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-success bg-success-fill/10 border border-success-border/20 rounded-md">
        <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5" />
        <span className={labelClass}>PWA Installed</span>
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
          className={compact ? buttonClass : 'app-button-primary'}
        >
          <Download aria-hidden="true" className="size-4" />
          <span className={labelClass}>{compact ? 'Install' : 'Install App'}</span>
        </button>
      ) : isIOS ? (
        <button
          onClick={(event) => { event.currentTarget.focus(); setShowIOSGuide(true); }}
          type="button"
          className={buttonClass}
        >
          <Smartphone aria-hidden="true" className="size-4" />
          <span className={labelClass}>Install iOS</span>
        </button>
      ) : (
        <button
          onClick={(event) => { event.currentTarget.focus(); setShowAndroidInfo(true); }}
          type="button"
          title="Install as PWA or Capacitor Android APK"
          className={buttonClass}
        >
          <Smartphone aria-hidden="true" className="size-4" />
          <span className={labelClass}>{compact ? 'APK / PWA' : 'Android / PWA'}</span>
        </button>
      )}

      {/* iOS Safari Guide Modal */}
      {showIOSGuide && (
        <WorkspaceDialog titleId="ios-install-title" onClose={() => setShowIOSGuide(false)} className="max-w-sm p-4 sm:p-5">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h2 id="ios-install-title" className="app-section-title flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-accent" />
              Install on iPhone & iPad
            </h2>
            <button
              onClick={() => setShowIOSGuide(false)}
              type="button"
              aria-label="Close installation instructions"
              className="app-icon-button"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-4 space-y-3 text-xs sm:text-sm text-secondary">
            <p className="flex items-start gap-2">
              <span className="flex-shrink-0 w-5 h-5 rounded-full bg-accent-surface text-accent border border-accent-border-muted flex items-center justify-center font-bold text-xs">1</span>
              Tap the <strong>Share</strong> icon in the Safari navigation toolbar.
            </p>
            <p className="flex items-start gap-2">
              <span className="flex-shrink-0 w-5 h-5 rounded-full bg-accent-surface text-accent border border-accent-border-muted flex items-center justify-center font-bold text-xs">2</span>
              Scroll down and tap <strong>"Add to Home Screen"</strong>.
            </p>
            <p className="flex items-start gap-2">
              <span className="flex-shrink-0 w-5 h-5 rounded-full bg-accent-surface text-accent border border-accent-border-muted flex items-center justify-center font-bold text-xs">3</span>
              Sygkro will launch in standalone native display mode with barcode camera access!
            </p>
          </div>
          <button
            onClick={() => setShowIOSGuide(false)}
            type="button"
            className="app-button-secondary mt-5 w-full"
          >
            Got it
          </button>
        </WorkspaceDialog>
      )}

      {/* Android & APK Instructions Modal */}
      {showAndroidInfo && (
        <WorkspaceDialog titleId="android-install-title" onClose={() => setShowAndroidInfo(false)} className="max-w-md p-4 sm:p-5">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h2 id="android-install-title" className="app-section-title flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-success" />
              Mobile PWA & Android APK Distribution
            </h2>
            <button
              onClick={() => setShowAndroidInfo(false)}
              type="button"
              aria-label="Close installation instructions"
              className="app-icon-button"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-4 space-y-3 text-xs sm:text-sm text-secondary">
            <div className="p-3 bg-control/60 rounded-lg border border-border flex items-start gap-2.5">
              <Info className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />
              <div>
                <strong className="text-primary block mb-0.5">Direct PWA Install in Chrome:</strong>
                Open the browser menu (⋮) and tap <strong>"Add to Home screen"</strong> or <strong>"Install app"</strong>.
              </div>
            </div>
            <div className="p-3 bg-control/60 rounded-lg border border-border">
              <strong className="text-primary block mb-1">Packaging as Android APK with Capacitor:</strong>
              <p className="text-xs text-muted mb-2">This applet includes <code className="text-accent-muted">capacitor.config.json</code> ready for Gradle build:</p>
              <pre className="bg-panel-inset p-2.5 rounded text-[11px] text-accent-muted overflow-x-auto border border-border">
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
            type="button"
            className="app-button-secondary mt-5 w-full"
          >
            Close
          </button>
        </WorkspaceDialog>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const { useOnlineStatus } = require('@/lib/pwa/usePWAInstall');
  // Or direct import
  return null;
};
