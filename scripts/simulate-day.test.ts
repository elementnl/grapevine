import { describe, expect, it } from "vitest";

import { seededRandom, simulateDay } from "./simulate-day";

describe("simulateDay", () => {
  const day = simulateDay({
    players: 200,
    exponent: 1.5,
    mergeRate: 0.4,
    random: seededRandom(7),
  });

  it("alternates drawings and guesses down the tree", () => {
    for (const node of day.nodes) {
      if (node.parent) {
        expect(node.kind).not.toBe(node.parent.kind);
        expect(node.depth).toBe(node.parent.depth + 1);
      }
    }
  });

  it("keeps every height one more than the tallest child", () => {
    for (const node of day.nodes) {
      const tallest = Math.max(-1, ...node.children.map((c) => c.height));
      expect(node.height).toBe(tallest + 1);
    }
  });

  it("never hands players their own nodes", () => {
    for (const node of day.nodes) {
      for (const child of node.children) {
        if (node.playerId !== null) {
          expect(child.playerId).not.toBe(node.playerId);
        }
      }
    }
  });

  it("counts every turn, idling only while the tree is tiny", () => {
    const played = day.turnsByHeight.reduce((sum, count) => sum + count, 0);
    expect(played + day.idleTurns).toBe(600);
    // The first players run out: everything else on the tree is their own.
    expect(day.idleTurns).toBeLessThan(10);
  });
});
