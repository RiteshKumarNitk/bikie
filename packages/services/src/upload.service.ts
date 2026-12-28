import { v2 as cloudinary } from "cloudinary";

let configured = false;
function ensureConfigured() {
  if (configured) return;
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  configured = true;
}

export const UploadService = {
  /**
   * Uploads an already-validated image buffer to Cloudinary (see apps/web/app/api/upload/route.ts
   * for the MIME/size/magic-byte checks that must happen before this is called — this service
   * assumes its input is trusted, matching the layering rule of Route Handler owning input
   * validation and Service owning the actual side effect).
   */
  async uploadImage(buffer: Buffer, mimeType: string, folder = "bikie/uploads"): Promise<{ url: string; publicId: string }> {
    ensureConfigured();
    const dataUri = `data:${mimeType};base64,${buffer.toString("base64")}`;
    const result = await cloudinary.uploader.upload(dataUri, {
      folder,
      resource_type: "image",
    });
    return { url: result.secure_url, publicId: result.public_id };
  },

  /**
   * ADR-116 — stores a private file (bike papers: RC, insurance, PUC, permit). Uploaded as an
   * "authenticated" Cloudinary asset, so its normal delivery URL doesn't work without a signature;
   * only `privateDownloadUrl` below gives access. Returns the public id and format to store; no
   * URL is returned on purpose.
   */
  async uploadPrivateFile(
    buffer: Buffer,
    mimeType: string,
    folder = "bikie/private/bike-documents",
  ): Promise<{ publicId: string; format: string }> {
    ensureConfigured();
    const dataUri = `data:${mimeType};base64,${buffer.toString("base64")}`;
    const result = await cloudinary.uploader.upload(dataUri, {
      folder,
      resource_type: "image",
      type: "authenticated",
    });
    return { publicId: result.public_id, format: result.format };
  },

  /** ADR-116 — a download link for a private file that stops working after `expiresInSeconds`. */
  privateDownloadUrl(publicId: string, format: string, expiresInSeconds = 300): string {
    ensureConfigured();
    return cloudinary.utils.private_download_url(publicId, format, {
      resource_type: "image",
      type: "authenticated",
      expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
    });
  },

  /** ADR-116 — best-effort removal of a replaced or deleted private file. */
  async deletePrivateFile(publicId: string): Promise<void> {
    ensureConfigured();
    await cloudinary.uploader.destroy(publicId, { resource_type: "image", type: "authenticated" });
  },
};
