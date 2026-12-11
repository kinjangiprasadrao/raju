import React from 'react';
import { GameComponentProps } from './types';
import { LudoKingGame } from './LudoKingGame';
import { EightBallPoolGame } from './EightBallPoolGame';
import { CarromPoolGame } from './CarromPoolGame';
import { UnoCardsGame } from './UnoCardsGame';
import { AsphaltLegendsGame } from './AsphaltLegendsGame';
import { SnakeBattleGame } from './SnakeBattleGame';
import { ChessBlitzGame } from './ChessBlitzGame';
import { BattleshipArmadaGame } from './BattleshipArmadaGame';
import { TicTacToeGame } from './TicTacToeGame';
import { RockPaperScissorsGame } from './RockPaperScissorsGame';

/**
 * Modular GAMEVERSE Game Registry.
 * All 10 titles support Play Solo (Computer AI) and Play With Friends (Invitation Code / Link).
 */
export const GAME_COMPONENTS: Record<string, React.ComponentType<GameComponentProps>> = {
  'ludo-king': LudoKingGame,
  'eight-ball-pool': EightBallPoolGame,
  'carrom-pool': CarromPoolGame,
  'uno-cards': UnoCardsGame,
  'asphalt-legends': AsphaltLegendsGame,
  'snake-battle': SnakeBattleGame,
  'chess-blitz': ChessBlitzGame,
  'battleship-armada': BattleshipArmadaGame,
  'tic-tac-toe': TicTacToeGame,
  'rock-paper-scissors': RockPaperScissorsGame,
};
