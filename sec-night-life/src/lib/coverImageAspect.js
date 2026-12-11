/** Landscape cover for hosted-table photos and any caller that still wants 16:9. */
export const COVER_IMAGE_ASPECT = 16 / 9;

export const COVER_CROP_DIALOG_PROPS = {
  aspect: COVER_IMAGE_ASPECT,
  maxCropHeight: 'min(85vh, 560px)',
  contentClassName: 'max-w-3xl',
};

/**
 * Event posters and venue covers. The crop matches the file, so Use image
 * keeps the whole picture unless the person zooms in.
 */
export const FIT_IMAGE_CROP_DIALOG_PROPS = {
  fitToImage: true,
  contentClassName: 'max-w-3xl max-h-[94vh] overflow-y-auto',
};

/** Shared card frame so poster rows stay aligned. */
export const POSTER_FRAME_ASPECT = '3 / 4';
