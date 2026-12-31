import "server-only";

import { connection } from "next/server";

import { KEPT_PAST_DAYS } from "@/constants/game";
import { today } from "@/server/days/calendar";
import { unpackDrawing } from "@/server/drawings/storage";
import { getSupabaseAdminClient } from "@/server/shared/supabase";
import { foldClusters } from "@/server/turns/clustering";
import { measureDrift } from "@/server/turns/drift";
import type { ChainNode, GameChain, GameStatus } from "@/types/game";

export type GameDay = {
  id: string;
  date: string;
  prompt: string;
  status: GameStatus;
};

async function readLiveDay(): Promise<GameDay | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("days")
    .select("id, date, initial_prompt")
    .eq("status", "live")
    .maybeSingle();

  if (error) {
    throw new Error(`Supabase request failed: ${error.message}`);
  }
  return data
    ? {
        id: data.id,
        date: data.date,
        prompt: data.initial_prompt,
        status: "live",
      }
    : null;
}

async function rollOverDays(date: string): Promise<void> {
  const { error } = await getSupabaseAdminClient().rpc("roll_over_days", {
    today: date,
    kept_past_days: KEPT_PAST_DAYS,
  });

  // PGRST202: the function isn't there yet. Code and migrations deploy
  // together, so for a minute after a merge the game runs without rollover.
  if (error?.code === "PGRST202") {
    console.error(`Day rollover skipped: ${error.message}`);
    return;
  }
  if (error) {
    throw new Error(`Supabase request failed: ${error.message}`);
  }
}

// Today's game, rolling the days over first if midnight has passed since the
// live day opened. Rollover is idempotent, so a day with nothing scheduled
// just asks again on each request.
export async function getLiveDay(): Promise<GameDay | null> {
  await connection();
  const date = today();
  const live = await readLiveDay();
  if (live && live.date >= date) {
    return live;
  }
  await rollOverDays(date);
  return readLiveDay();
}

// The game that was live at the last midnight. A game ended by hand today
// stays hidden until then, like the rest of today.
async function getLatestFrozenDay(): Promise<GameDay | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("days")
    .select("id, date, initial_prompt")
    .eq("status", "frozen")
    .lt("date", today())
    .order("date", { ascending: false })
    .order("frozen_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Supabase request failed: ${error.message}`);
  }
  return data
    ? {
        id: data.id,
        date: data.date,
        prompt: data.initial_prompt,
        status: "frozen",
      }
    : null;
}

export async function getGameNodes(gameId: string): Promise<ChainNode[]> {
  const client = getSupabaseAdminClient();
  const [drawings, guesses] = await Promise.all([
    client
      .from("drawings")
      .select("id, parent_guess_id, depth, player_id, strokes, strokes_packed")
      .eq("day_id", gameId)
      .eq("status", "visible"),
    client
      .from("guesses")
      .select("id, drawing_id, depth, player_id, text, cluster_id")
      .eq("day_id", gameId),
  ]);

  if (drawings.error) {
    throw new Error(`Supabase request failed: ${drawings.error.message}`);
  }
  if (guesses.error) {
    throw new Error(`Supabase request failed: ${guesses.error.message}`);
  }

  const nodes: ChainNode[] = [];
  for (const row of drawings.data) {
    const drawing = unpackDrawing(row);
    if (!drawing) {
      console.error(`Skipping drawing ${row.id} with invalid strokes.`);
      continue;
    }
    nodes.push({
      kind: "drawing",
      id: row.id,
      parentId: row.parent_guess_id,
      depth: row.depth,
      playerId: row.player_id,
      drawing,
    });
  }
  const clusters = foldClusters(
    guesses.data.map((row) => ({ ...row, clusterId: row.cluster_id })),
  );
  for (const cluster of clusters) {
    nodes.push({
      kind: "guess",
      id: cluster.id,
      parentId: cluster.drawing_id,
      depth: cluster.depth,
      playerId: cluster.player_id,
      text: cluster.text,
      count: cluster.count,
      aliases: cluster.aliases,
    });
  }
  return nodes;
}

async function withDrift(game: GameChain): Promise<GameChain> {
  return game.status === "frozen"
    ? { ...game, ...(await measureDrift(game)) }
    : game;
}

// The most recently finished game: yesterday's tree, once today has started.
export async function getLatestFrozenGame(): Promise<GameChain | null> {
  // Reading the live day first rolls the days over if midnight has passed.
  await getLiveDay();
  const day = await getLatestFrozenDay();
  if (!day) {
    return null;
  }
  return withDrift({ ...day, nodes: await getGameNodes(day.id) });
}

// One specific game, in any state, for the debug tools and shared tree links.
export async function getGame(gameId: string): Promise<GameChain | null> {
  await connection();
  const { data, error } = await getSupabaseAdminClient()
    .from("days")
    .select("id, date, initial_prompt, status")
    .eq("id", gameId)
    .maybeSingle();

  if (error) {
    throw new Error(`Supabase request failed: ${error.message}`);
  }
  if (!data) {
    return null;
  }
  return withDrift({
    id: data.id,
    date: data.date,
    prompt: data.initial_prompt,
    // days.status is text with a check constraint, so it is always a GameStatus.
    status: data.status as GameStatus,
    nodes: await getGameNodes(data.id),
  });
}
