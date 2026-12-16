import "server-only";

import { io } from "next/cache";

import type { AdminAction } from "@/server/admin/admin-validation";
import { requireAdmin } from "@/server/auth/admin";
import {
  createGame,
  deleteGame,
  endGame,
  pickGame,
  renameGame,
  setGameDate,
} from "@/server/admin/games";
import { getDebugPlayerSlot } from "@/server/players/player";
import { getSupabaseAdminClient } from "@/server/shared/supabase";
import { getLiveDay } from "@/server/turns/turns";
import type { GameSummary, PlayerSummary } from "@/types/admin";
import type { GameStatus } from "@/types/game";

function check(error: { message: string } | null): void {
  if (error) {
    throw new Error(`Supabase request failed: ${error.message}`);
  }
}

function countBy<T>(rows: T[], key: (row: T) => string | null) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const value = key(row);
    if (value !== null) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  return counts;
}

// ponytail: counts by reading every drawing and guess row; switch to a SQL view once days get big.
async function nodeOwners() {
  const client = getSupabaseAdminClient();
  const [drawings, guesses] = await Promise.all([
    client.from("drawings").select("day_id, player_id"),
    client.from("guesses").select("day_id, player_id"),
  ]);
  check(drawings.error);
  check(guesses.error);
  return { drawings: drawings.data ?? [], guesses: guesses.data ?? [] };
}

export async function listGames(): Promise<GameSummary[]> {
  await io();
  await requireAdmin();
  // Rolls the days over first, so the list never shows yesterday as live.
  await getLiveDay();
  const client = getSupabaseAdminClient();
  const [{ data: days, error }, owners, turns] = await Promise.all([
    client
      .from("days")
      .select("id, date, initial_prompt, status, picked, created_at")
      .order("date", { ascending: false })
      .order("created_at", { ascending: true }),
    nodeOwners(),
    client.from("assignments").select("day_id"),
  ]);
  check(error);
  check(turns.error);

  const drawings = countBy(owners.drawings, (row) => row.day_id);
  const guesses = countBy(owners.guesses, (row) => row.day_id);
  const played = countBy(turns.data ?? [], (row) => row.day_id);
  return (days ?? []).map((day) => ({
    id: day.id,
    date: day.date,
    prompt: day.initial_prompt,
    // days.status is text with a check constraint, so it is always a GameStatus.
    status: day.status as GameStatus,
    picked: day.picked,
    played: played.has(day.id),
    drawings: drawings.get(day.id) ?? 0,
    guesses: guesses.get(day.id) ?? 0,
    createdAt: day.created_at,
  }));
}

export async function listPlayers(): Promise<PlayerSummary[]> {
  await io();
  await requireAdmin();
  const client = getSupabaseAdminClient();
  const [{ data: players, error }, owners] = await Promise.all([
    client
      .from("players")
      .select("id, created_at")
      .order("created_at", { ascending: false }),
    nodeOwners(),
  ]);
  check(error);

  const drawings = countBy(owners.drawings, (row) => row.player_id);
  const guesses = countBy(owners.guesses, (row) => row.player_id);
  return (players ?? []).map((player) => ({
    id: player.id,
    slot: getDebugPlayerSlot(player.id),
    createdAt: player.created_at,
    drawings: drawings.get(player.id) ?? 0,
    guesses: guesses.get(player.id) ?? 0,
  }));
}

export async function runAdminAction(
  action: AdminAction,
  playerId: string,
): Promise<{ ok: true; id?: string }> {
  const client = getSupabaseAdminClient();
  switch (action.action) {
    case "create_game": {
      const { id } = await createGame(
        action.date,
        action.prompt,
        action.drawing,
        playerId,
      );
      return { ok: true, id };
    }
    case "rename_game":
      await renameGame(action.gameId, action.prompt);
      break;
    case "set_game_date":
      await setGameDate(action.gameId, action.date);
      break;
    case "pick_game":
      await pickGame(action.gameId);
      break;
    case "end_game":
      await endGame(action.gameId);
      break;
    case "delete_game":
      await deleteGame(action.gameId);
      break;
    // A node takes every branch below it. A deleted player's nodes stay, unowned.
    case "delete_node": {
      const table = action.kind === "drawing" ? "drawings" : "guesses";
      const { error } = await client.from(table).delete().eq("id", action.id);
      check(error);
      break;
    }
    case "delete_player": {
      const { error } = await client
        .from("players")
        .delete()
        .eq("id", action.playerId);
      check(error);
      break;
    }
  }
  return { ok: true };
}
