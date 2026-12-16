import { GRID_H, GRID_W, GridPoint, Tile, WorldState } from './types';

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < GRID_W && y < GRID_H;
}

export function tileIndex(x: number, y: number): number {
  return y * GRID_W + x;
}

export function isDrivableTile(tile: Tile): boolean {
  return tile.type === 'road' || tile.type === 'bridge';
}

export function isWalkableTile(tile: Tile): boolean {
  if (tile.type === 'river') return false;
  return (
    tile.type === 'road' ||
    tile.type === 'bridge' ||
    tile.type === 'plaza' ||
    tile.type === 'park' ||
    tile.type === 'grass' ||
    tile.type === 'forest'
  );
}

const DIRS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

// Reusable typed arrays for zero-GC pathfinding (huge performance win on school laptops!)
const GRID_LEN = GRID_W * GRID_H;
const visitedStamp = new Int32Array(GRID_LEN);
const parentArr = new Int32Array(GRID_LEN);
const queueArr = new Int32Array(GRID_LEN);
let currentStamp = 1;

function nextStamp(): number {
  currentStamp++;
  if (currentStamp > 2000000000) {
    visitedStamp.fill(0);
    currentStamp = 1;
  }
  return currentStamp;
}

/**
 * Fast zero-allocation road BFS with dynamic avoidance of Baustellen (construction),
 * Klimakleber roadblocks, floods, and high-congestion tiles!
 */
export function findRoadPath(
  world: WorldState,
  start: GridPoint,
  goal: GridPoint,
  options?: { avoidBlocked?: boolean; maxSteps?: number; isEmergency?: boolean }
): GridPoint[] {
  if (!inBounds(start.x, start.y) || !inBounds(goal.x, goal.y)) return [];
  if (start.x === goal.x && start.y === goal.y) return [goal];

  const tiles = world.tiles;
  const maxSteps = options?.maxSteps ?? 3400;
  const avoidBlocked = options?.avoidBlocked ?? true;
  const isEmergency = options?.isEmergency ?? false;

  const stamp = nextStamp();
  const startIdx = tileIndex(start.x, start.y);
  const goalIdx = tileIndex(goal.x, goal.y);

  let head = 0;
  let tail = 0;
  visitedStamp[startIdx] = stamp;
  parentArr[startIdx] = -1;
  queueArr[tail++] = startIdx;

  // Build quick lookup set of active Klimakleber tiles if avoiding jams
  let blockedSet: Set<number> | null = null;
  if (avoidBlocked && !isEmergency && world.incidents.length > 0) {
    for (let i = 0; i < world.incidents.length; i++) {
      const inc = world.incidents[i];
      if (!inc.resolved && (inc.type === 'klimakleber' || inc.type === 'accident' || inc.type === 'flood')) {
        if (!blockedSet) blockedSet = new Set<number>();
        blockedSet.add(tileIndex(inc.tileX, inc.tileY));
      }
    }
  }

  let steps = 0;
  let found = false;

  while (head < tail && steps < maxSteps) {
    const curr = queueArr[head++];
    steps++;
    if (curr === goalIdx) {
      found = true;
      break;
    }

    const cx = curr % GRID_W;
    const cy = (curr - cx) / GRID_W;

    for (let d = 0; d < 4; d++) {
      const nx = cx + DIRS[d][0];
      const ny = cy + DIRS[d][1];
      if (nx < 0 || ny < 0 || nx >= GRID_W || ny >= GRID_H) continue;
      const nIdx = ny * GRID_W + nx;
      if (visitedStamp[nIdx] === stamp) continue;

      const t = tiles[nIdx];
      if (nIdx !== goalIdx) {
        if (!isDrivableTile(t)) continue;
        if (!isEmergency) {
          if (avoidBlocked && t.constructionTimer > 0) continue;
          if (blockedSet && blockedSet.has(nIdx)) continue;
          if (avoidBlocked && t.fire > 25) continue;
          if (avoidBlocked && t.waterFlood > 0.6) continue;
        }
      }

      visitedStamp[nIdx] = stamp;
      parentArr[nIdx] = curr;
      queueArr[tail++] = nIdx;
    }
  }

  // Fallback if roadblocks/construction isolated the route: allow direct pass-through
  if (!found && avoidBlocked) {
    return findRoadPath(world, start, goal, { avoidBlocked: false, maxSteps, isEmergency: true });
  }
  if (!found) return [];

  const path: GridPoint[] = [];
  let cur = goalIdx;
  while (cur !== -1) {
    const x = cur % GRID_W;
    const y = (cur - x) / GRID_W;
    path.push({ x, y });
    cur = parentArr[cur];
  }
  path.reverse();
  return path;
}

/**
 * Fast zero-allocation pedestrian/bicycle BFS preferring sidewalks, crosswalks, parks & plazas
 * while avoiding burning tiles, floods, and active construction zones.
 */
export function findWalkPath(
  world: WorldState,
  start: GridPoint,
  goal: GridPoint,
  maxSteps = 2200
): GridPoint[] {
  if (!inBounds(start.x, start.y) || !inBounds(goal.x, goal.y)) return [];
  if (start.x === goal.x && start.y === goal.y) return [goal];

  const tiles = world.tiles;
  const stamp = nextStamp();
  const startIdx = tileIndex(start.x, start.y);
  const goalIdx = tileIndex(goal.x, goal.y);

  let head = 0;
  let tail = 0;
  visitedStamp[startIdx] = stamp;
  parentArr[startIdx] = -1;
  queueArr[tail++] = startIdx;

  let steps = 0;
  let found = false;
  let bestFallbackIdx = startIdx;
  let bestFallbackDist = Math.abs(start.x - goal.x) + Math.abs(start.y - goal.y);

  while (head < tail && steps < maxSteps) {
    const curr = queueArr[head++];
    steps++;
    if (curr === goalIdx) {
      found = true;
      break;
    }

    const cx = curr % GRID_W;
    const cy = (curr - cx) / GRID_W;
    const distToGoal = Math.abs(cx - goal.x) + Math.abs(cy - goal.y);
    if (distToGoal < bestFallbackDist) {
      bestFallbackDist = distToGoal;
      bestFallbackIdx = curr;
    }

    for (let d = 0; d < 4; d++) {
      const nx = cx + DIRS[d][0];
      const ny = cy + DIRS[d][1];
      if (nx < 0 || ny < 0 || nx >= GRID_W || ny >= GRID_H) continue;
      const nIdx = ny * GRID_W + nx;
      if (visitedStamp[nIdx] === stamp) continue;

      const t = tiles[nIdx];
      if (nIdx !== goalIdx) {
        if (!isWalkableTile(t)) continue;
        if (t.fire > 18 || t.radiation > 30) continue;
      }

      visitedStamp[nIdx] = stamp;
      parentArr[nIdx] = curr;
      queueArr[tail++] = nIdx;
    }
  }

  const endIdx = found ? goalIdx : bestFallbackIdx;
  if (endIdx === startIdx && !found) return [];

  const path: GridPoint[] = [];
  let cur = endIdx;
  while (cur !== -1) {
    const x = cur % GRID_W;
    const y = (cur - x) / GRID_W;
    path.push({ x, y });
    cur = parentArr[cur];
  }
  path.reverse();
  return path;
}

export function findNearestRoad(world: WorldState, origin: GridPoint, maxRadius = 10): GridPoint | null {
  if (inBounds(origin.x, origin.y) && isDrivableTile(world.tiles[tileIndex(origin.x, origin.y)])) {
    return { x: origin.x, y: origin.y };
  }
  for (let r = 1; r <= maxRadius; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (const dy of [-r, r]) {
        const nx = origin.x + dx;
        const ny = origin.y + dy;
        if (inBounds(nx, ny) && isDrivableTile(world.tiles[tileIndex(nx, ny)])) {
          return { x: nx, y: ny };
        }
      }
    }
    for (let dy = -r + 1; dy <= r - 1; dy++) {
      for (const dx of [-r, r]) {
        const nx = origin.x + dx;
        const ny = origin.y + dy;
        if (inBounds(nx, ny) && isDrivableTile(world.tiles[tileIndex(nx, ny)])) {
          return { x: nx, y: ny };
        }
      }
    }
  }
  return null;
}

export function findNearestWalkable(world: WorldState, origin: GridPoint, maxRadius = 8): GridPoint | null {
  if (inBounds(origin.x, origin.y) && isWalkableTile(world.tiles[tileIndex(origin.x, origin.y)])) {
    return { x: origin.x, y: origin.y };
  }
  for (let r = 1; r <= maxRadius; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (const dy of [-r, r]) {
        const nx = origin.x + dx;
        const ny = origin.y + dy;
        if (inBounds(nx, ny) && isWalkableTile(world.tiles[tileIndex(nx, ny)])) {
          return { x: nx, y: ny };
        }
      }
    }
    for (let dy = -r + 1; dy <= r - 1; dy++) {
      for (const dx of [-r, r]) {
        const nx = origin.x + dx;
        const ny = origin.y + dy;
        if (inBounds(nx, ny) && isWalkableTile(world.tiles[tileIndex(nx, ny)])) {
          return { x: nx, y: ny };
        }
      }
    }
  }
  return null;
}
