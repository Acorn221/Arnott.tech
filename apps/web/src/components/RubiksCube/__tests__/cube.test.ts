import { Matrix4, PerspectiveCamera, Quaternion, Vector2, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applyMove,
  CUBIES,
  isSolved,
  MIN_SOLVE_TURNS,
  type Move,
  scramble,
  SOLVED,
  STICKERS,
  type Vec,
} from "../cube";
import { CubeLog, type Turn } from "../cube-log";
import { CELEBRATE_EVERY_MS, CubeController } from "../CubeController";
import { CENTERS, placeSpring, SPRING } from "../hardware";
import { decode, encode, type View } from "../messages";
import { createCoreMesh, createDistance, createPieceMesh, getCoreDistance, PIECES } from "../piece-mesh";
import { type Mode, PiecePose } from "../piece-pose";
import { getTwist, isState, twistCorner, untwist } from "../twist";
import { getHome, getUp } from "../worlds";

const run = (state: string, moves: Move[]) => moves.reduce(applyMove, state);
const R: Move = { axis: 0, layer: 1, turns: -1 };
const U: Move = { axis: 1, layer: 1, turns: -1 };
const inverse = (move: Move): Move => ({ ...move, turns: -move.turns });
const repeat = (moves: Move[], times: number) =>
  Array.from({ length: times }, () => moves).flat();

describe("cube", () => {
  it("has 54 stickers and comes back after four turns", () => {
    expect(STICKERS).toHaveLength(54);
    for (const axis of [0, 1, 2] as const) {
      for (const layer of [-1, 0, 1] as const) {
        const move = { axis, layer, turns: 1 };
        expect(run(SOLVED, [move])).not.toBe(SOLVED);
        expect(run(SOLVED, repeat([move], 4))).toBe(SOLVED);
      }
    }
  });

  it("matches the known cycle lengths of a real cube", () => {
    const order = (moves: Move[]) => {
      let state = run(SOLVED, moves);
      let count = 1;
      while (state !== SOLVED) {
        state = run(state, moves);
        count++;
      }
      return count;
    };
    expect(order([R, U, inverse(R), inverse(U)])).toBe(6);
    expect(order([R, U])).toBe(105);
    expect(order([R, inverse(U)])).toBe(63);
  });

  it("knows when it's solved, whichever way up it is", () => {
    const wholeCube = ([-1, 0, 1] as const).map((layer): Move => ({ axis: 0, layer, turns: 1 }));
    expect(isSolved(run(SOLVED, wholeCube))).toBe(true);
    expect(isSolved(run(SOLVED, [R]))).toBe(false);
  });

  it("scrambles without losing any stickers", () => {
    expect([...scramble()].sort().join("")).toBe([...SOLVED].sort().join(""));
  });
});

describe("sharing", () => {
  it("ignores messages that make no sense", () => {
    const { buffer } = new TextEncoder().encode("{");
    expect(decode(buffer)).toBeNull();
    const turn = { clock: 1, by: "a", move: R };
    const bad: unknown[] = [
      null,
      [],
      { type: "turn" },
      { type: "turn", session: "s", turn: { ...turn, move: { ...R, axis: 3 } } },
      { type: "turn", session: "s", turn: { ...turn, clock: "1" } },
      { type: "drag", drag: { axis: 1, layer: 1, angle: "1" } },
      { type: "view", clock: 1, by: "a", view: [0, 0, 1] },
      { type: "snapshot", snapshot: { ...new CubeLog("a", SOLVED).getSnapshot(), base: "R" } },
    ];
    for (const message of bad) expect(decode(encode(message as never))).toBeNull();
    const good = { type: "turn" as const, session: "s", turn };
    expect(decode(encode(good))).toEqual(good);
    const snapshot = { type: "snapshot" as const, snapshot: new CubeLog("a", SOLVED).getSnapshot() };
    expect(decode(encode(snapshot))).toEqual(snapshot);
  });

  it("leaves everyone with the same cube, however laggy they are", () => {
    let seed = 1;
    const random = (n: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    const camera = new PerspectiveCamera(25, 1, 0.1, 100);
    let replayed = 0;
    for (let round = 0; round < 25; round++) {
      const start = scramble();
      const first = new CubeLog("a", start);
      const join = (id: string) => {
        const log = new CubeLog(id, start);
        log.merge(structuredClone(first.getSnapshot()));
        return log;
      };
      const players = [first, join("b"), join("c")].map((log) => ({
        log,
        cube: new CubeController(log.state, camera, () => new DOMRect(0, 0, 400, 400)),
        inboxes: [[], [], []] as Turn[][],
      }));
      const deliver = ({ log, cube, inboxes }: (typeof players)[0], from: number) => {
        const turn = inboxes[from].shift();
        if (!turn) return;
        const moves = log.receive(turn);
        if (moves.length > 1) replayed++;
        cube.play(moves);
      };

      for (let i = 0; i < 240; i++) {
        const n = random(3);
        const player = players[n];
        const action = random(4);
        if (action === 0) {
          const move: Move = {
            axis: random(3) as 0 | 1 | 2,
            layer: (random(3) - 1) as -1 | 0 | 1,
            turns: 1 + random(3),
          };
          player.cube.turnNow(move);
          const turn = player.log.add(move);
          players.forEach(({ inboxes }, to) => to !== n && inboxes[n].push(turn));
        } else if (action === 3) {
          player.cube.step(1 / 30);
        } else {
          deliver(player, random(3));
        }
      }
      for (const player of players) {
        player.inboxes.forEach((inbox, from) => {
          while (inbox.length > 0) deliver(player, from);
        });
      }
      for (const { log, cube } of players) {
        while (cube.step(1 / 30));
        expect(log.state).toBe(first.state);
        expect(cube.state).toBe(first.state);
      }
    }
    expect(replayed).toBeGreaterThan(50);
  });

  it("catches up after losing touch, even once old turns are folded away", () => {
    const start = scramble();
    const a = new CubeLog("a", start);
    const b = new CubeLog("b", start);
    for (let i = 0; i < 900; i++) a.add(i % 2 ? R : U);
    b.add(U);
    b.merge(structuredClone(a.getSnapshot()));
    a.merge(structuredClone(b.getSnapshot()));
    expect(a.getSnapshot().turns.length).toBeLessThanOrEqual(400);
    expect(b.state).toBe(a.state);
  });

  const makeTurns = (log: CubeLog, count: number) => {
    for (let i = 0; i < count; i++) log.add([R, U, inverse(R)][i % 3]);
  };
  const meet = (a: CubeLog, b: CubeLog) => {
    const [ours, theirs] = [structuredClone(a.getSnapshot()), structuredClone(b.getSnapshot())];
    a.merge(theirs);
    b.merge(ours);
  };

  it("ends up the same after any split, whoever made more turns", () => {
    for (const shared of [0, 199, 350, 399]) {
      for (const [ours, theirs] of [[210, 2], [240, 30], [2, 210], [401, 399], [5, 0]]) {
        const start = scramble();
        const a = new CubeLog("a", start);
        makeTurns(a, shared);
        const b = new CubeLog("b", start);
        b.merge(structuredClone(a.getSnapshot()));
        makeTurns(a, ours);
        makeTurns(b, theirs);
        meet(a, b);
        expect(b.state).toBe(a.state);
        expect(b.getSnapshot()).toEqual(a.getSnapshot());
      }
    }
  });

  it("doesn't let a tab that was offline undo what everyone did since", () => {
    const a = new CubeLog("a", scramble());
    makeTurns(a, 10);
    const b = new CubeLog("b", a.state, a.latest);
    makeTurns(b, 30);
    const { state } = b;
    // It hears from the server first, then from the others
    a.mergeState(b.state, b.latest);
    expect(a.state).toBe(state);
    meet(a, b);
    expect([a.state, b.state]).toEqual([state, state]);
  });

  it("keeps a turn made before connecting to anyone", () => {
    const saved = scramble();
    const a = new CubeLog("a", saved, { clock: 5, by: "z" });
    makeTurns(a, 3);
    const b = new CubeLog("b", saved, { clock: 5, by: "z" });
    b.add(U);
    meet(a, b);
    expect(a.state).toBe(b.state);
    expect(a.getSnapshot().turns).toHaveLength(4);
  });

  it("won't let anyone use up the clock", () => {
    const log = new CubeLog("a", SOLVED);
    expect(log.isPlausible(1000)).toBe(true);
    expect(log.isPlausible(Number.MAX_SAFE_INTEGER)).toBe(false);
  });
});

describe("twisted corners", () => {
  it("can be told apart from cubes that can be solved, whichever layers turned", () => {
    for (let i = 0; i < 30; i++) {
      const middles = ([0, 1, 2] as const).map((axis): Move => ({ axis, layer: 0, turns: i % 4 }));
      const state = run(scramble(), middles);
      expect(getTwist(state)).toBe(0);
      const corner = i % 8;
      const twists = [1, 2].map((by) => getTwist(twistCorner(state, corner, by)));
      expect(twists.sort()).toEqual([1, 2]);
    }
  });

  it("stay twisted however it's turned, and can be twisted back", () => {
    for (let corner = 0; corner < 8; corner++) {
      const twisted = twistCorner(SOLVED, corner, 1);
      expect(isState(twisted)).toBe(true);
      expect(getTwist(run(twisted, [R, U, { axis: 2, layer: 0, turns: 1 }]))).toBe(getTwist(twisted));
      expect(untwist(twisted)).toBe(SOLVED);
      expect(getTwist(untwist(run(twisted, [R, U, R])))).toBe(0);
    }
  });

  it("are as far as it goes, not cubes you'd have to take apart", () => {
    const swap = (a: number, b: number) => {
      const next = [...SOLVED];
      [next[a], next[b]] = [next[b], next[a]];
      return next.join("");
    };
    const at = (position: Vec, normal: Vec) =>
      STICKERS.findIndex((s) => String([s.position, s.normal]) === String([position, normal]));
    const flippedEdge = swap(at([1, 1, 0], [1, 0, 0]), at([1, 1, 0], [0, 1, 0]));
    const swappedStickers = swap(at([1, 1, 1], [1, 0, 0]), at([-1, 1, 1], [-1, 0, 0]));
    for (const state of [flippedEdge, swappedStickers, "R", null, undefined, 4]) {
      expect(isState(state)).toBe(false);
    }
  });
});

describe("CubeController", () => {
  const setup = () => {
    const camera = new PerspectiveCamera(25, 1, 0.1, 100);
    camera.position.set(0, 0, 13);
    camera.updateMatrixWorld();
    const moves: Move[] = [];
    const cube = new CubeController(SOLVED, camera, () => new DOMRect(0, 0, 400, 400));
    cube.setView([0, 0, 0, 1], 0);
    cube.onMove = (move) => moves.push(move);
    cube.setState(SOLVED);
    const drag = (from: [number, number], to: [number, number], ms: number, rest = 0) => {
      cube.pointerDown(new Vector2(...from), 0);
      for (let i = 1; i <= 10; i++) {
        const t = i / 10;
        cube.pointerMove(
          new Vector2(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t),
          ms * t,
        );
      }
      cube.pointerUp(ms + rest);
    };
    const settle = () => {
      let frames = 0;
      while (cube.step(1 / 60)) {
        if (++frames > 600) throw new Error("never settles");
      }
    };
    return { cube, moves, drag, settle };
  };

  it("turns the layer under the pointer in the direction it's dragged", () => {
    const { cube, moves, drag, settle } = setup();
    drag([200, 110], [330, 110], 600, 200);
    expect(moves).toEqual([{ axis: 1, layer: 1, turns: 1 }]);
    settle();
    expect(cube.turning).toBeNull();
    expect(cube.state).toBe(applyMove(SOLVED, moves[0]));
  });

  it("turns on a short flick, but not on a short slow drag", () => {
    const flick = setup();
    flick.drag([290, 200], [290, 165], 60);
    expect(flick.moves).toEqual([{ axis: 0, layer: 1, turns: -1 }]);

    const slow = setup();
    slow.drag([290, 200], [290, 175], 800, 200);
    expect(slow.moves).toEqual([]);
    slow.settle();
    expect(slow.cube.state).toBe(SOLVED);
  });

  it("never flicks past one quarter turn, even on a face seen side-on", () => {
    for (const yaw of [0, 0.6, 1, 1.2]) {
      const { cube, moves, drag } = setup();
      cube.orientation.setFromAxisAngle(new Vector3(0, 1, 0), yaw);
      drag([200, 200], [270, 200], 70);
      expect(moves).toHaveLength(1);
      expect(Math.abs(moves[0].turns)).toBe(1);
    }
  });

  it("orbits without turning when dragged beside the cube", () => {
    const { cube, moves, drag, settle } = setup();
    const before = cube.orientation.clone();
    drag([15, 15], [120, 15], 200);
    settle();
    expect(moves).toEqual([]);
    expect(cube.orientation.angleTo(before)).toBeGreaterThan(0.3);
  });

  it("lets someone else's turn win over a layer you're still holding", () => {
    const { cube, moves, settle } = setup();
    cube.pointerDown(new Vector2(200, 110), 0);
    cube.pointerMove(new Vector2(230, 110), 20);
    cube.pointerMove(new Vector2(260, 110), 40);
    cube.play([R]);
    cube.pointerMove(new Vector2(330, 110), 60);
    cube.pointerUp(80);
    settle();
    expect(moves).toEqual([]);
    expect(cube.state).toBe(run(SOLVED, [R]));
  });

  it("keeps both turns when they're around the same axis", () => {
    const { cube, moves, settle } = setup();
    cube.pointerDown(new Vector2(200, 110), 0);
    cube.pointerMove(new Vector2(230, 110), 20);
    cube.play([{ axis: 1, layer: -1, turns: 1 }]);
    cube.pointerMove(new Vector2(330, 110), 400);
    cube.pointerUp(700);
    settle();
    expect(moves).toHaveLength(1);
    expect(cube.state).toBe(run(SOLVED, [...moves, { axis: 1, layer: -1, turns: 1 }]));
  });

  it("follows a layer someone else is holding, then lets it go", () => {
    const { cube, settle } = setup();
    cube.follow({ axis: 0, layer: 1, angle: 0.7 }, "them");
    for (let i = 0; i < 60; i++) cube.step(1 / 60);
    expect(cube.turning?.angle).toBeCloseTo(0.7);
    cube.unfollow("them");
    settle();
    expect(cube.state).toBe(SOLVED);

    cube.follow({ axis: 0, layer: 1, angle: -1.2 }, "them");
    for (let i = 0; i < 60; i++) cube.step(1 / 60);
    cube.play([R], "them");
    // Carries on from where they were holding it
    expect(cube.turning?.angle).toBeCloseTo(Math.PI / 2 - 1.2);
    settle();
    expect(cube.state).toBe(run(SOLVED, [R]));
  });

  it("can't be touched until it has the shared state", () => {
    const fresh = new CubeController(SOLVED, new PerspectiveCamera(), () => new DOMRect());
    expect(fresh.isLocked).toBe(true);
    expect(fresh.isOpen).toBe(false);
    fresh.setState(scramble());
    expect(fresh.isLocked).toBe(false);
  });

  it("celebrates being solved, then rests exactly in place", () => {
    const { cube, settle } = setup();
    cube.play([R]);
    cube.play([inverse(R)]);
    settle();
    expect(cube.getTurn([0, 1, 0])).toBeNull();
    expect(cube.lift).toBe(0);

    const { cube: fresh } = setup();
    fresh.play([R]);
    fresh.play([inverse(R)]);
    let furthest = 0;
    for (let i = 0; i < 180; i++) {
      fresh.step(1 / 60);
      if (!fresh.turning) furthest = Math.max(furthest, fresh.getTurn([0, 1, 0])?.angle ?? 0);
    }
    expect(furthest).toBeGreaterThan(Math.PI);
  });

  it("turns to look the way someone else does, the short way round", () => {
    const { cube, settle } = setup();
    const other = setup().cube;
    const views: View[] = [];
    other.onView = (view) => views.push(view);
    other.pointerDown(new Vector2(15, 15), 0);
    other.pointerMove(new Vector2(215, 60), 100);
    other.pointerUp(400);
    while (other.step(1 / 60));
    expect(other.isOrbiting).toBe(false);

    cube.setView(views[views.length - 1]);
    settle();
    expect(cube.orientation.angleTo(other.orientation)).toBeLessThan(0.002);
  });

  it("follows the pointer whichever way up it is", () => {
    const { cube } = setup();
    for (const [x, y] of [[0, 0], [0, 180], [150, 90], [-60, 200]]) {
      cube.pointerDown(new Vector2(15, 15), 0);
      cube.pointerMove(new Vector2(15 + x, 15 + y), 100);
      cube.pointerMove(new Vector2(15 + x, 15 + y), 1000);
      cube.pointerUp(2000);
      const before = cube.orientation.clone();
      cube.pointerDown(new Vector2(15, 15), 3000);
      cube.pointerMove(new Vector2(55, 15), 3100);
      cube.pointerMove(new Vector2(55, 15), 4000);
      cube.pointerUp(5000);
      const front = new Vector3(0, 0, 1)
        .applyQuaternion(before.invert())
        .applyQuaternion(cube.orientation);
      expect(front.x).toBeGreaterThan(0.2);
      expect(front.y).toBeCloseTo(0);
    }
  });

  it("drifts until touched, and pauses under the mouse", () => {
    const { cube, settle } = setup();
    cube.setVisible(true, true);
    for (let i = 0; i < 60; i++) expect(cube.step(1 / 60)).toBe(true);
    cube.setHovered(true);
    settle();
    cube.setHovered(false);
    expect(cube.step(1 / 60)).toBe(true);
    cube.pointerDown(new Vector2(15, 15), 0);
    cube.pointerUp(10);
    settle();
  });
});

describe("looking around", () => {
  const create = () => {
    const camera = new PerspectiveCamera(25, 1);
    camera.position.set(0, 0, 12.8);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const cube = new CubeController(SOLVED, camera, () => new DOMRect(0, 0, 400, 400));
    cube.setState(SOLVED);
    return cube;
  };
  const middle = new Vector2(200, 200);
  const aside = new Vector2(260, 200);

  it("turns the whole cube from on top of it if layers shouldn't turn", () => {
    const cube = create();
    const before = cube.orientation.clone();
    cube.pointerDown(middle, 0, false);
    cube.pointerMove(aside, 100);
    expect(cube.turning).toBeNull();
    expect(cube.orientation.angleTo(before)).toBeGreaterThan(0.3);
  });

  it("puts a layer back if it's let go of to look around", () => {
    const cube = create();
    let moves = 0;
    cube.onMove = () => moves++;
    cube.pointerDown(middle, 0);
    cube.pointerMove(aside, 100);
    expect(cube.turning).not.toBeNull();
    cube.cancelDrag();
    for (let i = 0; i < 240; i++) cube.step(1 / 60);
    expect(cube.turning).toBeNull();
    expect(cube.state).toBe(SOLVED);
    expect(moves).toBe(0);
  });
});

describe("solving it", () => {
  const create = (state: string) => {
    const cube = new CubeController(state, new PerspectiveCamera(), () => new DOMRect());
    let solves = 0;
    cube.onSolve = () => solves++;
    return { cube, getSolves: () => solves };
  };
  const mix = repeat([R, U], Math.ceil(MIN_SOLVE_TURNS / 2));
  const solution = [...mix].reverse().map(inverse);

  it("counts once we've made enough of the turns", () => {
    const { cube, getSolves } = create(run(SOLVED, mix));
    for (const move of solution) cube.turnNow(move);
    expect(getSolves()).toBe(1);
  });

  it("doesn't count undoing a turn, however often", () => {
    const { cube, getSolves } = create(SOLVED);
    for (const move of repeat([R, inverse(R)], MIN_SOLVE_TURNS)) cube.turnNow(move);
    expect(getSolves()).toBe(0);
  });

  it("doesn't count making the last turn of someone else's solve", () => {
    const { cube, getSolves } = create(run(SOLVED, [R]));
    cube.turnNow(inverse(R));
    expect(getSolves()).toBe(0);
  });

  it("doesn't count someone else solving it", () => {
    const { cube, getSolves } = create(run(SOLVED, mix));
    cube.setState(run(SOLVED, mix));
    cube.play(solution, "them");
    for (let i = 0; i < 1200; i++) cube.step(1 / 60);
    expect(cube.state).toBe(SOLVED);
    expect(getSolves()).toBe(0);
  });
});

describe("worlds inside", () => {
  afterEach(() => void vi.useRealTimers());

  const create = () =>
    new CubeController(SOLVED, new PerspectiveCamera(), () => new DOMRect());

  it("are open for anyone who finds it solved, until it's turned", () => {
    const cube = create();
    expect(cube.isOpen).toBe(false);
    cube.setState(SOLVED);
    expect(cube.isOpen).toBe(true);
    cube.turnNow(R);
    expect(cube.isOpen).toBe(false);
  });

  it("open partway through celebrating", () => {
    const cube = create();
    cube.setState(run(SOLVED, [R]));
    cube.turnNow(inverse(R));
    expect(cube.isOpen).toBe(false);
    for (let i = 0; i < 600; i++) cube.step(1 / 60);
    expect(cube.isOpen).toBe(true);
  });

  it("open straight away if we've celebrated recently", () => {
    vi.useFakeTimers();
    const cube = create();
    cube.setState(SOLVED);
    const undoTurn = () => {
      cube.turnNow(R);
      cube.turnNow(inverse(R));
      const isCelebrating = cube.isLocked;
      for (let i = 0; i < 600; i++) cube.step(1 / 60);
      expect(cube.isOpen).toBe(true);
      return isCelebrating;
    };
    expect(undoTurn()).toBe(true);
    vi.advanceTimersByTime(CELEBRATE_EVERY_MS - 1);
    expect(undoTurn()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(undoTurn()).toBe(true);
  });

  it("fit together the same way, whichever way the middles have been turned", () => {
    const whole = (axis: 0 | 1 | 2) => ([-1, 0, 1] as const).map((layer): Move => ({ axis, layer, turns: 1 }));
    const normal = (state: string, color: string) => new Vector3(...STICKERS[state.indexOf(color)].normal);
    for (const moves of [[], whole(0), whole(1), whole(2), [...whole(0), ...whole(1)], [...whole(2), ...whole(2)]]) {
      const state = run(SOLVED, moves);
      expect(isSolved(state)).toBe(true);
      for (const color of "RGOB") expect(getUp(state, color)).toEqual(normal(state, "W"));
      expect(getUp(state, "W")).toEqual(normal(state, "B"));
      expect(getUp(state, "Y")).toEqual(normal(state, "G"));
    }
  });

  it("have a window for every part of each face", () => {
    for (let face = 0; face < 6; face++) {
      const up = getUp(SOLVED, SOLVED[face * 9]);
      const homes = STICKERS.slice(face * 9, face * 9 + 9).map((sticker) => {
        const [x, y] = getHome(sticker, up, new Vector3());
        return `${x + 0},${y + 0}`;
      });
      expect(new Set(homes).size).toBe(9);
    }
  });
});

describe("pieces", () => {
  it("never collide while a layer turns", () => {
    const shapes = PIECES.map(createDistance);
    const kind = (piece: Vec) => piece.filter(Boolean).length - 1;
    // Every piece looks the same as the one in the positive corner, so measure there
    const isInside = (piece: Vec, point: Vec) => {
      const axes = [0, 1, 2].sort((a, b) => Math.abs(piece[b]) - Math.abs(piece[a]));
      const local = axes.map((axis) => point[axis] * (piece[axis] || 1)) as Vec;
      return shapes[kind(piece)](local) < -0.001;
    };
    const top = CUBIES.filter((piece) => piece[1] === 1);
    const others = CUBIES.filter((piece) => piece[1] !== 1);
    let hits = 0;
    for (let i = 0; i < 20000; i++) {
      const at = (n: number) => ((i * n) % 1) * 3 - 1.5;
      const point: Vec = [at(0.754877), 0.3 + ((i * 0.569840) % 1) * 0.4, at(0.438579)];
      const angle = i % 7;
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      const turned: Vec = [
        point[0] * cos - point[2] * sin,
        point[1],
        point[0] * sin + point[2] * cos,
      ];
      if (
        top.some((piece) => isInside(piece, turned)) &&
        others.some((piece) => isInside(piece, point))
      ) {
        hits++;
      }
    }
    expect(hits).toBe(0);
  });

  it("have a closed surface", () => {
    const shapes = [...PIECES.map((piece) => createPieceMesh(piece, 0.03)), createCoreMesh(0.03)];
    for (const { triangles, normals } of shapes) {
      const edges = new Map<string, number>();
      for (let i = 0; i < triangles.length; i += 3) {
        for (let j = 0; j < 3; j++) {
          const [a, b] = [triangles[i + j], triangles[i + ((j + 1) % 3)]];
          const name = a < b ? `${a},${b}` : `${b},${a}`;
          edges.set(name, (edges.get(name) ?? 0) + (a < b ? 1 : -1));
        }
      }
      expect([...edges.values()].every((n) => n === 0)).toBe(true);
      expect(normals.every(Number.isFinite)).toBe(true);
    }
  });

  it("never touch the core", () => {
    const center = createDistance([1, 0, 0]);
    let hits = 0;
    for (let i = 0; i < 20000; i++) {
      const at = (n: number) => ((i * n) % 1) * 1.4 - 0.7;
      const point: Vec = [at(0.754877), at(0.56984), at(0.438579)];
      if (getCoreDistance(point) < 0 && center(point) < 0) hits++;
    }
    expect(hits).toBe(0);
  });
});

const setupPose = (mode: Mode) => {
  const cube = new CubeController(SOLVED, new PerspectiveCamera(), () => new DOMRect());
  cube.setState(SOLVED);
  const pose = new PiecePose();
  pose.mode = mode;
  pose.page = { width: 1440, height: 900 };
  let isMoving = true;
  let now = 0;
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      now += 1000 / 60;
      isMoving = pose.step(cube, cube.orientation, 0, false, 1 / 60, now);
    }
    return isMoving;
  };
  const getPosition = (i: number) =>
    new Vector3(...cube.pieces[i].position)
      .applyMatrix4(pose.getMatrix(i) ?? new Matrix4())
      .applyQuaternion(cube.orientation);
  return { cube, pose, run, getPosition };
};

describe("PiecePose", () => {
  it("comes together when reached for, stops, then comes apart again", () => {
    const { pose, run } = setupPose("home");
    run(3);
    expect(pose.isWhole).toBe(false);
    expect(pose.canOpenWorlds).toBe(false);
    pose.isNear = true;
    expect(run(3)).toBe(false);
    expect(pose.isWhole).toBe(true);
    expect(pose.canOpenWorlds).toBe(true);
    pose.isNear = false;
    expect(run(3)).toBe(true);
    expect(pose.isWhole).toBe(false);
  });

  it("comes together for someone else's turn, and only then shows it", () => {
    const { cube, pose, run } = setupPose("home");
    run(3);
    const frames = (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) {
        pose.isInUse = cube.isInUse;
        cube.isTogether = pose.isWhole;
        cube.step(1 / 60);
        run(1 / 60);
      }
    };
    cube.play([{ axis: 0, layer: 1, turns: 1 }], "them");
    frames(0.5);
    expect(cube.state).toBe(SOLVED);
    frames(3);
    expect(pose.isWhole).toBe(true);
    expect(cube.state).not.toBe(SOLVED);
    frames(8);
    expect(cube.isInUse).toBe(false);
    expect(pose.isWhole).toBe(false);
  });

  it("stays together while someone else holds a layer or turns the whole cube", () => {
    const { cube } = setupPose("home");
    expect(cube.isInUse).toBe(false);
    cube.follow({ axis: 0, layer: 1, angle: 0.3 }, "them");
    for (let i = 0; i < 600; i++) cube.step(1 / 60);
    expect(cube.isInUse).toBe(true);
    cube.unfollow("them");
    for (let i = 0; i < 600; i++) cube.step(1 / 60);
    expect(cube.isInUse).toBe(false);
    cube.setView([0, 1, 0, 0]);
    cube.step(1 / 60);
    expect(cube.isInUse).toBe(true);
  });

  it("waits for the worlds to close before moving any pieces", () => {
      const { cube, pose, run } = setupPose("home");
      pose.isNear = true;
      run(3);
      pose.isNear = false;
      for (let i = 0; i < 60; i++) pose.step(cube, cube.orientation, 0, true, 1 / 60);
      expect(pose.isWhole).toBe(true);
      run(1);
      expect(pose.isWhole).toBe(false);
  });

  it("switches between neatly exploded and drifting by itself", () => {
    const { pose, run, cube } = setupPose("home");
    const getTilt = () => {
      const turns = cube.pieces.map((_, i) => new Quaternion().setFromRotationMatrix(pose.getMatrix(i)!));
      return Math.max(...turns.map((turn) => turn.angleTo(new Quaternion())));
    };
    run(4);
    const before = getTilt();
    run(12);
    const after = getTilt();
    expect(Math.max(before, after)).toBeGreaterThan(0.3);
    expect(Math.min(before, after)).toBeLessThan(0.001);
  });

  it("doesn't jump when a turn finishes while it's apart", () => {
    const { cube, run, getPosition } = setupPose("home");
    run(4);
    const top = cube.pieces.findIndex(({ position }) => position.join() === "1,1,1");
    const before = getPosition(top);
    cube.turnNow({ axis: 1, layer: 1, turns: 1 });
    run(1 / 60);
    const quarter = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
    const expected = before
      .applyQuaternion(cube.orientation.clone().invert())
      .applyQuaternion(quarter)
      .applyQuaternion(cube.orientation);
    expect(getPosition(top).distanceTo(expected)).toBeLessThan(0.05);
  });

  it("comes together and stays that way on pages with more words", () => {
    const { pose, run } = setupPose("home");
    run(3);
    pose.mode = "whole";
    expect(run(3)).toBe(false);
    expect(pose.isWhole).toBe(true);
    expect(pose.canOpenWorlds).toBe(false);
  });

  it("arrives and leaves in one piece on pages with more words", () => {
    const { pose, run } = setupPose("whole");
    run(1 / 60);
    expect(pose.isWhole).toBe(true);
    pose.mode = "away";
    run(1);
    expect(pose.isWhole).toBe(true);
    pose.hide();
    expect(run(1 / 60)).toBe(false);
    expect(pose.isGone).toBe(true);
  });

  it("flies off the page, and then stops", () => {
    const { cube, pose, run, getPosition } = setupPose("home");
    run(3);
    pose.mode = "away";
    expect(run(5)).toBe(false);
    expect(pose.isGone).toBe(true);
    for (const i of cube.pieces.keys()) expect(getPosition(i).length()).toBeGreaterThan(8);
  });
});

describe("placeSpring", () => {
  it("reaches from the core to its center, at the angle of its screw", () => {
    const side = new Vector3(1, 0, 0);
    const end = new Vector3(1.9, 0.1, -0.05);
    const along = new Vector3(1, 0.2, -0.1).normalize();
    const { matrix, reach, lean } = placeSpring(side, end, along);
    expect(new Vector3(0, 1, 0).applyMatrix4(matrix).distanceTo(side)).toBeCloseTo(0);
    expect(reach.clone().applyMatrix4(matrix).distanceTo(end)).toBeCloseTo(0);
    const leaning = new Vector3(lean.x, 1, lean.y).normalize().applyMatrix4(matrix);
    expect(leaning.distanceTo(along)).toBeCloseTo(0);
  });

  it("isn't stretched or bent while the cube's together", () => {
    const side = new Vector3(0, 0, -1);
    const { reach, lean } = placeSpring(side, side.clone().multiplyScalar(SPRING.end), side);
    expect(reach.distanceTo(new Vector3(0, SPRING.end, 0))).toBeCloseTo(0);
    expect(lean.length()).toBeCloseTo(0);
  });

  it("only has to bend gently while the pieces drift around", () => {
    const { cube, pose, run } = setupPose("home");
    run(5);
    let furthest = 0;
    for (let t = 0; t < 60; t += 0.25) {
      run(0.25);
      for (const i of CENTERS) {
        const side = new Vector3(...cube.pieces[i].position);
        const matrix = pose.getMatrix(i);
        if (!matrix) continue;
        const end = side.clone().multiplyScalar(SPRING.end).applyMatrix4(matrix);
        const { reach, lean } = placeSpring(side, end, side.clone().transformDirection(matrix));
        // Where the screw starts, compared with a steady curve from the post
        const tip = reach.y - 0.74;
        const across = new Vector2(reach.x, reach.z).addScaledVector(lean, -0.74);
        expect(tip).toBeGreaterThan(SPRING.start + 0.1);
        furthest = Math.max(furthest, across.addScaledVector(lean, (SPRING.start - tip) / 2).length());
      }
    }
    expect(furthest).toBeLessThan(0.04);
  });
});
