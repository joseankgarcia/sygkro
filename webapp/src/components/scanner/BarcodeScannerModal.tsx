import React, { useState, useRef, useEffect } from 'react';
import { Camera, X, Check, Search, AlertCircle, ScanBarcode, RefreshCw } from 'lucide-react';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl text-slate-100 animate-in fade-in zoom-in duration-150">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 flex items-center justify-center">
              <ScanBarcode className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Barcode & QR Scanner</h2>
              <p className="text-xs text-slate-400">Mobile camera recognition & manual SKU lookup</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Video / Camera viewport */}
        <div className="mt-5 space-y-4">
          <div className="relative aspect-video rounded-xl bg-slate-950 border border-slate-800 overflow-hidden flex flex-col items-center justify-center">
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
                <Camera className="w-10 h-10 text-slate-600 mx-auto" />
                <div>
                  <p className="text-sm font-medium text-slate-300">Live Camera Ready</p>
                  <p className="text-xs text-slate-500 max-w-xs mx-auto mt-1">
                    Scan EAN-13, UPC-A, Code-128, or QR labels using your device rear camera.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={startCamera}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium text-xs transition cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Activate Camera Stream
                </button>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="p-3 bg-red-950/40 border border-red-900/60 rounded-lg flex items-start gap-2 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{cameraError}</span>
            </div>
          )}

          {/* Manual Input / Test Samples */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Enter or Select Barcode / SKU
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  placeholder="e.g. 0884116418892 or LAP-DELL-XPS15"
                  value={manualCode}
                  onChange={(e) => handleSelectCode(e.target.value)}
                  className="w-full rounded-lg bg-slate-800/80 border border-slate-700 px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-cyan-500"
                />
              </div>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={!manualCode.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-medium text-sm transition"
              >
                <Search className="w-4 h-4" />
                Search
              </button>
            </div>
          </div>

          {/* Preset Quick Scan Tags */}
          <div className="pt-2 border-t border-slate-800">
            <span className="text-[11px] font-medium text-slate-400 block mb-2">
              Quick Test Barcodes (Click to simulate scan):
            </span>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {products.slice(0, 6).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectCode(p.barcode || p.sku)}
                  className="text-[11px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 transition text-left"
                >
                  <span className="font-mono text-cyan-400 font-semibold">{p.sku}</span>: {p.name.slice(0, 18)}...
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
                <p className="text-xs text-white font-medium mt-0.5">{matchedProduct.name}</p>
              </div>
              <button
                type="button"
                onClick={handleConfirm}
                className="px-3 py-1.5 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium transition"
              >
                View Product
              </button>
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end gap-2 border-t border-slate-800 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs sm:text-sm font-medium transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!manualCode.trim()}
            className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs sm:text-sm font-medium transition"
          >
            Open Item
          </button>
        </div>
      </div>
    </div>
  );
};
