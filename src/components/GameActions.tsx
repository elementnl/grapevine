import { ActionButton } from "@/components/ActionButton";
import { GameDateEditor } from "@/components/GameDateEditor";
import type { GameStatus } from "@/types/game";

type GameActionsProps = {
  game: {
    id: string;
    date: string;
    status: GameStatus;
    picked: boolean;
    played: boolean;
  };
  // Today in the game's time zone, worked out on the server.
  today: string;
  // Where to land after deleting; a detail page can't stay on its own game.
  afterDelete?: string;
};

// The same controls on the Games list and a game's own page.
export function GameActions({ game, today, afterDelete }: GameActionsProps) {
  const waiting = game.status === "scheduled";
  return (
    <>
      {game.status === "live" && (
        <ActionButton
          confirm="End today's game now? Players get no game until you make another one live today."
          payload={{ action: "end_game", gameId: game.id }}
        >
          End game
        </ActionButton>
      )}
      {waiting && game.date === today && (
        <ActionButton
          confirm="Switch players to this game now? Whatever is live is paused and keeps its turns."
          payload={{ action: "pick_game", gameId: game.id }}
          variant="primary"
        >
          {game.played ? "Resume" : "Make live"}
        </ActionButton>
      )}
      {waiting && game.date > today && !game.picked && (
        <ActionButton payload={{ action: "pick_game", gameId: game.id }}>
          Pick for this date
        </ActionButton>
      )}
      {waiting && !game.played && game.date >= today && (
        <GameDateEditor date={game.date} gameId={game.id} today={today} />
      )}
      <ActionButton
        confirm="Delete this game and every drawing and guess in it? This can't be undone."
        payload={{ action: "delete_game", gameId: game.id }}
        redirectTo={afterDelete}
        variant="danger"
      >
        Delete
      </ActionButton>
    </>
  );
}
