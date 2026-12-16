import "server-only";

import { STROKE_THINNING_TOLERANCE } from "@/constants/drawing";
import type { DrawingData, Stroke } from "@/types/drawing";

// x, y and the time in ms since the drawing started.
type Point = [number, number, number];

// v1 points: the first is absolute, later x and y are deltas, t is absolute.
export function decodePoints(pts: number[]): Point[] {
  const points: Point[] = [];
  let x = 0;
  let y = 0;
  for (let index = 0; index < pts.length; index += 3) {
    x = index === 0 ? pts[index]! : x + pts[index]!;
    y = index === 0 ? pts[index + 1]! : y + pts[index + 1]!;
    points.push([x, y, pts[index + 2]!]);
  }
  return points;
}

export function encodePoints(points: Point[]): number[] {
  return points.flatMap(([x, y, t], index) => {
    const previous = points[index - 1];
    return previous ? [x - previous[0], y - previous[1], t] : [x, y, t];
  });
}

function distanceToSegment(point: Point, start: Point, end: Point): number {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const lengthSquared = dx * dx + dy * dy;
  const along =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) /
              lengthSquared,
          ),
        );
  return Math.hypot(
    point[0] - (start[0] + along * dx),
    point[1] - (start[1] + along * dy),
  );
}

// Ramer–Douglas–Peucker: keep the point furthest from the line between the
// ends if it is further than the tolerance, and repeat on both halves. Uses
// a stack rather than recursion, so a 20,000-point stroke can't overflow.
export function thinPoints(points: Point[], tolerance: number): Point[] {
  if (points.length < 3) {
    return points;
  }

  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const ranges: Array<[number, number]> = [[0, points.length - 1]];

  while (ranges.length > 0) {
    const [first, last] = ranges.pop()!;
    let furthest = -1;
    let furthestDistance = tolerance;
    for (let index = first + 1; index < last; index += 1) {
      const distance = distanceToSegment(
        points[index]!,
        points[first]!,
        points[last]!,
      );
      if (distance > furthestDistance) {
        furthest = index;
        furthestDistance = distance;
      }
    }
    if (furthest !== -1) {
      keep[furthest] = true;
      ranges.push([first, furthest], [furthest, last]);
    }
  }

  return points.filter((_, index) => keep[index]);
}

function thinStroke(stroke: Stroke, tolerance: number): Stroke {
  // A fill or a dot is a single point; there is nothing to drop.
  if (stroke.fill || stroke.pts.length <= 6) {
    return stroke;
  }
  return {
    ...stroke,
    pts: encodePoints(thinPoints(decodePoints(stroke.pts), tolerance)),
  };
}

// Drops the points that don't change how a drawing looks. Kept points keep
// their own timestamps, so the drawing still validates.
export function thinDrawing(
  drawing: DrawingData,
  tolerance: number = STROKE_THINNING_TOLERANCE,
): DrawingData {
  return {
    ...drawing,
    strokes: drawing.strokes.map((stroke) => thinStroke(stroke, tolerance)),
  };
}
