import "server-only";

import { createCanvas } from "@napi-rs/canvas";

import { paintDrawing } from "@/components/paint-drawing";
import { DRAWING_IMAGE_QUALITY, DRAWING_SIZE } from "@/constants/drawing";
import { unpackDrawing } from "@/server/drawings/storage";
import { getSupabaseAdminClient } from "@/server/shared/supabase";
import type { DrawingData } from "@/types/drawing";

// Paints with the same code as the browser's canvas, paint-bucket fills
// included, so an image matches what its player drew.
export async function renderDrawing(
  drawing: DrawingData,
): Promise<Uint8Array<ArrayBuffer>> {
  const canvas = createCanvas(DRAWING_SIZE, DRAWING_SIZE);
  // The same 2D API as the DOM's, but its types aren't declared as such.
  const context = canvas.getContext(
    "2d",
  ) as unknown as CanvasRenderingContext2D;
  paintDrawing(context, drawing.strokes);
  return new Uint8Array(await canvas.encode("webp", DRAWING_IMAGE_QUALITY));
}

// Null if the drawing is gone, hidden or unreadable.
export async function getDrawingImage(
  drawingId: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("drawings")
    .select("strokes, strokes_packed")
    .eq("id", drawingId)
    .eq("status", "visible")
    .maybeSingle();
  if (error) {
    throw new Error(`Supabase request failed: ${error.message}`);
  }
  if (!data) {
    return null;
  }
  const drawing = unpackDrawing(data);
  if (!drawing) {
    console.error(`Drawing ${drawingId} has invalid strokes.`);
    return null;
  }
  return renderDrawing(drawing);
}
