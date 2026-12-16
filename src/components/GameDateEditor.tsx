"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { postDebug } from "@/components/debug-api";

type GameDateEditorProps = {
  gameId: string;
  date: string;
  // The earliest date allowed: today in the game's time zone.
  today: string;
};

export function GameDateEditor({ gameId, date, today }: GameDateEditorProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(date);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await postDebug("/api/debug/admin", {
        action: "set_game_date",
        gameId,
        date: value,
      });
      setEditing(false);
      router.refresh();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not move the game.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (!editing) {
    return (
      <button
        className="btn px-3 py-1 text-base"
        onClick={() => {
          setValue(date);
          setEditing(true);
        }}
        type="button"
      >
        Change date
      </button>
    );
  }

  return (
    <form className="inline-flex flex-col gap-1" onSubmit={save}>
      <span className="inline-flex flex-wrap gap-2">
        <input
          aria-label="New date"
          className="field py-1"
          disabled={busy}
          min={today}
          onChange={(event) => setValue(event.target.value)}
          required
          type="date"
          value={value}
        />
        <button
          className="btn btn-primary px-3 py-1 text-base"
          disabled={busy}
          type="submit"
        >
          {busy ? "Moving…" : "Move"}
        </button>
        <button
          className="btn px-3 py-1 text-base"
          disabled={busy}
          onClick={() => setEditing(false)}
          type="button"
        >
          Cancel
        </button>
      </span>
      {error && (
        <span aria-live="polite" className="text-sm text-danger">
          {error}
        </span>
      )}
    </form>
  );
}
