import { createCanvas, loadImage } from "@napi-rs/canvas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DRAWING_SIZE } from "@/constants/drawing";
import { renderDrawing } from "@/server/drawings/image";
import {
  drawingImageUrl,
  verifyDrawingImage,
} from "@/server/drawings/image-url";

describe("renderDrawing", () => {
  it("paints strokes and fills like the browser does", async () => {
    // A red box outline, filled with blue.
    const image = await renderDrawing({
      v: 1,
      strokes: [
        {
          erase: false,
          c: 4,
          w: 2,
          pts: [100, 100, 0, 300, 0, 10, 0, 300, 20, -300, 0, 30, 0, -300, 40],
        },
        { erase: false, c: 14, w: 1, fill: true, pts: [250, 250, 50] },
      ],
    });
    const canvas = createCanvas(DRAWING_SIZE, DRAWING_SIZE);
    const context = canvas.getContext("2d");
    context.drawImage(await loadImage(Buffer.from(image)), 0, 0);
    // WebP is lossy, so compare which channel dominates.
    const pixel = (x: number, y: number) =>
      context.getImageData(x, y, 1, 1).data;

    const [outsideRed, , outsideBlue] = pixel(20, 20);
    expect(Math.min(outsideRed!, outsideBlue!)).toBeGreaterThan(245);
    const [insideRed, , insideBlue] = pixel(250, 250);
    expect(insideBlue! - insideRed!).toBeGreaterThan(100);
    const [lineRed, , lineBlue] = pixel(100, 250);
    expect(lineRed! - lineBlue!).toBeGreaterThan(100);
  });
});

describe("drawing image URLs", () => {
  beforeEach(() => vi.stubEnv("SUPABASE_SECRET_KEY", "test-only"));
  afterEach(() => vi.unstubAllEnvs());

  it("accepts its own URLs and nothing else", () => {
    const [, , , id, key] = drawingImageUrl(12).split("/");
    expect(verifyDrawingImage(id!, key!)).toBe(12);
    expect(verifyDrawingImage("13", key!)).toBeNull();
    expect(verifyDrawingImage("12", "")).toBeNull();
    expect(verifyDrawingImage("012", key!)).toBeNull();
    expect(verifyDrawingImage("abc", key!)).toBeNull();
  });
});
