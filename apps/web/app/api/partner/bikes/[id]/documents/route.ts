import { NextResponse } from "next/server";
import { getRentalsBookingsModule, istDayEnd } from "@bikie/services";
import { bikeDocumentFieldsSchema } from "@bikie/validation";
import { requirePartnerCapability } from "@/lib/require-role";
import { bikeNotFound } from "@/lib/fleet-responses";
import { detectDocumentMimeType } from "@/lib/file-type";

type Params = { params: Promise<{ id: string }> };

const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

/** ADR-116 — the bike's papers (RC, insurance, PUC, permit). Files are private: each entry
 * carries a link that stops working after a few minutes, never a permanent URL. */
export async function GET(_request: Request, { params }: Params) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const { id } = await params;
  const result = await getRentalsBookingsModule().fleet.listDocuments(session.user.id, id);
  if (!result.ok) return bikeNotFound();
  return NextResponse.json({ documents: result.documents });
}

/**
 * Uploads or replaces one paper. Multipart form: `file` (JPEG, PNG, WebP or PDF, up to 10MB),
 * `type`, and `expiresOn` (YYYY-MM-DD, the last valid day) — required for insurance, PUC and
 * permit, because an expired one stops new bookings for this bike.
 */
export async function POST(request: Request, { params }: Params) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "INVALID_FORM", message: "Send the file as a form upload." }, { status: 400 });

  const fields = bikeDocumentFieldsSchema.safeParse({
    type: form.get("type"),
    expiresOn: (form.get("expiresOn") as string | null) || null,
  });
  if (!fields.success) {
    return NextResponse.json({ error: fields.error.flatten() }, { status: 400 });
  }

  let expiresAt: Date | null = null;
  if (fields.data.expiresOn) {
    expiresAt = istDayEnd(fields.data.expiresOn);
    if (!expiresAt) {
      return NextResponse.json({ error: "INVALID_DATE", message: "Pick a valid expiry date." }, { status: 400 });
    }
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "NO_FILE", message: "Attach a photo or PDF of the paper." }, { status: 400 });
  }
  if (file.size > MAX_SIZE_BYTES) {
    return NextResponse.json({ error: "FILE_TOO_LARGE", message: "The file must be 10MB or smaller." }, { status: 400 });
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const mimeType = detectDocumentMimeType(buffer);
  if (!mimeType) {
    return NextResponse.json(
      { error: "UNSUPPORTED_FILE", message: "Upload a JPEG, PNG, WebP photo or a PDF." },
      { status: 400 },
    );
  }

  const { id } = await params;
  try {
    const result = await getRentalsBookingsModule().fleet.uploadDocument(session.user.id, id, {
      type: fields.data.type,
      expiresAt,
      file: buffer,
      mimeType,
    });
    if (result.ok) return NextResponse.json({ document: result.document }, { status: 201 });
    if (result.reason === "NOT_FOUND") return bikeNotFound();
    return NextResponse.json(
      { error: "EXPIRY_REQUIRED", message: "Add the expiry date printed on this paper." },
      { status: 400 },
    );
  } catch (e) {
    console.error(`BIKE_DOCUMENT_UPLOAD_FAILED bikeId=${id} error=${String(e).slice(0, 200)}`);
    return NextResponse.json({ error: "UPLOAD_FAILED", message: "Upload failed. Try again." }, { status: 500 });
  }
}
