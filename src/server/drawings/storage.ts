import "server-only";

import { gunzipSync, gzipSync } from "node:zlib";

import { thinDrawing } from "@/server/drawings/thinning";
import { isDrawingData } from "@/server/drawings/validation";
import type { Json } from "@/types/database";
import type { DrawingData, Stroke } from "@/types/drawing";

// How drawings are kept in the database (spec: Drawing system). The app works
// with v1 everywhere; only this module knows the stored form.
//
// drawings.strokes_packed holds v2: the v1 JSON with timestamps turned into
// deltas too, gzipped. Older rows still have v1 jsonb in drawings.strokes.
// ponytail: drop the v1 column and reader once no stored day predates v2.

type StoredStroke = Pick<Stroke, "erase" | "pts" | "w" | "c" | "fill" | "size">;

// Copies only the known fields in a fixed order, so extra keys in a request
// never reach the database and equal drawings encode to equal bytes.
function normalizeStroke({
  erase,
  pts,
  w,
  c,
  fill,
  size,
}: Stroke): StoredStroke {
  return {
    erase,
    pts,
    w,
    ...(c === undefined ? {} : { c }),
    ...(fill ? { fill } : {}),
    ...(size === undefined ? {} : { size }),
  };
}

// Every timestamp after a stroke's first becomes the gap since the point
// before it: a few ms instead of up to five digits.
function timestampsToDeltas(pts: number[]): number[] {
  return pts.map((value, index) =>
    index % 3 === 2 && index > 2 ? value - pts[index - 3]! : value,
  );
}

function timestampsFromDeltas(pts: number[]): number[] {
  const absolute = [...pts];
  for (let index = 5; index < absolute.length; index += 3) {
    absolute[index] = absolute[index - 3]! + absolute[index]!;
  }
  return absolute;
}

// PostgREST sends and receives bytea as hex text.
function toByteaHex(bytes: Buffer): string {
  return `\\x${bytes.toString("hex")}`;
}

function fromByteaHex(value: string): Buffer | null {
  return value.startsWith("\\x") ? Buffer.from(value.slice(2), "hex") : null;
}

// Thins a validated drawing and packs it for drawings.strokes_packed.
export function packDrawing(drawing: DrawingData): string {
  const stored = {
    v: 2,
    strokes: thinDrawing(drawing).strokes.map((stroke) => {
      const normalized = normalizeStroke(stroke);
      return { ...normalized, pts: timestampsToDeltas(normalized.pts) };
    }),
  };
  return toByteaHex(gzipSync(JSON.stringify(stored)));
}

function unpackV2(packed: string): unknown {
  const bytes = fromByteaHex(packed);
  if (!bytes) {
    return null;
  }
  try {
    const stored: unknown = JSON.parse(gunzipSync(bytes).toString("utf8"));
    if (
      typeof stored !== "object" ||
      stored === null ||
      !("v" in stored) ||
      stored.v !== 2 ||
      !("strokes" in stored) ||
      !Array.isArray(stored.strokes)
    ) {
      return null;
    }
    return {
      v: 1,
      strokes: stored.strokes.map((stroke: unknown) =>
        typeof stroke === "object" &&
        stroke !== null &&
        "pts" in stroke &&
        Array.isArray(stroke.pts)
          ? { ...stroke, pts: timestampsFromDeltas(stroke.pts) }
          : stroke,
      ),
    };
  } catch {
    return null;
  }
}

// A stored drawing as v1, from whichever column holds it, or null if it is
// missing or corrupt.
export function unpackDrawing(row: {
  strokes: Json | null;
  strokes_packed: string | null;
}): DrawingData | null {
  const drawing =
    row.strokes_packed !== null ? unpackV2(row.strokes_packed) : row.strokes;
  return isDrawingData(drawing) ? drawing : null;
}
