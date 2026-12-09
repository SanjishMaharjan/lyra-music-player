/**
 * At most two native players for the whole session: the one playing ("main") and a spare used
 * only for crossfades. Players are reused, never re-created per song. Android has a small limit on
 * simultaneous audio decoders, so creating a player per song (and not freeing it) eventually
 * leaves none, and every song gets stuck loading.
 */
export class DeckPool<T> {
  private decks: [T | null, T | null] = [null, null];
  private mainIdx = 0;

  constructor(
    private readonly make: () => T,
    private readonly free: (deck: T) => void,
  ) {}

  /** The playing deck (created on first use). */
  main(): T {
    return (this.decks[this.mainIdx] ??= this.make());
  }

  /** The other deck, for fading in the next song (created on first use). */
  spare(): T {
    const i = 1 - this.mainIdx;
    return (this.decks[i] ??= this.make());
  }

  /** After a crossfade: the spare becomes the playing deck. */
  swap(): void {
    this.mainIdx = 1 - this.mainIdx;
  }

  /**
   * Swap a broken playing deck for a fresh one. A native player that hit an error can't be
   * re-prepared through the JS API, so reusing it would leave every later song stuck.
   */
  replaceMain(): T {
    const old = this.decks[this.mainIdx];
    if (old) this.free(old);
    this.decks[this.mainIdx] = this.make();
    return this.decks[this.mainIdx]!;
  }

  isMain(deck: T): boolean {
    return this.decks[this.mainIdx] === deck;
  }

  /** Free both native players (e.g. when the app is closing). */
  dispose(): void {
    for (const d of this.decks) if (d) this.free(d);
    this.decks = [null, null];
    this.mainIdx = 0;
  }
}
