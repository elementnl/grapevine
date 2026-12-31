import "server-only";

import { CLUSTER_SIMILARITY_THRESHOLD } from "@/constants/clustering";
import { getSupabaseAdminClient } from "@/server/shared/supabase";
import { embeddingInput, wordingKey } from "@/server/turns/clustering";
import { embedText } from "@/server/turns/embeddings";
import type { ChainNode, Drift, GameChain } from "@/types/game";

// Puts each cluster's similarity to the prompt on its node. The prompt's own
// wording always counts as a match, even without embeddings.
export function scoreGuesses(
  prompt: string,
  nodes: ChainNode[],
  similarities: Record<string, number>,
): ChainNode[] {
  const target = wordingKey(prompt.trim());
  return nodes.map((node) => {
    if (node.kind !== "guess") {
      return node;
    }
    const exact = [node.text, ...node.aliases].some(
      (text) => wordingKey(text) === target,
    );
    return {
      ...node,
      promptSimilarity: exact ? 1 : (similarities[node.id] ?? null),
    };
  });
}

// Null when the node hangs off something that isn't shown.
function chainTo(
  node: ChainNode,
  byKey: Map<string, ChainNode>,
): ChainNode[] | null {
  const chain = [node];
  for (let current = node; current.parentId !== null;) {
    const parentKind = current.kind === "drawing" ? "guess" : "drawing";
    const parent = byKey.get(`${parentKind}-${current.parentId}`);
    if (!parent) {
      return null;
    }
    chain.unshift(parent);
    current = parent;
  }
  return chain;
}

// Picks the branch to show off: of the guesses that match the prompt, the one
// that survived the longest chain; if none do, the closest guess.
export function summarizeDrift(
  nodes: ChainNode[],
  threshold: number = CLUSTER_SIMILARITY_THRESHOLD,
): Drift | null {
  const byKey = new Map(nodes.map((node) => [`${node.kind}-${node.id}`, node]));
  let best: { chain: ChainNode[]; similarity: number } | null = null;

  for (const node of nodes) {
    const similarity =
      node.kind === "guess" ? (node.promptSimilarity ?? null) : null;
    const chain = similarity === null ? null : chainTo(node, byKey);
    if (similarity === null || !chain) {
      continue;
    }
    const matches = similarity >= threshold;
    const better =
      !best ||
      (matches && best.similarity >= threshold
        ? chain.length > best.chain.length ||
          (chain.length === best.chain.length && similarity > best.similarity)
        : similarity > best.similarity);
    if (better) {
      best = { chain, similarity };
    }
  }

  return (
    best && {
      recovered: best.similarity >= threshold,
      chain: best.chain.map(({ kind, id }) => ({ kind, id })),
      guessCount: best.chain.filter((node) => node.kind === "guess").length,
    }
  );
}

async function readSimilarities(
  gameId: string,
): Promise<Record<string, number> | null> {
  const { data, error } = await getSupabaseAdminClient().rpc(
    "prompt_similarities",
    { target_day_id: gameId },
  );
  if (error) {
    throw error;
  }
  // The function returns {"head id": similarity}, or null with no embedding.
  return data as Record<string, number> | null;
}

// Never throws: the tree is still worth showing without its scores.
async function loadSimilarities(
  game: Pick<GameChain, "id" | "prompt">,
): Promise<Record<string, number>> {
  try {
    const known = await readSimilarities(game.id);
    if (known) {
      return known;
    }
    const vector = await embedText(embeddingInput(game.prompt.trim()));
    if (!vector) {
      return {};
    }
    // Only if the prompt is still the one embedded: an admin can edit it.
    const { error } = await getSupabaseAdminClient()
      .from("days")
      .update({ prompt_embedding: JSON.stringify(vector) })
      .eq("id", game.id)
      .eq("initial_prompt", game.prompt);
    if (error) {
      throw error;
    }
    return (await readSimilarities(game.id)) ?? {};
  } catch (error) {
    console.error(`Measuring drift for game ${game.id} failed.`, error);
    return {};
  }
}

export async function measureDrift(
  game: GameChain,
): Promise<Pick<GameChain, "nodes" | "drift">> {
  const hasGuesses = game.nodes.some((node) => node.kind === "guess");
  if (!hasGuesses) {
    return { nodes: game.nodes, drift: null };
  }
  const nodes = scoreGuesses(
    game.prompt,
    game.nodes,
    await loadSimilarities(game),
  );
  return { nodes, drift: summarizeDrift(nodes) };
}
