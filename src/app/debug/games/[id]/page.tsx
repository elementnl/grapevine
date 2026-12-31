import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import { ActionButton } from "@/components/ActionButton";
import { GameActions } from "@/components/GameActions";
import { PromptEditor } from "@/components/PromptEditor";
import { StatusBadge } from "@/components/StatusBadge";
import { playerLabel } from "@/components/player-label";
import { listGames } from "@/server/admin/admin";
import { isGameId } from "@/server/admin/admin-validation";
import { requireAdmin } from "@/server/auth/admin";
import { today } from "@/server/days/calendar";
import { getGame } from "@/server/turns/turns";

async function GameDetail({
  params,
}: {
  params: PageProps<"/debug/games/[id]">["params"];
}) {
  const { id } = await params;
  await requireAdmin();
  if (!isGameId(id)) {
    notFound();
  }
  // ponytail: the summary comes from the full list; fine at debug-page scale.
  const [game, summary] = await Promise.all([
    getGame(id),
    listGames().then((games) => games.find((each) => each.id === id)),
  ]);
  if (!game || !summary) {
    notFound();
  }

  // Top to bottom, the order the turns were played in.
  const nodes = [...game.nodes].sort(
    (a, b) => a.depth - b.depth || a.id - b.id,
  );

  return (
    <>
      <Link
        className="self-start font-hand text-ink-muted hover:text-ink"
        href="/debug"
      >
        ← All games
      </Link>

      <header className="flex flex-col gap-3">
        <PromptEditor gameId={game.id} prompt={game.prompt} />
        <div className="flex flex-wrap items-center gap-3 text-ink-muted">
          <StatusBadge
            picked={summary.picked}
            played={summary.played}
            status={game.status}
          />
          <span>{game.date}</span>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <Link
            className="btn btn-primary px-3 py-1 text-base"
            href={`/tree?game=${game.id}`}
          >
            See the tree
          </Link>
          {game.status === "live" && (
            <Link className="btn px-3 py-1 text-base" href="/">
              Play
            </Link>
          )}
          <GameActions afterDelete="/debug" game={summary} today={today()} />
        </div>
      </header>

      <section aria-labelledby="turns-heading" className="flex flex-col gap-3">
        <h2 className="font-hand text-xl text-ink-muted" id="turns-heading">
          Turns ({nodes.length})
        </h2>
        {nodes.length === 0 ? (
          <p className="text-ink-muted">Nothing has been drawn yet.</p>
        ) : (
          <ol className="sketch divide-y-2 divide-dashed divide-ink-faint">
            {nodes.map((node, index) => (
              <li
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
                key={`${node.kind}-${node.id}`}
              >
                <span className="w-8 shrink-0 font-hand text-xl text-ink-muted tabular-nums">
                  {index + 1}.
                </span>
                <div className="min-w-0 flex-1">
                  {node.kind === "drawing" ? (
                    <div className="w-32">
                      {/* eslint-disable-next-line @next/next/no-img-element -- already a small, cached image */}
                      <img
                        alt={`Drawing ${index + 1}`}
                        className="sketch aspect-square w-full"
                        loading="lazy"
                        src={node.imageUrl}
                      />
                    </div>
                  ) : (
                    <>
                      <p className="font-hand text-2xl font-bold">
                        <span className="marker">{node.text}</span>
                        {node.count > 1 && (
                          <span className="ml-2 text-base font-normal text-ink-muted">
                            ×{node.count}
                          </span>
                        )}
                      </p>
                      {node.aliases.length > 0 && (
                        <p className="text-sm text-ink-muted">
                          Also: {node.aliases.join(" · ")}
                        </p>
                      )}
                    </>
                  )}
                  <p className="mt-1 text-sm text-ink-muted">
                    {node.kind === "drawing"
                      ? node.parentId === null
                        ? "Starter drawing"
                        : "Drawing"
                      : node.count > 1
                        ? "Guess cluster started"
                        : "Guess"}{" "}
                    by {playerLabel(node.playerId)}
                  </p>
                </div>
                <ActionButton
                  confirm={
                    node.kind === "guess" && node.count > 1
                      ? `Delete this cluster of ${node.count} guesses and everything after it?`
                      : `Delete this ${node.kind} and everything after it?`
                  }
                  payload={{
                    action: "delete_node",
                    kind: node.kind,
                    id: node.id,
                  }}
                  variant="danger"
                >
                  Delete
                </ActionButton>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

export default function GamePage({ params }: PageProps<"/debug/games/[id]">) {
  return (
    <Suspense fallback={<p className="font-hand text-ink-muted">Loading…</p>}>
      <GameDetail params={params} />
    </Suspense>
  );
}
