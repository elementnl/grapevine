import "server-only";

import { today } from "@/server/days/calendar";
import { drawingToJson } from "@/server/drawings/validation";
import { GameError } from "@/server/shared/error";
import { getSupabaseAdminClient } from "@/server/shared/supabase";
import type { DrawingData } from "@/types/drawing";

// Creating, picking, moving and ending games (spec: Admin). Several games can
// share a date; the picked one is what players get on that date. Which game
// is picked by default, and the swap when a pick changes today's game, run
// in the database so they can't race the midnight rollover.

function check(error: { message: string } | null): void {
  if (error) {
    throw new Error(`Supabase request failed: ${error.message}`);
  }
}

function refuseThePast(date: string): void {
  if (date < today()) {
    throw new GameError("That date has already passed.", 409, "date_in_past");
  }
}

// Gives every date from today on that has no pick its first-made game.
async function pickDefaults(): Promise<void> {
  const { error } = await getSupabaseAdminClient().rpc("pick_default_games", {
    today: today(),
  });
  check(error);
}

// A game is saved with its starter drawing in one step, so there is never a
// game without one. Today's game opens on the next request if nothing is live.
export async function createGame(
  date: string,
  prompt: string,
  drawing: DrawingData,
  playerId: string,
): Promise<{ id: string }> {
  refuseThePast(date);
  const client = getSupabaseAdminClient();
  const { data: game, error } = await client
    .from("days")
    .insert({ date, initial_prompt: prompt, status: "scheduled" })
    .select("id")
    .single();
  check(error);

  const { error: starterError } = await client.from("drawings").insert({
    day: date,
    day_id: game!.id,
    parent_guess_id: null,
    // The starter belongs to whoever drew it, so they aren't asked to guess it.
    player_id: playerId,
    status: "visible",
    strokes: drawingToJson(drawing),
  });
  if (starterError) {
    await client.from("days").delete().eq("id", game!.id);
    check(starterError);
  }

  await pickDefaults();
  return { id: game!.id };
}

export async function pickGame(gameId: string): Promise<void> {
  const { error } = await getSupabaseAdminClient().rpc("pick_game", {
    game_id: gameId,
    today: today(),
  });
  // pick_game raises with a message meant for the admin.
  if (error?.code === "P0001") {
    throw new GameError(error.message, 409, "game_not_pickable");
  }
  check(error);
}

export async function endGame(gameId: string): Promise<void> {
  const { data, error } = await getSupabaseAdminClient()
    .from("days")
    .update({
      status: "frozen",
      frozen_at: new Date().toISOString(),
      picked: false,
    })
    .eq("id", gameId)
    .eq("status", "live")
    .select("id")
    .maybeSingle();
  check(error);
  if (!data) {
    throw new GameError("Only the live game can be ended.", 409, "not_live");
  }
}

// A game can move to another date until someone plays a turn on it.
export async function setGameDate(gameId: string, date: string): Promise<void> {
  refuseThePast(date);
  const client = getSupabaseAdminClient();
  const [game, turns] = await Promise.all([
    client.from("days").select("date, status").eq("id", gameId).maybeSingle(),
    client
      .from("assignments")
      .select("id", { count: "exact", head: true })
      .eq("day_id", gameId),
  ]);
  check(game.error);
  check(turns.error);

  if (!game.data) {
    throw new GameError("That game no longer exists.", 404, "not_found");
  }
  if (game.data.date === date) {
    return;
  }
  if (game.data.status !== "scheduled" || (turns.count ?? 0) > 0) {
    throw new GameError(
      "Turns have been played on this game, so its date is fixed.",
      409,
      "game_played",
    );
  }

  // Its old date's pick, if it had it, passes to the next game there.
  const { error } = await client
    .from("days")
    .update({ date, picked: false })
    .eq("id", gameId)
    .eq("status", "scheduled");
  check(error);
  await pickDefaults();
}

export async function renameGame(gameId: string, prompt: string) {
  const { error } = await getSupabaseAdminClient()
    .from("days")
    .update({ initial_prompt: prompt })
    .eq("id", gameId);
  check(error);
}

// Deletes cascade: a game takes its drawings, guesses and turns with it.
export async function deleteGame(gameId: string): Promise<void> {
  const { error } = await getSupabaseAdminClient()
    .from("days")
    .delete()
    .eq("id", gameId);
  check(error);
  await pickDefaults();
}
