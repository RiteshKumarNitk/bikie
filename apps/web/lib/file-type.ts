/** Content sniffing for uploads: never trust the client-supplied `file.type` alone. */

/**
 * Sniffs the actual file content instead of trusting the client-supplied `file.type` alone —
 * a renamed/relabeled file would otherwise sail through the Content-Type allow-list below.
 */
export function detectImageMimeType(buffer: Buffer): string | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  if (buffer.length >= 6 && buffer.toString("ascii", 0, 3) === "GIF") {
    return "image/gif";
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

/** ADR-116 — bike papers: a photo (JPEG, PNG, WebP) or a PDF. */
export function detectDocumentMimeType(buffer: Buffer): string | null {
  if (buffer.length >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-") return "application/pdf";
  const image = detectImageMimeType(buffer);
  return image && image !== "image/gif" ? image : null;
}
