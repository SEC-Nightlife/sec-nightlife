import React, { useState, useCallback, useEffect } from 'react';
import Cropper from 'react-easy-crop';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

const MAX_LONG_EDGE = 2000;

function fittedSize(width, height, maxEdge = MAX_LONG_EDGE) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const longEdge = Math.max(w, h);
  if (longEdge <= maxEdge) return { width: w, height: h };
  const scale = maxEdge / longEdge;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

export function getCroppedImg(imageSrc, pixelCrop, maxLongEdge = MAX_LONG_EDGE) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('No canvas'));
        return;
      }
      let sx = pixelCrop.x;
      let sy = pixelCrop.y;
      let sw = pixelCrop.width;
      let sh = pixelCrop.height;
      if (sx < 0) {
        sw += sx;
        sx = 0;
      }
      if (sy < 0) {
        sh += sy;
        sy = 0;
      }
      sw = Math.min(sw, image.naturalWidth - sx);
      sh = Math.min(sh, image.naturalHeight - sy);
      if (sw < 1 || sh < 1) {
        reject(new Error('Empty crop'));
        return;
      }
      const out = fittedSize(sw, sh, maxLongEdge);
      canvas.width = out.width;
      canvas.height = out.height;
      ctx.drawImage(image, sx, sy, sw, sh, 0, 0, out.width, out.height);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Canvas is empty'));
        },
        'image/jpeg',
        0.92
      );
    };
    image.onerror = reject;
    image.src = imageSrc;
  });
}

function stageSizeForImage(width, height) {
  const ratio = width / height;
  const maxH = Math.min(window.innerHeight * 0.68, 640);
  const maxW = Math.min(720, Math.max(240, window.innerWidth - 64));
  let stageHeight = maxH;
  let stageWidth = stageHeight * ratio;
  if (stageWidth > maxW) {
    stageWidth = maxW;
    stageHeight = stageWidth / ratio;
  }
  return {
    width: Math.round(stageWidth),
    height: Math.round(stageHeight),
    margin: '0 auto',
  };
}

/**
 * @param {object} props
 * @param {boolean} props.open
 * @param {(open: boolean) => void} props.onOpenChange
 * @param {string | null} props.imageSrc
 * @param {(file: File) => void} props.onCropped
 * @param {number} [props.aspect]
 * @param {boolean} [props.fitToImage] Crop aspect matches the file so the full image is selected at zoom 1.
 * @param {'round' | 'rect'} [props.cropShape]
 * @param {string} [props.title]
 * @param {string} [props.outputFileName]
 * @param {string} [props.maxCropHeight] CSS length for crop viewport height (default min(70vh, 360px))
 * @param {string} [props.contentClassName] Extra classes on DialogContent
 */
export default function ImageCropDialog({
  open,
  onOpenChange,
  imageSrc,
  onCropped,
  aspect = 1,
  fitToImage = false,
  cropShape = 'rect',
  title = 'Adjust image',
  outputFileName = 'image.jpg',
  maxCropHeight = 'min(70vh, 360px)',
  contentClassName = '',
}) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);
  const [busy, setBusy] = useState(false);
  const [intrinsic, setIntrinsic] = useState(null);

  useEffect(() => {
    if (!open) {
      setCrop({ x: 0, y: 0 });
      setZoom(1);
      setCroppedAreaPixels(null);
      setIntrinsic(null);
    }
  }, [open, imageSrc]);

  useEffect(() => {
    if (!open || !imageSrc || !fitToImage) {
      setIntrinsic(null);
      return undefined;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const width = img.naturalWidth || 1;
      const height = img.naturalHeight || 1;
      setIntrinsic({ width, height });
    };
    img.src = imageSrc;
    return () => {
      cancelled = true;
    };
  }, [open, imageSrc, fitToImage]);

  const onCropComplete = useCallback((_area, areaPixels) => {
    setCroppedAreaPixels(areaPixels);
  }, []);

  const resolvedAspect = fitToImage
    ? (intrinsic ? intrinsic.width / intrinsic.height : null)
    : aspect;

  const handleSave = async () => {
    if (!imageSrc) return;
    const fullImage = fitToImage && zoom <= 1.02 && intrinsic
      ? { x: 0, y: 0, width: intrinsic.width, height: intrinsic.height }
      : croppedAreaPixels;
    if (!fullImage) return;
    setBusy(true);
    try {
      const blob = await getCroppedImg(imageSrc, fullImage);
      const file = new File([blob], outputFileName, { type: 'image/jpeg' });
      onCropped(file);
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  const stageStyle = fitToImage
    ? (intrinsic ? stageSizeForImage(intrinsic.width, intrinsic.height) : { height: 220, width: '100%' })
    : { aspectRatio: String(aspect), maxHeight: maxCropHeight, width: '100%' };

  const zoomedIn = zoom > 1.02;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="z-[110]"
        className={`z-[110] bg-[var(--sec-bg-card)] border-[var(--sec-border)] ${contentClassName || 'max-w-md'}`.trim()}
        data-scroll-lock-scrollable=""
      >
        <DialogHeader>
          <DialogTitle style={{ color: 'var(--sec-text-primary)' }}>{title}</DialogTitle>
        </DialogHeader>
        {imageSrc ? (
          <div className="px-6 pt-4">
            <div
              className="relative rounded-lg overflow-hidden bg-black"
              style={stageStyle}
            >
              {resolvedAspect ? (
                <Cropper
                  image={imageSrc}
                  crop={crop}
                  zoom={zoom}
                  aspect={resolvedAspect}
                  cropShape={cropShape}
                  showGrid={cropShape === 'rect'}
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  onCropComplete={onCropComplete}
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-[var(--sec-text-muted)]">
                  Loading image…
                </div>
              )}
            </div>
          </div>
        ) : null}
        <div className="flex items-center gap-2 px-6">
          <span className="text-xs text-[var(--sec-text-muted)]">Zoom</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="flex-1"
          />
        </div>
        {fitToImage ? (
          <p className="px-6 text-xs text-[var(--sec-text-muted)]">
            {zoomedIn
              ? 'Zoomed in. The saved image will be this closer crop.'
              : 'The whole image is selected. Zoom only if you want a closer crop.'}
          </p>
        ) : null}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={handleSave} disabled={busy || (fitToImage ? !intrinsic : !croppedAreaPixels)}>
            {busy ? 'Saving…' : 'Use image'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
