import {
  DRAWING_IMAGE_BROWSER_CACHE_SECONDS,
  DRAWING_IMAGE_CDN_CACHE_SECONDS,
} from "@/constants/drawing";
import { getDrawingImage } from "@/server/drawings/image";
import { verifyDrawingImage } from "@/server/drawings/image-url";
import { GameError } from "@/server/shared/error";
import { apiErrorResponse } from "@/server/shared/http";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/drawings/[id]/[key]">,
) {
  try {
    const { id, key } = await params;
    const drawingId = verifyDrawingImage(id, key);
    const image = drawingId === null ? null : await getDrawingImage(drawingId);
    if (!image) {
      throw new GameError("That drawing doesn't exist.", 404, "not_found");
    }
    return new Response(image, {
      headers: {
        "content-type": "image/webp",
        "cache-control": `public, max-age=${DRAWING_IMAGE_BROWSER_CACHE_SECONDS}, s-maxage=${DRAWING_IMAGE_CDN_CACHE_SECONDS}`,
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
