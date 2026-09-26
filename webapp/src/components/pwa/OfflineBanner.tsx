import React from 'react';
import { useOnlineStatus } from '@/lib/pwa/usePWAInstall';
import { WifiOff } from 'lucide-react';

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:w-96 z-50 flex items-center gap-3 rounded-lg bg-amber-500/95 border border-amber-400/80 px-4 py-3 text-xs sm:text-sm font-medium text-slate-950 shadow-xl backdrop-blur-xs animate-in slide-in-from-bottom duration-200"
    >
      <WifiOff className="w-5 h-5 shrink-0 text-slate-950" />
      <div>
        <p className="font-semibold">Offline Mode Active</p>
        <p className="text-[11px] opacity-90">Cached inventory data is active. Modifications will sync when connection returns.</p>
      </div>
    </div>
  );
};
