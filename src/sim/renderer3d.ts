import * as THREE from 'three';
import {
  ACTIVITY_ZOOM_THRESHOLD,
  Building,
  CameraState,
  Citizen,
  GRID_H,
  GRID_W,
  MAX_ZOOM,
  MIN_ZOOM,
  OverlayMode,
  RUMOR_CATALOG,
  SeasonType,
  SelectionTarget,
  TILE_SIZE,
  ToolMode,
  WorldState,
} from './types';
import { tileIndex } from './pathfinding';

export interface Render3DOptions {
  camera: CameraState;
  projection: 'perspective' | 'orthographic';
  undergroundXRay?: boolean;
  povTarget?: SelectionTarget | null;
  overlay: OverlayMode;
  selection: SelectionTarget | null;
  activeTool: ToolMode;
  hoverWorldPos: { x: number; y: number } | null;
  viewportW: number;
  viewportH: number;
}

const WORLD_W = GRID_W * TILE_SIZE;
const WORLD_H = GRID_H * TILE_SIZE;
const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

/** Generates a procedural sky/ground environment map for realistic PBR reflections on glass, water & car paint */
function createEnvironmentMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const skyGeo = new THREE.SphereGeometry(50, 16, 12);
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 64;
  skyCanvas.height = 64;
  const ctx = skyCanvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0.0, '#4f9be8');
  grad.addColorStop(0.45, '#b8dcf8');
  grad.addColorStop(0.52, '#fff5e0');
  grad.addColorStop(0.6, '#6e8558');
  grad.addColorStop(1.0, '#36452d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(skyCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const skyMesh = new THREE.Mesh(
    skyGeo,
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide })
  );
  envScene.add(skyMesh);
  const rt = pmrem.fromScene(envScene, 0.04);
  tex.dispose();
  skyGeo.dispose();
  pmrem.dispose();
  return rt.texture;
}

/** Creates high-res PBR facade textures synced to day / evening-awake / late-night-sleeping! */
function createFacadeTexture(mode: 'day' | 'evening' | 'late_night'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8f6f2';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle architectural stone cornices & floor ledges
  for (let y = 0; y < 256; y += 64) {
    ctx.fillStyle = 'rgba(0,0,0,0.09)';
    ctx.fillRect(0, y, 256, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(0, y + 5, 256, 2);
  }

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = 14 + col * 60;
      const wy = 14 + row * 64;
      const hash = (row * 11 + col * 17 + 3) % 10;
      const isLit =
        mode === 'evening' ? hash < 7 : mode === 'late_night' ? hash < 2 : false;

      if (isLit) {
        const wg = ctx.createLinearGradient(wx, wy, wx, wy + 38);
        wg.addColorStop(0, '#fef08a');
        wg.addColorStop(1, '#f59e0b');
        ctx.fillStyle = wg;
      } else if (mode === 'day') {
        const wg = ctx.createLinearGradient(wx, wy, wx, wy + 38);
        wg.addColorStop(0, '#5b87b0');
        wg.addColorStop(0.55, '#334e6b');
        wg.addColorStop(1, '#1e2f42');
        ctx.fillStyle = wg;
      } else {
        ctx.fillStyle = '#172030';
      }
      ctx.fillRect(wx, wy, 36, 38);

      // Crisp window mullions & sills
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(wx, wy, 36, 38);
      ctx.beginPath();
      ctx.moveTo(wx + 18, wy);
      ctx.lineTo(wx + 18, wy + 38);
      ctx.moveTo(wx, wy + 19);
      ctx.lineTo(wx + 36, wy + 19);
      ctx.stroke();

      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(wx - 2, wy + 38, 40, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Procedural tiling water ripple bump map for shimmering reflective rivers */
function createWaterRippleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const v =
        128 +
        Math.sin(x * 0.22 + y * 0.08) * 32 +
        Math.cos(y * 0.31 - x * 0.14) * 24 +
        Math.sin((x + y) * 0.19) * 18;
      const g = Math.max(0, Math.min(255, Math.round(v)));
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

/** Draws crisp, seamless 1:1 terrain ground canvas (continuous neighbor-aware asphalt roads, textured grass, cobblestones & riverbanks) */
function drawTerrainToCanvas(canvas: HTMLCanvasElement, world: WorldState): void {
  const scale = 1.0;
  const cw = Math.ceil(WORLD_W * scale);
  const ch = Math.ceil(WORLD_H * scale);
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(scale, scale);

  const grassBase =
    world.season === 'winter'
      ? '#d8e3ec'
      : world.season === 'autumn'
        ? '#7e8a4e'
        : world.season === 'spring'
          ? '#6da356'
          : '#5c9148';
  const grassLight =
    world.season === 'winter'
      ? '#e4edf4'
      : world.season === 'autumn'
        ? '#929958'
        : world.season === 'spring'
          ? '#7cb360'
          : '#6ba353';
  const grassDark =
    world.season === 'winter'
      ? '#c6d4e0'
      : world.season === 'autumn'
        ? '#6b7540'
        : world.season === 'spring'
          ? '#598d46'
          : '#4c7d3c';
  const parkBase =
    world.season === 'winter'
      ? '#cedbe6'
      : world.season === 'autumn'
        ? '#8c9952'
        : '#6cb358';
  const ruralGrass =
    world.season === 'winter'
      ? '#dde7ef'
      : world.season === 'autumn'
        ? '#949152'
        : '#74a654';

  const isRoadLike = (gx: number, gy: number): boolean => {
    if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) return false;
    const ty = world.tiles[gy * GRID_W + gx].type;
    return ty === 'road' || ty === 'bridge';
  };
  const isRiverAt = (gx: number, gy: number): boolean => {
    if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) return false;
    return world.tiles[gy * GRID_W + gx].type === 'river';
  };

  ctx.fillStyle = grassBase;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const t = world.tiles[y * GRID_W + x];
      const px = x * TILE_SIZE;
      const py = y * TILE_SIZE;
      const h = (x * 73856093 ^ y * 19349663) & 255;

      if (t.type === 'grass') {
        const isRural = t.district === 'umland_west' || t.district === 'umland_ost';
        ctx.fillStyle = isRural ? (h % 3 === 0 ? '#85a356' : ruralGrass) : h % 3 === 0 ? grassLight : h % 5 === 0 ? grassDark : grassBase;
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        // Subtle organic meadow texture tufts
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(px + (h % 22), py + ((h * 3) % 24), 7, 5);
        ctx.fillStyle = 'rgba(20,45,15,0.08)';
        ctx.fillRect(px + ((h * 5) % 24), py + ((h * 7) % 24), 5, 4);
      } else if (t.type === 'crop_field') {
        const isWheat = (x + y) % 3 !== 0;
        ctx.fillStyle = world.season === 'winter' ? '#d1dce6' : isWheat ? '#dbb858' : '#74a342';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.fillStyle = isWheat ? 'rgba(154, 112, 26, 0.32)' : 'rgba(46, 78, 18, 0.28)';
        for (let f = 2; f < TILE_SIZE; f += 5) {
          ctx.fillRect(px, py + f, TILE_SIZE, 2);
        }
      } else if (t.type === 'park' || t.type === 'forest') {
        ctx.fillStyle = t.type === 'park' ? parkBase : '#3e6937';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        // Natural dappled foliage shadow under forest/park floor
        ctx.fillStyle = t.type === 'forest' ? 'rgba(18, 42, 16, 0.24)' : 'rgba(255, 255, 220, 0.08)';
        ctx.fillRect(px + (h % 14), py + ((h * 3) % 14), 14, 14);
        if (t.type === 'park') {
          ctx.fillStyle = 'rgba(232, 222, 200, 0.52)';
          ctx.fillRect(px + 13, py, 6, TILE_SIZE);
          if ((x + y) % 3 === 0) {
            ctx.fillStyle = '#f472b6';
            ctx.fillRect(px + 4, py + 7, 3, 3);
            ctx.fillStyle = '#fde047';
            ctx.fillRect(px + 23, py + 19, 3, 3);
          }
        }
      } else if (t.type === 'river') {
        const edgeN = !isRiverAt(x, y - 1);
        const edgeS = !isRiverAt(x, y + 1);
        const edgeW = !isRiverAt(x - 1, y);
        const edgeE = !isRiverAt(x + 1, y);
        ctx.fillStyle = world.season === 'winter' ? '#3a6a8a' : '#18648c';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        // Shallow turquoise shore & sandy bank edges where river meets land
        ctx.fillStyle = world.season === 'winter' ? '#6d95b0' : '#3594b5';
        if (edgeN) ctx.fillRect(px, py, TILE_SIZE, 6);
        if (edgeS) ctx.fillRect(px, py + TILE_SIZE - 6, TILE_SIZE, 6);
        if (edgeW) ctx.fillRect(px, py, 6, TILE_SIZE);
        if (edgeE) ctx.fillRect(px + TILE_SIZE - 6, py, 6, TILE_SIZE);
        ctx.fillStyle = '#b8a98a';
        if (edgeN) ctx.fillRect(px, py, TILE_SIZE, 2.5);
        if (edgeS) ctx.fillRect(px, py + TILE_SIZE - 2.5, TILE_SIZE, 2.5);
        if (edgeW) ctx.fillRect(px, py, 2.5, TILE_SIZE);
        if (edgeE) ctx.fillRect(px + TILE_SIZE - 2.5, py, 2.5, TILE_SIZE);
      } else if (t.type === 'plaza') {
        const isRunway = t.name === 'Start- & Landebahn';
        ctx.fillStyle = isRunway ? '#353c47' : '#cfc7b8';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        if (isRunway) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(px + 5, py + TILE_SIZE * 0.5 - 1.5, 22, 3);
        } else {
          // Warm European cobblestone paving blocks
          ctx.strokeStyle = 'rgba(110, 100, 86, 0.22)';
          ctx.lineWidth = 1;
          for (let cy = 0; cy < TILE_SIZE; cy += 8) {
            ctx.beginPath();
            ctx.moveTo(px, py + cy);
            ctx.lineTo(px + TILE_SIZE, py + cy);
            ctx.stroke();
          }
          for (let cx = 0; cx < TILE_SIZE; cx += 8) {
            ctx.beginPath();
            ctx.moveTo(px + cx, py);
            ctx.lineTo(px + cx, py + TILE_SIZE);
            ctx.stroke();
          }
        }
      } else if (t.type === 'road' || t.type === 'bridge') {
        const hasN = isRoadLike(x, y - 1);
        const hasS = isRoadLike(x, y + 1);
        const hasW = isRoadLike(x - 1, y);
        const hasE = isRoadLike(x + 1, y);
        const deg = (hasN ? 1 : 0) + (hasS ? 1 : 0) + (hasW ? 1 : 0) + (hasE ? 1 : 0);

        const curb = 4; // Crisp sidewalk curb ONLY on non-road edges!
        // 1. Sidewalk / Bridge Deck Base
        ctx.fillStyle = t.type === 'bridge' ? '#8c949e' : '#c6c2b9';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

        // 2. Continuous Seamless Asphalt extending edge-to-edge on all connected sides!
        const ax0 = hasW ? px : px + curb;
        const ax1 = hasE ? px + TILE_SIZE : px + TILE_SIZE - curb;
        const ay0 = hasN ? py : py + curb;
        const ay1 = hasS ? py + TILE_SIZE : py + TILE_SIZE - curb;

        ctx.fillStyle = t.type === 'bridge' ? '#49515c' : '#353c47';
        // Center intersection pad + connected arms (so corners stay crisp sidewalks!)
        ctx.fillRect(px + curb, py + curb, TILE_SIZE - curb * 2, TILE_SIZE - curb * 2);
        if (hasW) ctx.fillRect(px, py + curb, curb + 1, TILE_SIZE - curb * 2);
        if (hasE) ctx.fillRect(px + TILE_SIZE - curb - 1, py + curb, curb + 1, TILE_SIZE - curb * 2);
        if (hasN) ctx.fillRect(px + curb, py, TILE_SIZE - curb * 2, curb + 1);
        if (hasS) ctx.fillRect(px + curb, py + TILE_SIZE - curb - 1, TILE_SIZE - curb * 2, curb + 1);

        // Subtle asphalt grain
        ctx.fillStyle = 'rgba(255,255,255,0.03)';
        ctx.fillRect(ax0 + (h % 8), ay0 + ((h * 3) % 8), 8, 8);

        // Crisp curb edge highlight on non-connected sides
        ctx.fillStyle = '#e2dfd7';
        if (!hasN) ctx.fillRect(px + curb, py + curb - 1, TILE_SIZE - curb * 2, 1);
        if (!hasS) ctx.fillRect(px + curb, py + TILE_SIZE - curb, TILE_SIZE - curb * 2, 1);
        if (!hasW) ctx.fillRect(px + curb - 1, py + curb, 1, TILE_SIZE - curb * 2);
        if (!hasE) ctx.fillRect(px + TILE_SIZE - curb, py + curb, 1, TILE_SIZE - curb * 2);

        // Bike lane strip cleanly along connected direction
        if (t.hasBikeLane) {
          ctx.fillStyle = '#1d8a7a';
          if (hasW || hasE) {
            ctx.fillRect(ax0, py + curb, ax1 - ax0, 2.5);
          } else {
            ctx.fillRect(px + curb, ay0, 2.5, ay1 - ay0);
          }
        }

        // Bus stop bay marking
        if (t.hasBusStop) {
          ctx.fillStyle = '#facc15';
          ctx.fillRect(px + 6, py + TILE_SIZE - curb - 2, TILE_SIZE - 12, 2);
        }

        // Directional dashed centerline OR clean intersection / roundabout!
        if (t.isRoundabout) {
          ctx.fillStyle = '#6ba656';
          ctx.beginPath();
          ctx.arc(px + TILE_SIZE * 0.5, py + TILE_SIZE * 0.5, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#d6d3cb';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else if (deg <= 2) {
          ctx.fillStyle = 'rgba(241, 245, 249, 0.58)';
          if (hasW && hasE && !hasN && !hasS) {
            ctx.fillRect(px + 4, py + TILE_SIZE * 0.5 - 0.8, 9, 1.6);
            ctx.fillRect(px + 19, py + TILE_SIZE * 0.5 - 0.8, 9, 1.6);
          } else if (hasN && hasS && !hasW && !hasE) {
            ctx.fillRect(px + TILE_SIZE * 0.5 - 0.8, py + 4, 1.6, 9);
            ctx.fillRect(px + TILE_SIZE * 0.5 - 0.8, py + 19, 1.6, 9);
          }
        } else if (t.hasCrosswalk) {
          // Crisp zebra stripes only on intersection approach edges
          ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
          for (let s = curb + 3; s < TILE_SIZE - curb - 3; s += 4.5) {
            if (hasN) ctx.fillRect(px + s, py + 1, 2, 4);
            if (hasS) ctx.fillRect(px + s, py + TILE_SIZE - 5, 2, 4);
          }
        }
      } else {
        ctx.fillStyle = '#8b8e86';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      }

      if (t.radiation > 4) {
        ctx.fillStyle = `rgba(132, 204, 22, ${Math.min(0.65, t.radiation / 140)})`;
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      }
      if (t.waterFlood > 0.08) {
        ctx.fillStyle = `rgba(56, 189, 248, ${Math.min(0.6, t.waterFlood * 0.65)})`;
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      }
    }
  }
  ctx.restore();
}

interface BuildingMeshRecord {
  buildingId: string;
  group: THREE.Group;
  roofObjects: THREE.Object3D[];
  wallMesh: THREE.Mesh | null;
}

export class CityThreeRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private perspCamera: THREE.PerspectiveCamera;
  private orthoCamera: THREE.OrthographicCamera;
  private activeProjection: 'perspective' | 'orthographic' = 'perspective';
  private raycaster = new THREE.Raycaster();
  private envMap: THREE.Texture;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.Fog;
  private streetPointLights: THREE.PointLight[] = [];

  private terrainCanvas: HTMLCanvasElement;
  private terrainTexture: THREE.CanvasTexture;
  private terrainMesh: THREE.Mesh;
  private riverWaterGroup = new THREE.Group();
  private waterRippleTex: THREE.CanvasTexture;

  private dayFacadeTex: THREE.CanvasTexture;
  private eveningFacadeTex: THREE.CanvasTexture;
  private lateNightFacadeTex: THREE.CanvasTexture;

  private buildingsGroup = new THREE.Group();
  private buildingRecords = new Map<string, BuildingMeshRecord>();
  private treesGroup = new THREE.Group();
  private lampsGroup = new THREE.Group();
  private lampBulbMat: THREE.MeshBasicMaterial;
  private powerOverheadGroup = new THREE.Group();
  private overlayGroup = new THREE.Group();
  private busLineGroup = new THREE.Group();
  private undergroundGroup = new THREE.Group();
  private fxDynamicGroup = new THREE.Group(); // Tornado, 3D Cranes, Dogs, X-Ray U-Bahn Trains!
  private interiorGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();
  private heliGroup = new THREE.Group();

  // Multi-part instanced 3D vehicles (chassis + cabin/glass!)
  private vehicleChassisInstanced: THREE.InstancedMesh;
  private vehicleCabinInstanced: THREE.InstancedMesh;

  // Multi-part instanced 3D citizens (legs + torso + head!)
  private citizenLegsInstanced: THREE.InstancedMesh;
  private citizenBodyInstanced: THREE.InstancedMesh;
  private citizenHeadInstanced: THREE.InstancedMesh;

  private fireInstanced: THREE.InstancedMesh;

  private lastSeed = -1;
  private lastSeason: SeasonType | null = null;
  private lastBuildingSig = '';
  private lastPowerSig = '';
  private lastOverlayMode: OverlayMode = 'normal';
  private lastSelectedBuildingId: string | null = null;
  private lastSelectedBusLineId: string | null = null;
  private lastUndergroundActive = false;
  private viewportAspect = 16 / 9;

  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private tmpVec = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;

    this.scene = new THREE.Scene();
    this.envMap = createEnvironmentMap(this.renderer);
    this.scene.environment = this.envMap;
    this.scene.background = new THREE.Color('#7ec0f5');
    this.fog = new THREE.Fog('#a6d2f7', 1600, 6200);
    this.scene.fog = this.fog;

    this.perspCamera = new THREE.PerspectiveCamera(44, 16 / 9, 4, 10000);
    this.orthoCamera = new THREE.OrthographicCamera(-600, 600, 340, -340, -2500, 10000);

    // Bright natural sky/ground hemisphere lighting + warm high-intensity sun!
    this.hemiLight = new THREE.HemisphereLight('#e6f4ff', '#657d54', 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff8eb', 2.75);
    this.sunLight.position.set(WORLD_W * 0.5 + 900, 1450, WORLD_H * 0.5 - 700);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 150;
    this.sunLight.shadow.camera.far = 4200;
    const d = 1400;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Dynamic pool of 8 real warm PointLights for urban streetlamps at night!
    for (let i = 0; i < 8; i++) {
      const pl = new THREE.PointLight('#ffbe5c', 0, 140, 1.6);
      pl.position.set(0, 22, 0);
      this.scene.add(pl);
      this.streetPointLights.push(pl);
    }

    // Extended horizon ground skirt
    const skirtGeo = new THREE.PlaneGeometry(WORLD_W * 6, WORLD_H * 6);
    skirtGeo.rotateX(-Math.PI / 2);
    const skirtMat = new THREE.MeshStandardMaterial({ color: '#6b9454', roughness: 0.92, metalness: 0.0 });
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    skirtMesh.position.set(WORLD_W * 0.5, -0.7, WORLD_H * 0.5);
    skirtMesh.name = 'horizon_skirt';
    this.scene.add(skirtMesh);

    this.terrainCanvas = document.createElement('canvas');
    this.terrainTexture = new THREE.CanvasTexture(this.terrainCanvas);
    this.terrainTexture.colorSpace = THREE.SRGBColorSpace;
    this.terrainTexture.anisotropy = 8;
    const groundGeo = new THREE.PlaneGeometry(WORLD_W, WORLD_H);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      map: this.terrainTexture,
      roughness: 0.85,
      metalness: 0.04,
    });
    this.terrainMesh = new THREE.Mesh(groundGeo, groundMat);
    this.terrainMesh.position.set(WORLD_W * 0.5, 0, WORLD_H * 0.5);
    this.terrainMesh.receiveShadow = true;
    this.scene.add(this.terrainMesh);

    this.dayFacadeTex = createFacadeTexture('day');
    this.eveningFacadeTex = createFacadeTexture('evening');
    this.lateNightFacadeTex = createFacadeTexture('late_night');
    this.waterRippleTex = createWaterRippleTexture();
    this.lampBulbMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });

    this.scene.add(this.riverWaterGroup);
    this.scene.add(this.buildingsGroup);
    this.scene.add(this.treesGroup);
    this.scene.add(this.lampsGroup);
    this.scene.add(this.powerOverheadGroup);
    this.scene.add(this.overlayGroup);
    this.scene.add(this.busLineGroup);
    this.scene.add(this.undergroundGroup);
    this.scene.add(this.fxDynamicGroup);
    this.scene.add(this.interiorGroup);
    this.scene.add(this.dynamicGroup);
    this.scene.add(this.heliGroup);

    // Multi-part PBR 3D Vehicles (metallic painted chassis + reflective dark glass cabin!)
    const chassisGeo = new THREE.BoxGeometry(1, 0.55, 1);
    const chassisMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.28, metalness: 0.45 });
    this.vehicleChassisInstanced = new THREE.InstancedMesh(chassisGeo, chassisMat, 600);
    this.vehicleChassisInstanced.castShadow = true;
    this.vehicleChassisInstanced.receiveShadow = true;
    this.vehicleChassisInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.vehicleChassisInstanced);

    const cabinGeo = new THREE.BoxGeometry(0.62, 0.46, 0.86);
    const cabinMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.12, metalness: 0.65 });
    this.vehicleCabinInstanced = new THREE.InstancedMesh(cabinGeo, cabinMat, 600);
    this.vehicleCabinInstanced.castShadow = true;
    this.vehicleCabinInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.vehicleCabinInstanced);

    // Multi-part 3D Citizens (legs/pants + torso/shirt + head!)
    const legsGeo = new THREE.CylinderGeometry(1.1, 1.3, 3.2, 7);
    const legsMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 });
    this.citizenLegsInstanced = new THREE.InstancedMesh(legsGeo, legsMat, 800);
    this.citizenLegsInstanced.castShadow = true;
    this.citizenLegsInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.citizenLegsInstanced);

    const bodyGeo = new THREE.CylinderGeometry(1.55, 1.35, 3.8, 8);
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.78 });
    this.citizenBodyInstanced = new THREE.InstancedMesh(bodyGeo, bodyMat, 800);
    this.citizenBodyInstanced.castShadow = true;
    this.citizenBodyInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.citizenBodyInstanced);

    const headGeo = new THREE.SphereGeometry(1.5, 8, 8);
    const headMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72 });
    this.citizenHeadInstanced = new THREE.InstancedMesh(headGeo, headMat, 800);
    this.citizenHeadInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.citizenHeadInstanced);

    const fireGeo = new THREE.SphereGeometry(4.5, 6, 6);
    const fireMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 });
    this.fireInstanced = new THREE.InstancedMesh(fireGeo, fireMat, 250);
    this.fireInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.fireInstanced);
  }

  public resize(w: number, h: number): void {
    this.renderer.setSize(Math.max(1, w), Math.max(1, h), false);
    this.viewportAspect = Math.max(0.1, w / Math.max(1, h));
    this.perspCamera.aspect = this.viewportAspect;
    this.perspCamera.updateProjectionMatrix();
  }

  private getActiveCamera(): THREE.Camera {
    return this.activeProjection === 'orthographic' ? this.orthoCamera : this.perspCamera;
  }

  /** Syncs Perspective OR Blender-style 3D Orthographic Camera cleanly! */
  public syncCamera(cam: CameraState, projection: 'perspective' | 'orthographic' = this.activeProjection): void {
    this.activeProjection = projection;
    const zoomClamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom));
    const tZoom = (Math.log(zoomClamped) - Math.log(MIN_ZOOM)) / (Math.log(MAX_ZOOM) - Math.log(MIN_ZOOM));
    const dist = 1950 * Math.pow(46 / 1950, tZoom);

    const minCloseTilt = projection === 'perspective' && tZoom > 0.65 ? (tZoom - 0.65) * 1.45 : 0;
    const effTilt = Math.max(cam.tilt, Math.min(0.82, minCloseTilt));
    const elevRad = THREE.MathUtils.lerp(
      THREE.MathUtils.degToRad(86),
      THREE.MathUtils.degToRad(13),
      Math.max(0, Math.min(1, effTilt))
    );

    const horizDist = Math.cos(elevRad) * dist;
    const heightY = Math.sin(elevRad) * dist;
    const yaw = cam.rotation;
    const camX = cam.x + Math.sin(yaw) * horizDist;
    const camZ = cam.y + Math.cos(yaw) * horizDist;
    const lookY = projection === 'perspective' && effTilt > 0.55 ? (effTilt - 0.55) * 18 : 0;

    if (projection === 'orthographic') {
      const halfH = 680 / zoomClamped;
      const halfW = halfH * this.viewportAspect;
      this.orthoCamera.left = -halfW;
      this.orthoCamera.right = halfW;
      this.orthoCamera.top = halfH;
      this.orthoCamera.bottom = -halfH;
      this.orthoCamera.position.set(
        cam.x + Math.sin(yaw) * Math.cos(elevRad) * 1400,
        Math.max(120, Math.sin(elevRad) * 1400),
        cam.y + Math.cos(yaw) * Math.cos(elevRad) * 1400
      );
      this.orthoCamera.lookAt(cam.x, 0, cam.y);
      this.orthoCamera.updateProjectionMatrix();
      this.orthoCamera.updateMatrixWorld();
    } else {
      this.perspCamera.position.set(camX, Math.max(10, heightY), camZ);
      this.perspCamera.lookAt(cam.x, lookY, cam.y);
      this.perspCamera.updateMatrixWorld();
    }

    // Keep shadow frustum centered on camera target for crisp shadows even at 14x street zoom!
    const shadowSpan = Math.max(220, Math.min(1800, 950 / Math.sqrt(zoomClamped)));
    this.sunLight.shadow.camera.left = -shadowSpan;
    this.sunLight.shadow.camera.right = shadowSpan;
    this.sunLight.shadow.camera.top = shadowSpan;
    this.sunLight.shadow.camera.bottom = -shadowSpan;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.sunLight.target.position.set(cam.x, 0, cam.y);
    this.sunLight.position.set(cam.x + 750, 1250, cam.y - 620);
  }

  public screenToWorld(
    sx: number,
    sy: number,
    viewportW: number,
    viewportH: number,
    cam: CameraState,
    projection: 'perspective' | 'orthographic' = this.activeProjection
  ): { x: number; y: number } {
    this.syncCamera(cam, projection);
    const ndcX = (sx / Math.max(1, viewportW)) * 2 - 1;
    const ndcY = -(sy / Math.max(1, viewportH)) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.getActiveCamera());
    const hit = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(GROUND_PLANE, hit);
    return ok ? { x: hit.x, y: hit.z } : { x: cam.x, y: cam.y };
  }

  public projectToScreen(wx: number, elevY: number, wy: number, viewportW: number, viewportH: number): { sx: number; sy: number; visible: boolean } {
    this.tmpVec.set(wx, elevY, wy);
    this.tmpVec.project(this.getActiveCamera());
    const visible = this.tmpVec.z >= -1 && this.tmpVec.z <= 1;
    return {
      sx: (this.tmpVec.x * 0.5 + 0.5) * viewportW,
      sy: (-this.tmpVec.y * 0.5 + 0.5) * viewportH,
      visible,
    };
  }

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      const ch = g.children[0];
      g.remove(ch);
      ch.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material && mesh.material !== this.lampBulbMat) {
          if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
          else mesh.material.dispose();
        }
      });
    }
  }

  private rebuildBuildings(world: WorldState, facadeMode: 'day' | 'evening' | 'late_night'): void {
    this.clearGroup(this.buildingsGroup);
    this.buildingRecords.clear();
    const facadeTex =
      facadeMode === 'day'
        ? this.dayFacadeTex
        : facadeMode === 'evening'
          ? this.eveningFacadeTex
          : this.lateNightFacadeTex;

    for (const b of world.buildings) {
      const grp = new THREE.Group();
      const bw = b.w * TILE_SIZE - 4;
      const bd = b.h * TILE_SIZE - 4;
      const bh = Math.max(10, b.height * 16);
      const bx = (b.x + b.w * 0.5) * TILE_SIZE;
      const bz = (b.y + b.h * 0.5) * TILE_SIZE;
      grp.position.set(bx, 0, bz);

      const roofObjects: THREE.Object3D[] = [];
      let wallMesh: THREE.Mesh | null = null;

      if (b.type === 'nuclear_plant') {
        const pad = new THREE.Mesh(
          new THREE.BoxGeometry(bw, 3, bd),
          new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85 })
        );
        pad.position.y = 1.5;
        pad.receiveShadow = true;
        grp.add(pad);

        const towerMat = new THREE.MeshStandardMaterial({ color: '#dbe3ec', roughness: 0.72 });
        const towerR = Math.min(bw, bd) * 0.21;
        const towerH = bh * 1.18;
        const towerGeo = new THREE.CylinderGeometry(towerR * 0.68, towerR, towerH, 20);
        for (const ox of [-bw * 0.24, bw * 0.24]) {
          const tower = new THREE.Mesh(towerGeo, towerMat);
          tower.position.set(ox, towerH * 0.5 + 2, -bd * 0.2);
          tower.castShadow = true;
          tower.receiveShadow = true;
          grp.add(tower);
          const rim = new THREE.Mesh(
            new THREE.CylinderGeometry(towerR * 0.6, towerR * 0.6, 2, 16),
            new THREE.MeshBasicMaterial({ color: '#1e293b' })
          );
          rim.position.set(ox, towerH + 1.5, -bd * 0.2);
          grp.add(rim);
          roofObjects.push(rim);
        }

        const domeBaseH = bh * 0.45;
        const domeR = Math.min(bw, bd) * 0.22;
        const domeCyl = new THREE.Mesh(
          new THREE.CylinderGeometry(domeR, domeR, domeBaseH, 20),
          new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.6 })
        );
        domeCyl.position.set(-bw * 0.14, domeBaseH * 0.5 + 2, bd * 0.22);
        domeCyl.castShadow = true;
        grp.add(domeCyl);
        wallMesh = domeCyl;

        const domeCap = new THREE.Mesh(
          new THREE.SphereGeometry(domeR, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
          new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.45, metalness: 0.1 })
        );
        domeCap.position.set(-bw * 0.14, domeBaseH + 2, bd * 0.22);
        domeCap.castShadow = true;
        grp.add(domeCap);
        roofObjects.push(domeCap);

        const hall = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.42, bh * 0.36, bd * 0.38),
          new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.55, metalness: 0.25 })
        );
        hall.position.set(bw * 0.22, bh * 0.18 + 2, bd * 0.22);
        hall.castShadow = true;
        grp.add(hall);
        roofObjects.push(hall);
      } else if (b.type === 'stadium') {
        // #5 Football Stadium Arena with green pitch, white outer bowl & 4 floodlight towers!
        const bowlMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.45, metalness: 0.15 });
        const wallH = 26;
        const tWall = 12;
        const north = new THREE.Mesh(new THREE.BoxGeometry(bw, wallH, tWall), bowlMat);
        north.position.set(0, wallH * 0.5, -bd * 0.5 + tWall * 0.5);
        const south = new THREE.Mesh(new THREE.BoxGeometry(bw, wallH, tWall), bowlMat);
        south.position.set(0, wallH * 0.5, bd * 0.5 - tWall * 0.5);
        const west = new THREE.Mesh(new THREE.BoxGeometry(tWall, wallH, bd - tWall * 2), bowlMat);
        west.position.set(-bw * 0.5 + tWall * 0.5, wallH * 0.5, 0);
        const east = new THREE.Mesh(new THREE.BoxGeometry(tWall, wallH, bd - tWall * 2), bowlMat);
        east.position.set(bw * 0.5 - tWall * 0.5, wallH * 0.5, 0);
        north.castShadow = south.castShadow = west.castShadow = east.castShadow = true;
        grp.add(north, south, west, east);
        wallMesh = north;

        const pitch = new THREE.Mesh(
          new THREE.BoxGeometry(bw - tWall * 2, 1.5, bd - tWall * 2),
          new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.85 })
        );
        pitch.position.y = 0.8;
        grp.add(pitch);

        // 4 Corner Floodlight Towers
        const poleMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.6 });
        const lampMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const mast = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.5, 42, 6), poleMat);
            mast.position.set(sx * (bw * 0.46), 21, sz * (bd * 0.46));
            const head = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 2.5), lampMat);
            head.position.set(sx * (bw * 0.46), 43, sz * (bd * 0.46));
            grp.add(mast, head);
            roofObjects.push(head);
          }
        }
      } else if (b.type === 'outdoor_pool') {
        // #2 Summer Outdoor Pool (Freibad)
        const deck = new THREE.Mesh(
          new THREE.BoxGeometry(bw, 2, bd),
          new THREE.MeshStandardMaterial({ color: '#e7e5e4', roughness: 0.75 })
        );
        deck.position.y = 1;
        grp.add(deck);
        const pool = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.72, 2.4, bd * 0.62),
          new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.08, metalness: 0.45 })
        );
        pool.position.y = 1.1;
        grp.add(pool);
        wallMesh = deck;
      } else if (b.type === 'university') {
        // #3 University Campus with Central Copper Dome
        const main = new THREE.Mesh(
          new THREE.BoxGeometry(bw, bh, bd),
          new THREE.MeshStandardMaterial({ color: '#e6dfd1', map: facadeTex, roughness: 0.68 })
        );
        main.position.y = bh * 0.5;
        main.castShadow = true;
        grp.add(main);
        wallMesh = main;
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(Math.min(bw, bd) * 0.28, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
          new THREE.MeshStandardMaterial({ color: '#3b8c78', roughness: 0.35, metalness: 0.45 })
        );
        dome.position.y = bh;
        dome.castShadow = true;
        grp.add(dome);
        roofObjects.push(dome);
      } else if (b.type === 'cemetery') {
        // Peaceful Cemetery: green lawn, stone wall, small chapel, rows of marble gravestones & cypress trees!
        const lawn = new THREE.Mesh(
          new THREE.BoxGeometry(bw, 1.4, bd),
          new THREE.MeshStandardMaterial({ color: '#4d7c49', roughness: 0.9 })
        );
        lawn.position.y = 0.7;
        lawn.receiveShadow = true;
        grp.add(lawn);

        const chapel = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.26, 15, bd * 0.34),
          new THREE.MeshStandardMaterial({ color: '#e7e5e4', roughness: 0.75 })
        );
        chapel.position.set(-bw * 0.3, 8, -bd * 0.22);
        chapel.castShadow = true;
        grp.add(chapel);
        wallMesh = chapel;

        const chapelRoofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 8, 4);
        chapelRoofGeo.rotateY(Math.PI / 4);
        const chapelRoof = new THREE.Mesh(
          chapelRoofGeo,
          new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.65 })
        );
        chapelRoof.scale.set(bw * 0.28, 1, bd * 0.36);
        chapelRoof.position.set(-bw * 0.3, 19.5, -bd * 0.22);
        chapelRoof.castShadow = true;
        grp.add(chapelRoof);
        roofObjects.push(chapelRoof);

        // Gravestones in neat rows
        const stoneMat = new THREE.MeshStandardMaterial({ color: '#d6d3d1', roughness: 0.6 });
        for (let row = 0; row < 3; row++) {
          for (let col = 0; col < 5; col++) {
            const gx = -bw * 0.05 + col * (bw * 0.11);
            const gz = -bd * 0.28 + row * (bd * 0.28);
            const stone = new THREE.Mesh(new THREE.BoxGeometry(2.2, 4.5, 1.2), stoneMat);
            stone.position.set(gx, 3.2, gz);
            stone.castShadow = true;
            grp.add(stone);
          }
        }
      } else if (b.type === 'animal_farm') {
        // Rural Animal Farm: timber barn + fenced green pasture + 3D cows/sheep!
        const pasture = new THREE.Mesh(
          new THREE.BoxGeometry(bw, 1.2, bd),
          new THREE.MeshStandardMaterial({ color: '#6ca34d', roughness: 0.92 })
        );
        pasture.position.y = 0.6;
        pasture.receiveShadow = true;
        grp.add(pasture);

        const barn = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.44, 16, bd * 0.45),
          new THREE.MeshStandardMaterial({ color: '#9a3412', roughness: 0.78 })
        );
        barn.position.set(-bw * 0.22, 8.5, -bd * 0.2);
        barn.castShadow = true;
        grp.add(barn);
        wallMesh = barn;

        const barnRoofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 9, 4);
        barnRoofGeo.rotateY(Math.PI / 4);
        const barnRoof = new THREE.Mesh(
          barnRoofGeo,
          new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.72 })
        );
        barnRoof.scale.set(bw * 0.48, 1, bd * 0.48);
        barnRoof.position.set(-bw * 0.22, 21, -bd * 0.2);
        barnRoof.castShadow = true;
        grp.add(barnRoof);
        roofObjects.push(barnRoof);

        // 3D Grazing Animals (cows/sheep)
        const animalColors = ['#f8fafc', '#78350f', '#f8fafc', '#d6d3d1'];
        for (let k = 0; k < 4; k++) {
          const cow = new THREE.Mesh(
            new THREE.BoxGeometry(4.2, 2.8, 2.4),
            new THREE.MeshStandardMaterial({ color: animalColors[k], roughness: 0.85 })
          );
          cow.position.set(bw * 0.1 + (k % 2) * 11, 2.5, -bd * 0.15 + Math.floor(k / 2) * 12);
          cow.castShadow = true;
          grp.add(cow);
        }
      } else if (b.type === 'sewage_plant' || b.type === 'pump_station') {
        const base = new THREE.Mesh(
          new THREE.BoxGeometry(bw, 2.5, bd),
          new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.8 })
        );
        base.position.y = 1.25;
        grp.add(base);

        const count = b.type === 'sewage_plant' ? 2 : 1;
        const tankR = Math.min(bw / (count * 2.3), bd * 0.38);
        for (let k = 0; k < count; k++) {
          const ox = count === 2 ? (k === 0 ? -bw * 0.24 : bw * 0.24) : 0;
          const ring = new THREE.Mesh(
            new THREE.CylinderGeometry(tankR, tankR, 7, 20),
            new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.6 })
          );
          ring.position.set(ox, 5, 0);
          ring.castShadow = true;
          grp.add(ring);

          const water = new THREE.Mesh(
            new THREE.CylinderGeometry(tankR * 0.86, tankR * 0.86, 7.4, 20),
            new THREE.MeshStandardMaterial({ color: '#0d9488', roughness: 0.15, metalness: 0.35 })
          );
          water.position.set(ox, 5.1, 0);
          grp.add(water);
          roofObjects.push(water);
        }
        const house = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.28, bh * 0.65, bd * 0.32),
          new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.65 })
        );
        house.position.set(0, bh * 0.32 + 2, -bd * 0.28);
        house.castShadow = true;
        grp.add(house);
        wallMesh = house;
      } else if (b.type === 'substation') {
        const pad = new THREE.Mesh(
          new THREE.BoxGeometry(bw, 2, bd),
          new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.82 })
        );
        pad.position.y = 1;
        grp.add(pad);

        const tfMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.45, metalness: 0.45 });
        for (let k = -1; k <= 1; k += 2) {
          const tf = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.28, 12, bd * 0.48), tfMat);
          tf.position.set(k * bw * 0.22, 7, 0);
          tf.castShadow = true;
          grp.add(tf);
          wallMesh = tf;
        }
        const gantry = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.84, 1.5, 1.5),
          new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.4, metalness: 0.3 })
        );
        gantry.position.set(0, 18, 0);
        grp.add(gantry);
        roofObjects.push(gantry);
      } else if (b.type === 'car_dealership') {
        const showW = bw * 0.62;
        const showH = bh * 0.82;
        const showroom = new THREE.Mesh(
          new THREE.BoxGeometry(showW, showH, bd * 0.72),
          new THREE.MeshStandardMaterial({
            color: '#bae6fd',
            roughness: 0.1,
            metalness: 0.55,
            transparent: true,
            opacity: 0.76,
          })
        );
        showroom.position.set(-bw * 0.16, showH * 0.5, -bd * 0.1);
        showroom.castShadow = true;
        grp.add(showroom);
        wallMesh = showroom;

        const roof = new THREE.Mesh(
          new THREE.BoxGeometry(showW + 3, 4, bd * 0.76),
          new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.35, metalness: 0.25 })
        );
        roof.position.set(-bw * 0.16, showH + 2, -bd * 0.1);
        roof.castShadow = true;
        grp.add(roof);
        roofObjects.push(roof);

        const carColors = ['#ef4444', '#facc15', '#10b981'];
        for (let k = 0; k < 3; k++) {
          const car = new THREE.Mesh(
            new THREE.BoxGeometry(9, 4.2, 5.2),
            new THREE.MeshStandardMaterial({ color: carColors[k], roughness: 0.2, metalness: 0.5 })
          );
          car.position.set(bw * 0.3, 2.2, -bd * 0.28 + k * (bd * 0.28));
          car.castShadow = true;
          grp.add(car);
        }
      } else {
        // Architectural PBR Buildings with reflective glass windows, eaves overhang & chimneys!
        const isGlassOffice = b.type === 'office' || b.type === 'hotel' || b.type === 'hospital';
        const wallMat = new THREE.MeshStandardMaterial({
          color: b.facadeColor,
          map: facadeTex,
          roughness: isGlassOffice ? 0.32 : 0.72,
          metalness: isGlassOffice ? 0.35 : 0.06,
        });
        const wall = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), wallMat);
        wall.position.y = bh * 0.5;
        wall.castShadow = true;
        wall.receiveShadow = true;
        grp.add(wall);
        wallMesh = wall;

        const roofMat = new THREE.MeshStandardMaterial({
          color: b.roofColor,
          roughness: 0.68,
          metalness: 0.08,
        });
        if (b.roofStyle === 'gable_terracotta' || b.roofStyle === 'hip_terracotta' || b.roofStyle === 'farm_barn') {
          const roofH = Math.min(18, Math.min(bw, bd) * 0.36);
          const pyramidGeo = new THREE.ConeGeometry(Math.SQRT1_2, roofH, 4);
          pyramidGeo.rotateY(Math.PI / 4);
          const pyramid = new THREE.Mesh(pyramidGeo, roofMat);
          pyramid.scale.set(bw + 2.5, 1, bd + 2.5);
          pyramid.position.y = bh + roofH * 0.5;
          pyramid.castShadow = true;
          pyramid.receiveShadow = true;
          grp.add(pyramid);
          roofObjects.push(pyramid);

          // Architectural chimney on terracotta roofs
          const chimney = new THREE.Mesh(
            new THREE.BoxGeometry(3.2, 6.5, 3.2),
            new THREE.MeshStandardMaterial({ color: '#78716c', roughness: 0.85 })
          );
          chimney.position.set(bw * 0.22, bh + roofH * 0.6, bd * 0.16);
          chimney.castShadow = true;
          grp.add(chimney);
          roofObjects.push(chimney);
        } else if (b.roofStyle === 'cathedral_spires') {
          const cap = new THREE.Mesh(new THREE.BoxGeometry(bw + 2, 3, bd + 2), roofMat);
          cap.position.y = bh + 1.5;
          grp.add(cap);
          roofObjects.push(cap);
          const spireMat = new THREE.MeshStandardMaterial({ color: '#3b8c78', roughness: 0.35, metalness: 0.4 });
          for (const ox of [-bw * 0.24, bw * 0.24]) {
            const spire = new THREE.Mesh(new THREE.ConeGeometry(7, 38, 10), spireMat);
            spire.position.set(ox, bh + 21, 0);
            spire.castShadow = true;
            grp.add(spire);
            roofObjects.push(spire);
          }
        } else {
          const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(bw + 2, 3.2, bd + 2), roofMat);
          roofSlab.position.y = bh + 1.6;
          roofSlab.castShadow = true;
          roofSlab.receiveShadow = true;
          grp.add(roofSlab);
          roofObjects.push(roofSlab);

          if (b.roofStyle === 'hospital_cross') {
            const crossMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
            const c1 = new THREE.Mesh(new THREE.BoxGeometry(14, 1, 4), crossMat);
            const c2 = new THREE.Mesh(new THREE.BoxGeometry(4, 1, 14), crossMat);
            c1.position.y = bh + 3.6;
            c2.position.y = bh + 3.6;
            grp.add(c1, c2);
            roofObjects.push(c1, c2);
          } else if (b.roofStyle === 'flat_office') {
            // Rooftop mechanical / AC unit for realistic silhouettes
            const ac = new THREE.Mesh(
              new THREE.BoxGeometry(Math.min(10, bw * 0.3), 4.5, Math.min(10, bd * 0.3)),
              new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.5, metalness: 0.3 })
            );
            ac.position.set(bw * 0.18, bh + 5.2, -bd * 0.15);
            ac.castShadow = true;
            grp.add(ac);
            roofObjects.push(ac);
          }
        }
      }

      this.buildingsGroup.add(grp);
      this.buildingRecords.set(b.id, { buildingId: b.id, group: grp, roofObjects, wallMesh });
    }

    // Reflective Animated River Water overlay plane chunks for true shimmering sky/sun reflections!
    this.clearGroup(this.riverWaterGroup);
    const riverTiles = world.tiles.filter((t) => t.type === 'river');
    if (riverTiles.length > 0) {
      const waterGeo = new THREE.PlaneGeometry(TILE_SIZE + 0.6, TILE_SIZE + 0.6);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMat = new THREE.MeshStandardMaterial({
        color: world.season === 'winter' ? '#4a80a4' : '#1b82b5',
        roughness: 0.08,
        metalness: 0.58,
        bumpMap: this.waterRippleTex,
        bumpScale: 0.9,
        transparent: true,
        opacity: 0.86,
      });
      const waterInst = new THREE.InstancedMesh(waterGeo, waterMat, riverTiles.length);
      for (let i = 0; i < riverTiles.length; i++) {
        const rt = riverTiles[i];
        this.dummy.position.set((rt.x + 0.5) * TILE_SIZE, 0.25, (rt.y + 0.5) * TILE_SIZE);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        waterInst.setMatrixAt(i, this.dummy.matrix);
      }
      this.riverWaterGroup.add(waterInst);
    }

    // Lush Multi-Species 3D Forests & Parks (2-3 organic varied trees per forest tile: layered pines + leafy broadleaves!)
    this.clearGroup(this.treesGroup);
    const forestTiles = world.tiles.filter((t) => t.type === 'forest' || t.type === 'park');
    if (forestTiles.length > 0) {
      const pineList: { x: number; z: number; s: number; h: number }[] = [];
      const oakList: { x: number; z: number; s: number; col: string }[] = [];
      const oakPalette =
        world.season === 'autumn'
          ? ['#d97706', '#b45309', '#ca8a04', '#9a3412']
          : world.season === 'winter'
            ? ['#cbd5e1', '#94a3b8', '#b8c9d8']
            : ['#3f8f46', '#4da350', '#2f7a3c', '#5eb054'];

      for (const t of forestTiles) {
        const density = t.type === 'forest' ? 2 : 1;
        for (let k = 0; k < density; k++) {
          const hash = (t.x * 37 + t.y * 91 + k * 53) % 100;
          const ox = ((hash % 10) / 10 - 0.5) * 20;
          const oz = (Math.floor(hash / 10) / 10 - 0.5) * 20;
          const tx = (t.x + 0.5) * TILE_SIZE + ox;
          const tz = (t.y + 0.5) * TILE_SIZE + oz;
          const s = 0.78 + (hash % 7) * 0.08;
          if (t.type === 'forest' && hash % 2 === 0) {
            pineList.push({ x: tx, z: tz, s, h: 14 + (hash % 8) });
          } else {
            oakList.push({ x: tx, z: tz, s, col: oakPalette[hash % oakPalette.length] });
          }
        }
      }

      const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.92 });
      const totalTrees = pineList.length + oakList.length;
      if (totalTrees > 0) {
        const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.1, 1.7, 8, 6), trunkMat, totalTrees);
        trunks.castShadow = true;
        let idx = 0;
        for (const p of pineList) {
          this.dummy.position.set(p.x, 4 * p.s, p.z);
          this.dummy.scale.set(p.s, p.s, p.s);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.updateMatrix();
          trunks.setMatrixAt(idx++, this.dummy.matrix);
        }
        for (const o of oakList) {
          this.dummy.position.set(o.x, 4 * o.s, o.z);
          this.dummy.scale.set(o.s, o.s, o.s);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.updateMatrix();
          trunks.setMatrixAt(idx++, this.dummy.matrix);
        }
        this.treesGroup.add(trunks);
      }

      if (pineList.length > 0) {
        const pineColor = world.season === 'winter' ? '#b8ccd9' : '#255c34';
        const pineMat = new THREE.MeshStandardMaterial({ color: pineColor, roughness: 0.85 });
        const tier1 = new THREE.InstancedMesh(new THREE.ConeGeometry(7.2, 13, 8), pineMat, pineList.length);
        const tier2 = new THREE.InstancedMesh(new THREE.ConeGeometry(5.2, 11, 8), pineMat, pineList.length);
        tier1.castShadow = true;
        tier2.castShadow = true;
        for (let i = 0; i < pineList.length; i++) {
          const p = pineList[i];
          this.dummy.position.set(p.x, 11 * p.s, p.z);
          this.dummy.scale.set(p.s, p.s, p.s);
          this.dummy.updateMatrix();
          tier1.setMatrixAt(i, this.dummy.matrix);

          this.dummy.position.set(p.x, 18 * p.s, p.z);
          this.dummy.updateMatrix();
          tier2.setMatrixAt(i, this.dummy.matrix);
        }
        this.treesGroup.add(tier1, tier2);
      }

      if (oakList.length > 0) {
        const oakMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 });
        const crowns = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(7.2, 1), oakMat, oakList.length);
        crowns.castShadow = true;
        for (let i = 0; i < oakList.length; i++) {
          const o = oakList[i];
          this.dummy.position.set(o.x, 12.5 * o.s, o.z);
          this.dummy.scale.set(o.s * 1.05, o.s * 0.88, o.s * 1.05);
          this.dummy.rotation.set(0, i * 1.1, 0);
          this.dummy.updateMatrix();
          crowns.setMatrixAt(i, this.dummy.matrix);
          this.tmpColor.set(o.col);
          crowns.setColorAt(i, this.tmpColor);
        }
        if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
        this.treesGroup.add(crowns);
      }
    }

    // Wind Turbines
    const windTiles = world.tiles.filter((t) => t.type === 'wind_turbine');
    for (const wt of windTiles) {
      const wx = (wt.x + 0.5) * TILE_SIZE;
      const wz = (wt.y + 0.5) * TILE_SIZE;
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 2.2, 44, 10),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.2 })
      );
      mast.position.set(wx, 22, wz);
      mast.castShadow = true;
      this.treesGroup.add(mast);
      const hub = new THREE.Mesh(
        new THREE.BoxGeometry(24, 1.5, 1.5),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.3 })
      );
      hub.position.set(wx, 44, wz);
      this.treesGroup.add(hub);
    }

    // Real 3D Urban Streetlamps (Straßenlaternen — ONLY in urban districts, placed cleanly on sidewalk curb!)
    this.clearGroup(this.lampsGroup);
    const lampTiles = world.tiles.filter((t) => t.type === 'road' && t.hasStreetLamp);
    if (lampTiles.length > 0) {
      const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.65 });
      const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.65, 14, 6), poleMat, lampTiles.length);
      const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(1.3, 6, 6), this.lampBulbMat, lampTiles.length);
      for (let i = 0; i < lampTiles.length; i++) {
        const lt = lampTiles[i];
        const lx = (lt.x + 0.5) * TILE_SIZE + 12.5;
        const lz = (lt.y + 0.5) * TILE_SIZE + 12.5;
        this.dummy.position.set(lx, 7, lz);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        poles.setMatrixAt(i, this.dummy.matrix);

        this.dummy.position.set(lx, 14.3, lz);
        this.dummy.updateMatrix();
        bulbs.setMatrixAt(i, this.dummy.matrix);
      }
      this.lampsGroup.add(poles, bulbs);
    }
  }

  /** Builds rural overhead power pylons (NEVER placed on roads/bridges/plazas!) */
  private rebuildOverheadPowerLines(world: WorldState): void {
    this.clearGroup(this.powerOverheadGroup);
    const overheadEdges = world.powerEdges.filter((e) => e.lineKind === 'overhead');
    if (overheadEdges.length === 0) return;

    const linePositions: number[] = [];
    const pylonSet = new Set<string>();
    const pylonCoords: { x: number; z: number }[] = [];

    const findSafePylonPos = (wx: number, wy: number): { x: number; z: number } | null => {
      const tx = Math.floor(wx / TILE_SIZE);
      const ty = Math.floor(wy / TILE_SIZE);
      if (tx < 0 || tx >= GRID_W || ty < 0 || ty >= GRID_H) return null;
      const t = world.tiles[tileIndex(tx, ty)];
      // NEVER place a pylon on a road, bridge, plaza, or building!
      if (t.type === 'grass' || t.type === 'forest' || t.type === 'crop_field') {
        return { x: (tx + 0.5) * TILE_SIZE, z: (ty + 0.5) * TILE_SIZE };
      }
      // Look for an adjacent non-road verge tile
      const offsets = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dx, dy] of offsets) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (nx < 0 || nx >= GRID_W || ny < 0 || ny >= GRID_H) continue;
        const nt = world.tiles[tileIndex(nx, ny)];
        if (nt.type === 'grass' || nt.type === 'forest' || nt.type === 'crop_field') {
          return { x: (nx + 0.5) * TILE_SIZE, z: (ny + 0.5) * TILE_SIZE };
        }
      }
      return null;
    };

    for (let i = 0; i < overheadEdges.length; i++) {
      const e = overheadEdges[i];
      const p1 = findSafePylonPos(e.x1, e.y1);
      const p2 = findSafePylonPos(e.x2, e.y2);
      if (!p1 || !p2) continue;

      const h = e.isTrunk ? 26 : 19;
      const mx = (p1.x + p2.x) * 0.5;
      const mz = (p1.z + p2.z) * 0.5;
      linePositions.push(p1.x, h, p1.z, mx, h - 2.0, mz);
      linePositions.push(mx, h - 2.0, mz, p2.x, h, p2.z);

      const k = `${Math.round(p2.x / TILE_SIZE)},${Math.round(p2.z / TILE_SIZE)}`;
      if (!pylonSet.has(k) && (Math.round(p2.x / TILE_SIZE) + Math.round(p2.z / TILE_SIZE)) % 2 === 0) {
        pylonSet.add(k);
        pylonCoords.push(p2);
      }
    }

    if (linePositions.length > 0) {
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
      const lineMat = new THREE.LineBasicMaterial({ color: '#1e293b', transparent: true, opacity: 0.72 });
      this.powerOverheadGroup.add(new THREE.LineSegments(lineGeo, lineMat));
    }

    if (pylonCoords.length > 0) {
      const pylonMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.5, metalness: 0.6 });
      const pylons = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.6, 1.8, 24, 4), pylonMat, pylonCoords.length);
      const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(9, 1.0, 1.0), pylonMat, pylonCoords.length);
      pylons.castShadow = true;
      for (let i = 0; i < pylonCoords.length; i++) {
        const p = pylonCoords[i];
        this.dummy.position.set(p.x, 12, p.z);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        pylons.setMatrixAt(i, this.dummy.matrix);

        this.dummy.position.set(p.x, 21, p.z);
        this.dummy.updateMatrix();
        arms.setMatrixAt(i, this.dummy.matrix);
      }
      this.powerOverheadGroup.add(pylons, arms);
    }
  }

  private rebuildOverlay(world: WorldState, overlay: OverlayMode): void {
    this.clearGroup(this.overlayGroup);
    if (overlay === 'power') {
      const ugPos: number[] = [];
      const ohPos: number[] = [];
      const deadPos: number[] = [];
      for (const e of world.powerEdges) {
        if (!e.energized) deadPos.push(e.x1, 4, e.y1, e.x2, 4, e.y2);
        else if (e.lineKind === 'overhead') ohPos.push(e.x1, 22, e.y1, e.x2, 22, e.y2);
        else ugPos.push(e.x1, 2.5, e.y1, e.x2, 2.5, e.y2);
      }
      const addSegs = (arr: number[], color: string) => {
        if (arr.length === 0) return;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
        this.overlayGroup.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color })));
      };
      addSegs(ugPos, '#38bdf8');
      addSegs(ohPos, '#facc15');
      addSegs(deadPos, '#ef4444');

      const sewOk: number[] = [];
      const sewHigh: number[] = [];
      for (const s of world.sewageEdges) {
        if (s.load > 1.0 || !s.connected) sewHigh.push(s.x1, 1.5, s.y1, s.x2, 1.5, s.y2);
        else sewOk.push(s.x1, 1.5, s.y1, s.x2, 1.5, s.y2);
      }
      addSegs(sewOk, '#14b8a6');
      addSegs(sewHigh, '#f97316');
    } else if (overlay === 'transit') {
      for (const line of world.subwayLines) {
        if (line.stationTiles.length < 2) continue;
        const pts = line.stationTiles.map((st) => new THREE.Vector3((st.x + 0.5) * TILE_SIZE, 5, (st.y + 0.5) * TILE_SIZE));
        this.overlayGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: line.color })));
      }
    }
  }

  /** Highlights the clicked bus's full Bus Line & Bus Stops directly in 3D! */
  private updateSelectedBusLine(world: WorldState, busLineId: string | null): void {
    if (this.lastSelectedBusLineId === busLineId) return;
    this.lastSelectedBusLineId = busLineId;
    this.clearGroup(this.busLineGroup);
    if (!busLineId) return;
    const line = world.busLines.find((bl) => bl.id === busLineId);
    if (!line || line.stopTiles.length < 2) return;

    const pts = line.stopTiles.map((st) => new THREE.Vector3((st.x + 0.5) * TILE_SIZE, 8, (st.y + 0.5) * TILE_SIZE));
    pts.push(pts[0].clone());
    const lineMesh = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: line.color })
    );
    this.busLineGroup.add(lineMesh);

    const stopGeo = new THREE.CylinderGeometry(5, 5, 12, 12);
    const stopMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
    for (const st of line.stopTiles) {
      const pin = new THREE.Mesh(stopGeo, stopMat);
      pin.position.set((st.x + 0.5) * TILE_SIZE, 6, (st.y + 0.5) * TILE_SIZE);
      this.busLineGroup.add(pin);
    }
  }

  private updateSelectedBuildingInterior(world: WorldState, selectedBuilding: Building | null): Citizen[] {
    const newId = selectedBuilding ? selectedBuilding.id : null;
    if (this.lastSelectedBuildingId !== newId) {
      if (this.lastSelectedBuildingId) {
        const prev = this.buildingRecords.get(this.lastSelectedBuildingId);
        if (prev) {
          for (const ro of prev.roofObjects) ro.visible = true;
          if (prev.wallMesh) {
            const mat = prev.wallMesh.material as THREE.MeshStandardMaterial;
            mat.transparent = false;
            mat.opacity = 1;
            mat.needsUpdate = true;
          }
        }
      }
      this.lastSelectedBuildingId = newId;
      if (newId) {
        const cur = this.buildingRecords.get(newId);
        if (cur) {
          for (const ro of cur.roofObjects) ro.visible = false;
          if (cur.wallMesh) {
            const mat = cur.wallMesh.material as THREE.MeshStandardMaterial;
            mat.transparent = true;
            mat.opacity = 0.22;
            mat.needsUpdate = true;
          }
        }
      }
    }

    this.clearGroup(this.interiorGroup);
    if (!selectedBuilding) return [];

    const b = selectedBuilding;
    const bw = b.w * TILE_SIZE - 6;
    const bd = b.h * TILE_SIZE - 6;
    const bx = (b.x + b.w * 0.5) * TILE_SIZE;
    const bz = (b.y + b.h * 0.5) * TILE_SIZE;

    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(bw, 1.4, bd),
      new THREE.MeshBasicMaterial({ color: '#fef3c7' })
    );
    floor.position.set(bx, 1.2, bz);
    this.interiorGroup.add(floor);

    const outlineGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(bw + 4, Math.max(12, b.height * 16), bd + 4));
    const outline = new THREE.LineSegments(outlineGeo, new THREE.LineBasicMaterial({ color: '#f59e0b' }));
    outline.position.set(bx, Math.max(12, b.height * 16) * 0.5, bz);
    this.interiorGroup.add(outline);

    const occupants = world.citizens.filter(
      (c) =>
        c.insideBuilding &&
        (c.currentBuildingId === b.id ||
          (Math.floor(c.x / TILE_SIZE) >= b.x &&
            Math.floor(c.x / TILE_SIZE) < b.x + b.w &&
            Math.floor(c.y / TILE_SIZE) >= b.y &&
            Math.floor(c.y / TILE_SIZE) < b.y + b.h))
    );

    const cols = Math.max(1, Math.ceil(Math.sqrt(Math.max(1, occupants.length))));
    const rows = Math.max(1, Math.ceil(occupants.length / cols));
    for (let i = 0; i < occupants.length; i++) {
      const oc = occupants[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const ox = bx - bw * 0.34 + ((col + 0.5) / cols) * bw * 0.68;
      const oz = bz - bd * 0.34 + ((row + 0.5) / rows) * bd * 0.68;

      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(2.2, 2.6, 7.5, 8),
        new THREE.MeshBasicMaterial({ color: oc.shirtColor })
      );
      body.position.set(ox, 5.5, oz);
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(2.1, 8, 8),
        new THREE.MeshBasicMaterial({ color: oc.appearance.skinColor })
      );
      head.position.set(ox, 10.6, oz);
      this.interiorGroup.add(body, head);
    }

    return occupants;
  }

  public render(world: WorldState, opts: Render3DOptions, hudCtx: CanvasRenderingContext2D | null): void {
    const { camera: cam, projection, overlay, selection, viewportW, viewportH } = opts;

    // 1. Realistic Daylight / Golden Hour / Night Lighting + Rural Darkness & Urban Streetlamps!
    const t = world.timeOfDay;
    const isLateNight = t < 5.2 || t >= 22.8;
    const isEveningNight = !isLateNight && (t < 6.0 || t >= 20.0);
    const isNight = isLateNight || isEveningNight;
    const isDusk = !isNight && (t < 7.4 || t > 18.2);
    const facadeMode: 'day' | 'evening' | 'late_night' = isLateNight ? 'late_night' : isEveningNight ? 'evening' : 'day';

    let skyHex = '#7dc2f7';
    if (isLateNight) skyHex = '#070e1c';
    else if (isEveningNight) skyHex = '#101d36';
    else if (isDusk) skyHex = '#f0a66e';
    else if (world.weather === 'storm' || world.weather === 'rain') skyHex = '#5b6d82';
    else if (world.weather === 'fog') skyHex = '#c5d2de';
    else if (world.weather === 'cloudy') skyHex = '#9cb4cc';

    (this.scene.background as THREE.Color).set(skyHex);
    this.fog.color.set(skyHex);
    this.fog.near = projection === 'orthographic' ? 9000 : world.weather === 'fog' ? 350 : 1600;
    this.fog.far = projection === 'orthographic' ? 14000 : world.weather === 'fog' ? 1900 : 6200;

    // Bright daylight sun, warm golden hour, dark rural night!
    this.sunLight.intensity = isLateNight ? 0.24 : isEveningNight ? 0.36 : isDusk ? 1.75 : world.weather === 'storm' ? 1.15 : 2.85;
    this.sunLight.color.set(isNight ? '#8cb4e8' : isDusk ? '#ffbe7d' : '#fff9ee');
    this.hemiLight.intensity = isLateNight ? 0.28 : isEveningNight ? 0.42 : 1.18;
    this.renderer.toneMappingExposure = isNight ? 1.05 : 1.24;

    // Streetlamp bulbs glow warmly at night, off during bright day!
    this.lampBulbMat.color.set(isNight ? '#fde047' : '#94a3b8');

    // Position 8 real PointLights on the nearest urban streetlamps around camera at night (rural stays dark!)
    if (isNight) {
      const cx = Math.floor(cam.x / TILE_SIZE);
      const cy = Math.floor(cam.y / TILE_SIZE);
      let used = 0;
      for (let dy = -10; dy <= 10 && used < this.streetPointLights.length; dy += 3) {
        for (let dx = -10; dx <= 10 && used < this.streetPointLights.length; dx += 3) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= GRID_W || ny < 0 || ny >= GRID_H) continue;
          const tile = world.tiles[tileIndex(nx, ny)];
          if (tile.hasStreetLamp && tile.powered) {
            const pl = this.streetPointLights[used++];
            pl.position.set((nx + 0.5) * TILE_SIZE + 12, 18, (ny + 0.5) * TILE_SIZE + 12);
            pl.intensity = 185;
          }
        }
      }
      for (let i = used; i < this.streetPointLights.length; i++) {
        this.streetPointLights[i].intensity = 0;
      }
    } else {
      for (const pl of this.streetPointLights) pl.intensity = 0;
    }

    // 2. Terrain cache
    if (world.terrainDirty || this.lastSeed !== world.seed || this.lastSeason !== world.season) {
      drawTerrainToCanvas(this.terrainCanvas, world);
      this.terrainTexture.needsUpdate = true;
      this.lastSeed = world.seed;
      this.lastSeason = world.season;
      world.terrainDirty = false;
    }

    // 3. Buildings + sleep-synced window textures
    const bSig = `${world.seed}:${world.buildings.length}:${world.season}:${facadeMode}`;
    if (bSig !== this.lastBuildingSig) {
      this.lastBuildingSig = bSig;
      this.lastSelectedBuildingId = null;
      this.rebuildBuildings(world, facadeMode);
    }

    // 4. Overhead power lines & overlays
    const pSig = `${world.seed}:${world.powerEdges.length}:${world.sewageEdges.length}`;
    if (pSig !== this.lastPowerSig) {
      this.lastPowerSig = pSig;
      this.rebuildOverheadPowerLines(world);
      if (overlay !== 'normal') this.rebuildOverlay(world, overlay);
    }
    if (overlay !== this.lastOverlayMode) {
      this.lastOverlayMode = overlay;
      this.rebuildOverlay(world, overlay);
    }

    // 5. Selected building cutaway + Selected Bus Line highlight!
    let selectedBuilding: Building | null = null;
    if (selection?.kind === 'tile') {
      const [tx, ty] = selection.id.split(',').map(Number);
      selectedBuilding = world.buildings.find((b) => b.cells.some((c) => c.x === tx && c.y === ty)) ?? null;
    }
    const interiorOccupants = this.updateSelectedBuildingInterior(world, selectedBuilding);

    let selectedBusLineId: string | null = null;
    if (selection?.kind === 'vehicle') {
      const sv = world.vehicles.find((v) => v.id === selection.id);
      if (sv?.busLineId) selectedBusLineId = sv.busLineId;
    }
    this.updateSelectedBusLine(world, selectedBusLineId);

    // 6. Multi-part 3D Vehicles (chassis + upper glass cabin!)
    const vehCount = Math.min(world.vehicles.length, 600);
    this.vehicleChassisInstanced.count = vehCount;
    this.vehicleCabinInstanced.count = vehCount;
    for (let i = 0; i < vehCount; i++) {
      const v = world.vehicles[i];
      const isBus = v.kind === 'bus';
      const isTruck = v.kind === 'truck' || v.kind === 'fire_truck';
      const isMoto = v.kind === 'motorcycle';
      const len = isBus ? 21 : isTruck ? 19 : isMoto ? 8 : 13;
      const wid = isBus ? 8.2 : isTruck ? 7.8 : isMoto ? 3.5 : 6.4;
      const h = isBus ? 8.2 : isTruck ? 8.6 : isMoto ? 4.2 : 5.4;

      this.dummy.position.set(v.x, h * 0.28 + 0.6, v.y);
      this.dummy.rotation.set(0, -v.angle, 0);
      this.dummy.scale.set(len, h, wid);
      this.dummy.updateMatrix();
      this.vehicleChassisInstanced.setMatrixAt(i, this.dummy.matrix);
      this.tmpColor.set(v.color);
      this.vehicleChassisInstanced.setColorAt(i, this.tmpColor);

      this.dummy.position.set(v.x, h * 0.72 + 0.6, v.y);
      this.dummy.scale.set(isBus ? len * 1.45 : len, h, wid);
      this.dummy.updateMatrix();
      this.vehicleCabinInstanced.setMatrixAt(i, this.dummy.matrix);
    }
    this.vehicleChassisInstanced.instanceMatrix.needsUpdate = true;
    this.vehicleCabinInstanced.instanceMatrix.needsUpdate = true;
    if (this.vehicleChassisInstanced.instanceColor) this.vehicleChassisInstanced.instanceColor.needsUpdate = true;

    // 7. Multi-part 3D Citizens (legs + torso + head!)
    let cIdx = 0;
    const outdoorCitizens: Citizen[] = [];
    for (let i = 0; i < world.citizens.length && cIdx < 800; i++) {
      const c = world.citizens[i];
      if (c.insideBuilding || c.inVehicleId || c.ridingSubwayTimer > 0) continue;
      outdoorCitizens.push(c);
      const hs = c.appearance.heightScale;

      this.dummy.position.set(c.x, 1.6 * hs, c.y);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(c.appearance.widthScale, hs, c.appearance.widthScale);
      this.dummy.updateMatrix();
      this.citizenLegsInstanced.setMatrixAt(cIdx, this.dummy.matrix);
      this.tmpColor.set(c.appearance.pantsColor);
      this.citizenLegsInstanced.setColorAt(cIdx, this.tmpColor);

      this.dummy.position.set(c.x, 5.0 * hs, c.y);
      this.dummy.updateMatrix();
      this.citizenBodyInstanced.setMatrixAt(cIdx, this.dummy.matrix);
      this.tmpColor.set(c.homeless ? '#64748b' : c.shirtColor);
      this.citizenBodyInstanced.setColorAt(cIdx, this.tmpColor);

      this.dummy.position.set(c.x, 8.2 * hs, c.y);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.citizenHeadInstanced.setMatrixAt(cIdx, this.dummy.matrix);
      this.tmpColor.set(c.appearance.skinColor);
      this.citizenHeadInstanced.setColorAt(cIdx, this.tmpColor);
      cIdx++;
    }
    this.citizenLegsInstanced.count = cIdx;
    this.citizenBodyInstanced.count = cIdx;
    this.citizenHeadInstanced.count = cIdx;
    this.citizenLegsInstanced.instanceMatrix.needsUpdate = true;
    this.citizenBodyInstanced.instanceMatrix.needsUpdate = true;
    this.citizenHeadInstanced.instanceMatrix.needsUpdate = true;
    if (this.citizenLegsInstanced.instanceColor) this.citizenLegsInstanced.instanceColor.needsUpdate = true;
    if (this.citizenBodyInstanced.instanceColor) this.citizenBodyInstanced.instanceColor.needsUpdate = true;
    if (this.citizenHeadInstanced.instanceColor) this.citizenHeadInstanced.instanceColor.needsUpdate = true;

    // 8. 3D Rescue & Firefighting Helicopters with spinning rotors!
    this.clearGroup(this.heliGroup);
    for (const h of world.helicopters) {
      const hg = new THREE.Group();
      const elev = 46 + h.altitude * 85;
      hg.position.set(h.x, elev, h.y);
      hg.rotation.y = -h.angle;

      const isFire = h.kind === 'firefighting';
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(16, 6, 7),
        new THREE.MeshStandardMaterial({ color: isFire ? '#dc2626' : '#facc15', roughness: 0.25, metalness: 0.35 })
      );
      body.castShadow = true;
      const tail = new THREE.Mesh(
        new THREE.BoxGeometry(14, 2.5, 2.2),
        new THREE.MeshStandardMaterial({ color: isFire ? '#f8fafc' : '#dc2626', roughness: 0.35 })
      );
      tail.position.set(-13, 1, 0);
      const rotor = new THREE.Mesh(
        new THREE.BoxGeometry(26, 0.6, 1.8),
        new THREE.MeshBasicMaterial({ color: '#1e293b' })
      );
      rotor.position.set(0, 4.5, 0);
      rotor.rotation.y = h.rotorPhase;
      hg.add(body, tail, rotor);
      this.heliGroup.add(hg);
    }

    // 8B. #18 Underground 3D X-Ray Mode (Subway Tunnels, Sewage Pipes, Underground Power Cables)
    const xRayOn = Boolean(opts.undergroundXRay);
    const groundMat = this.terrainMesh.material as THREE.MeshStandardMaterial;
    if (xRayOn !== this.lastUndergroundActive) {
      this.lastUndergroundActive = xRayOn;
      groundMat.transparent = xRayOn;
      groundMat.opacity = xRayOn ? 0.22 : 1.0;
      groundMat.depthWrite = !xRayOn;
      groundMat.needsUpdate = true;
      const skirt = this.scene.getObjectByName('horizon_skirt');
      if (skirt) skirt.visible = !xRayOn;
      this.clearGroup(this.undergroundGroup);
      if (xRayOn) {
        // 3D U-Bahn tunnels at y = -16
        for (const line of world.subwayLines) {
          if (line.stationTiles.length < 2) continue;
          const pts = line.stationTiles.map((st) => new THREE.Vector3((st.x + 0.5) * TILE_SIZE, -16, (st.y + 0.5) * TILE_SIZE));
          const curve = new THREE.CatmullRomCurve3(pts);
          const tube = new THREE.Mesh(
            new THREE.TubeGeometry(curve, line.stationTiles.length * 6, 4.2, 8, false),
            new THREE.MeshStandardMaterial({ color: line.color, roughness: 0.4, metalness: 0.3 })
          );
          this.undergroundGroup.add(tube);
        }
        // Underground sewage pipes at y = -9 & underground power conduits at y = -5
        const sewPos: number[] = [];
        for (const s of world.sewageEdges) sewPos.push(s.x1, -9, s.y1, s.x2, -9, s.y2);
        if (sewPos.length > 0) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(sewPos, 3));
          this.undergroundGroup.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#14b8a6' })));
        }
        const powPos: number[] = [];
        for (const e of world.powerEdges) {
          if (e.lineKind === 'underground') powPos.push(e.x1, -5, e.y1, e.x2, -5, e.y2);
        }
        if (powPos.length > 0) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(powPos, 3));
          this.undergroundGroup.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#38bdf8' })));
        }
      }
    }

    // 8C. Dynamic 3D FX: #10 Tornado Funnel, #19 Rotating Construction Cranes, #11 Pet Dogs, #18 Underground Trains!
    this.clearGroup(this.fxDynamicGroup);
    if (world.tornado && world.tornado.active) {
      const tor = world.tornado;
      const tGrp = new THREE.Group();
      tGrp.position.set(tor.x, 0, tor.y);
      const funnelMat = new THREE.MeshStandardMaterial({ color: '#64748b', transparent: true, opacity: 0.72, roughness: 0.9 });
      for (let r = 0; r < 7; r++) {
        const rad = 6 + r * 7.5;
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.15, rad * 0.85, 16, 12), funnelMat);
        ring.position.set(
          Math.sin(world.elapsedRealSeconds * 6 + r * 0.8) * (r * 1.8),
          8 + r * 15,
          Math.cos(world.elapsedRealSeconds * 6 + r * 0.8) * (r * 1.8)
        );
        tGrp.add(ring);
      }
      this.fxDynamicGroup.add(tGrp);
    }

    // #19 3D Rotating Tower Cranes on buildings currently under construction!
    for (const b of world.buildings) {
      if (b.constructionProgress >= 1) continue;
      const bx = (b.x + b.w * 0.5) * TILE_SIZE;
      const bz = (b.y + b.h * 0.5) * TILE_SIZE;
      const bh = Math.max(18, b.height * 16);
      const craneMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.45, metalness: 0.4 });
      const mast = new THREE.Mesh(new THREE.BoxGeometry(3, bh + 28, 3), craneMat);
      mast.position.set(bx, (bh + 28) * 0.5, bz);
      const jib = new THREE.Mesh(new THREE.BoxGeometry(36, 2.2, 2.2), craneMat);
      jib.position.set(bx, bh + 27, bz);
      jib.rotation.y = world.elapsedRealSeconds * 0.55 + b.x;
      this.fxDynamicGroup.add(mast, jib);
    }

    // #11 3D Pet Dogs walking alongside their owners!
    let dogsDrawn = 0;
    for (let i = 0; i < outdoorCitizens.length && dogsDrawn < 45; i++) {
      const c = outdoorCitizens[i];
      if (!c.hasDog) continue;
      const dog = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 2.0, 1.8),
        new THREE.MeshStandardMaterial({ color: c.dogColor ?? '#a16207', roughness: 0.85 })
      );
      dog.position.set(c.x + 5, 1.1, c.y + 4);
      this.fxDynamicGroup.add(dog);
      dogsDrawn++;
    }

    // #18 Animated 3D Underground U-Bahn Trains in X-Ray mode!
    if (xRayOn) {
      for (const line of world.subwayLines) {
        if (line.stationTiles.length < 2) continue;
        const segCount = line.stationTiles.length - 1;
        const posF = line.trainProgress * segCount;
        const seg = Math.min(segCount - 1, Math.floor(posF));
        const frac = posF - seg;
        const a = line.stationTiles[seg];
        const b = line.stationTiles[seg + 1];
        const tx = ((a.x + (b.x - a.x) * frac) + 0.5) * TILE_SIZE;
        const tz = ((a.y + (b.y - a.y) * frac) + 0.5) * TILE_SIZE;
        const train = new THREE.Mesh(
          new THREE.BoxGeometry(18, 6, 7),
          new THREE.MeshBasicMaterial({ color: '#facc15' })
        );
        train.position.set(tx, -16, tz);
        train.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
        this.fxDynamicGroup.add(train);
      }
    }

    // 9. Particles
    const pCount = Math.min(world.particles.length, 250);
    this.fireInstanced.count = pCount;
    for (let i = 0; i < pCount; i++) {
      const p = world.particles[i];
      const s = Math.max(0.4, p.size * 0.25);
      this.dummy.position.set(p.x, 6 + (1 - p.life / Math.max(0.01, p.maxLife)) * 28, p.y);
      this.dummy.scale.set(s, s, s);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.fireInstanced.setMatrixAt(i, this.dummy.matrix);
      this.tmpColor.set(p.color);
      this.fireInstanced.setColorAt(i, this.tmpColor);
    }
    this.fireInstanced.instanceMatrix.needsUpdate = true;
    if (this.fireInstanced.instanceColor) this.fireInstanced.instanceColor.needsUpdate = true;

    // 10. Gently animate river water shimmer + render Active 3D Camera (or #15 POV Ride-Along Camera!)
    this.waterRippleTex.offset.x = (world.elapsedRealSeconds * 0.04) % 1;
    this.waterRippleTex.offset.y = (world.elapsedRealSeconds * 0.025) % 1;
    let usedPov = false;
    if (opts.povTarget && projection === 'perspective') {
      if (opts.povTarget.kind === 'vehicle') {
        const pv = world.vehicles.find((v) => v.id === opts.povTarget?.id);
        if (pv) {
          const eyeH = pv.kind === 'bus' || pv.kind === 'truck' ? 11.5 : 7.5;
          const fx = Math.cos(pv.angle);
          const fz = Math.sin(pv.angle);
          this.perspCamera.position.set(pv.x + fx * 3, eyeH, pv.y + fz * 3);
          this.perspCamera.lookAt(pv.x + fx * 140, eyeH - 2, pv.y + fz * 140);
          this.perspCamera.updateMatrixWorld();
          usedPov = true;
        }
      } else if (opts.povTarget.kind === 'citizen') {
        const pc = world.citizens.find((c) => c.id === opts.povTarget?.id);
        if (pc) {
          const ang = Math.atan2(pc.vy || 0.01, pc.vx || 1);
          this.perspCamera.position.set(pc.x, 9.5, pc.y);
          this.perspCamera.lookAt(pc.x + Math.cos(ang) * 110, 8, pc.y + Math.sin(ang) * 110);
          this.perspCamera.updateMatrixWorld();
          usedPov = true;
        }
      }
    }
    if (!usedPov) {
      this.syncCamera(cam, projection);
    }
    this.renderer.render(this.scene, this.getActiveCamera());

    // 11. Crisp 2D HUD overlay labels
    if (hudCtx) {
      hudCtx.clearRect(0, 0, viewportW, viewportH);

      if (cam.zoom < 1.35) {
        hudCtx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        hudCtx.textAlign = 'center';
        for (const d of world.districts) {
          const p = this.projectToScreen((d.x + 0.5) * TILE_SIZE, 24, (d.y + 0.5) * TILE_SIZE, viewportW, viewportH);
          if (!p.visible || p.sx < -40 || p.sx > viewportW + 40 || p.sy < 30 || p.sy > viewportH - 30) continue;
          const tw = hudCtx.measureText(d.name).width + 12;
          hudCtx.fillStyle = 'rgba(12, 16, 24, 0.74)';
          hudCtx.beginPath();
          hudCtx.roundRect(p.sx - tw * 0.5, p.sy - 9, tw, 18, 6);
          hudCtx.fill();
          hudCtx.fillStyle = '#f1f5f9';
          hudCtx.fillText(d.name, p.sx, p.sy + 4);
        }
      }

      if (selectedBuilding && interiorOccupants.length > 0) {
        const b = selectedBuilding;
        const bw = b.w * TILE_SIZE - 6;
        const bd = b.h * TILE_SIZE - 6;
        const bx = (b.x + b.w * 0.5) * TILE_SIZE;
        const bz = (b.y + b.h * 0.5) * TILE_SIZE;
        const cols = Math.max(1, Math.ceil(Math.sqrt(interiorOccupants.length)));
        const rows = Math.max(1, Math.ceil(interiorOccupants.length / cols));
        hudCtx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        hudCtx.textAlign = 'center';
        for (let i = 0; i < Math.min(interiorOccupants.length, 14); i++) {
          const oc = interiorOccupants[i];
          const col = i % cols;
          const row = Math.floor(i / cols);
          const ox = bx - bw * 0.34 + ((col + 0.5) / cols) * bw * 0.68;
          const oz = bz - bd * 0.34 + ((row + 0.5) / rows) * bd * 0.68;
          const p = this.projectToScreen(ox, 16, oz, viewportW, viewportH);
          if (!p.visible) continue;
          const label = `${oc.name.split(' ')[0]} · ${oc.shortActivity}`;
          const tw = hudCtx.measureText(label).width + 10;
          hudCtx.fillStyle = 'rgba(15, 23, 42, 0.9)';
          hudCtx.strokeStyle = 'rgba(245, 158, 11, 0.8)';
          hudCtx.lineWidth = 1;
          hudCtx.beginPath();
          hudCtx.roundRect(p.sx - tw * 0.5, p.sy - 16, tw, 18, 5);
          hudCtx.fill();
          hudCtx.stroke();
          hudCtx.fillStyle = '#fef3c7';
          hudCtx.fillText(label, p.sx, p.sy - 3);
        }
      } else if (selectedBuilding && interiorOccupants.length === 0) {
        const p = this.projectToScreen(
          (selectedBuilding.x + selectedBuilding.w * 0.5) * TILE_SIZE,
          16,
          (selectedBuilding.y + selectedBuilding.h * 0.5) * TILE_SIZE,
          viewportW,
          viewportH
        );
        if (p.visible) {
          hudCtx.font = '500 11px "Plus Jakarta Sans", sans-serif';
          hudCtx.textAlign = 'center';
          const label = 'Innenraum leer (derzeit niemand im Gebäude)';
          const tw = hudCtx.measureText(label).width + 12;
          hudCtx.fillStyle = 'rgba(15, 23, 42, 0.84)';
          hudCtx.beginPath();
          hudCtx.roundRect(p.sx - tw * 0.5, p.sy - 10, tw, 18, 5);
          hudCtx.fill();
          hudCtx.fillStyle = '#cbd5e1';
          hudCtx.fillText(label, p.sx, p.sy + 3);
        }
      }

      if (cam.zoom >= ACTIVITY_ZOOM_THRESHOLD) {
        hudCtx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        hudCtx.textAlign = 'center';
        let drawn = 0;
        for (let i = 0; i < outdoorCitizens.length && drawn < 36; i++) {
          const c = outdoorCitizens[i];
          const p = this.projectToScreen(c.x, 12, c.y, viewportW, viewportH);
          if (!p.visible || p.sx < 20 || p.sx > viewportW - 20 || p.sy < 40 || p.sy > viewportH - 40) continue;
          const label = `${c.name.split(' ')[0]} · ${c.shortActivity}`;
          const tw = hudCtx.measureText(label).width + 10;
          hudCtx.fillStyle = 'rgba(12, 16, 24, 0.86)';
          hudCtx.beginPath();
          hudCtx.roundRect(p.sx - tw * 0.5, p.sy - 18, tw, 17, 5);
          hudCtx.fill();
          hudCtx.fillStyle = '#f8fafc';
          hudCtx.fillText(label, p.sx, p.sy - 6);
          drawn++;
        }
      }

      if (selection?.kind === 'citizen') {
        const sc = world.citizens.find((c) => c.id === selection.id);
        if (sc) {
          const p = this.projectToScreen(sc.x, 8, sc.y, viewportW, viewportH);
          if (p.visible) {
            hudCtx.strokeStyle = '#e0a230';
            hudCtx.lineWidth = 2.2;
            hudCtx.beginPath();
            hudCtx.arc(p.sx, p.sy, 14, 0, Math.PI * 2);
            hudCtx.stroke();
          }
        }
      } else if (selection?.kind === 'vehicle') {
        const sv = world.vehicles.find((v) => v.id === selection.id);
        if (sv) {
          const p = this.projectToScreen(sv.x, 6, sv.y, viewportW, viewportH);
          if (p.visible) {
            hudCtx.strokeStyle = '#e0a230';
            hudCtx.lineWidth = 2.2;
            hudCtx.beginPath();
            hudCtx.arc(p.sx, p.sy, 16, 0, Math.PI * 2);
            hudCtx.stroke();
          }
        }
      }

      if (opts.activeTool !== 'inspect' && opts.hoverWorldPos) {
        const tx = Math.floor(opts.hoverWorldPos.x / TILE_SIZE);
        const ty = Math.floor(opts.hoverWorldPos.y / TILE_SIZE);
        if (tx >= 0 && tx < GRID_W && ty >= 0 && ty < GRID_H) {
          const p = this.projectToScreen((tx + 0.5) * TILE_SIZE, 2, (ty + 0.5) * TILE_SIZE, viewportW, viewportH);
          if (p.visible) {
            hudCtx.strokeStyle = '#e0a230';
            hudCtx.lineWidth = 2;
            hudCtx.strokeRect(p.sx - 12, p.sy - 12, 24, 24);
          }
        }
      }

      if (overlay === 'rumors') {
        for (const c of outdoorCitizens) {
          if (!c.rumor) continue;
          const p = this.projectToScreen(c.x, 10, c.y, viewportW, viewportH);
          if (!p.visible) continue;
          hudCtx.fillStyle = RUMOR_CATALOG[c.rumor].color;
          hudCtx.globalAlpha = 0.6;
          hudCtx.beginPath();
          hudCtx.arc(p.sx, p.sy, 8, 0, Math.PI * 2);
          hudCtx.fill();
        }
        hudCtx.globalAlpha = 1;
      }
    }
  }

  public dispose(): void {
    this.clearGroup(this.riverWaterGroup);
    this.clearGroup(this.buildingsGroup);
    this.clearGroup(this.treesGroup);
    this.clearGroup(this.lampsGroup);
    this.clearGroup(this.powerOverheadGroup);
    this.clearGroup(this.overlayGroup);
    this.clearGroup(this.busLineGroup);
    this.clearGroup(this.undergroundGroup);
    this.clearGroup(this.fxDynamicGroup);
    this.clearGroup(this.interiorGroup);
    this.clearGroup(this.heliGroup);
    this.envMap.dispose();
    this.waterRippleTex.dispose();
    this.terrainTexture.dispose();
    this.dayFacadeTex.dispose();
    this.eveningFacadeTex.dispose();
    this.lateNightFacadeTex.dispose();
    this.lampBulbMat.dispose();
    this.vehicleChassisInstanced.geometry.dispose();
    (this.vehicleChassisInstanced.material as THREE.Material).dispose();
    this.vehicleCabinInstanced.geometry.dispose();
    (this.vehicleCabinInstanced.material as THREE.Material).dispose();
    this.citizenLegsInstanced.geometry.dispose();
    (this.citizenLegsInstanced.material as THREE.Material).dispose();
    this.citizenBodyInstanced.geometry.dispose();
    (this.citizenBodyInstanced.material as THREE.Material).dispose();
    this.citizenHeadInstanced.geometry.dispose();
    (this.citizenHeadInstanced.material as THREE.Material).dispose();
    this.fireInstanced.geometry.dispose();
    (this.fireInstanced.material as THREE.Material).dispose();
    this.renderer.dispose();
  }
}
