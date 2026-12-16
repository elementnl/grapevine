"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { DrawingCanvas } from "@/components/DrawingCanvas";
import { postDebug } from "@/components/debug-api";
import type { DrawingData } from "@/types/drawing";

type NewGameFormProps = {
  // Today in the game's time zone, worked out on the server.
  today: string;
};

export function NewGameForm({ today }: NewGameFormProps) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [prompt, setPrompt] = useState("");

  const saveGame = async (drawing: DrawingData) => {
    if (prompt.trim().length === 0) {
      throw new Error("Write the secret prompt first.");
    }
    await postDebug("/api/debug/admin", {
      action: "create_game",
      date,
      prompt,
      drawing,
    });
    router.push("/debug");
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row">
        <label className="flex flex-col gap-1 font-hand text-lg text-ink-muted">
          1. Pick a date
          <input
            className="field"
            min={today}
            onChange={(event) => setDate(event.target.value)}
            required
            type="date"
            value={date}
          />
        </label>
        <label className="flex flex-1 flex-col gap-1 font-hand text-lg text-ink-muted">
          2. Write a secret prompt
          <input
            autoComplete="off"
            className="field"
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="A concrete, drawable prompt"
            value={prompt}
          />
        </label>
      </div>
      <div className="flex flex-col gap-2">
        <p className="font-hand text-lg text-ink-muted">
          3. Draw it: this is the starter drawing players see first
        </p>
        <DrawingCanvas
          onSubmit={saveGame}
          prompt={prompt.trim() || "Your secret prompt"}
          submitLabel="Save game"
        />
      </div>
    </div>
  );
}
