import { logger } from './logger.js';
import { prisma } from './prisma.js';
import { pushAllowedForType } from './pushPrefs.js';

const STALE_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

let messagingPromise = null;

async function getMessaging() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;

  if (!messagingPromise) {
    messagingPromise = (async () => {
      try {
        const admin = await import('firebase-admin');
        const { getApps } = await import('firebase-admin/app');
        if (getApps().length === 0) {
          const serviceAccount = JSON.parse(raw);
          admin.default.initializeApp({
            credential: admin.default.credential.cert(serviceAccount),
          });
        }
        return admin.default.messaging();
      } catch (err) {
        logger.warn('FCM init failed — push delivery disabled', { err: err?.message });
        return null;
      }
    })();
  }

  return messagingPromise;
}

/**
 * Send FCM notification to all registered device tokens for a user.
 * No-op when FIREBASE_SERVICE_ACCOUNT_JSON is unset, the user turned the
 * category off, or the user has no tokens. Dead tokens are removed.
 */
export async function sendPushToUser(userId, { title, body, path = null, referenceId = null, type = null }) {
  if (!userId || !title) return;

  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: { notificationPrefs: true },
  });
  if (!pushAllowedForType(profile?.notificationPrefs, type)) return;

  const messaging = await getMessaging();
  if (!messaging) return;

  const rows = await prisma.pushDeviceToken.findMany({
    where: { userId },
    select: { token: true },
  });
  const tokens = rows.map((r) => r.token).filter(Boolean);
  if (tokens.length === 0) return;

  const data = {};
  if (path) data.path = String(path);
  if (referenceId) data.referenceId = String(referenceId);
  if (type) data.type = String(type);

  try {
    const result = await messaging.sendEachForMulticast({
      tokens,
      notification: { title, body: body || '' },
      data,
      android: { priority: 'high' },
      apns: { payload: { aps: { sound: 'default' } } },
    });

    const stale = [];
    result.responses.forEach((resp, i) => {
      if (!resp.success && STALE_TOKEN_CODES.has(resp.error?.code)) stale.push(tokens[i]);
    });
    if (stale.length) {
      await prisma.pushDeviceToken.deleteMany({ where: { token: { in: stale } } });
    }

    if (result.failureCount > 0) {
      logger.warn('FCM partial failure', {
        userId,
        successCount: result.successCount,
        failureCount: result.failureCount,
        staleTokens: stale.length,
      });
    }
  } catch (err) {
    logger.warn('FCM send failed', { userId, err: err?.message });
  }
}

const MULTICAST_LIMIT = 500;

/** Send one announcement to many device tokens. Caller already applied delivery rules. */
export async function sendPushToTokens(tokens, { title, body, path = null, type = null }) {
  const unique = [...new Set((tokens || []).filter(Boolean))];
  if (!unique.length || !title) return { sent: 0 };
  const messaging = await getMessaging();
  if (!messaging) return { sent: 0 };

  const data = {};
  if (path) data.path = String(path);
  if (type) data.type = String(type);

  let sent = 0;
  for (let i = 0; i < unique.length; i += MULTICAST_LIMIT) {
    const batch = unique.slice(i, i + MULTICAST_LIMIT);
    try {
      const result = await messaging.sendEachForMulticast({
        tokens: batch,
        notification: { title, body: body || '' },
        data,
        android: { priority: 'high' },
        apns: { payload: { aps: { sound: 'default' } } },
      });
      sent += result.successCount || 0;
      const stale = [];
      result.responses.forEach((resp, index) => {
        if (!resp.success && STALE_TOKEN_CODES.has(resp.error?.code)) stale.push(batch[index]);
      });
      if (stale.length) {
        await prisma.pushDeviceToken.deleteMany({ where: { token: { in: stale } } });
      }
    } catch (err) {
      logger.warn('FCM announcement batch failed', { err: err?.message, count: batch.length });
    }
  }
  return { sent };
}
