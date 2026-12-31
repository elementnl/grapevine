import { describe, expect, it } from "vitest";

import { scoreGuesses, summarizeDrift } from "@/server/turns/drift";
import type { ChainNode } from "@/types/game";

const strokes = {
  v: 1 as const,
  strokes: [{ erase: false, pts: [1, 1, 0], w: 1 }],
};

function drawing(id: number, parentId: number | null): ChainNode {
  return {
    kind: "drawing",
    id,
    parentId,
    depth: 0,
    playerId: null,
    drawing: strokes,
  };
}

function guess(
  id: number,
  parentId: number,
  text: string,
  aliases: string[] = [],
): ChainNode {
  return {
    kind: "guess",
    id,
    parentId,
    depth: 0,
    playerId: null,
    text,
    count: 1,
    aliases,
  };
}

// Starter → 1 "purple kite" → drawing 2 → 2 "a paper lantern" and 3 "blimp".
const nodes = [
  drawing(1, null),
  guess(1, 1, "purple kite"),
  drawing(2, 1),
  guess(2, 2, "a paper lantern"),
  guess(3, 2, "blimp"),
];
const summarize = (prompt: string, scores: Record<string, number>) =>
  summarizeDrift(scoreGuesses(prompt, nodes, scores), 0.85);

describe("drift", () => {
  it("finds the chain that got back to the prompt", () => {
    expect(summarize("sky lamp", { 1: 0.4, 2: 0.9, 3: 0.5 })).toEqual({
      recovered: true,
      guessCount: 2,
      chain: [
        { kind: "drawing", id: 1 },
        { kind: "guess", id: 1 },
        { kind: "drawing", id: 2 },
        { kind: "guess", id: 2 },
      ],
    });
  });

  it("prefers the longest chain among matches, even a less similar one", () => {
    const drift = summarize("sky lamp", { 1: 0.99, 2: 0.86 });
    expect(drift?.chain.at(-1)).toEqual({ kind: "guess", id: 2 });
  });

  it("falls back to the closest guess when nobody got it", () => {
    const drift = summarize("sky lamp", { 1: 0.6, 2: 0.5, 3: 0.4 });
    expect(drift).toMatchObject({ recovered: false, guessCount: 1 });
  });

  it("counts the prompt's own wording without embeddings, aliases included", () => {
    expect(summarize("Paper lantern", {})?.recovered).toBe(true);
    const alias = [drawing(1, null), guess(1, 1, "lamp", ["The Moon"])];
    expect(summarizeDrift(scoreGuesses("moon", alias, {}))?.recovered).toBe(
      true,
    );
  });

  it("ignores guesses whose branch isn't shown, and unmeasured trees", () => {
    const orphaned = [drawing(1, null), guess(9, 7, "moon")];
    expect(summarizeDrift(scoreGuesses("moon", orphaned, {}))).toBeNull();
    expect(summarize("sky lamp", {})).toBeNull();
  });
});
