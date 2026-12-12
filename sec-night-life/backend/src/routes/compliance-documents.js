import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { sendEmail } from '../lib/email.js';
import { notifyAdmins } from '../lib/adminNotify.js';
import { authenticateToken } from '../middleware/auth.js';
import { requireComplianceReviewer, requireSuperAdmin } from '../middleware/complianceReviewer.js';
import { auditFromReq } from '../lib/audit.js';
import { signCloudinaryUrl, privateDownloadUrl } from '../lib/cloudinarySignedUrl.js';

const router = Router();

const REQUIRED_DOC_TYPES = [
  'LIQUOR_LICENCE',
  'BUSINESS_REGISTRATION',
  'HEALTH_CERTIFICATE',
  'TAX_CLEARANCE',
];

const documentTypeSchema = z.enum([
  'LIQUOR_LICENCE',
  'BUSINESS_REGISTRATION',
  'HEALTH_CERTIFICATE',
  'TAX_CLEARANCE',
  'OTHER',
]);

const documentStatusSchema = z.enum(['PENDING', 'APPROVED', 'REJECTED']);

/**
 * Sets venue isVerified + complianceStatus from latest docs per type:
 * all four required types APPROVED. OTHER uploads are ignored.
 */
async function recomputeVenueComplianceFromDocuments(venueId) {
  const requiredDocsLatestFirst = await prisma.complianceDocument.findMany({
    where: { venueId, documentType: { in: REQUIRED_DOC_TYPES } },
    orderBy: { uploadedAt: 'desc' },
    select: { documentType: true, status: true }
  });

  const latestByType = new Map();
  for (const d of requiredDocsLatestFirst) {
    if (!latestByType.has(d.documentType)) latestByType.set(d.documentType, d.status);
  }

  const allRequiredApproved = REQUIRED_DOC_TYPES.every(
    (t) => latestByType.get(t) === 'APPROVED'
  );

  const complete = allRequiredApproved;

  await prisma.venue.update({
    where: { id: venueId },
    data: {
      isVerified: complete,
      complianceStatus: complete ? 'approved' : 'pending'
    }
  });
}

function normalizeEmail(email) {
  return (email || '').trim().toLowerCase();
}

function isSuperAdminUser({ role, email, superAdminEmail }) {
  return role === 'SUPER_ADMIN' || (role === 'ADMIN' && superAdminEmail && normalizeEmail(email) === superAdminEmail);
}

function getAppReviewLink({ venueId }) {
  const query = venueId
    ? `?tab=compliance-documents&venueId=${encodeURIComponent(venueId)}`
    : '?tab=compliance-documents';
  const appUrl = process.env.APP_URL;
  if (!appUrl) return `/AdminDashboard${query}`;
  return `${appUrl}/AdminDashboard${query}`;
}

function fileUrlLooksLikeCloudinary(fileUrl, cloudName) {
  if (!fileUrl || !cloudName) return false;
  const prefix = `https://res.cloudinary.com/${cloudName}/`;
  return fileUrl.startsWith(prefix);
}

// Business: get latest compliance status per type for the venue (latest by uploadedAt)
router.get('/venue/:venueId/latest', authenticateToken, async (req, res, next) => {
  try {
    const { venueId } = z.object({ venueId: z.string().min(1) }).parse(req.params);

    const venue = await prisma.venue.findFirst({
      where: { id: venueId, deletedAt: null },
      select: { id: true, ownerUserId: true }
    });
    if (!venue) return res.status(404).json({ error: 'Venue not found' });
    if (venue.ownerUserId !== req.userId) return res.status(403).json({ error: 'Not authorized' });

    const docs = await prisma.complianceDocument.findMany({
      where: { venueId: venue.id, documentType: { in: REQUIRED_DOC_TYPES } },
      orderBy: { uploadedAt: 'desc' },
      select: {
        id: true,
        documentType: true,
        status: true,
        rejectionReason: true,
        uploadedAt: true,
      }
    });

    const latestByType = new Map();
    for (const doc of docs) {
      if (!latestByType.has(doc.documentType)) latestByType.set(doc.documentType, doc);
      if (latestByType.size >= REQUIRED_DOC_TYPES.length) break;
    }

    const result = {
      documents: REQUIRED_DOC_TYPES.map((type) => {
        const doc = latestByType.get(type) || null;
        return {
          documentType: type,
          status: doc?.status || 'PENDING',
          rejectionReason: doc?.rejectionReason || null,
          uploadedAt: doc?.uploadedAt || null,
          id: doc?.id || null,
        };
      })
    };

    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Current user capabilities for compliance review (used by the UI)
router.get('/me/access', authenticateToken, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { email: true, role: true }
    });
    if (!user) return res.status(401).json({ error: 'Account not found' });

    const superAdminEmail = normalizeEmail(process.env.SUPER_ADMIN_EMAIL);
    const userEmail = normalizeEmail(user.email);

    const isSuperAdmin = isSuperAdminUser({ role: user.role, email: userEmail, superAdminEmail });
    if (isSuperAdmin) return res.json({ canReview: true, isSuperAdmin: true });

    const delegate = await prisma.adminDashboardDelegate.findFirst({
      where: { isActive: true, email: userEmail },
    });
    if (delegate) return res.json({ canReview: true, isSuperAdmin: false });

    const reviewer = await prisma.adminReviewer.findFirst({
      where: { isActive: true, email: userEmail }
    });

    return res.json({ canReview: !!reviewer, isSuperAdmin: false });
  } catch (err) {
    next(err);
  }
});

// Business: upload a new document (Cloudinary upload already done by frontend)
router.post('/', authenticateToken, async (req, res, next) => {
  try {
    const schema = z.object({
      venueId: z.string().min(1),
      documentType: documentTypeSchema,
      fileUrl: z.string().url(),
      fileName: z.string().min(1).max(300),
    });

    const { venueId, documentType, fileUrl, fileName } = schema.parse(req.body);

    const venue = await prisma.venue.findFirst({
      where: { id: venueId, deletedAt: null },
      select: { id: true, ownerUserId: true, name: true }
    });
    if (!venue) return res.status(404).json({ error: 'Venue not found' });
    if (venue.ownerUserId !== req.userId) return res.status(403).json({ error: 'Not authorized' });

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    if (!fileUrlLooksLikeCloudinary(fileUrl, cloudName)) {
      return res.status(400).json({ error: 'Invalid file URL (must be Cloudinary)' });
    }

    const created = await prisma.complianceDocument.create({
      data: {
        venueId: venue.id,
        documentType,
        fileUrl,
        fileName,
        status: 'PENDING',
      }
    });

    await recomputeVenueComplianceFromDocuments(venue.id);

    const docLabel = documentType
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (m) => m.toUpperCase());

    notifyAdmins({
      subject: `New compliance document pending review — ${venue.name}`,
      body: `A new compliance document is pending review.

Venue: ${venue.name}
Document: ${docLabel}`,
      dashboardTab: 'compliance-documents',
      ctaLabel: 'Review document',
    }).catch(() => {});


    res.status(201).json({ success: true, complianceDocument: created });
  } catch (err) {
    next(err);
  }
});

// Admin/Reviewer: approve/reject
router.patch('/:id/review', authenticateToken, requireComplianceReviewer, async (req, res, next) => {
  try {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    const { status, rejectionReason } = z.object({
      status: documentStatusSchema,
      rejectionReason: z.string().max(1000).optional().nullable(),
    }).parse(req.body);

    if (status === 'REJECTED') {
      const reason = (rejectionReason || '').trim();
      if (!reason) return res.status(400).json({ error: 'rejectionReason is required when rejecting' });
    }

    const doc = await prisma.complianceDocument.findUnique({
      where: { id },
      include: { venue: { select: { id: true, ownerUserId: true, name: true, deletedAt: true } } }
    });
    if (!doc || doc.venue.deletedAt) return res.status(404).json({ error: 'Document not found' });

    // SECURITY: venue owners cannot approve/reject their own docs (prevents self-approval).
    // Super admins may review their own venue for operations/testing.
    if (doc.venue.ownerUserId === req.userId) {
      const actor = await prisma.user.findUnique({
        where: { id: req.userId },
        select: { email: true, role: true }
      });
      const superAdminEmail = normalizeEmail(process.env.SUPER_ADMIN_EMAIL);
      const isSuperAdmin = actor && isSuperAdminUser({
        role: actor.role,
        email: normalizeEmail(actor.email),
        superAdminEmail
      });
      if (!isSuperAdmin) {
        return res.status(403).json({ error: 'Not authorized to review your own venue documents' });
      }
    }

    const reviewed = await prisma.complianceDocument.update({
      where: { id: doc.id },
      data: {
        status,
        rejectionReason: status === 'REJECTED' ? (rejectionReason || '').trim() : null,
        reviewedAt: new Date(),
        reviewedBy: req.userId,
      }
    });

    await recomputeVenueComplianceFromDocuments(doc.venueId);

    await auditFromReq(req, {
      userId: req.userId,
      action: `COMPLIANCE_DOCUMENT_${status}`,
      entityType: 'compliance_document',
      entityId: reviewed.id,
      metadata: {
        venueId: doc.venueId,
        venueName: doc.venue.name,
        documentType: doc.documentType,
        reviewedBy: req.userId,
        rejectionReason: status === 'REJECTED' ? (rejectionReason || '').trim() : null,
      }
    });

    // Email business owner
    const businessOwner = await prisma.user.findUnique({
      where: { id: doc.venue.ownerUserId },
      select: { email: true }
    });

    const docLabel = doc.documentType
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (m) => m.toUpperCase());

    const to = businessOwner?.email;
    if (to) {
      if (status === 'APPROVED') {
        await sendEmail({
          to,
          subject: `Your ${docLabel} has been approved`,
          text: `Your ${docLabel} has been approved.`,
          html: `<p>Your <strong>${docLabel}</strong> has been approved.</p>`,
        });
      } else if (status === 'REJECTED') {
        const reason = (rejectionReason || '').trim();
        await sendEmail({
          to,
          subject: `Your ${docLabel} was rejected`,
          text: `Your ${docLabel} was rejected.\n\nReason: ${reason}\n\nPlease re-upload.`,
          html: `<p>Your <strong>${docLabel}</strong> was rejected.</p><p>Reason: <em>${reason}</em></p><p>Please re-upload.</p>`,
        });
      }
    }

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// Compliance admin file access (proxy Cloudinary with fresh signed URL).
// This avoids stale signed Cloudinary URLs stored in the DB returning HTTP 401.
router.get('/:id/file', authenticateToken, requireComplianceReviewer, async (req, res, next) => {
  try {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);

    const doc = await prisma.complianceDocument.findUnique({
      where: { id },
      select: { id: true, fileUrl: true, fileName: true }
    });
    if (!doc || !doc.fileUrl) return res.status(404).json({ error: 'Document not found' });

    if (!ensureCloudinaryConfigured()) {
      return res.redirect(doc.fileUrl);
    }

    const signedUrl = signCloudinaryUrl(doc.fileUrl);
    if (!signedUrl) {
      return res.redirect(doc.fileUrl);
    }

    return res.redirect(signedUrl);
  } catch (err) {
    next(err);
  }
});

// Super admin: manage active reviewers
router.get('/admin/reviewers', authenticateToken, requireSuperAdmin, async (req, res, next) => {
  try {
    const reviewers = await prisma.adminReviewer.findMany({
      orderBy: { addedAt: 'desc' }
    });
    res.json({ reviewers });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/reviewers', authenticateToken, requireSuperAdmin, async (req, res, next) => {
  try {
    const { email, name } = z.object({
      email: z.string().email(),
      name: z.string().min(1).max(200),
    }).parse(req.body);

    const created = await prisma.adminReviewer.create({
      data: {
        email: normalizeEmail(email),
        name,
        isActive: true,
        addedByUserId: req.userId,
      }
    });

    const reviewLink = getAppReviewLink({});

    await sendEmail({
      to: created.email,
      subject: 'You now have access to review compliance documents',
      text: `Hi ${created.name},\n\nYou have been added as a compliance reviewer for SEC Nightlife.\n\nOpen the review page here: ${reviewLink}`,
      html: `
        <div style="font-family:sans-serif;max-width:480px;margin:0 auto;">
          <h2 style="color:#000;background:#111;padding:16px;margin:0 0 12px;">SEC Nightlife</h2>
          <div style="padding:16px;background:#1a1a1a;color:#e0e0e0;border-radius:12px;">
            <p style="margin:0 0 8px;">Hi <strong>${created.name}</strong>,</p>
            <p style="margin:0 0 12px;">You have been added as a compliance reviewer and can now approve or reject submitted business documents.</p>
            <a href="${reviewLink}" style="display:inline-block;padding:12px 18px;background:#fff;color:#000;font-weight:700;border-radius:8px;text-decoration:none;">Open review page</a>
          </div>
        </div>
      `
    });

    await auditFromReq(req, {
      userId: req.userId,
      action: 'ADMIN_REVIEWER_CREATED',
      entityType: 'admin_reviewer',
      entityId: created.id,
      metadata: { reviewerEmail: created.email, reviewerName: created.name }
    });

    res.status(201).json({ reviewer: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/admin/reviewers/:reviewerId', authenticateToken, requireSuperAdmin, async (req, res, next) => {
  try {
    const { reviewerId } = z.object({ reviewerId: z.string().min(1) }).parse(req.params);
    const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);

    const updated = await prisma.adminReviewer.update({
      where: { id: reviewerId },
      data: { isActive }
    });

    await auditFromReq(req, {
      userId: req.userId,
      action: isActive ? 'ADMIN_REVIEWER_REACTIVATED' : 'ADMIN_REVIEWER_DEACTIVATED',
      entityType: 'admin_reviewer',
      entityId: updated.id,
      metadata: { reviewerEmail: updated.email, reviewerName: updated.name, isActive }
    });

    res.json({ reviewer: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/admin/reviewers/:reviewerId', authenticateToken, requireSuperAdmin, async (req, res, next) => {
  try {
    const { reviewerId } = z.object({ reviewerId: z.string().min(1) }).parse(req.params);

    const existing = await prisma.adminReviewer.findUnique({ where: { id: reviewerId } });
    if (!existing) return res.status(404).json({ error: 'Reviewer not found' });

    await prisma.adminReviewer.delete({ where: { id: reviewerId } });

    await auditFromReq(req, {
      userId: req.userId,
      action: 'ADMIN_REVIEWER_DELETED',
      entityType: 'admin_reviewer',
      entityId: reviewerId,
      metadata: { reviewerEmail: existing.email, reviewerName: existing.name }
    });

    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

// Super admin & active reviewer: pending documents list (flat; frontend can group by venue)
router.get('/admin/pending-documents', authenticateToken, requireComplianceReviewer, async (req, res, next) => {
  try {
    const venues = await prisma.venue.findMany({
      where: { deletedAt: null, complianceStatus: { not: 'approved' } },
      select: { id: true, name: true, ownerUserId: true },
      orderBy: { name: 'asc' },
      take: 200,
    });
    const venueIds = venues.map((v) => v.id);
    const docs = venueIds.length
      ? await prisma.complianceDocument.findMany({
          where: { venueId: { in: venueIds }, documentType: { in: REQUIRED_DOC_TYPES } },
          orderBy: { uploadedAt: 'desc' },
        })
      : [];

    const latestByVenueType = new Map();
    for (const doc of docs) {
      const key = `${doc.venueId}:${doc.documentType}`;
      if (!latestByVenueType.has(key)) latestByVenueType.set(key, doc);
    }

    const ownerIds = Array.from(new Set(venues.map((v) => v.ownerUserId))).filter(Boolean);
    const owners = ownerIds.length
      ? await prisma.user.findMany({
          where: { id: { in: ownerIds } },
          select: { id: true, email: true, fullName: true },
        })
      : [];
    const ownersById = new Map(owners.map((o) => [o.id, o]));

    const shapeDoc = (doc, venue, owner) => {
      const isCloudinary = fileUrlLooksLikeCloudinary(doc.fileUrl, process.env.CLOUDINARY_CLOUD_NAME);
      return {
        id: doc.id,
        documentType: doc.documentType,
        status: doc.status,
        uploadedAt: doc.uploadedAt,
        fileUrl: doc.fileUrl,
        signedFileUrl: isCloudinary ? signCloudinaryUrl(doc.fileUrl) : null,
        downloadUrl: isCloudinary ? privateDownloadUrl(doc.fileUrl) : null,
        fileName: doc.fileName,
        rejectionReason: doc.rejectionReason,
        venue: {
          id: venue.id,
          name: venue.name,
          owner: owner
            ? { id: owner.id, email: owner.email, fullName: owner.fullName }
            : { id: venue.ownerUserId },
        },
      };
    };

    const venueReviews = venues.map((venue) => {
      const owner = ownersById.get(venue.ownerUserId);
      const documents = REQUIRED_DOC_TYPES.map((type) => {
        const doc = latestByVenueType.get(`${venue.id}:${type}`);
        if (!doc) {
          return {
            id: null,
            documentType: type,
            status: 'MISSING',
            uploadedAt: null,
            fileUrl: null,
            signedFileUrl: null,
            downloadUrl: null,
            fileName: null,
            rejectionReason: null,
          };
        }
        const shaped = shapeDoc(doc, venue, owner);
        return {
          id: shaped.id,
          documentType: shaped.documentType,
          status: shaped.status,
          uploadedAt: shaped.uploadedAt,
          fileUrl: shaped.fileUrl,
          signedFileUrl: shaped.signedFileUrl,
          downloadUrl: shaped.downloadUrl,
          fileName: shaped.fileName,
          rejectionReason: shaped.rejectionReason,
        };
      });
      return {
        venue: {
          id: venue.id,
          name: venue.name,
          owner: owner
            ? { id: owner.id, email: owner.email, fullName: owner.fullName }
            : { id: venue.ownerUserId },
        },
        documents,
      };
    });

    const pendingDocuments = [];
    for (const group of venueReviews) {
      for (const doc of group.documents) {
        if (doc.status === 'PENDING' && doc.id) {
          pendingDocuments.push({ ...doc, venue: group.venue });
        }
      }
    }

    res.json({ pendingDocuments, venueReviews });
  } catch (err) {
    next(err);
  }
});

export default router;

