import type { DebugPlayerSlot, GameStatus } from "@/types/game";

export type GameSummary = {
  id: string;
  date: string;
  prompt: string;
  status: GameStatus;
  // The game players get on its date. Today's picked game is the live one.
  picked: boolean;
  // Someone has been handed a turn on it, so its date is fixed.
  played: boolean;
  drawings: number;
  guesses: number;
  createdAt: string;
};

export type PlayerSummary = {
  id: string;
  slot: DebugPlayerSlot | null;
  createdAt: string;
  drawings: number;
  guesses: number;
};
