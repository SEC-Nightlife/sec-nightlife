import React from 'react';
import { useVenueCoverMode } from '@/components/media/useVenueCoverMode';

const COMPACT_MAX_HEIGHT = 220;

/**
 * Home venue image.
 * Near-16:9 covers keep the filled landscape card.
 * Other wide photos stay in that same card, shown in full.
 * Portrait and square artwork uses the file's own ratio.
 * Compact (Discover) caps the artwork so a poster is not a full-width banner.
 */
export default function VenueCoverFrame({
  src,
  alt = '',
  onError,
  children,
  scrim = false,
  className = '',
  compact = false,
  onMetrics,
}) {
  const { mode, onLoad, ratio, ref } = useVenueCoverMode(src);
  const poster = mode === 'poster';
  const contain = mode === 'landscape-fit';

  React.useEffect(() => {
    onMetrics?.({ mode, ratio });
  }, [onMetrics, mode, ratio]);

  const frameStyle = {};
  if (poster && ratio) {
    frameStyle.aspectRatio = String(ratio);
    frameStyle.width = compact ? `min(100%, calc(${COMPACT_MAX_HEIGHT}px * ${ratio}))` : '100%';
    if (compact) frameStyle.maxHeight = COMPACT_MAX_HEIGHT;
  } else if (compact) {
    frameStyle.aspectRatio = '16 / 9';
    frameStyle.width = `min(100%, calc(${COMPACT_MAX_HEIGHT}px * ${16 / 9}))`;
    frameStyle.maxHeight = COMPACT_MAX_HEIGHT;
  }

  return (
    <div
      className={`venue-card__image${poster ? ' venue-card__image--poster' : ''} ${className}`.trim()}
      style={frameStyle}
    >
      {src ? (
        <img
          ref={ref}
          src={src}
          alt={alt}
          onLoad={onLoad}
          onError={onError}
          className={`venue-card__image-media${contain ? ' venue-card__image-media--contain' : ''}`}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}
          loading="lazy"
        />
      ) : null}
      {scrim && !poster ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(to top, rgba(0,0,0,0.55) 0%, transparent 55%)',
          }}
        />
      ) : null}
      {children}
    </div>
  );
}
