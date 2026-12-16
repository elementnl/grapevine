import { describe, expect, it } from "vitest";

import { parseAdminAction } from "@/server/admin/admin-validation";

const gameId = "3f2b8c1e-5d4a-4b7e-9c1f-2a6d8e0b4c3a";
const drawing = {
  v: 1,
  strokes: [{ w: 1, erase: false, pts: [12, 14, 0, 3, 5, 10] }],
};

describe("admin action validation", () => {
  it("creates a game from a date, a trimmed prompt and a drawing", () => {
    expect(
      parseAdminAction({
        action: "create_game",
        date: "2026-12-08",
        prompt: "  a red balloon ",
        drawing,
      }),
    ).toEqual({
      action: "create_game",
      date: "2026-12-08",
      prompt: "a red balloon",
      drawing,
    });
    expect(
      parseAdminAction({
        action: "create_game",
        date: "2026-12-08",
        prompt: "a red balloon",
      }),
    ).toBeNull();
    expect(
      parseAdminAction({
        action: "create_game",
        date: "2026-02-30",
        prompt: "a red balloon",
        drawing,
      }),
    ).toBeNull();
  });

  it("trims a new prompt and rejects an empty one", () => {
    expect(
      parseAdminAction({
        action: "rename_game",
        gameId,
        prompt: "  a red balloon ",
      }),
    ).toEqual({ action: "rename_game", gameId, prompt: "a red balloon" });
    expect(
      parseAdminAction({ action: "rename_game", gameId, prompt: " " }),
    ).toBeNull();
  });

  it("moves a game only to a real date", () => {
    expect(
      parseAdminAction({ action: "set_game_date", gameId, date: "2026-12-09" }),
    ).toEqual({ action: "set_game_date", gameId, date: "2026-12-09" });
    expect(
      parseAdminAction({ action: "set_game_date", gameId, date: "tomorrow" }),
    ).toBeNull();
  });

  it("picks, ends and deletes games by id", () => {
    for (const action of ["pick_game", "end_game", "delete_game"]) {
      expect(parseAdminAction({ action, gameId })).toEqual({ action, gameId });
      expect(parseAdminAction({ action, gameId: "2026-12-08" })).toBeNull();
    }
  });

  it("validates ids for deletes", () => {
    expect(
      parseAdminAction({ action: "delete_node", kind: "guess", id: 4 }),
    ).toEqual({ action: "delete_node", kind: "guess", id: 4 });
    expect(
      parseAdminAction({ action: "delete_node", kind: "day", id: 4 }),
    ).toBeNull();
    expect(
      parseAdminAction({ action: "delete_player", playerId: "not-a-uuid" }),
    ).toBeNull();
  });

  it("rejects the old date-keyed actions", () => {
    expect(
      parseAdminAction({
        action: "set_game_status",
        date: "2026-11-03",
        status: "live",
      }),
    ).toBeNull();
  });
});
