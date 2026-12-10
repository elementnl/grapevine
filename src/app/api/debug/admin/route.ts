import { runAdminAction } from "@/server/admin/admin";
import { parseAdminAction } from "@/server/admin/admin-validation";
import { requireAdmin } from "@/server/auth/admin";
import { getOrCreatePlayerId } from "@/server/players/player";
import { GameError } from "@/server/shared/error";
import { apiErrorResponse, readJsonBody } from "@/server/shared/http";

export async function POST(request: Request) {
  try {
    await requireAdmin();
    const action = parseAdminAction(await readJsonBody(request));
    if (!action) {
      throw new GameError(
        "Provide a valid admin action.",
        422,
        "invalid_payload",
      );
    }

    // A new game's starter drawing belongs to whoever is playing as this admin.
    return Response.json(
      await runAdminAction(action, await getOrCreatePlayerId()),
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
