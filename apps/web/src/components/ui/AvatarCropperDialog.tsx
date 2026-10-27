import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './Dialog';
import { Button } from './Button';
import { cn } from '../../lib/utils';

const DEFAULT_CROP_SIZE = 320;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

type Size = { width: number; height: number };
type Point = { x: number; y: number };

type AvatarCropperDialogProps = {
  open: boolean;
  file: File | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (file: File) => void;
  isSubmitting?: boolean;
  title?: string;
  description?: string;
  outputMimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  outputQuality?: number;
  outputFileSuffix?: string;
  showCircularGuide?: boolean;
  cropWidth?: number;
  cropHeight?: number;
  dialogClassName?: string;
};

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const clampOffset = (offset: Point, zoom: number, imageSize: Size, cropWidth: number, cropHeight: number) => {
  if (!imageSize.width || !imageSize.height) return { x: 0, y: 0 };

  const baseScale = Math.max(cropWidth / imageSize.width, cropHeight / imageSize.height);
  const scaledWidth = imageSize.width * baseScale * zoom;
  const scaledHeight = imageSize.height * baseScale * zoom;
  const maxOffsetX = Math.max(0, (scaledWidth - cropWidth) / 2);
  const maxOffsetY = Math.max(0, (scaledHeight - cropHeight) / 2);

  return {
    x: clamp(offset.x, -maxOffsetX, maxOffsetX),
    y: clamp(offset.y, -maxOffsetY, maxOffsetY),
  };
};

const loadImageSize = async (url: string): Promise<Size> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error('Unable to load image'));
    image.src = url;
  });

export function AvatarCropperDialog({
  open,
  file,
  onOpenChange,
  onConfirm,
  isSubmitting = false,
  title = 'Crop Profile Image',
  description = 'Drag to reposition and use zoom for the best framing.',
  outputMimeType = 'image/jpeg',
  outputQuality = 0.92,
  outputFileSuffix = 'avatar',
  showCircularGuide = true,
  cropWidth = DEFAULT_CROP_SIZE,
  cropHeight = DEFAULT_CROP_SIZE,
  dialogClassName,
}: AvatarCropperDialogProps) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [imageSize, setImageSize] = useState<Size>({ width: 0, height: 0 });
  const [isProcessing, setIsProcessing] = useState(false);
  const dragState = useRef<{ active: boolean; startX: number; startY: number; baseOffset: Point }>({
    active: false,
    startX: 0,
    startY: 0,
    baseOffset: { x: 0, y: 0 },
  });

  const imageUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  const baseScale = useMemo(() => {
    if (!imageSize.width || !imageSize.height) return 1;
    return Math.max(cropWidth / imageSize.width, cropHeight / imageSize.height);
  }, [imageSize, cropWidth, cropHeight]);

  const displayWidth = imageSize.width ? imageSize.width * baseScale : 0;
  const displayHeight = imageSize.height ? imageSize.height * baseScale : 0;

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  useEffect(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    if (!imageUrl) {
      setImageSize({ width: 0, height: 0 });
      return;
    }

    loadImageSize(imageUrl)
      .then((size) => setImageSize(size))
      .catch(() => setImageSize({ width: 0, height: 0 }));
  }, [imageUrl]);

  useEffect(() => {
    setOffset((current) => clampOffset(current, zoom, imageSize, cropWidth, cropHeight));
  }, [zoom, imageSize, cropWidth, cropHeight]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!imageSize.width || !imageSize.height) return;
    (event.currentTarget as HTMLDivElement).setPointerCapture(event.pointerId);
    dragState.current = {
      active: true,
      startX: event.clientX,
      startY: event.clientY,
      baseOffset: offset,
    };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState.current.active) return;
    const deltaX = event.clientX - dragState.current.startX;
    const deltaY = event.clientY - dragState.current.startY;
    const nextOffset = {
      x: dragState.current.baseOffset.x + deltaX,
      y: dragState.current.baseOffset.y + deltaY,
    };
    setOffset(clampOffset(nextOffset, zoom, imageSize, cropWidth, cropHeight));
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragState.current.active) {
      dragState.current.active = false;
      (event.currentTarget as HTMLDivElement).releasePointerCapture(event.pointerId);
    }
  };

  const handleConfirm = async () => {
    if (!file || !imageUrl || !imageSize.width || !imageSize.height) return;
    setIsProcessing(true);
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error('Unable to process image'));
        element.src = imageUrl;
      });

      const canvas = document.createElement('canvas');
      canvas.width = cropWidth;
      canvas.height = cropHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas context missing');

      const safeOffset = clampOffset(offset, zoom, imageSize, cropWidth, cropHeight);
      const drawWidth = imageSize.width * baseScale * zoom;
      const drawHeight = imageSize.height * baseScale * zoom;
      const drawX = cropWidth / 2 - drawWidth / 2 + safeOffset.x;
      const drawY = cropHeight / 2 - drawHeight / 2 + safeOffset.y;

      context.drawImage(image, drawX, drawY, drawWidth, drawHeight);

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((value) => resolve(value), outputMimeType, outputQuality);
      });
      if (!blob) throw new Error('Failed to create cropped image');

      const baseName = file.name.replace(/\.[^/.]+$/, '');
      const extension = outputMimeType === 'image/png' ? 'png' : outputMimeType === 'image/webp' ? 'webp' : 'jpg';
      const croppedFile = new File([blob], `${baseName}-${outputFileSuffix}.${extension}`, { type: outputMimeType });
      onConfirm(croppedFile);
      onOpenChange(false);
    } finally {
      setIsProcessing(false);
    }
  };

  const disabled = !file || isSubmitting || isProcessing;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn('sm:max-w-xl', dialogClassName)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="mx-auto w-full overflow-x-auto">
            <div
              className="relative mx-auto overflow-hidden rounded-lg border border-border bg-surface-muted touch-none select-none"
              style={{ width: `${cropWidth}px`, height: `${cropHeight}px` }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt="Crop preview"
                  className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
                  style={{
                    transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
                    width: displayWidth ? `${displayWidth}px` : 'auto',
                    height: displayHeight ? `${displayHeight}px` : 'auto',
                  }}
                />
              ) : null}
              <div className="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-primary/40" />
              {showCircularGuide && <div className="pointer-events-none absolute inset-0 rounded-full border border-white/70" />}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-text-primary mb-1 block">Zoom</label>
              <span className="text-xs text-text-secondary">{zoom.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.01}
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
              className="w-full"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting || isProcessing}>
            Cancel
          </Button>
          <Button onClick={handleConfirm} disabled={disabled}>
            {isProcessing || isSubmitting ? 'Processing...' : 'Use Image'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
