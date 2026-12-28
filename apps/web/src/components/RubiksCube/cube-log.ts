import { applyMove, invert, type Move } from "./cube";

export interface Turn {
  /** Turns are ordered by clock, then by player for turns made at once */
  clock: number;
  by: string;
  move: Move;
}

export type Order = Pick<Turn, "clock" | "by">;

/**
 * Everyone shares one history. Tabs from before that each started their own, and
 * the oldest won, so this looks like the oldest to them.
 */
const SESSION = { id: "shared", startedAt: 0 };

export interface CubeSnapshot {
  session: typeof SESSION;
  /** The state before any of the turns */
  base: string;
  /** The last turn that's been folded into the base */
  folded: Order;
  turns: Turn[];
}

const MAX_TURNS = 400;
/** Further ahead than anyone could get, so the clock can't be used up */
export const MAX_CLOCK_JUMP = 1e9;

export const isAfter = (a: Order, b: Order) =>
  a.clock === b.clock ? a.by > b.by : a.clock > b.clock;

const compare = (a: Order, b: Order) => Number(isAfter(a, b)) - Number(isAfter(b, a));

/**
 * The turns made so far. Browsers get them at different times but always sort
 * them the same way, so they all end up with the same cube.
 */
export class CubeLog {
  private clock = 0;
  private snapshot: CubeSnapshot;

  /** Carries on from a cube that has every turn up to this one */
  constructor(
    private player: string,
    base: string,
    folded: Order = { clock: 0, by: "" },
  ) {
    this.clock = folded.clock;
    this.snapshot = { session: SESSION, base, folded, turns: [] };
  }

  get state() {
    const { base, turns } = this.snapshot;
    return turns.reduce((state, { move }) => applyMove(state, move), base);
  }

  get sessionId() {
    return this.snapshot.session.id;
  }

  /** The last turn it has */
  get latest(): Order {
    const { folded, turns } = this.snapshot;
    const { clock, by } = turns[turns.length - 1] ?? folded;
    return { clock, by };
  }

  getSnapshot(): CubeSnapshot {
    return this.snapshot;
  }

  /** Whether someone could really have got this far ahead of us */
  isPlausible(clock: number) {
    return clock <= this.clock + MAX_CLOCK_JUMP;
  }

  /** The next point in time, after everything seen so far */
  tick() {
    return ++this.clock;
  }

  observe(clock: number) {
    this.clock = Math.max(this.clock, clock);
  }

  add(move: Move): Turn {
    const turn = { clock: this.tick(), by: this.player, move };
    this.insert(turn);
    return turn;
  }

  /** Returns the moves that bring a cube that hadn't seen this turn up to date */
  receive(turn: Turn): Move[] {
    this.observe(turn.clock);
    const later = this.insert(turn);
    if (!later) return [];
    const { move } = turn;
    // Turns around the same axis give the same result in any order
    if (later.every(({ axis }) => axis === move.axis)) return [move];
    return [...invert(later), move, ...later];
  }

  /** Ends up the same for everyone, whoever merges into whom */
  merge(theirs: CubeSnapshot) {
    const ours = this.snapshot;
    if (theirs.session.id !== ours.session.id) return;
    const all = [...ours.turns, ...theirs.turns];
    for (const { clock } of [theirs.folded, ...all]) this.observe(clock);

    const isNewer = compare(theirs.folded, ours.folded) || (theirs.base > ours.base ? 1 : -1);
    const { base, folded } = isNewer > 0 ? theirs : ours;
    const turns = all
      .filter((turn) => isAfter(turn, folded))
      .sort(compare)
      .filter((turn, i, sorted) => i === 0 || isAfter(turn, sorted[i - 1]));
    this.snapshot = { session: SESSION, base, folded, turns };
    // Only once they're all in order, or each side would fold different ones
    while (this.snapshot.turns.length > MAX_TURNS) this.fold();
  }

  /** Catch up with a cube that has every turn up to this one */
  mergeState(base: string, folded: Order) {
    this.merge({ session: SESSION, base, folded, turns: [] });
  }

  /** Returns the moves that come after it, or null if we already have it */
  private insert(turn: Turn): Move[] | null {
    const { turns, folded } = this.snapshot;
    if (!isAfter(turn, folded)) return null;
    let i = turns.length;
    while (i > 0 && isAfter(turns[i - 1], turn)) i--;
    if (i > 0 && !isAfter(turn, turns[i - 1])) return null;
    const later = turns.slice(i).map(({ move }) => move);
    turns.splice(i, 0, turn);
    if (turns.length > MAX_TURNS) this.fold();
    return later;
  }

  private fold() {
    const old = this.snapshot.turns.splice(0, MAX_TURNS / 2);
    const { clock, by } = old[old.length - 1];
    this.snapshot.base = old.reduce(
      (state, { move }) => applyMove(state, move),
      this.snapshot.base,
    );
    this.snapshot.folded = { clock, by };
  }
}
