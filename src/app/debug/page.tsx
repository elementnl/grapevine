import Link from "next/link";
import { Suspense } from "react";

import { GameActions } from "@/components/GameActions";
import { StatusBadge } from "@/components/StatusBadge";
import { listGames } from "@/server/admin/admin";
import { today as getToday } from "@/server/days/calendar";
import type { GameSummary } from "@/types/admin";

function counts(game: GameSummary): string {
  const drawings = `${game.drawings} ${game.drawings === 1 ? "drawing" : "drawings"}`;
  const guesses = `${game.guesses} ${game.guesses === 1 ? "guess" : "guesses"}`;
  return `${drawings} · ${guesses}`;
}

function GameRow({ game, today }: { game: GameSummary; today: string }) {
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            className="truncate font-hand text-xl font-bold hover:text-grape"
            href={`/debug/games/${game.id}`}
          >
            {game.prompt}
          </Link>
          <StatusBadge
            picked={game.picked}
            played={game.played}
            status={game.status}
          />
        </div>
        <p className="text-sm text-ink-muted">
          {game.date} · {counts(game)}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-start gap-2">
        {game.status === "live" && (
          <Link className="btn btn-primary px-3 py-1 text-base" href="/">
            Play
          </Link>
        )}
        <GameActions game={game} today={today} />
      </div>
    </li>
  );
}

function GameGroup({
  title,
  games,
  today,
  empty,
}: {
  title: string;
  games: GameSummary[];
  today: string;
  empty?: string;
}) {
  if (games.length === 0 && !empty) {
    return null;
  }
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-hand text-xl text-ink-muted">{title}</h2>
      {games.length === 0 ? (
        <p className="sketch-alt p-6 text-ink-muted">{empty}</p>
      ) : (
        <ul className="sketch divide-y-2 divide-dashed divide-ink-faint">
          {games.map((game) => (
            <GameRow game={game} key={game.id} today={today} />
          ))}
        </ul>
      )}
    </section>
  );
}

async function GamesList() {
  const [games, today] = [await listGames(), getToday()];

  // Today: the live game first, then the rest in the order they were made.
  const todays = games
    .filter((game) => game.date === today)
    .sort((a, b) => Number(b.status === "live") - Number(a.status === "live"));
  const upcoming = games.filter((game) => game.date > today);
  const upcomingDates = [...new Set(upcoming.map((game) => game.date))].sort();
  const earlier = games.filter((game) => game.date < today);

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-hand text-4xl font-bold">Games</h1>
        <Link className="btn btn-primary" href="/debug/new">
          + New game
        </Link>
      </header>
      <p className="max-w-prose text-ink-muted">
        Players get the picked game for each date. It opens at midnight Eastern,
        or straight away for today when nothing is live. &ldquo;Make live&rdquo;
        switches today&apos;s game now; the game it replaces is paused and can
        be resumed until midnight.
      </p>

      <GameGroup
        empty="No games for today. Make one, or there is nothing to play until tomorrow's opens."
        games={todays}
        title={`Today, ${today}`}
        today={today}
      />
      {upcomingDates.map((date) => (
        <GameGroup
          games={upcoming.filter((game) => game.date === date)}
          key={date}
          title={date}
          today={today}
        />
      ))}
      <GameGroup
        games={earlier}
        title="Finished: the tree players can browse"
        today={today}
      />
    </>
  );
}

// Data loads inside the page's own boundary so navigations stay instant.
export default function GamesPage() {
  return (
    <Suspense fallback={<p className="font-hand text-ink-muted">Loading…</p>}>
      <GamesList />
    </Suspense>
  );
}
