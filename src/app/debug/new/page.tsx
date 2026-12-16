import { Suspense } from "react";

import { NewGameForm } from "@/components/NewGameForm";
import { requireAdmin } from "@/server/auth/admin";
import { today } from "@/server/days/calendar";

async function NewGame() {
  await requireAdmin();
  return <NewGameForm today={today()} />;
}

export default function NewGamePage() {
  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="font-hand text-4xl font-bold">New game</h1>
        <p className="max-w-prose text-ink-muted">
          A date can have several games; players get the one picked for it,
          which is the first one saved unless you pick another on the Games
          page. A game for today starts straight away if nothing is live.
          Otherwise it opens at midnight Eastern on its date. You are the
          starter&apos;s author, so pick Player A in the top bar first if
          you&apos;re testing alone.
        </p>
      </header>
      {/* Data loads inside the page's own boundary so navigations stay instant. */}
      <Suspense fallback={<p className="font-hand text-ink-muted">Loading…</p>}>
        <NewGame />
      </Suspense>
    </>
  );
}
