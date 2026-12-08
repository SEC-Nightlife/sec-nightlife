/**
 * Which phone pushes respect Settings, and which stay on.
 * Master `enabled: false` blocks every push. Discovery toggles do not block
 * payments, tickets, or account alerts.
 */

const ALWAYS_TYPES = new Set([
  'ACCOUNT_SUSPENDED',
  'ACCOUNT_UNSUSPENDED',
  'SAFETY_REPORT_UPDATE',
  'WALLET_SETUP_REMINDER',
  'IDENTITY_VERIFICATION_REMINDER',
  'EVENT_JOINED',
  'VENUE_COMPLIANCE',
  'payment',
  'PAYMENT',
  'REFUND',
  'REVIEW_REMOVED_BY_ADMIN',
]);

const PREF_BY_TYPE = {
  EVENT_INTEREST_REMINDER: 'eventReminders',
  EVENT_REMINDER: 'eventReminders',
  event_reminder: 'eventReminders',
  TABLE_INVITE: 'tableInvitations',
  table_invite: 'tableInvitations',
  TABLE_REQUEST: 'tableInvitations',
  table_request: 'tableInvitations',
  TABLE_APPROVED: 'tableInvitations',
  TABLE_DECLINED: 'tableInvitations',
  TABLE_JOINED: 'tableInvitations',
  TABLE_JOIN_REQUEST: 'tableInvitations',
  JOIN_REQUEST_ACCEPTED: 'tableInvitations',
  table_update: 'tableInvitations',
  table_full: 'tableInvitations',
  TABLE_MESSAGE: 'messages',
  FRIEND_REQUEST: 'friendRequests',
  friend_request: 'friendRequests',
  FRIEND_ACCEPTED: 'friendRequests',
  DIRECT_MESSAGE: 'messages',
  GROUP_MESSAGE: 'messages',
  MESSAGE: 'messages',
  message: 'messages',
  PLATFORM_ANNOUNCEMENT: 'appUpdates',
  VENDOR_LISTING_REMINDER: 'appUpdates',
  VENUE_STAFF_ASSIGNED: 'appUpdates',
  NEARBY_VENUE_EVENT: 'nearbyListings',
  NEARBY_VENUE: 'nearbyListings',
  FRIEND_LISTING: 'friendListings',
  VENUE_FOLLOW: 'promotions',
  VENDOR_REVIEW_RECEIVED: 'promotions',
  USER_REVIEW_RECEIVED: 'promotions',
  VENDOR_INQUIRY_RECEIVED: 'messages',
  VENDOR_INQUIRY_UPDATED: 'messages',
  PROMOTER_EVENT_ASSIGNED: 'messages',
};

/** True when this notification type should reach the phone. */
export function pushAllowedForType(prefs, type) {
  const notifications = prefs && typeof prefs === 'object' ? prefs : {};
  if (notifications.enabled === false) return false;
  if (type && ALWAYS_TYPES.has(type)) return true;
  const key = type ? PREF_BY_TYPE[type] : null;
  if (!key) return true;
  const push = notifications.push && typeof notifications.push === 'object' ? notifications.push : {};
  return push[key] !== false;
}
