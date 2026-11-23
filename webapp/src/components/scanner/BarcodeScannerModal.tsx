import React, { useState, useRef, useEffect } from 'react';
import { Camera, X, Check, Search, AlertCircle, ScanBarcode, RefreshCw } from 'lucide-react';
import { WorkspaceDialog } from '@/components/layout/WorkspaceDialog';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBarcodeDetected: (barcode: string) => void;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onBarcodeDetected,
}) => {
  const { products } = useInventoryStore();
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [matchedProduct, setMatchedProduct] = useState<any | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Stop camera when modal closes
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setManualCode('');
      setMatchedProduct(null);
      setCameraError(null);
    }
  }, [isOpen]);

  const startCamera = async () => {
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera API is not supported in this browser environment.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);

      // Check if browser has native BarcodeDetector
      if ('BarcodeDetector' in window) {
        const barcodeDetector = new (window as any).BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'qr_code'],
        });

        const scanInterval = setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const barcodes = await barcodeDetector.detect(videoRef.current);
            if (barcodes.length > 0) {
              const detectedValue = barcodes[0].rawValue;
              clearInterval(scanInterval);
              handleSelectCode(detectedValue);
            }
          } catch (e) {
            // Frame detection error, ignore
          }
        }, 400);

        return () => clearInterval(scanInterval);
      }
    } catch (err: any) {
      setCameraError(err?.message || 'Unable to access camera. Please check camera permissions.');
      setCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const handleSelectCode = (code: string) => {
    const trimmed = code.trim();
    const found = products.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === trimmed.toLowerCase()) ||
        p.sku.toLowerCase() === trimmed.toLowerCase()
    );
    setMatchedProduct(found || null);
    setManualCode(trimmed);
  };

  const handleConfirm = () => {
    if (manualCode.trim()) {
      stopCamera();
      onBarcodeDetected(manualCode.trim());
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <WorkspaceDialog titleId="barcode-scanner-title" onClose={onClose} className="max-w-lg p-4 sm:p-5">
      <div className="flex items-center justify-between border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-accent-surface text-accent border border-accent-border-muted flex items-center justify-center">
            <ScanBarcode className="w-5 h-5" />
          </div>
          <div>
            <h2 id="barcode-scanner-title" className="app-section-title">Barcode & QR Scanner</h2>
            <p className="text-xs text-muted">Mobile camera recognition & manual SKU lookup</p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close barcode scanner"
          onClick={onClose}
          className="app-icon-button"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Video / Camera viewport */}
      <div className="mt-5 space-y-4">
        <div className="relative aspect-video rounded-xl bg-panel-inset border border-border overflow-hidden flex flex-col items-center justify-center">
          {cameraActive ? (
            <>
              <video
                ref={videoRef}
                className="w-full h-full object-cover"
                playsInline
                muted
              />
              {/* Visual Laser Guide */}
              <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-8">
                <div className="w-full h-32 border-2 border-cyan-400/70 rounded-lg relative">
                  <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-red-500/80 shadow-[0_0_8px_rgba(239,68,68,0.8)] animate-pulse" />
                  <span className="absolute -bottom-6 left-1/2 -translate-x-1/2 text-[10px] uppercase font-mono tracking-widest text-cyan-400 bg-slate-900/90 px-2 py-0.5 rounded">
                    Align Barcode
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div className="text-center p-6 space-y-3">
              <Camera className="w-10 h-10 text-muted-subtle mx-auto" />
              <div>
                <p className="text-sm font-medium text-secondary">Live Camera Ready</p>
                <p className="text-xs text-muted max-w-xs mx-auto mt-1">
                  Scan EAN-13, UPC-A, Code-128, or QR labels using your device rear camera.
                </p>
              </div>
              <button
                type="button"
                onClick={startCamera}
                className="app-button-primary"
              >
                <Camera className="w-4 h-4" />
                Activate Camera Stream
              </button>
            </div>
          )}
        </div>

        {cameraError && (
          <div className="p-3 bg-danger-surface/40 border border-danger-border-subtle/60 rounded-lg flex items-start gap-2 text-xs text-danger-muted">
            <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
            <span>{cameraError}</span>
          </div>
        )}

        {/* Manual Input / Test Samples */}
        <div>
          <label htmlFor="scanner-lookup" className="mb-1.5 block text-xs font-medium text-secondary">
            Enter or Select Barcode / SKU
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                id="scanner-lookup"
                placeholder="e.g. 0884116418892 or LAP-DELL-XPS15"
                value={manualCode}
                onChange={(e) => handleSelectCode(e.target.value)}
                className="app-field w-full"
              />
            </div>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!manualCode.trim()}
              className="app-button-primary"
            >
              <Search className="w-4 h-4" />
              Search
            </button>
          </div>
        </div>

        {/* Preset Quick Scan Tags */}
        <div className="pt-2 border-t border-border">
          <span className="text-[11px] font-medium text-muted block mb-2">
            Quick Test Barcodes (Click to simulate scan):
          </span>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
            {products.slice(0, 6).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectCode(p.barcode || p.sku)}
                className="text-[11px] px-2.5 py-1 rounded bg-control hover:bg-control-hover border border-border-strong text-secondary transition text-left"
              >
                <span className="font-mono text-accent font-semibold">{p.sku}</span>: {p.name.slice(0, 18)}...
              </button>
            ))}
          </div>
        </div>

        {/* Matched Product Preview */}
        {matchedProduct && (
          <div className="p-3 bg-cyan-950/30 border border-cyan-800/50 rounded-lg flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold text-cyan-300">{matchedProduct.sku}</span>
                <span className="text-xs px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300">
                  Stock: {matchedProduct.quantity} {matchedProduct.unit}
                </span>
              </div>
              <p className="text-xs text-primary font-medium mt-0.5">{matchedProduct.name}</p>
            </div>
            <button
              type="button"
              onClick={handleConfirm}
              className="app-button-primary"
            >
              View Product
            </button>
          </div>
        )}
      </div>

      <div className="mt-6 flex justify-end gap-2 border-t border-border pt-4">
        <button
          type="button"
          onClick={onClose}
          className="app-button-secondary"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={!manualCode.trim()}
          className="app-button-primary"
        >
          Open Item
        </button>
      </div>
    </WorkspaceDialog>
  );
};
