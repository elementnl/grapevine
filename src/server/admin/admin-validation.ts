import "server-only";

import { isGameDate } from "@/server/days/calendar";
import { isDrawingData } from "@/server/drawings/validation";
import type { DrawingData } from "@/types/drawing";

export type AdminAction =
  | {
      action: "create_game";
      date: string;
      prompt: string;
      drawing: DrawingData;
    }
  | { action: "rename_game"; gameId: string; prompt: string }
  | { action: "set_game_date"; gameId: string; date: string }
  | { action: "pick_game"; gameId: string }
  | { action: "end_game"; gameId: string }
  | { action: "delete_game"; gameId: string }
  | { action: "delete_node"; kind: "drawing" | "guess"; id: number }
  | { action: "delete_player"; playerId: string };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

// For a game id read from a URL.
export const isGameId = isUuid;

function isPrompt(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function parseAdminAction(value: unknown): AdminAction | null {
  if (!isRecord(value)) {
    return null;
  }

  switch (value.action) {
    case "create_game":
      return isGameDate(value.date) &&
        isPrompt(value.prompt) &&
        isDrawingData(value.drawing)
        ? {
            action: "create_game",
            date: value.date,
            prompt: value.prompt.trim(),
            drawing: value.drawing,
          }
        : null;
    case "rename_game":
      return isUuid(value.gameId) && isPrompt(value.prompt)
        ? {
            action: "rename_game",
            gameId: value.gameId,
            prompt: value.prompt.trim(),
          }
        : null;
    case "set_game_date":
      return isUuid(value.gameId) && isGameDate(value.date)
        ? { action: "set_game_date", gameId: value.gameId, date: value.date }
        : null;
    case "pick_game":
    case "end_game":
    case "delete_game":
      return isUuid(value.gameId)
        ? { action: value.action, gameId: value.gameId }
        : null;
    case "delete_node":
      return (value.kind === "drawing" || value.kind === "guess") &&
        typeof value.id === "number" &&
        Number.isSafeInteger(value.id) &&
        value.id > 0
        ? { action: "delete_node", kind: value.kind, id: value.id }
        : null;
    case "delete_player":
      return isUuid(value.playerId)
        ? { action: "delete_player", playerId: value.playerId }
        : null;
    default:
      return null;
  }
}
