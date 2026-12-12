import { prisma } from './prisma.js';
import { logger } from './logger.js';
import { sendPushToUser, sendPushToTokens } from './pushDelivery.js';
import { pushAllowedForType } from './pushPrefs.js';

const NOTIFICATION_BATCH_SIZE = 500;

function pushPathForNotification(data) {
  if (data.type === 'VENUE_FOLLOW') {
    return data.referenceId ? `/UserProfile?id=${encodeURIComponent(data.referenceId)}` : '/Notifications';
  }
  if (data.type === 'PLATFORM_ANNOUNCEMENT' || data.type === 'VENDOR_LISTING_REMINDER') {
    return typeof data.referenceId === 'string' && data.referenceId.startsWith('/')
      ? data.referenceId
      : data.type === 'VENDOR_LISTING_REMINDER'
        ? '/VendorBusinessSettings'
        : '/Home';
  }
  if (data.type === 'ACCOUNT_SUSPENDED') return '/HelpCenter';
  if (data.type === 'ACCOUNT_UNSUSPENDED') return '/Home';
  if (data.type === 'SAFETY_REPORT_UPDATE') return '/Notifications';
  if (data.referenceType === 'ROUTE' && typeof data.referenceId === 'string' && data.referenceId.startsWith('/')) {
    return data.referenceId;
  }
  if (data.referenceType === 'message' || data.type === 'MESSAGE') return '/Messages';
  if (data.type === 'EVENT_INTEREST_REMINDER' && data.referenceId && !String(data.referenceId).startsWith('/')) {
    return `/EventDetails?id=${encodeURIComponent(data.referenceId)}`;
  }
  if (data.referenceType === 'event' || data.type === 'EVENT_REMINDER') return '/Notifications';
  if (typeof data.referenceId === 'string' && data.referenceId.startsWith('/')) return data.referenceId;
  return '/Notifications';
}

async function maybeSendPush(userId, data) {
  void sendPushToUser(userId, {
    title: data.title,
    body: data.body,
    path: pushPathForNotification(data),
    referenceId: data.referenceId,
    type: data.type,
  }).catch(() => {});
}

export async function createInAppNotification(data, db = prisma) {
  try {
    const row = await db.inAppNotification.create({
      data: {
        userId: data.userId,
        venueId: data.venueId ?? null,
        type: data.type,
        title: data.title,
        body: data.body,
        referenceId: data.referenceId ?? null,
        referenceType: data.referenceType ?? null,
      },
    });
    await maybeSendPush(data.userId, data);
    return row;
  } catch (e) {
    logger?.warn?.('in-app notification create failed', { err: e?.message, data });
    return null;
  }
}

export async function createInAppNotificationsForUsers(userIds, data) {
  const ids = [...new Set((userIds || []).filter(Boolean))];
  if (ids.length === 0) return;
  try {
    await prisma.inAppNotification.createMany({
      data: ids.map((userId) => ({
        userId,
        venueId: data.venueId ?? null,
        type: data.type,
        title: data.title,
        body: data.body,
        referenceId: data.referenceId ?? null,
        referenceType: data.referenceType ?? null,
      })),
    });
  } catch (e) {
    logger?.warn?.('in-app notification createMany failed', { err: e?.message });
  }
}

function announcementRoute(announcement) {
  return typeof announcement?.ctaUrl === 'string' && announcement.ctaUrl.trim().startsWith('/')
    ? announcement.ctaUrl.trim()
    : '/Home';
}

/**
 * Write in-app rows and push one batch of people, then remember how far we got.
 * The publish request starts this. A cron finishes whatever is still open.
 */
export async function deliverPlatformAnnouncement(announcement, { deadlineMs = 12000 } = {}) {
  if (!announcement?.id) return { done: false, processed: 0 };
  const started = Date.now();
  const body = typeof announcement.message === 'string' ? announcement.message.slice(0, 200) : '';
  const referenceId = announcementRoute(announcement);
  const notificationData = {
    type: 'PLATFORM_ANNOUNCEMENT',
    title: announcement.title,
    body,
    referenceId,
    referenceType: 'ROUTE',
  };

  let cursor = announcement.notifyCursor || '';
  let processed = 0;

  try {
    while (Date.now() - started < deadlineMs) {
      const users = await prisma.user.findMany({
        where: {
          deletedAt: null,
          suspendedAt: null,
          ...(cursor ? { id: { gt: cursor } } : {}),
        },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: NOTIFICATION_BATCH_SIZE,
      });
      if (!users.length) {
        await prisma.platformAnnouncement.update({
          where: { id: announcement.id },
          data: { notifyCursor: cursor || null, notifyCompletedAt: new Date() },
        });
        return { done: true, processed };
      }

      const userIds = users.map((u) => u.id);
      const already = await prisma.inAppNotification.findMany({
        where: {
          userId: { in: userIds },
          type: 'PLATFORM_ANNOUNCEMENT',
          title: announcement.title,
          body,
          referenceId,
          createdAt: { gte: announcement.createdAt || new Date(0) },
        },
        select: { userId: true },
      });
      const seen = new Set(already.map((row) => row.userId));
      const freshIds = userIds.filter((id) => !seen.has(id));
      if (freshIds.length) {
        await createInAppNotificationsForUsers(freshIds, notificationData);
      }

      const [tokens, profiles] = await Promise.all([
        prisma.pushDeviceToken.findMany({
          where: { userId: { in: userIds } },
          select: { userId: true, token: true },
        }),
        prisma.userProfile.findMany({
          where: { userId: { in: userIds } },
          select: { userId: true, notificationPrefs: true },
        }),
      ]);
      const blocked = new Set(
        profiles
          .filter((p) => !pushAllowedForType(p.notificationPrefs, 'PLATFORM_ANNOUNCEMENT'))
          .map((p) => p.userId),
      );
      await sendPushToTokens(
        tokens.filter((row) => row.token && !blocked.has(row.userId)).map((row) => row.token),
        { title: announcement.title, body, path: referenceId, type: 'PLATFORM_ANNOUNCEMENT' },
      );

      cursor = users[users.length - 1].id;
      processed += users.length;
      await prisma.platformAnnouncement.update({
        where: { id: announcement.id },
        data: { notifyCursor: cursor },
      });
    }
  } catch (e) {
    logger?.warn?.('platform announcement notification fan-out failed', {
      err: e?.message,
      announcementId: announcement.id,
    });
  }

  logger?.info?.('platform announcement notifications advanced', {
    announcementId: announcement.id,
    processed,
  });
  return { done: false, processed };
}

/** Continue every announcement that has not reached the last account. */
export async function deliverPendingPlatformAnnouncements({ deadlineMs = 45000 } = {}) {
  const pending = await prisma.platformAnnouncement.findMany({
    where: { notifyCompletedAt: null, isActive: true },
    orderBy: { createdAt: 'asc' },
    take: 3,
  });
  const results = [];
  for (const row of pending) {
    results.push({ id: row.id, ...(await deliverPlatformAnnouncement(row, { deadlineMs })) });
  }
  return { announcements: results.length, results };
}

/**
 * Notify all active users when an admin publishes a platform announcement.
 * @param {object} announcement - platform_announcements row
 */
export async function notifyAllUsersPlatformAnnouncement(announcement, _excludeUserId = null) {
  return deliverPlatformAnnouncement(announcement, { deadlineMs: 12000 });
}
