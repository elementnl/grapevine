// Plays fake days through the real assignment code and reports how the tree
// grows for each height exponent p (spec: Assignment algorithm). In memory
// only: no database, no API. Run with `make simulate`; flags are in parseArgs.

import { parseArgs } from "node:util";

import { TURNS_PER_DAY } from "@/constants/game";
import {
  eligibleNodes,
  nodeKey,
  pickWeighted,
  type Candidate,
} from "@/server/turns/assignment";

type SimNode = Candidate & {
  parent: SimNode | null;
  depth: number;
  children: SimNode[];
};

export type DayOptions = {
  players: number;
  exponent: number;
  // Chance that a guess means the same as one already on its drawing and
  // joins that cluster instead of starting a branch.
  mergeRate: number;
  random: () => number;
};

export type DayResult = {
  // Turns by the height of the node handed out: [leaf, 1, 2, 3+].
  turnsByHeight: [number, number, number, number];
  // Turns where nothing was eligible for the player.
  idleTurns: number;
  nodes: SimNode[];
};

// mulberry32: a seeded generator, so runs are repeatable.
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A new leaf can only raise its ancestors, as the database trigger does.
function raiseAncestors(leaf: SimNode): void {
  let height = 0;
  for (let node = leaf.parent; node; node = node.parent) {
    height += 1;
    if (node.height >= height) {
      return;
    }
    node.height = height;
  }
}

export function simulateDay({
  players,
  exponent,
  mergeRate,
  random,
}: DayOptions): DayResult {
  let nextId = 0;
  const addNode = (
    kind: SimNode["kind"],
    parent: SimNode | null,
    playerId: string | null,
  ): SimNode => {
    const node: SimNode = {
      kind,
      id: nextId++,
      height: 0,
      playerId,
      parent,
      depth: parent ? parent.depth + 1 : 0,
      children: [],
    };
    parent?.children.push(node);
    nodes.push(node);
    raiseAncestors(node);
    return node;
  };

  const nodes: SimNode[] = [];
  addNode("drawing", null, null);

  const turnsByHeight: DayResult["turnsByHeight"] = [0, 0, 0, 0];
  let idleTurns = 0;

  // ponytail: players arrive one after another and play their turns back to
  // back, each submitted at once. Overlapping open turns would barely change
  // the shape.
  for (let player = 0; player < players; player += 1) {
    const playerId = `player-${player}`;
    const excluded = new Set<string>();
    for (let turn = 0; turn < TURNS_PER_DAY; turn += 1) {
      const node = pickWeighted(
        eligibleNodes(nodes, playerId, excluded),
        random,
        exponent,
      );
      if (!node) {
        idleTurns += 1;
        continue;
      }
      excluded.add(nodeKey(node));
      turnsByHeight[Math.min(node.height, 3)]! += 1;

      if (node.kind === "guess") {
        addNode("drawing", node, playerId);
        continue;
      }
      const clusters = node.children;
      if (clusters.length > 0 && random() < mergeRate) {
        const cluster = clusters[Math.floor(random() * clusters.length)]!;
        excluded.add(nodeKey(cluster));
      } else {
        addNode("guess", node, playerId);
      }
    }
  }

  return { turnsByHeight, idleTurns, nodes };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

const average = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const percent = (part: number, whole: number) =>
  `${((100 * part) / whole).toFixed(0)}%`;

function main(): void {
  const { values } = parseArgs({
    options: {
      players: { type: "string", default: "100,1000" },
      exponents: { type: "string", default: "1,1.5,2,3" },
      runs: { type: "string", default: "20" },
      merge: { type: "string", default: "0.4" },
      seed: { type: "string", default: "1" },
    },
  });
  const list = (value: string) => value.split(",").map(Number);
  const runs = Number(values.runs);
  const random = seededRandom(Number(values.seed));

  console.log(
    `${runs} runs each, ${TURNS_PER_DAY} turns per player, merge rate ${values.merge}.`,
  );
  console.log("Turns by height of the node handed out, then the final tree.\n");

  for (const players of list(values.players)) {
    const rows = list(values.exponents).map((exponent) => {
      const days = Array.from({ length: runs }, () =>
        simulateDay({
          players,
          exponent,
          mergeRate: Number(values.merge),
          random,
        }),
      );
      const turns = [0, 1, 2, 3].map((height) =>
        days.reduce((sum, day) => sum + day.turnsByHeight[height]!, 0),
      );
      const total = turns.reduce((sum, count) => sum + count, 0);
      const leafDepths = days.map((day) =>
        median(
          day.nodes
            .filter((node) => node.children.length === 0)
            .map((node) => node.depth),
        ),
      );
      const widths = days.map((day) => {
        const width: number[] = [];
        for (const node of day.nodes) {
          width[node.depth] = (width[node.depth] ?? 0) + 1;
        }
        return width;
      });
      const levels = Math.max(...widths.map((width) => width.length));
      return {
        p: exponent,
        leaf: percent(turns[0]!, total),
        "h=1": percent(turns[1]!, total),
        "h=2": percent(turns[2]!, total),
        "h=3+": percent(turns[3]!, total),
        "max depth": Math.max(...widths.map((width) => width.length - 1)),
        "median leaf depth": average(leafDepths).toFixed(1),
        branches: Math.round(
          average(
            days.map(
              (day) =>
                day.nodes.filter((node) => node.children.length === 0).length,
            ),
          ),
        ),
        idle: average(days.map((day) => day.idleTurns)).toFixed(1),
        "width by depth": Array.from({ length: Math.min(levels, 12) }, (_, i) =>
          Math.round(average(widths.map((width) => width[i] ?? 0))),
        ).join(" "),
      };
    });
    console.log(`${players} players`);
    console.table(rows);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
