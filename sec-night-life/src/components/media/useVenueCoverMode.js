import { useRef, useState } from 'react';

/** Square and portrait artwork. Wider photos keep the landscape card. */
export const VENUE_POSTER_MAX_RATIO = 1.15;
/** Existing covers were cropped to 16:9 (about 1.78). */
export const VENUE_LEGACY_MIN_RATIO = 1.55;
export const VENUE_LEGACY_MAX_RATIO = 2.05;

export function venueCoverMode(ratio) {
  if (ratio == null || !Number.isFinite(ratio) || ratio <= 0) return 'legacy';
  if (ratio < VENUE_POSTER_MAX_RATIO) return 'poster';
  if (ratio >= VENUE_LEGACY_MIN_RATIO && ratio <= VENUE_LEGACY_MAX_RATIO) return 'legacy';
  return 'landscape-fit';
}

/** legacy: filled 16:9. landscape-fit: same 16:9 card, full image. poster: the file's own ratio. */
export function useVenueCoverMode(src) {
  const [ratio, setRatio] = useState(null);
  const srcRef = useRef(src);
  if (srcRef.current !== src) {
    srcRef.current = src;
    setRatio(null);
  }

  const read = (img) => {
    const width = img?.naturalWidth;
    const height = img?.naturalHeight;
    if (width && height) setRatio(width / height);
  };

  return {
    mode: venueCoverMode(ratio),
    ratio,
    ref: (node) => {
      if (node?.complete) read(node);
    },
    onLoad: (event) => read(event.currentTarget),
  };
}
