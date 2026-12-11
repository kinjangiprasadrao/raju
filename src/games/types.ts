export interface GameCompletePayload {
  score: number;
  durationSec: number;
  difficulty: string;
  outcome: 'win' | 'loss' | 'draw' | 'completed';
  isMultiplayer?: boolean;
  metadata?: Record<string, unknown>;
}

export interface GameComponentProps {
  onComplete: (payload: GameCompletePayload) => void;
  initialRoomCode?: string;
  initialMode?: 'solo' | 'friends';
}
