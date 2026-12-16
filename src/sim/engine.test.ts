import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from './cityGenerator';
import {
  applyCitizenGodAction,
  applyGodTool,
  computeCityStats,
  getInspectorSnapshot,
  recalculatePowerGrid,
  resolveActiveStrike,
  runMayorElection,
  spawnTornado,
  stepWorld,
  triggerCityEvent,
  triggerNuclearMeltdown,
} from './simulation';
import { generateNewspaperEdition } from './newspaper';
import { computePerspectiveShift, screenToWorld } from './renderer';
import { findRoadPath, tileIndex } from './pathfinding';
import { GRID_H, GRID_W, TILE_SIZE } from './types';

test('148x108 metropolis generates urban core, rural countryside, airport, and urban-only U-Bahn', () => {
  const world = generateCity(4242);
  assert.equal(world.width, GRID_W);
  assert.equal(world.height, GRID_H);
  assert.equal(world.tiles.length, GRID_W * GRID_H);

  const hasAirport = world.tiles.some((t) => t.type === 'airport');
  const hasFarms = world.tiles.some((t) => t.type === 'farm');
  const hasPolice = world.tiles.some((t) => t.type === 'police_station');
  const hasPrison = world.tiles.some((t) => t.type === 'prison');
  const hasDoctor = world.tiles.some((t) => t.type === 'doctor');
  const hasPharmacy = world.tiles.some((t) => t.type === 'pharmacy');
  const hasCasino = world.tiles.some((t) => t.type === 'casino');
  const hasGym = world.tiles.some((t) => t.type === 'gym');
  const hasKindergarten = world.tiles.some((t) => t.type === 'kindergarten');
  const hasParkingGarage = world.tiles.some((t) => t.type === 'parking_garage');

  assert.ok(hasAirport, 'Should include an airport');
  assert.ok(hasFarms, 'Should include rural farms');
  assert.ok(hasPolice && hasPrison, 'Should include police station and prison');
  assert.ok(hasDoctor && hasPharmacy, 'Should include doctor and pharmacy');
  assert.ok(hasCasino && hasGym && hasKindergarten && hasParkingGarage, 'Should include casino, gym, kindergarten, parking garage');
  assert.ok(world.citizens.length >= 220, 'Should spawn at least 220 citizens');

  // Verify U-Bahn stations exist ONLY in urban districts, never in rural Umland
  assert.ok(world.subwayLines.length >= 2, 'Should generate at least 2 urban U-Bahn lines');
  for (const line of world.subwayLines) {
    for (const st of line.stationTiles) {
      const tile = world.tiles[tileIndex(st.x, st.y)];
      assert.notEqual(tile.district, 'umland_west', 'No U-Bahn station in rural Umland West');
      assert.notEqual(tile.district, 'umland_ost', 'No U-Bahn station in rural Umland Ost');
    }
  }

  // Diverse 3D fleet including rural/urban buses, freight trucks, motorcycles, police cars
  const kinds = new Set(world.vehicles.map((v) => v.kind));
  assert.ok(kinds.has('bus') && kinds.has('truck') && kinds.has('police_car') && kinds.has('motorcycle'));
});

test('individual citizen God-Mode actions mutate citizen state and kill removes citizen', () => {
  const world = generateCity(1337);
  const target = world.citizens.find((c) => c.ageGroup === 'adult');
  assert.ok(target);
  const initialCount = world.citizens.length;

  applyCitizenGodAction(world, target.id, 'make_sick');
  assert.notEqual(target.illness, 'none');

  applyCitizenGodAction(world, target.id, 'heal');
  assert.equal(target.illness, 'none');

  applyCitizenGodAction(world, target.id, 'make_unhappy');
  assert.ok(target.happiness <= 15);
  assert.ok(target.crisisTimer > 0);

  applyCitizenGodAction(world, target.id, 'make_happy');
  assert.ok(target.happiness >= 90);

  const moneyBefore = target.money;
  applyCitizenGodAction(world, target.id, 'give_money');
  assert.ok(target.money >= moneyBefore + 9000);

  applyCitizenGodAction(world, target.id, 'make_poor');
  assert.equal(target.homeless, true);

  applyCitizenGodAction(world, target.id, 'arrest');
  assert.ok(target.wantedLevel >= 1);

  const killRes = applyCitizenGodAction(world, target.id, 'kill');
  assert.equal(killRes.removed, true);
  assert.equal(world.citizens.length, initialCount - 1);
});

test('mayor election updates mayor, vote projection sums to 100%, and nuclear meltdown triggers evacuation', () => {
  const world = generateCity(9001);
  recalculatePowerGrid(world);

  runMayorElection(world);
  const stats = computeCityStats(world);
  const totalVote =
    stats.voteProjection.left + stats.voteProjection.center + stats.voteProjection.right;
  assert.equal(totalVote, 100);
  assert.ok(stats.mayor.name.length > 3);
  assert.ok(stats.nextElectionDay > world.day);

  // Trigger nuclear meltdown on a tile
  const plantTile =
    world.tiles.find((t) => t.type === 'nuclear_plant') ??
    world.tiles.find((t) => t.type === 'power_plant')!;
  triggerNuclearMeltdown(world, plantTile);
  assert.ok(world.evacuationTimer > 0, 'Meltdown should trigger citywide evacuation');
  assert.ok(plantTile.radiation > 0, 'Meltdown should leave radiation on epicenter');
});

test('speed 30x simulation and city events run stably with zero NaN coordinates', () => {
  const world = generateCity(2026);
  recalculatePowerGrid(world);
  world.speedMultiplier = 30;

  triggerCityEvent(world, 'new_years_eve');
  assert.equal(world.activeCityEvent?.type, 'new_years_eve');

  for (let i = 0; i < 40; i++) {
    stepWorld(world, 0.05);
  }

  for (const c of world.citizens) {
    assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y), `Citizen ${c.id} has finite coords`);
  }
  for (const v of world.vehicles) {
    assert.ok(Number.isFinite(v.x) && Number.isFinite(v.y), `Vehicle ${v.id} has finite coords`);
  }

  // Trigger Klimakleber & Flood events
  const kleberEv = triggerCityEvent(world, 'klimakleber_action');
  assert.ok(kleberEv);
  const floodEv = triggerCityEvent(world, 'river_flood');
  assert.ok(floodEv);
});

test('procedural zero-AI German newspaper generates 5 structured sections', () => {
  const world = generateCity(777);
  recalculatePowerGrid(world);
  const edition = generateNewspaperEdition(world);
  assert.ok(edition.issueNumber >= 1);
  assert.equal(edition.articles.length, 5);
  assert.equal(edition.articles[0].section, 'TITELSTORY');
  assert.ok(edition.mayorSummary.length > 5);
  assert.ok(edition.weatherBrief.length > 5);
});

test('building auto-merge and road pathfinding work cleanly on 148x108 grid', () => {
  const world = generateCity(555);
  // Find two adjacent grass tiles for residential auto-merge
  let gx = -1;
  let gy = -1;
  for (let y = 10; y < GRID_H - 10 && gx === -1; y++) {
    for (let x = 10; x < GRID_W - 10; x++) {
      const a = world.tiles[tileIndex(x, y)];
      const b = world.tiles[tileIndex(x + 1, y)];
      if (a.type === 'grass' && b.type === 'grass') {
        gx = x;
        gy = y;
        break;
      }
    }
  }
  assert.ok(gx > 0);
  applyGodTool(world, 'residential', (gx + 0.5) * TILE_SIZE, (gy + 0.5) * TILE_SIZE, 'park_party');
  applyGodTool(world, 'residential', (gx + 1.5) * TILE_SIZE, (gy + 0.5) * TILE_SIZE, 'park_party');

  const t1 = world.tiles[tileIndex(gx, gy)];
  const t2 = world.tiles[tileIndex(gx + 1, gy)];
  assert.ok(t1.buildingId && t1.buildingId === t2.buildingId, 'Adjacent drawn houses should auto-merge');

  const snap = getInspectorSnapshot(world, { kind: 'tile', id: `${gx},${gy}` });
  assert.ok(snap && snap.rows.some((r) => r.value.includes('Komplex')));

  // Verify road pathfinding connects two road tiles
  const roads = world.tiles.filter((t) => t.type === 'road');
  assert.ok(roads.length > 50);
  const path = findRoadPath(world, roads[10], roads[45], { maxSteps: 2200 });
  assert.ok(Array.isArray(path));
});

test('screenToWorld inverts camera rotation accurately and computePerspectiveShift respects tilt', () => {
  const cam = { x: 1600, y: 1200, zoom: 1.5, rotation: Math.PI / 4, tilt: 0.7 };
  const centerWorld = screenToWorld(500, 400, 1000, 800, cam);
  assert.ok(Math.abs(centerWorld.x - 1600) < 1e-6);
  assert.ok(Math.abs(centerWorld.y - 1200) < 1e-6);

  // Check radial parallax: right of camera shifts +x, left of camera shifts -x
  const leftB = { x: 30, y: 36, w: 2, h: 2, height: 24 };
  const rightB = { x: 70, y: 36, w: 2, h: 2, height: 24 };
  const flatCam = { x: 50 * TILE_SIZE, y: 37 * TILE_SIZE, zoom: 1, rotation: 0, tilt: 0.8 };
  const sL = computePerspectiveShift(leftB, flatCam, true);
  const sR = computePerspectiveShift(rightB, flatCam, true);
  assert.ok(sL.dx < 0 && sR.dx > 0, 'Left/right buildings extrude outward from camera center');
});

test('sewage system, underground/overhead power lines, substations, car dealerships, large nuclear plant & expanded meltdown zone', () => {
  const world = generateCity(4242);
  recalculatePowerGrid(world);

  // Sewage system
  assert.ok(world.buildings.some((b) => b.type === 'sewage_plant'), 'Should generate sewage treatment plants');
  assert.ok(world.sewageCapacity > 0, 'Should compute positive sewage capacity');
  assert.ok(world.sewageEdges.length > 50, 'Should build sewage pipe network');

  // Overhead rural vs underground urban power lines & substations
  assert.ok(world.buildings.some((b) => b.type === 'substation'), 'Should generate dedicated substations');
  assert.ok(world.powerEdges.some((e) => e.lineKind === 'underground'), 'Should have underground urban power lines');
  assert.ok(world.powerEdges.some((e) => e.lineKind === 'overhead'), 'Should have overhead rural power lines');

  // Car dealerships
  assert.ok(world.buildings.some((b) => b.type === 'car_dealership'), 'Should generate car dealerships');

  // Large nuclear power plant & expanded meltdown hazard zone
  const nuke = world.buildings.find((b) => b.type === 'nuclear_plant');
  assert.ok(nuke && nuke.w >= 4 && nuke.h >= 4, 'Nuclear power plant should be a large multi-tile complex');

  const epicenter = world.tiles[tileIndex(nuke.x, nuke.y)];
  triggerNuclearMeltdown(world, epicenter);
  const farTile = world.tiles[tileIndex(Math.min(GRID_W - 2, nuke.x + 18), nuke.y)];
  assert.ok(farTile.radiation > 0, 'Meltdown hazard zone should extend at least 18 tiles');
});

test('single-width roads, cemeteries, hearses, helicopters, bus lines, rural farms, and 0.5x speed', () => {
  const world = generateCity(4242);

  // Verify no 2x2 road blobs exist
  let blobs = 0;
  for (let y = 1; y < GRID_H - 2; y++) {
    for (let x = 1; x < GRID_W - 2; x++) {
      if (
        world.tiles[tileIndex(x, y)].type === 'road' &&
        world.tiles[tileIndex(x + 1, y)].type === 'road' &&
        world.tiles[tileIndex(x, y + 1)].type === 'road' &&
        world.tiles[tileIndex(x + 1, y + 1)].type === 'road'
      ) {
        blobs++;
      }
    }
  }
  assert.equal(blobs, 0, 'Should have zero 2x2 road blobs');

  assert.ok(world.buildings.some((b) => b.type === 'cemetery'), 'Should generate cemeteries');
  assert.ok(world.buildings.some((b) => b.type === 'animal_farm'), 'Should generate rural animal farms');
  assert.ok(world.tiles.some((t) => t.type === 'crop_field'), 'Should generate rural crop fields');
  assert.ok(world.busLines.length >= 3, 'Should generate bus lines with stops');
  assert.ok(world.helicopters.length >= 1, 'Should spawn rescue helicopters');
  assert.ok(world.vehicles.some((v) => v.kind === 'hearse'), 'Should spawn hearses');
  assert.ok(world.vehicles.some((v) => v.kind === 'bus' && v.driverCitizenId !== null), 'Buses should have real citizen drivers');

  world.speedMultiplier = 0.5;
  stepWorld(world, 0.05);
  assert.ok(Number.isFinite(world.timeOfDay));
});

test('all 15 new city systems generate, simulate, and resolve cleanly', () => {
  const world = generateCity(4242);

  assert.ok(world.buildings.some((b) => b.type === 'recycling_center'), 'Should generate recycling center');
  assert.ok(world.buildings.some((b) => b.type === 'university'), 'Should generate university');
  assert.ok(world.buildings.some((b) => b.type === 'stadium'), 'Should generate football stadium');
  assert.ok(world.buildings.some((b) => b.type === 'courthouse'), 'Should generate courthouse');
  assert.ok(world.buildings.some((b) => b.type === 'animal_shelter'), 'Should generate animal shelter');
  assert.ok(world.buildings.some((b) => b.type === 'outdoor_pool'), 'Should generate summer outdoor pool');
  assert.ok(world.vehicles.some((v) => v.kind === 'garbage_truck'), 'Should spawn garbage trucks');
  assert.ok(world.vehicles.some((v) => v.kind === 'snowplow'), 'Should spawn winter snowplows');
  assert.ok(world.helicopters.some((h) => h.kind === 'firefighting'), 'Should spawn firefighting helicopter');
  assert.ok(world.citizens.some((c) => c.hasDog), 'Should have citizens with pet dogs');

  // Tornado disaster
  spawnTornado(world, 1500, 1500);
  assert.ok(world.tornado && world.tornado.active, 'Tornado should activate');
  stepWorld(world, 0.05);
  assert.ok(Number.isFinite(world.tornado.x) && Number.isFinite(world.tornado.y));

  // Union strike resolution
  world.activeStrike = 'garbage';
  world.strikeTimer = 50;
  assert.equal(resolveActiveStrike(world), true);
  assert.equal(world.activeStrike, 'none');
});
