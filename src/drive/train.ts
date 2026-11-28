/** Which train the engine pulls. Pure: no rendering, no DOM. */
export type TrainKind = 'freight' | 'passenger';

export const TRAIN_KINDS: readonly TrainKind[] = ['freight', 'passenger'];

export const DEFAULT_TRAIN_KIND: TrainKind = 'freight';

/** Reads a stored or typed value back into a kind; anything unknown is freight. */
export function asTrainKind(value: unknown): TrainKind {
  return TRAIN_KINDS.find((kind) => kind === value) ?? DEFAULT_TRAIN_KIND;
}
