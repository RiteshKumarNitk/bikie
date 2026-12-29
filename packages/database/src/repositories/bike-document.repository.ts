import { prisma } from "../client";

type DocumentType = "RC" | "INSURANCE" | "PUC" | "PERMIT";

/** ADR-116 — a bike paper's record. The file itself is a private Cloudinary asset; callers turn
 * `filePublicId` into a short-lived link for the owner or an admin, never for a rider. */
export type BikeDocumentRecord = {
  id: string;
  type: DocumentType;
  filePublicId: string;
  fileFormat: string;
  expiresAt: string | null;
  updatedAt: string;
};

function toRecord(doc: {
  id: string;
  type: DocumentType;
  filePublicId: string;
  fileFormat: string;
  expiresAt: Date | null;
  updatedAt: Date;
}): BikeDocumentRecord {
  return {
    id: doc.id,
    type: doc.type,
    filePublicId: doc.filePublicId,
    fileFormat: doc.fileFormat,
    expiresAt: doc.expiresAt ? doc.expiresAt.toISOString() : null,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export async function listDocumentsForBike(bikeId: string): Promise<BikeDocumentRecord[]> {
  const docs = await prisma.bikeDocument.findMany({ where: { bikeId }, orderBy: { type: "asc" } });
  return docs.map(toRecord);
}

/** One paper per type per bike: uploading a new insurance replaces the old record. Returns the
 * replaced file's public id (if any) so the caller can delete the old file. */
export async function upsertDocument(params: {
  bikeId: string;
  type: DocumentType;
  filePublicId: string;
  fileFormat: string;
  expiresAt: Date | null;
}): Promise<{ document: BikeDocumentRecord; replacedPublicId: string | null }> {
  const existing = await prisma.bikeDocument.findUnique({
    where: { bikeId_type: { bikeId: params.bikeId, type: params.type } },
    select: { filePublicId: true },
  });
  const doc = await prisma.bikeDocument.upsert({
    where: { bikeId_type: { bikeId: params.bikeId, type: params.type } },
    create: params,
    // ADR-117: a new paper restarts the 15-day expiry reminder.
    update: {
      filePublicId: params.filePublicId,
      fileFormat: params.fileFormat,
      expiresAt: params.expiresAt,
      expiryReminderAt: null,
    },
  });
  const replacedPublicId =
    existing && existing.filePublicId !== params.filePublicId ? existing.filePublicId : null;
  return { document: toRecord(doc), replacedPublicId };
}

export async function findDocument(bikeId: string, type: DocumentType): Promise<BikeDocumentRecord | null> {
  const doc = await prisma.bikeDocument.findUnique({ where: { bikeId_type: { bikeId, type } } });
  return doc ? toRecord(doc) : null;
}

/** Returns the deleted file's public id, or null when there was nothing to delete. */
export async function deleteDocument(bikeId: string, type: DocumentType): Promise<string | null> {
  const doc = await prisma.bikeDocument.findUnique({ where: { bikeId_type: { bikeId, type } } });
  if (!doc) return null;
  await prisma.bikeDocument.deleteMany({ where: { id: doc.id } });
  return doc.filePublicId;
}

/** ADR-117 — papers (INSURANCE, PUC, PERMIT) that expire after `now` but by `until`, whose owner
 * hasn't been reminded yet. */
export async function findDueExpiryReminders(now: Date, until: Date, limit = 200) {
  const docs = await prisma.bikeDocument.findMany({
    where: {
      type: { in: ["INSURANCE", "PUC", "PERMIT"] },
      expiresAt: { gt: now, lte: until },
      expiryReminderAt: null,
      bike: { ownerId: { not: null } },
    },
    take: limit,
    orderBy: { expiresAt: "asc" },
    select: { id: true, type: true, expiresAt: true, bike: { select: { id: true, name: true, ownerId: true } } },
  });
  return docs.map((d) => ({
    id: d.id,
    type: d.type,
    expiresAt: d.expiresAt!,
    bikeId: d.bike.id,
    bikeName: d.bike.name,
    ownerId: d.bike.ownerId!,
  }));
}

/** ADR-117 — marks the reminder sent; false if another run already did (send nothing then). */
export async function claimExpiryReminder(id: string, now: Date): Promise<boolean> {
  const { count } = await prisma.bikeDocument.updateMany({
    where: { id, expiryReminderAt: null },
    data: { expiryReminderAt: now },
  });
  return count === 1;
}
