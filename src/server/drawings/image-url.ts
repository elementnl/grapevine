import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { SupabaseConfigurationError } from "@/server/shared/error";

// Drawing ids are sequential, so a bare id would let anyone page through
// today's hidden tree. Each URL carries a signature only the server can make:
// whoever was shown the tree can load its images, and nobody can guess others.
// Signed with the database key, which every environment already has.
function sign(drawingId: number): Buffer {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) {
    throw new SupabaseConfigurationError(
      "Set SUPABASE_SECRET_KEY in the server environment.",
    );
  }
  return createHmac("sha256", secret)
    .update(`drawing-image:${drawingId}`)
    .digest();
}

export function drawingImageUrl(drawingId: number): string {
  return `/api/drawings/${drawingId}/${sign(drawingId).toString("base64url")}`;
}

// The drawing a URL's parts point at, or null if they weren't made here.
export function verifyDrawingImage(id: string, key: string): number | null {
  if (!/^[1-9]\d{0,15}$/.test(id)) {
    return null;
  }
  const drawingId = Number(id);
  const given = Buffer.from(key, "base64url");
  const expected = sign(drawingId);
  return given.length === expected.length && timingSafeEqual(given, expected)
    ? drawingId
    : null;
}
