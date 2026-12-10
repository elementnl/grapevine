import { describe, expect, it } from "vitest";

import {
  decodePoints,
  encodePoints,
  thinDrawing,
  thinPoints,
} from "@/server/drawings/thinning";
import { isDrawingData } from "@/server/drawings/validation";
import type { DrawingData } from "@/types/drawing";

type Point = [number, number, number];

function distanceToPolyline(point: Point, line: Point[]): number {
  let best = Infinity;
  for (let index = 1; index < line.length; index += 1) {
    const [ax, ay] = line[index - 1]!;
    const [bx, by] = line[index]!;
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy;
    const along =
      lengthSquared === 0
        ? 0
        : Math.max(
            0,
            Math.min(
              1,
              ((point[0] - ax) * dx + (point[1] - ay) * dy) / lengthSquared,
            ),
          );
    best = Math.min(
      best,
      Math.hypot(point[0] - (ax + along * dx), point[1] - (ay + along * dy)),
    );
  }
  return best;
}

// A hand-drawn curve, snapped to whole pixels like pointer events.
function wobblyStroke(count: number, startTime: number): Point[] {
  return Array.from({ length: count }, (_, index) => [
    100 + index,
    200 + Math.round(30 * Math.sin(index / 15)),
    startTime + index * 12,
  ]);
}

describe("point encoding", () => {
  it("round-trips through the v1 delta format", () => {
    const points: Point[] = [
      [10, 20, 0],
      [12, 19, 8],
      [15, 25, 20],
    ];
    expect(encodePoints(points)).toEqual([10, 20, 0, 2, -1, 8, 3, 6, 20]);
    expect(decodePoints(encodePoints(points))).toEqual(points);
  });
});

describe("thinPoints", () => {
  it("collapses a straight line to its ends", () => {
    const line: Point[] = Array.from({ length: 50 }, (_, index) => [
      index,
      index * 2,
      index * 10,
    ]);
    expect(thinPoints(line, 0.5)).toEqual([line[0], line[49]]);
  });

  it("keeps a corner", () => {
    const corner: Point[] = [
      [0, 0, 0],
      [10, 0, 10],
      [20, 0, 20],
      [20, 10, 30],
      [20, 20, 40],
    ];
    expect(thinPoints(corner, 0.5)).toEqual([
      [0, 0, 0],
      [20, 0, 20],
      [20, 20, 40],
    ]);
  });

  it("never moves the line further than the tolerance", () => {
    const stroke = wobblyStroke(400, 0);
    const thinned = thinPoints(stroke, 0.5);
    expect(thinned.length).toBeLessThan(stroke.length / 2);
    expect(thinned[0]).toEqual(stroke[0]);
    expect(thinned.at(-1)).toEqual(stroke.at(-1));
    for (const point of stroke) {
      expect(distanceToPolyline(point, thinned)).toBeLessThanOrEqual(0.5);
    }
  });

  it("handles a stroke at the point limit without recursion", () => {
    const stroke = wobblyStroke(20_000, 0);
    expect(thinPoints(stroke, 0.5).length).toBeGreaterThan(1);
  });
});

describe("thinDrawing", () => {
  const drawing: DrawingData = {
    v: 1,
    strokes: [
      {
        erase: false,
        w: 1,
        size: 3,
        c: 0,
        pts: encodePoints(wobblyStroke(200, 0)),
      },
      { erase: false, w: 1, c: 4, fill: true, pts: [40, 40, 5000] },
      { erase: false, w: 1, size: 12, pts: [300, 300, 6000] },
      { erase: true, w: 2, pts: encodePoints(wobblyStroke(100, 7000)) },
    ],
  };

  it("thins pen and eraser strokes and leaves fills and dots alone", () => {
    const thinned = thinDrawing(drawing);
    expect(thinned.strokes[0]!.pts.length).toBeLessThan(
      drawing.strokes[0]!.pts.length,
    );
    expect(thinned.strokes[1]).toEqual(drawing.strokes[1]);
    expect(thinned.strokes[2]).toEqual(drawing.strokes[2]);
    expect(thinned.strokes[3]!.pts.length).toBeLessThan(
      drawing.strokes[3]!.pts.length,
    );
  });

  it("keeps a valid drawing valid", () => {
    expect(isDrawingData(drawing)).toBe(true);
    expect(isDrawingData(thinDrawing(drawing))).toBe(true);
  });
});
