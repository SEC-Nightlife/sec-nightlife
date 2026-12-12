import test from 'node:test';
import assert from 'node:assert/strict';
import { pushAllowedForType } from './pushPrefs.js';

test('master off blocks every push', () => {
  assert.equal(pushAllowedForType({ enabled: false, push: { messages: true } }, 'DIRECT_MESSAGE'), false);
  assert.equal(pushAllowedForType({ enabled: false }, 'EVENT_JOINED'), false);
});

test('discovery toggles do not block payments or account alerts', () => {
  const prefs = { enabled: true, push: { nearbyListings: false, friendListings: false } };
  assert.equal(pushAllowedForType(prefs, 'EVENT_JOINED'), true);
  assert.equal(pushAllowedForType(prefs, 'ACCOUNT_SUSPENDED'), true);
  assert.equal(pushAllowedForType(prefs, 'VENUE_COMPLIANCE'), true);
});

test('category switches block that category only', () => {
  const prefs = {
    enabled: true,
    push: { nearbyListings: false, friendListings: true, messages: false, eventReminders: true },
  };
  assert.equal(pushAllowedForType(prefs, 'NEARBY_VENUE_EVENT'), false);
  assert.equal(pushAllowedForType(prefs, 'NEARBY_VENUE'), false);
  assert.equal(pushAllowedForType(prefs, 'FRIEND_LISTING'), true);
  assert.equal(pushAllowedForType(prefs, 'DIRECT_MESSAGE'), false);
  assert.equal(pushAllowedForType(prefs, 'EVENT_INTEREST_REMINDER'), true);
  assert.equal(pushAllowedForType({ enabled: true, push: { appUpdates: false } }, 'PLATFORM_ANNOUNCEMENT'), true);
  assert.equal(pushAllowedForType({ enabled: false }, 'PLATFORM_ANNOUNCEMENT'), false);
});

test('missing prefs still send', () => {
  assert.equal(pushAllowedForType(null, 'FRIEND_REQUEST'), true);
  assert.equal(pushAllowedForType({}, 'NEARBY_VENUE'), true);
});
