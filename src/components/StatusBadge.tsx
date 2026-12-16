import type { GameStatus } from "@/types/game";

type BadgeKind = GameStatus | "paused" | "picked";

const badge: Record<BadgeKind, { label: string; className: string }> = {
  live: { label: "Live", className: "bg-grape-wash text-grape-strong" },
  frozen: { label: "Ended", className: "bg-white text-ink-muted" },
  scheduled: { label: "Waiting", className: "bg-white text-ink-muted" },
  // Was live today and was swapped out; its turns are kept.
  paused: { label: "Paused", className: "bg-white text-ink-muted" },
  // Not started yet, and the one players get on its date.
  picked: { label: "Picked", className: "bg-grape-wash text-grape-strong" },
};

type StatusBadgeProps = {
  status: GameStatus;
  picked?: boolean;
  played?: boolean;
};

export function StatusBadge({ status, picked, played }: StatusBadgeProps) {
  const kind: BadgeKind =
    status !== "scheduled"
      ? status
      : played
        ? "paused"
        : picked
          ? "picked"
          : "scheduled";
  const { label, className } = badge[kind];
  return (
    <span
      className={`sketch-alt inline-block px-2.5 py-0.5 font-hand text-sm font-bold ${className}`}
    >
      {label}
    </span>
  );
}
