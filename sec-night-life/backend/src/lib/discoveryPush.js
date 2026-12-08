import { prisma } from './prisma.js';
import { logger } from './logger.js';
import { sendPushToUser } from './pushDelivery.js';
import { discoveryBoundingBox, listingInsideUserRadius, MAX_DISCOVERY_RADIUS_KM } from './discoveryAudience.js';

const BATCH = 500;

const ACTIVE_USER = { deletedAt: null, suspendedAt: null };

function schedule(work) {
  setImmediate(() => {
    Promise.resolve()
      .then(work)
      .catch((err) => logger.warn('discovery push failed', { err: err?.message }));
  });
}

function displayName(user) {
  const username = user?.userProfile?.username || user?.username;
  if (username) return `@${username}`;
  const full = String(user?.fullName || '').trim();
  return full || 'A friend';
}

async function profilesInRadius(lat, lng, excludeUserIds) {
  const box = discoveryBoundingBox(lat, lng, MAX_DISCOVERY_RADIUS_KM);
  const rows = await prisma.userProfile.findMany({
    where: {
      deletedAt: null,
      latitude: box.latitude,
      longitude: box.longitude,
      ...(excludeUserIds.length ? { userId: { notIn: excludeUserIds } } : {}),
      user: ACTIVE_USER,
    },
    select: {
      userId: true,
      latitude: true,
      longitude: true,
      appPreferences: true,
    },
  });
  return rows.filter((row) => listingInsideUserRadius(lat, lng, row)).map((row) => row.userId);
}

async function followerIds(venueId, excludeUserIds) {
  const rows = await prisma.userProfile.findMany({
    where: {
      deletedAt: null,
      followedVenues: { has: venueId },
      ...(excludeUserIds.length ? { userId: { notIn: excludeUserIds } } : {}),
      user: ACTIVE_USER,
    },
    select: { userId: true },
  });
  return rows.map((row) => row.userId);
}

async function friendIdsInRadius(hostUserId, lat, lng) {
  const friendships = await prisma.friendship.findMany({
    where: {
      status: 'ACCEPTED',
      OR: [{ requesterId: hostUserId }, { receiverId: hostUserId }],
    },
    select: { requesterId: true, receiverId: true },
  });
  const ids = friendships.map((row) => (row.requesterId === hostUserId ? row.receiverId : row.requesterId));
  const unique = [...new Set(ids)].filter((id) => id && id !== hostUserId);
  if (!unique.length) return [];
  const profiles = await prisma.userProfile.findMany({
    where: {
      userId: { in: unique },
      deletedAt: null,
      user: ACTIVE_USER,
    },
    select: {
      userId: true,
      latitude: true,
      longitude: true,
      appPreferences: true,
    },
  });
  return profiles.filter((row) => listingInsideUserRadius(lat, lng, row)).map((row) => row.userId);
}

async function deliver(userIds, { kind, entityId, type, title, body, path }) {
  const ids = [...new Set((userIds || []).filter(Boolean))];
  if (!ids.length) return 0;
  let sent = 0;
  for (let i = 0; i < ids.length; i += BATCH) {
    const batch = ids.slice(i, i + BATCH);
    const claimed = [];
    for (const userId of batch) {
      try {
        await prisma.discoveryPushSent.create({
          data: { userId, kind, entityId },
        });
        claimed.push(userId);
      } catch (err) {
        if (err?.code !== 'P2002') {
          logger.warn('discovery push claim failed', { userId, kind, entityId, err: err?.message });
        }
      }
    }
    if (!claimed.length) continue;
    try {
      await prisma.inAppNotification.createMany({
        data: claimed.map((userId) => ({
          userId,
          type,
          title,
          body,
          referenceId: path,
          referenceType: 'ROUTE',
        })),
      });
    } catch (err) {
      await prisma.discoveryPushSent.deleteMany({
        where: { userId: { in: claimed }, kind, entityId },
      });
      throw err;
    }
    for (const userId of claimed) {
      void sendPushToUser(userId, { title, body, path, referenceId: path, type }).catch(() => {});
    }
    sent += claimed.length;
  }
  return sent;
}

async function notifyVenueEvent(eventId) {
  const event = await prisma.event.findFirst({
    where: { id: String(eventId), deletedAt: null, status: 'published' },
    select: {
      id: true,
      title: true,
      venueId: true,
      venue: {
        select: { id: true, name: true, ownerUserId: true, latitude: true, longitude: true },
      },
    },
  });
  const venue = event?.venue;
  if (!event || !venue) return;
  const exclude = [venue.ownerUserId];
  const followers = await followerIds(venue.id, exclude);
  let nearby = [];
  if (venue.latitude != null && venue.longitude != null) {
    nearby = await profilesInRadius(venue.latitude, venue.longitude, exclude);
  }
  const title = 'New event near you';
  const body = `${event.title} at ${venue.name}`;
  const path = `/EventDetails?id=${encodeURIComponent(event.id)}`;
  await deliver([...nearby, ...followers], {
    kind: 'VENUE_EVENT',
    entityId: event.id,
    type: 'NEARBY_VENUE_EVENT',
    title,
    body,
    path,
  });
}

async function notifyHouseParty(partyId) {
  const party = await prisma.houseParty.findFirst({
    where: { id: String(partyId), status: 'PUBLISHED' },
    select: {
      id: true,
      title: true,
      hostUserId: true,
      latitude: true,
      longitude: true,
      host: { select: { fullName: true, username: true, userProfile: { select: { username: true } } } },
    },
  });
  if (!party || party.latitude == null || party.longitude == null) return;
  const friends = await friendIdsInRadius(party.hostUserId, party.latitude, party.longitude);
  const path = `/HouseParty?id=${encodeURIComponent(party.id)}`;
  await deliver(friends, {
    kind: 'FRIEND_LISTING',
    entityId: party.id,
    type: 'FRIEND_LISTING',
    title: 'A friend listed a party near you',
    body: `${displayName(party.host)} listed ${party.title}`,
    path,
  });
}

async function notifyHostedTable(hostedTableId) {
  const table = await prisma.hostedTable.findFirst({
    where: { id: String(hostedTableId), status: 'ACTIVE', isPublic: true },
    select: {
      id: true,
      tableName: true,
      hostUserId: true,
      listingSurface: true,
      latitude: true,
      longitude: true,
      event: { select: { venue: { select: { latitude: true, longitude: true } } } },
      host: { select: { fullName: true, username: true, userProfile: { select: { username: true } } } },
    },
  });
  if (!table) return;
  const lat = table.latitude ?? table.event?.venue?.latitude ?? null;
  const lng = table.longitude ?? table.event?.venue?.longitude ?? null;
  if (lat == null || lng == null) return;
  const friends = await friendIdsInRadius(table.hostUserId, lat, lng);
  const asEvent = table.listingSurface === 'EVENT';
  const path = asEvent
    ? `/EventDetails?id=${encodeURIComponent(table.id)}&source=hosted`
    : `/TableDetails?id=${encodeURIComponent(table.id)}&source=hosted`;
  await deliver(friends, {
    kind: 'FRIEND_LISTING',
    entityId: table.id,
    type: 'FRIEND_LISTING',
    title: asEvent ? 'A friend listed an event near you' : 'A friend listed a table near you',
    body: `${displayName(table.host)} listed ${table.tableName}`,
    path,
  });
}

async function notifyVenueApproved(venueId) {
  const venue = await prisma.venue.findFirst({
    where: { id: String(venueId), deletedAt: null, complianceStatus: 'approved' },
    select: { id: true, name: true, ownerUserId: true, latitude: true, longitude: true },
  });
  if (!venue || venue.latitude == null || venue.longitude == null) return;
  const nearby = await profilesInRadius(venue.latitude, venue.longitude, [venue.ownerUserId]);
  await deliver(nearby, {
    kind: 'VENUE_APPROVED',
    entityId: venue.id,
    type: 'NEARBY_VENUE',
    title: 'New venue near you',
    body: venue.name,
    path: `/VenueProfile?id=${encodeURIComponent(venue.id)}`,
  });
}

export function scheduleVenueEventPush(eventId) {
  if (!eventId) return;
  schedule(() => notifyVenueEvent(eventId));
}

export function scheduleFriendHousePartyPush(partyId) {
  if (!partyId) return;
  schedule(() => notifyHouseParty(partyId));
}

export function scheduleFriendHostedTablePush(hostedTableId) {
  if (!hostedTableId) return;
  schedule(() => notifyHostedTable(hostedTableId));
}

export function scheduleVenueApprovedPush(venueId) {
  if (!venueId) return;
  schedule(() => notifyVenueApproved(venueId));
}
