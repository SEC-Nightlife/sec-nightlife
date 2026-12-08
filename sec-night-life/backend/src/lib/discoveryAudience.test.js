import test from 'node:test';
import assert from 'node:assert/strict';
import { listingInsideUserRadius } from './discoveryAudience.js';

const listing = { lat: -26.0, lng: 28.0 };

test('a saved point inside the user radius is in range', () => {
  const profile = {
    latitude: -26.05,
    longitude: 28.05,
    appPreferences: { location: { useLocation: true, radiusKm: 25 } },
  };
  assert.equal(listingInsideUserRadius(listing.lat, listing.lng, profile), true);
});

test('a point past the user radius is out of range', () => {
  const profile = {
    latitude: -26.5,
    longitude: 28.5,
    appPreferences: { location: { useLocation: true, radiusKm: 10 } },
  };
  assert.equal(listingInsideUserRadius(listing.lat, listing.lng, profile), false);
});

test('location turned off or missing is out of range', () => {
  assert.equal(
    listingInsideUserRadius(listing.lat, listing.lng, {
      latitude: -26.01,
      longitude: 28.01,
      appPreferences: { location: { useLocation: false, radiusKm: 100 } },
    }),
    false,
  );
  assert.equal(
    listingInsideUserRadius(listing.lat, listing.lng, {
      latitude: null,
      longitude: null,
      appPreferences: { location: { useLocation: true, radiusKm: 25 } },
    }),
    false,
  );
});
