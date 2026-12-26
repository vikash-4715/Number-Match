/* Number Match: puzzle engine and game rules. No page or browser code apart from saving. */
const NumberMatch = (() => {
  'use strict';

  // ==================== Random numbers ====================

  /** Small seeded random generator (mulberry32): same seed, same puzzle. */
  function createRng(seed) {
    let a = seed >>> 0;
    return () => {
      a = a + 0x6d2b79f5 >>> 0;
      let t = a;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  const randInt = (rng, n) => Math.floor(rng() * n);

  function shuffled(items, rng) {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = randInt(rng, i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // ==================== Honeycomb geometry ====================

  /** Pointy-top hexes, odd rows shifted right. Directions run clockwise from east. */
  const DIRS = [
    "E",
    "SE",
    "SW",
    "W",
    "NW",
    "NE"
  ];

  const EVEN_ROW = [
    [0, 1],
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, -1],
    [-1, 0]
  ];
  const ODD_ROW = [
    [0, 1],
    [1, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
    [-1, 1]
  ];

  function step(row, col, dir) {
    const [dr, dc] = (row % 2 ? ODD_ROW : EVEN_ROW)[dir];
    return [row + dr, col + dc];
  }

  /** Hex radius in SVG units. */
  const SIZE = 30;
  const WIDTH = Math.sqrt(3) * SIZE;

  function center({ row, col }) {
    return {
      x: WIDTH * (col + (row % 2 ? .5 : 0)),
      y: SIZE * 1.5 * row
    };
  }

  /** Corner k, clockwise from the top. */
  function corner(c, k) {
    const angle = (-90 + 60 * k) * Math.PI / 180;
    return {
      x: c.x + SIZE * Math.cos(angle),
      y: c.y + SIZE * Math.sin(angle)
    };
  }

  /** The two corners that bound the edge facing `dir`. */
  function edge(c, dir) {
    return [corner(c, (dir + 1) % 6), corner(c, (dir + 2) % 6)];
  }

  // ==================== Paths and the connection rule ====================

  const TARGET_SUM = 10;

  const isTen = (a, b) => a !== null && b !== null && a + b === TARGET_SUM;

  /**
  * Shortest open path between two cells, both ends included, or null.
  * A path may not cross a wall, and every cell between the ends must be empty.
  */
  function findPath(board, values, from, to) {
    if (from === to) return null;
    const prev = new Int32Array(board.cells.length).fill(-1);
    prev[from] = from;
    const queue = [from];
    for (let i = 0; i < queue.length; i++) {
      for (const next of board.open[queue[i]]) {
        if (prev[next] !== -1) continue;
        prev[next] = queue[i];
        if (next === to) {
          const path = [to];
          while (path[0] !== from) path.unshift(prev[path[0]]);
          return path;
        }
        if (values[next] === null) queue.push(next);
      }
    }
    return null;
  }

  /** Every number reachable from `from`, with its distance in steps. */
  function reachable(board, values, from) {
    const dist = new Map([[from, 0]]);
    const found = new Map();
    const queue = [from];
    for (let i = 0; i < queue.length; i++) {
      const d = dist.get(queue[i]) + 1;
      for (const next of board.open[queue[i]]) {
        if (dist.has(next)) continue;
        dist.set(next, d);
        if (values[next] === null) queue.push(next);
        else found.set(next, d);
      }
    }
    return found;
  }

  /** All connections that are valid right now. */
  function findMoves(board, values) {
    const moves = [];
    for (let a = 0; a < values.length; a++) {
      if (values[a] === null) continue;
      for (const b of reachable(board, values, a).keys()) {
        if (b > a && isTen(values[a], values[b])) moves.push([a, b]);
      }
    }
    return moves;
  }

  /** The single rule for judging a connection. Empty or identical cells are ignored. */
  function judge(board, values, a, b) {
    if (a === b || values[a] == null || values[b] == null) return { kind: "ignored" };
    if (!isTen(values[a], values[b])) return {
      kind: "wrong",
      reason: "sum"
    };
    const path = findPath(board, values, a, b);
    return path ? {
      kind: "correct",
      path
    } : {
      kind: "wrong",
      reason: "blocked"
    };
  }

  function clearPair(values, a, b) {
    const next = [...values];
    next[a] = null;
    next[b] = null;
    return next;
  }

  // ==================== Difficulty and stages ====================

  /** Board seeds for stages 1-20, chosen so that difficulty rises steadily. */
  const seeds = {"1-1":101000,"1-2":102000,"1-3":103000,"1-4":104000,"1-5":105000,"2-1":201020,"2-2":202012,"2-3":203025,"2-4":204003,"2-5":205004,"3-1":301022,"3-2":302010,"3-3":303020,"3-4":304043,"3-5":305031,"4-1":401057,"4-2":402029,"4-3":403044,"4-4":404045,"4-5":405027,"5-1":501028,"5-2":502002,"5-3":503006,"5-4":504053,"5-5":505012,"6-1":601035,"6-2":602016,"6-3":603004,"6-4":604040,"6-5":605009,"7-1":701008,"7-2":702059,"7-3":703059,"7-4":704002,"7-5":705004,"8-1":801028,"8-2":802014,"8-3":803057,"8-4":804026,"8-5":805000,"9-1":901025,"9-2":902025,"9-3":903054,"9-4":904056,"9-5":905017,"10-1":1001032,"10-2":1002040,"10-3":1003006,"10-4":1004042,"10-5":1005002,"11-1":1101021,"11-2":1102050,"11-3":1103037,"11-4":1104012,"11-5":1105058,"12-1":1201049,"12-2":1202024,"12-3":1203000,"12-4":1204021,"12-5":1205020,"13-1":1301007,"13-2":1302029,"13-3":1303019,"13-4":1304049,"13-5":1305029,"14-1":1401006,"14-2":1402025,"14-3":1403033,"14-4":1404022,"14-5":1405043,"15-1":1501051,"15-2":1502047,"15-3":1503042,"15-4":1504044,"15-5":1505058,"16-1":1601050,"16-2":1602052,"16-3":1603011,"16-4":1604018,"16-5":1605056,"17-1":1701041,"17-2":1702000,"17-3":1703053,"17-4":1704058,"17-5":1705012,"18-1":1801054,"18-2":1802031,"18-3":1803001,"18-4":1804037,"18-5":1805045,"19-1":1901011,"19-2":1902014,"19-3":1903006,"19-4":1904033,"19-5":1905051,"20-1":2001006,"20-2":2002034,"20-3":2003010,"20-4":2004014,"20-5":2005016};

  const PUZZLES_PER_STAGE = 5;

  const TIERS = [
    "Very easy",
    "Easy",
    "Medium",
    "Medium-hard",
    "Hard",
    "Very hard",
    "Expert",
    "Master",
    "Grandmaster"
  ];

  /**
  * Hand-set tiers for the opening stages. To add a stage, add a row; stages past
  * the end of the table are generated automatically at the top tier.
  */
  const STAGE_TABLE = [
    {
      name: "Beginner",
      tiers: [
        0,
        1,
        1,
        2,
        2
      ]
    },
    {
      name: "Intermediate",
      tiers: [
        2,
        2,
        3,
        4,
        4
      ]
    },
    {
      name: "Advanced",
      tiers: [
        4,
        4,
        5,
        5,
        6
      ]
    },
    {
      name: "Expert",
      tiers: [
        6,
        6,
        6,
        7,
        7
      ]
    },
    {
      name: "Master",
      tiers: [
        7,
        7,
        7,
        7,
        8
      ]
    }
  ];

  const SHAPES = [
    "block",
    "hexagon",
    "ring",
    "hourglass",
    "diamond",
    "scatter"
  ];

  /** Share of the bounding grid each shape fills. */
  const FILL = {
    block: 1,
    hexagon: .82,
    diamond: .7,
    ring: .86,
    hourglass: .8,
    scatter: .86
  };

  const stageName = (stage) => STAGE_TABLE[stage - 1]?.name ?? "Grandmaster";

  /** Settings for any puzzle. `stage` and `puzzle` both count from 1, with no upper stage limit. */
  function puzzleSpec(stage, puzzle) {
    const index = (stage - 1) * PUZZLES_PER_STAGE + (puzzle - 1);
    const ramp = 1 - Math.exp(-index / 14);
    const size = 2 * Math.round((10 + 62 * ramp) / 2);
    const shape = SHAPES[index % SHAPES.length];
    const area = size / FILL[shape];
    let cols = Math.min(7, Math.max(3, Math.round(Math.sqrt(area * .7))));
    while (Math.ceil(area / cols) > 12 && cols < 7) cols++;
    const rows = Math.min(12, Math.ceil(area / cols));
    return {
      key: `${stage}-${puzzle}`,
      seed: seeds[`${stage}-${puzzle}`] ?? stage * 7919 + puzzle * 104729,
      tier: TIERS[STAGE_TABLE[stage - 1]?.tiers[puzzle - 1] ?? TIERS.length - 1],
      shape,
      rows,
      cols,
      size,
      walls: .15 + .65 * ramp,
      trapRate: Math.min(.75, Math.max(0, (index - 4) * .032))
    };
  }

  // ==================== Puzzle generation ====================

  const DIGIT_PAIRS = [
    [5, 5],
    [4, 6],
    [3, 7],
    [2, 8],
    [1, 9]
  ];

  // ---------- Layout ----------

  /** Lower score = more certain to be part of the shape. x and y run from -1 to 1. */
  function shapeScore(shape, x, y, rng) {
    const ax = Math.abs(x);
    const ay = Math.abs(y);
    switch (shape) {
      case "block": return y;
      case "hexagon": return Math.max(ay, ax + ay * .5);
      case "diamond": return ax + ay;
      case "ring": return -Math.hypot(x, y);
      case "hourglass": return ax - ay;
      case "scatter": return ax > .8 || ay > .8 ? -1 : rng();
    }
  }

  /** Picks exactly `size` connected cells in the requested shape. */
  function layout(spec, rng) {
    const w = spec.cols - .5;
    const spots = [];
    for (let row = 0; row < spec.rows; row++) {
      for (let col = 0; col < spec.cols; col++) {
        const x = (col + (row % 2 ? .5 : 0)) / w * 2 - 1;
        const y = spec.rows > 1 ? row / (spec.rows - 1) * 2 - 1 : 0;
        spots.push({
          row,
          col,
          score: shapeScore(spec.shape, x, y, rng),
          ax: Math.abs(x)
        });
      }
    }
    spots.sort((a, b) => a.score - b.score || a.ax - b.ax);
    const id = (row, col) => `${row},${col}`;
    const wanted = new Set(spots.slice(0, spec.size).map((s) => id(s.row, s.col)));

    // Keep the largest connected group, then grow it back to full size.
    let group = new Set();
    const seen = new Set();
    for (const start of wanted) {
      if (seen.has(start)) continue;
      const part = new Set([start]);
      for (const at of part) {
        const [r, c] = at.split(",").map(Number);
        for (let d = 0; d < 6; d++) {
          const next = id(...step(r, c, d));
          if (wanted.has(next)) part.add(next);
        }
      }
      part.forEach((p) => seen.add(p));
      if (part.size > group.size) group = part;
    }
    while (group.size < spec.size) {
      const next = spots.find((s) => !group.has(id(s.row, s.col)) && DIRS.some((_, d) => group.has(id(...step(s.row, s.col, d)))));
      if (!next) throw new Error(`Layout ${spec.key} does not fit its grid`);
      group.add(id(next.row, next.col));
    }
    return spots.filter((s) => group.has(id(s.row, s.col))).sort((a, b) => a.row - b.row || a.col - b.col).map(({ row, col }, i) => ({
      id: i,
      row,
      col
    }));
  }

  /** Places walls so that every cell can still be reached from every other cell. */
  function buildBoard(cells, walls, rng) {
    const at = new Map(cells.map((c) => [`${c.row},${c.col}`, c.id]));
    const neighbors = cells.map((c) => DIRS.map((_, d) => at.get(step(c.row, c.col, d).join(",")) ?? -1));
    const edges = [];
    neighbors.forEach((list, a) => list.forEach((b) => b > a && edges.push([a, b])));

    const root = cells.map((c) => c.id);
    const find = (i) => root[i] === i ? i : root[i] = find(root[i]);
    const open = cells.map(() => []);
    const connect = ([a, b]) => {
      open[a].push(b);
      open[b].push(a);
    };
    // A random spanning tree stays open; walls may only go on the remaining edges.
    const spare = [];
    for (const e of shuffled(edges, rng)) {
      if (find(e[0]) === find(e[1])) spare.push(e);
      else {
        root[find(e[0])] = find(e[1]);
        connect(e);
      }
    }
    spare.slice(Math.floor(spare.length * walls)).forEach(connect);
    return {
      cells,
      neighbors,
      open
    };
  }

  // ---------- Numbers ----------

  /**
  * Chooses a clearing order for the occupied cells by playing the game forward:
  * link two cells with an open path, clear them, repeat. On a connected board two
  * occupied cells can always reach each other, so this never gets stuck, and the
  * order it returns is a guaranteed solution.
  */
  function planPairs(board, occupied, rng) {
    const left = [...occupied];
    const pairs = [];
    let count = left.filter((n) => n !== null).length;
    while (count > 0) {
      const options = [];
      left.forEach((n, a) => {
        if (n === null) return;
        reachable(board, left, a).forEach((dist, b) => b > a && options.push({
          pair: [a, b],
          dist
        }));
      });
      // Favour longer routes so cleared space matters.
      let pick = options[randInt(rng, options.length)];
      for (let i = 0; i < 2; i++) {
        const other = options[randInt(rng, options.length)];
        if (other.dist > pick.dist) pick = other;
      }
      pairs.push(pick.pair);
      left[pick.pair[0]] = null;
      left[pick.pair[1]] = null;
      count -= 2;
    }
    return pairs;
  }

  /** Writes digit pairs onto planned cell pairs. */
  function fill(cellCount, pairs, digits, rng) {
    const values = new Array(cellCount).fill(null);
    pairs.forEach(([a, b], i) => {
      const flip = rng() < .5;
      values[a] = digits[i][flip ? 1 : 0];
      values[b] = digits[i][flip ? 0 : 1];
    });
    return values;
  }

  function generatePuzzle(spec) {
    const rng = createRng(spec.seed);
    const cells = layout(spec, rng);
    const board = buildBoard(cells, spec.walls, rng);
    const solution = planPairs(board, cells.map(() => 0), rng);
    const digits = shuffled(solution.map((_, i) => DIGIT_PAIRS[i % DIGIT_PAIRS.length]), rng);
    const values = fill(cells.length, solution, digits, rng);
    return {
      key: spec.key,
      board,
      solution,
      values
    };
  }

  const cache = new Map();

  /** The board for a stage and puzzle. Always the same board for the same numbers. */
  function getPuzzle(stage, puzzle) {
    const spec = puzzleSpec(stage, puzzle);
    let found = cache.get(spec.key);
    if (!found) cache.set(spec.key, found = generatePuzzle(spec));
    return found;
  }

  /** Rearranges the numbers still in play into a new, solvable order. */
  function shuffleRemaining(board, values, seed) {
    const rng = createRng(seed);
    const solution = planPairs(board, values, rng);
    // Matches always remove a pair, so what is left still forms complete pairs.
    const lows = values.filter((n) => n !== null && n < 5).map((n) => [n, 10 - n]);
    const fives = values.filter((n) => n === 5).length / 2;
    const digits = shuffled([...lows, ...Array.from({ length: fives }, () => [5, 5])], rng);
    return {
      values: fill(values.length, solution, digits, rng),
      solution
    };
  }

  /** A decorative wall-to-wall honeycomb for the home screen. Not a playable puzzle. */
  function decorBoard(rows, cols, seed) {
    const rng = createRng(seed);
    const cells = Array.from({ length: rows * cols }, (_, id) => ({
      id,
      row: Math.floor(id / cols),
      col: id % cols
    }));
    return {
      board: buildBoard(cells, .6, rng),
      values: cells.map(() => 1 + randInt(rng, 9))
    };
  }

  /** Bounding box of a board in SVG units. */
  function boardBounds(cells) {
    const pts = cells.map(center);
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    return {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys)
    };
  }

  // ==================== Scoring and lives ====================

  const MAX_LIVES = 3;

  const POINTS = {
    match: 10,
    puzzle: 50,
    stage: 100,
    shuffle: -5,
    wrong: -5
  };

  /** Scores never drop below zero. */
  const addPoints = (score, kind) => Math.max(0, score + POINTS[kind]);

  const loseLife = (lives) => Math.max(0, lives - 1);

  // ==================== Progress and saving ====================

  const KEY = "number-match:save";

  const newStage = () => ({
    lives: MAX_LIVES,
    results: new Array(PUZZLES_PER_STAGE).fill(null)
  });

  const newSave = () => ({
    version: 1,
    current: {
      stage: 1,
      puzzle: 1
    },
    unlocked: 1,
    highScore: 0,
    stages: {},
    settings: {
      sound: true,
      music: false
    },
    session: null
  });

  // ---------- Reading progress ----------

  const stageRecord = (save, stage) => save.stages[stage] ?? newStage();

  const completedCount = (record) => record.results.filter(Boolean).length;

  const isStageComplete = (record) => completedCount(record) === PUZZLES_PER_STAGE;

  const stageScore = (record) => record.results.reduce((sum, r) => sum + (r?.score ?? 0), 0) + (isStageComplete(record) ? POINTS.stage : 0);

  const totalScore = (save) => Object.values(save.stages).reduce((sum, record) => sum + stageScore(record), 0);

  /** Puzzles open in order; finished ones can be replayed. */
  function isPuzzleOpen(save, stage, puzzle) {
    if (stage > save.unlocked) return false;
    const { results } = stageRecord(save, stage);
    return puzzle === 1 || results[puzzle - 1] !== null || results[puzzle - 2] !== null;
  }

  function nextPuzzle(record) {
    const i = record.results.findIndex((r) => r === null);
    return i === -1 ? 1 : i + 1;
  }

  // ---------- Storage ----------

  function validSession(s) {
    if (!s || s.status === "complete") return null;
    const { values } = getPuzzle(s.stage, s.puzzle);
    const ok = Array.isArray(s.values) && s.values.length === values.length && s.values.every((n) => n === null || Number.isInteger(n) && n >= 1 && n <= 9) && Array.isArray(s.solution);
    return ok ? s : null;
  }

  function loadSave() {
    try {
      const raw = JSON.parse(Crazy.getItem(KEY) ?? "null");
      if (raw?.version !== 1) return newSave();
      const base = newSave();
      return {
        ...base,
        ...raw,
        settings: {
          ...base.settings,
          ...raw.settings
        },
        session: validSession(raw.session)
      };
    } catch {
      return newSave();
    }
  }

  function storeSave(save) {
    try {
      Crazy.setItem(KEY, JSON.stringify(save));
    } catch {}
  }

  // ==================== Game state ====================

  function newSession(stage, puzzle) {
    const { values, solution } = getPuzzle(stage, puzzle);
    return {
      stage,
      puzzle,
      values,
      solution,
      status: "playing",
      points: 0,
      seconds: 0,
      mistakes: 0
    };
  }

  const withEvent = (state, save, body) => ({
    save,
    event: {
      ...body,
      id: (state.event?.id ?? 0) + 1
    }
  });

  const withStage = (save, stage, change) => ({
    ...save,
    stages: {
      ...save.stages,
      [stage]: {
        ...stageRecord(save, stage),
        ...change
      }
    }
  });

  /** Banks a finished puzzle, and on the fifth one unlocks the next stage. */
  function completePuzzle(save, session) {
    const { stage, puzzle } = session;
    const points = addPoints(session.points, "puzzle");
    const done = {
      ...session,
      points,
      status: "complete"
    };
    const { results: old } = stageRecord(save, stage);
    const best = old[puzzle - 1];
    const result = best && best.score >= points ? best : {
      score: points,
      seconds: session.seconds,
      mistakes: session.mistakes
    };
    const results = old.map((r, i) => i === puzzle - 1 ? result : r);
    let next = withStage(save, stage, { results });
    const finished = isStageComplete(next.stages[stage]);
    const lastPuzzle = puzzle === PUZZLES_PER_STAGE;
    if (finished) {
      next.unlocked = Math.max(next.unlocked, stage + 1);
      if (lastPuzzle) next = withStage(next, stage, { lives: MAX_LIVES });
    }
    return {
      ...next,
      session: done,
      current: lastPuzzle ? {
        stage: stage + 1,
        puzzle: 1
      } : {
        stage,
        puzzle: puzzle + 1
      },
      highScore: Math.max(next.highScore, totalScore(next))
    };
  }

  function reducer(state, action) {
    const { save } = state;
    const { session } = save;
    const setSession = (change) => session ? {
      ...state,
      save: {
        ...save,
        session: {
          ...session,
          ...change
        }
      }
    } : state;

    switch (action.type) {
      case "open": {
        const { stage, puzzle } = action;
        if (!isPuzzleOpen(save, stage, puzzle)) return state;
        const same = session && session.stage === stage && session.puzzle === puzzle && session.status !== "complete";
        const next = same ? {
          ...session,
          status: session.status === "paused" ? "playing" : session.status
        } : {
          ...newSession(stage, puzzle),
          status: stageRecord(save, stage).lives > 0 ? "playing" : "gameover"
        };
        return {
          event: null,
          save: {
            ...save,
            current: {
              stage,
              puzzle
            },
            session: next
          }
        };
      }

      case "connect": {
        if (!session || session.status !== "playing") return state;
        const { a, b } = action;
        const { board } = getPuzzle(session.stage, session.puzzle);
        const verdict = judge(board, session.values, a, b);
        if (verdict.kind === "ignored") return state;

        if (verdict.kind === "wrong") {
          const lives = loseLife(stageRecord(save, session.stage).lives);
          const next = withStage(save, session.stage, { lives });
          next.session = {
            ...session,
            points: addPoints(session.points, "wrong"),
            mistakes: session.mistakes + 1,
            status: lives === 0 ? "gameover" : "playing"
          };
          return withEvent(state, next, {
            type: "wrong",
            a,
            b,
            reason: verdict.reason
          });
        }

        const values = clearPair(session.values, a, b);
        const played = {
          ...session,
          values,
          points: addPoints(session.points, "match")
        };
        const event = {
          type: "correct",
          a,
          b,
          path: verdict.path,
          sum: [session.values[a], session.values[b]]
        };
        if (values.every((n) => n === null)) return withEvent(state, completePuzzle(save, played), event);
        if (!findMoves(board, values).length) played.status = "stuck";
        return withEvent(state, {
          ...save,
          session: played
        }, event);
      }

      case "shuffle": {
        if (!session || session.status !== "playing" && session.status !== "stuck") return state;
        const { board } = getPuzzle(session.stage, session.puzzle);
        const free = session.status === "stuck";
        const next = {
          ...session,
          ...shuffleRemaining(board, session.values, action.seed),
          status: "playing",
          points: free ? session.points : addPoints(session.points, "shuffle")
        };
        return withEvent(state, {
          ...save,
          session: next
        }, { type: "shuffle" });
      }

      case "restartPuzzle": {
        // Lives belong to the stage, so restarting a puzzle does not refill them.
        if (!session || session.status === "gameover" || session.status === "complete") return state;
        return {
          event: null,
          save: {
            ...save,
            session: newSession(session.stage, session.puzzle)
          }
        };
      }

      case "replayStage": {
        if (!session) return state;
        const { stage } = session;
        return {
          event: null,
          save: {
            ...save,
            stages: {
              ...save.stages,
              [stage]: newStage()
            },
            current: {
              stage,
              puzzle: 1
            },
            session: newSession(stage, 1)
          }
        };
      }

      case "adReward": {
        if (!session || session.status !== "gameover") return state;
        const next = withStage(save, session.stage, { lives: MAX_LIVES });
        next.session = {
          ...session,
          status: "playing"
        };
        return withEvent(state, next, { type: "revive" });
      }

      case "pause": return session?.status === "playing" ? setSession({ status: "paused" }) : state;
      case "resume": return session?.status === "paused" ? setSession({ status: "playing" }) : state;
      case "tick": return session?.status === "playing" ? setSession({ seconds: session.seconds + 1 }) : state;
      case "settings": return {
        ...state,
        save: {
          ...save,
          settings: {
            ...save.settings,
            ...action.settings
          }
        }
      };
      case "resetAll": return {
        event: null,
        save: {
          ...newSave(),
          settings: save.settings
        }
      };
    }
  }

  // ==================== Formatting ====================

  const formatTime = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return {
    SIZE, WIDTH, center, corner, edge, findPath, findMoves, judge, clearPair,
    PUZZLES_PER_STAGE, puzzleSpec, stageName, getPuzzle,
    shuffleRemaining, decorBoard, boardBounds, MAX_LIVES, loadSave, storeSave,
    newSave, stageRecord, completedCount, isStageComplete, stageScore, totalScore,
    isPuzzleOpen, reducer, formatTime,
  };
})();
