/** The long clumsy game, for the night: 300 actions, then the three scenes (`clumsy-game.mjs`). */
import { clumsyGame } from './clumsy-game.mjs';

export default async function fumbleLong(play) {
  await clumsyGame(play, 300);
}
