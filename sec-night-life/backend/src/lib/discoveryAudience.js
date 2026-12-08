import { distanceKm } from './geo.js';

/** Largest radius a user can save in Settings. The candidate box uses this. */
export const MAX_DISCOVERY_RADIUS_KM = 100;
const DEFAULT_RADIUS_KM = 25;

export function clampDiscoveryRadiusKm(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_RADIUS_KM;
  return Math.min(MAX_DISCOVERY_RADIUS_KM, Math.max(5, n));
}

/** Degrees of latitude/longitude that cover `radiusKm` around a point. */
export function discoveryBoundingBox(lat, lng, radiusKm = MAX_DISCOVERY_RADIUS_KM) {
  const dLat = radiusKm / 111;
  const dLng = radiusKm / (111 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  return {
    latitude: { gte: lat - dLat, lte: lat + dLat },
    longitude: { gte: lng - dLng, lte: lng + dLng },
  };
}

/**
 * True when the listing sits inside this person's saved radius.
 * Location turned off, or no saved point, is not in range.
 */
export function listingInsideUserRadius(listingLat, listingLng, profile) {
  const lat = Number(profile?.latitude);
  const lng = Number(profile?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  const loc = profile?.appPreferences?.location;
  if (loc && loc.useLocation === false) return false;
  const radius = clampDiscoveryRadiusKm(loc?.radiusKm);
  return distanceKm(listingLat, listingLng, lat, lng) <= radius;
}
