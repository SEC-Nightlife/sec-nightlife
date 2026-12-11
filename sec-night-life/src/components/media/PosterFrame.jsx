import React, { useEffect, useRef, useState } from 'react';

export const FEATURED_POSTER_MAX_HEIGHT = 'min(52vh, 440px)';
export const FOLLOWING_POSTER_MAX_HEIGHT = 'min(40vh, 300px)';
export const GRID_POSTER_MAX_HEIGHT = 'min(70vh, 520px)';

/** Width that keeps the whole image under maxHeight without side bands. */
export function posterSlotWidth(ratio, maxHeight) {
  if (!ratio || !Number.isFinite(ratio) || ratio <= 0) return '100%';
  return `min(100%, calc((${maxHeight}) * ${ratio}))`;
}

function readRatio(img) {
  const width = img?.naturalWidth;
  const height = img?.naturalHeight;
  if (!width || !height) return null;
  return width / height;
}

function useNaturalRatio(src) {
  const [ratio, setRatio] = useState(null);
  const srcRef = useRef(src);
  if (srcRef.current !== src) {
    srcRef.current = src;
    setRatio(null);
  }
  const apply = (img) => {
    const next = readRatio(img);
    if (next) setRatio(next);
  };
  return {
    ratio,
    ref: (node) => {
      if (node?.complete) apply(node);
    },
    onLoad: (event) => apply(event.currentTarget),
  };
}

/**
 * The image is the frame. Height follows the file, capped so one tall flyer
 * does not fill the screen. No fixed mat.
 */
export default function PosterFrame({
  src,
  alt = '',
  className,
  style,
  onError,
  children,
  maxHeight = FEATURED_POSTER_MAX_HEIGHT,
  onRatio,
}) {
  const { ratio, ref, onLoad } = useNaturalRatio(src);

  useEffect(() => {
    onRatio?.(ratio);
  }, [onRatio, ratio]);

  return (
    <div
      className={className}
      style={{
        position: 'relative',
        lineHeight: 0,
        maxWidth: '100%',
        ...style,
        width: posterSlotWidth(ratio, maxHeight),
      }}
    >
      {src ? (
        <img
          ref={ref}
          src={src}
          alt={alt}
          onLoad={onLoad}
          onError={onError}
          style={{
            width: '100%',
            height: ratio ? 'auto' : 0,
            display: 'block',
            aspectRatio: ratio ? String(ratio) : undefined,
            maxHeight: ratio ? maxHeight : undefined,
            objectFit: 'cover',
          }}
          loading="lazy"
        />
      ) : null}
      {children}
    </div>
  );
}

/** List thumb at the file's own ratio. `width` is the long side. */
export function PosterThumb({ src, alt = '', width = 56, radius = 10, children }) {
  const edge = width;
  const { ratio, ref, onLoad } = useNaturalRatio(src);

  let boxW = edge;
  let boxH = edge;
  if (ratio && ratio > 0) {
    if (ratio >= 1) {
      boxW = edge;
      boxH = Math.max(1, Math.round(edge / ratio));
    } else {
      boxH = edge;
      boxW = Math.max(1, Math.round(edge * ratio));
    }
  }

  return (
    <div
      style={{
        width: boxW,
        height: boxH,
        borderRadius: radius,
        overflow: 'hidden',
        flexShrink: 0,
        background: ratio ? 'transparent' : 'var(--sec-bg-elevated)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {src ? (
        <img
          ref={ref}
          src={src}
          alt={alt}
          loading="lazy"
          onLoad={onLoad}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : children}
    </div>
  );
}
