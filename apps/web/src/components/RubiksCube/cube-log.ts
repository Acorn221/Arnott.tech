import { applyMove, invert, type Move } from "./cube";

export interface Turn {
  /** Turns are ordered by clock, then by player for turns made at once */
  clock: number;
  by: string;
  move: Move;
}

/** Everyone in a session shares its history. The oldest session wins. */
interface Session {
  id: string;
  startedAt: number;
}

export interface CubeSnapshot {
  session: Session;
  /** The state before any of the turns */
  base: string;
  /** The last turn that's been folded into the base */
  folded: Pick<Turn, "clock" | "by">;
  turns: Turn[];
}

const MAX_TURNS = 400;

type Order = Pick<Turn, "clock" | "by">;

export const isAfter = (a: Order, b: Order) =>
  a.clock === b.clock ? a.by > b.by : a.clock > b.clock;

/**
 * The turns made so far. Browsers get them at different times but always sort
 * them the same way, so they all end up with the same cube.
 */
export class CubeLog {
  private clock = 0;
  private snapshot: CubeSnapshot;

  constructor(
    private player: string,
    base: string,
    startedAt: number,
  ) {
    const session = { id: `${player}-${startedAt}`, startedAt };
    this.snapshot = { session, base, folded: { clock: 0, by: "" }, turns: [] };
  }

  get state() {
    const { base, turns } = this.snapshot;
    return turns.reduce((state, { move }) => applyMove(state, move), base);
  }

  get sessionId() {
    return this.snapshot.session.id;
  }

  getSnapshot(): CubeSnapshot {
    return this.snapshot;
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

  merge(theirs: CubeSnapshot) {
    const ours = this.snapshot;
    const all = [...ours.turns, ...theirs.turns];
    for (const { clock } of [theirs.folded, ...all]) this.observe(clock);

    if (ours.session.id !== theirs.session.id) {
      const isOlder =
        theirs.session.startedAt === ours.session.startedAt
          ? theirs.session.id < ours.session.id
          : theirs.session.startedAt < ours.session.startedAt;
      if (isOlder) this.snapshot = { ...theirs, turns: [...theirs.turns] };
      return;
    }
    const { base, folded } = isAfter(theirs.folded, ours.folded) ? theirs : ours;
    this.snapshot = { session: ours.session, base, folded, turns: [] };
    for (const turn of all) this.insert(turn);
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
