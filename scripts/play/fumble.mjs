/** The short clumsy game, for a card: the first 60 of `fumble-long`'s 300 actions and the same three scenes. */
import { clumsyGame } from './clumsy-game.mjs';

export default async function fumble(play) {
  await clumsyGame(play, 60);
}
