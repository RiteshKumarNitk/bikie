import { NextRequest, NextResponse } from "next/server";
import { UploadService } from "@bikie/services";
import { requireSession } from "@/lib/require-role";
import { detectImageMimeType } from "@/lib/file-type";

const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10MB
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

// Uploads (bike/trip cover images, profile photos — see apps/web/components/dashboard/ProfileSettings.tsx
// and the trips create/edit pages) go straight to Cloudinary instead of the local filesystem: Vercel's
// serverless functions get a fresh, read-only-except-/tmp filesystem per invocation, so writing to
// `public/uploads` never actually persisted across requests in production.
export async function POST(req: NextRequest) {
  const { error } = await requireSession();
  if (error) return error;

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    if (file.size > MAX_SIZE_BYTES) {
      return NextResponse.json({ error: "File exceeds the 10MB size limit" }, { status: 400 });
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: "Only JPEG, PNG, WebP, and GIF images are allowed" },
        { status: 400 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    const detectedType = detectImageMimeType(buffer);
    if (!detectedType || !ALLOWED_MIME_TYPES.has(detectedType)) {
      return NextResponse.json(
        { error: "File content doesn't match a supported image type" },
        { status: 400 },
      );
    }

    const { url } = await UploadService.uploadImage(buffer, detectedType);
    return NextResponse.json({ url });
  } catch (e: unknown) {
    console.error("Upload error:", e);
    return NextResponse.json({ error: "File upload failed" }, { status: 500 });
  }
}
