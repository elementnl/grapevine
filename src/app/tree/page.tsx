import Link from "next/link";
import { Suspense } from "react";

import { TreeCanvas } from "@/components/TreeCanvas";
import { layoutTree } from "@/components/tree-layout";
import { isGameId } from "@/server/admin/admin-validation";
import { getAdminUser } from "@/server/auth/admin";
import { today } from "@/server/days/calendar";
import { getGame, getLatestFrozenGame } from "@/server/turns/turns";

// Players only ever see a finished tree; today's grows out of sight. Admins
// can open any game with ?game=<id>.
async function findGame(gameId: string | string[] | undefined) {
  if (!isGameId(gameId)) {
    return getLatestFrozenGame();
  }
  const game = await getGame(gameId);
  if (!game) {
    return null;
  }
  // A game ended by hand today is frozen too, but its date isn't over.
  if (game.status === "frozen" && game.date < today()) {
    return game;
  }
  return (await getAdminUser()) ? game : null;
}

async function Tree({
  searchParams,
}: {
  searchParams: PageProps<"/tree">["searchParams"];
}) {
  const { game: gameId } = await searchParams;
  const game = await findGame(gameId);
  if (!game) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
        <h1 className="font-hand text-4xl font-bold">Nothing to see yet</h1>
        <p className="max-w-sm text-ink-muted">
          Each day&apos;s tree opens here at midnight Eastern, once the day is
          over. Come back tomorrow to see where today&apos;s drawings went.
        </p>
        <Link className="btn" href="/">
          Back to the game
        </Link>
      </main>
    );
  }

  return (
    <TreeCanvas
      date={game.date}
      drift={game.drift}
      layout={layoutTree(game.prompt, game.nodes)}
      status={game.status}
    />
  );
}

export default function TreePage({ searchParams }: PageProps<"/tree">) {
  return (
    <Suspense
      fallback={
        <p className="m-auto font-hand text-xl text-ink-muted">
          Unrolling the tree…
        </p>
      }
    >
      <Tree searchParams={searchParams} />
    </Suspense>
  );
}
