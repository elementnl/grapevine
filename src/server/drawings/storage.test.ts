import { gunzipSync, gzipSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { packDrawing, unpackDrawing } from "@/server/drawings/storage";
import { thinDrawing } from "@/server/drawings/thinning";
import type { DrawingData } from "@/types/drawing";

const drawing: DrawingData = {
  v: 1,
  strokes: [
    // A corner: thinning keeps all three points, so the round trip is exact.
    {
      erase: false,
      w: 1,
      size: 6,
      c: 4,
      pts: [10, 10, 0, 20, 0, 40, 0, 20, 95],
    },
    { erase: false, w: 1, c: 2, fill: true, pts: [50, 50, 300] },
    { erase: true, w: 2, pts: [100, 100, 400, 3, 3, 410] },
  ],
};

function storedJson(packed: string): unknown {
  return JSON.parse(
    gunzipSync(Buffer.from(packed.slice(2), "hex")).toString("utf8"),
  );
}

describe("packDrawing", () => {
  it("round-trips a drawing through the stored form", () => {
    const packed = packDrawing(drawing);
    expect(packed.startsWith("\\x")).toBe(true);
    expect(unpackDrawing({ strokes: null, strokes_packed: packed })).toEqual(
      drawing,
    );
  });

  it("stores timestamps as gaps", () => {
    expect(storedJson(packDrawing(drawing))).toMatchObject({
      v: 2,
      strokes: [
        { pts: [10, 10, 0, 20, 0, 40, 0, 20, 55] },
        { pts: [50, 50, 300] },
        { pts: [100, 100, 400, 3, 3, 10] },
      ],
    });
  });

  it("thins before storing", () => {
    const straight: DrawingData = {
      v: 1,
      strokes: [
        {
          erase: false,
          w: 1,
          pts: [
            0,
            0,
            0,
            ...Array.from({ length: 30 }, (_, i) => [1, 1, i + 1]).flat(),
          ],
        },
      ],
    };
    expect(
      unpackDrawing({ strokes: null, strokes_packed: packDrawing(straight) }),
    ).toEqual(thinDrawing(straight));
    expect(thinDrawing(straight).strokes[0]!.pts).toEqual([
      0, 0, 0, 30, 30, 30,
    ]);
  });

  it("drops unknown keys and encodes equal drawings to equal bytes", () => {
    const withExtra = {
      ...drawing,
      strokes: drawing.strokes.map((stroke) => ({ ...stroke, extra: "x" })),
    } as DrawingData;
    expect(packDrawing(withExtra)).toBe(packDrawing(drawing));
  });
});

describe("unpackDrawing", () => {
  it("still reads v1 rows from the jsonb column", () => {
    expect(unpackDrawing({ strokes: drawing, strokes_packed: null })).toEqual(
      drawing,
    );
  });

  it("rejects corrupt or missing data", () => {
    expect(unpackDrawing({ strokes: null, strokes_packed: null })).toBeNull();
    expect(
      unpackDrawing({ strokes: null, strokes_packed: "\\xdeadbeef" }),
    ).toBeNull();
    const wrongVersion = `\\x${gzipSync(JSON.stringify({ v: 3, strokes: [] })).toString("hex")}`;
    expect(
      unpackDrawing({ strokes: null, strokes_packed: wrongVersion }),
    ).toBeNull();
  });
});
