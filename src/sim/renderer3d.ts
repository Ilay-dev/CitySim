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

function createEnvironmentMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const skyGeo = new THREE.SphereGeometry(50, 12, 8);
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

/** Creates a warm golden-hour clouded sky dome texture matching the reference aesthetic */
function createSkyDomeTexture(mode: 'day' | 'golden' | 'night'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  if (mode === 'night') {
    grad.addColorStop(0.0, '#050a18');
    grad.addColorStop(0.5, '#0c1a36');
    grad.addColorStop(0.72, '#182b4d');
    grad.addColorStop(1.0, '#0d1526');
  } else if (mode === 'golden') {
    grad.addColorStop(0.0, '#6b94c4');
    grad.addColorStop(0.32, '#a9b8cf');
    grad.addColorStop(0.52, '#f2cfa8');
    grad.addColorStop(0.66, '#f9d9ad');
    grad.addColorStop(1.0, '#e5c49b');
  } else {
    // Warm sunlit European afternoon sky (exact mood of the reference image!)
    grad.addColorStop(0.0, '#5f9ad6');
    grad.addColorStop(0.35, '#9ec4e6');
    grad.addColorStop(0.56, '#f5d9b5');
    grad.addColorStop(0.68, '#fae3c0');
    grad.addColorStop(1.0, '#e8cfa9');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  if (mode !== 'night') {
    // Soft backlit painted clouds near the horizon
    for (let i = 0; i < 28; i++) {
      const cx = ((i * 73 + 29) % 512);
      const cy = 78 + ((i * 37) % 68);
      const rx = 28 + ((i * 19) % 44);
      const ry = 8 + ((i * 11) % 14);
      const cg = ctx.createRadialGradient(cx, cy - 2, 2, cx, cy, rx);
      cg.addColorStop(0, 'rgba(255, 248, 232, 0.72)');
      cg.addColorStop(0.55, 'rgba(235, 206, 174, 0.38)');
      cg.addColorStop(1, 'rgba(235, 206, 174, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 120; i++) {
      ctx.fillRect((i * 97) % 512, (i * 53) % 120, 1.5, 1.5);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFacadeTexture(mode: 'day' | 'evening' | 'late_night'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  // Warm cream sandstone plaster base (like the reference image!)
  ctx.fillStyle = '#f5ecd9';
  ctx.fillRect(0, 0, 256, 256);

  // Crisp architectural top eave / cornice trim directly under roofline
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(0, 0, 256, 9);
  ctx.fillStyle = 'rgba(40, 32, 24, 0.22)';
  ctx.fillRect(0, 9, 256, 4);

  // Subtle floor ledge bands
  for (let y = 64; y < 256; y += 64) {
    ctx.fillStyle = 'rgba(45, 36, 28, 0.1)';
    ctx.fillRect(0, y, 256, 4);
  }

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = 16 + col * 60;
      const wy = 18 + row * 62;
      const hash = (row * 11 + col * 17 + 3) % 10;
      const isLit = mode === 'evening' ? hash < 7 : mode === 'late_night' ? hash < 2 : false;
      if (isLit) {
        ctx.fillStyle = '#fde047';
      } else if (mode === 'day') {
        // Deep crisp architectural dark-slate windows like the reference!
        ctx.fillStyle = '#1e2733';
      } else {
        ctx.fillStyle = '#141c28';
      }
      ctx.fillRect(wx, wy, 32, 36);
      // Subtle recessed top shadow & crisp sill
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(wx, wy, 32, 5);
      ctx.fillStyle = '#e2d8c5';
      ctx.fillRect(wx - 2, wy + 36, 36, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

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

/** Draws crisp 1:1 neighbor-aware seamless roads, natural grass, cobblestones & riverbanks */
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
          ? '#75ad5e'
          : '#639b4f';
  const grassLight =
    world.season === 'winter'
      ? '#e4edf4'
      : world.season === 'autumn'
        ? '#929958'
        : world.season === 'spring'
          ? '#85bd68'
          : '#74ad5c';
  const grassDark =
    world.season === 'winter'
      ? '#c6d4e0'
      : world.season === 'autumn'
        ? '#6b7540'
        : world.season === 'spring'
          ? '#62984d'
          : '#538842';
  const parkBase =
    world.season === 'winter'
      ? '#cedbe6'
      : world.season === 'autumn'
        ? '#8c9952'
        : '#74bd60';
  const ruralGrass =
    world.season === 'winter'
      ? '#dde7ef'
      : world.season === 'autumn'
        ? '#949152'
        : '#7db05c';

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
        ctx.fillStyle = isRural ? (h % 3 === 0 ? '#8eb05e' : ruralGrass) : h % 3 === 0 ? grassLight : h % 5 === 0 ? grassDark : grassBase;
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(px + (h % 22), py + ((h * 3) % 24), 7, 5);
      } else if (t.type === 'crop_field') {
        const isWheat = (x + y) % 3 !== 0;
        ctx.fillStyle = world.season === 'winter' ? '#d1dce6' : isWheat ? '#dfb958' : '#77a844';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.fillStyle = isWheat ? 'rgba(154, 112, 26, 0.3)' : 'rgba(46, 78, 18, 0.25)';
        for (let f = 2; f < TILE_SIZE; f += 5) ctx.fillRect(px, py + f, TILE_SIZE, 2);
      } else if (t.type === 'park' || t.type === 'forest') {
        ctx.fillStyle = t.type === 'park' ? parkBase : '#46743f';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        if (t.type === 'park') {
          ctx.fillStyle = 'rgba(232, 222, 200, 0.52)';
          ctx.fillRect(px + 13, py, 6, TILE_SIZE);
        }
      } else if (t.type === 'river') {
        const edgeN = !isRiverAt(x, y - 1);
        const edgeS = !isRiverAt(x, y + 1);
        const edgeW = !isRiverAt(x - 1, y);
        const edgeE = !isRiverAt(x + 1, y);
        ctx.fillStyle = world.season === 'winter' ? '#3a6a8a' : '#1b76a8';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.fillStyle = '#b8a98a';
        if (edgeN) ctx.fillRect(px, py, TILE_SIZE, 2.5);
        if (edgeS) ctx.fillRect(px, py + TILE_SIZE - 2.5, TILE_SIZE, 2.5);
        if (edgeW) ctx.fillRect(px, py, 2.5, TILE_SIZE);
        if (edgeE) ctx.fillRect(px + TILE_SIZE - 2.5, py, 2.5, TILE_SIZE);
      } else if (t.type === 'plaza') {
        const isRunway = t.name === 'Start- & Landebahn';
        ctx.fillStyle = isRunway ? '#353c47' : '#d6cfc2';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        if (isRunway) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(px + 5, py + TILE_SIZE * 0.5 - 1.5, 22, 3);
        } else {
          ctx.strokeStyle = 'rgba(110, 100, 86, 0.2)';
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
        const curb = 4;

        ctx.fillStyle = t.type === 'bridge' ? '#8c949e' : '#ccc8bf';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

        ctx.fillStyle = t.type === 'bridge' ? '#49515c' : '#353c47';
        ctx.fillRect(px + curb, py + curb, TILE_SIZE - curb * 2, TILE_SIZE - curb * 2);
        if (hasW) ctx.fillRect(px, py + curb, curb + 1, TILE_SIZE - curb * 2);
        if (hasE) ctx.fillRect(px + TILE_SIZE - curb - 1, py + curb, curb + 1, TILE_SIZE - curb * 2);
        if (hasN) ctx.fillRect(px + curb, py, TILE_SIZE - curb * 2, curb + 1);
        if (hasS) ctx.fillRect(px + curb, py + TILE_SIZE - curb - 1, TILE_SIZE - curb * 2, curb + 1);

        if (t.hasBikeLane) {
          ctx.fillStyle = '#1d8a7a';
          if (hasW || hasE) ctx.fillRect(px, py + curb, TILE_SIZE, 2.5);
          else ctx.fillRect(px + curb, py, 2.5, TILE_SIZE);
        }
        if (t.hasBusStop) {
          ctx.fillStyle = '#facc15';
          ctx.fillRect(px + 6, py + TILE_SIZE - curb - 2, TILE_SIZE - 12, 2);
        }
        if (t.isRoundabout) {
          ctx.fillStyle = '#6ba656';
          ctx.beginPath();
          ctx.arc(px + TILE_SIZE * 0.5, py + TILE_SIZE * 0.5, 6.5, 0, Math.PI * 2);
          ctx.fill();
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
  private skyDomeMesh: THREE.Mesh;
  private skyDayTex: THREE.CanvasTexture;
  private skyGoldenTex: THREE.CanvasTexture;
  private skyNightTex: THREE.CanvasTexture;
  private streetPointLights: THREE.PointLight[] = [];

  private terrainCanvas: HTMLCanvasElement;
  private terrainTexture: THREE.CanvasTexture;
  private terrainMesh: THREE.Mesh;
  private skirtMesh: THREE.Mesh;
  private riverWaterGroup = new THREE.Group();
  private waterRippleTex: THREE.CanvasTexture;

  private dayFacadeTex: THREE.CanvasTexture;
  private eveningFacadeTex: THREE.CanvasTexture;
  private lateNightFacadeTex: THREE.CanvasTexture;

  // Batched high-FPS InstancedMesh buildings (reduces ~1,800 draw calls to ~20 draw calls!)
  private buildingsGroup = new THREE.Group();
  private specialBuildingsGroup = new THREE.Group();
  private treesGroup = new THREE.Group();
  private lampsGroup = new THREE.Group();
  private lampBulbMat: THREE.MeshBasicMaterial;
  private powerOverheadGroup = new THREE.Group();
  private overlayGroup = new THREE.Group();
  private busLineGroup = new THREE.Group();
  private undergroundGroup = new THREE.Group();
  private interiorGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();

  // Persistent Zero-GC Pooled InstancedMeshes (updated in-place every frame, NEVER reallocated!)
  private vehicleChassisInstanced: THREE.InstancedMesh;
  private vehicleCabinInstanced: THREE.InstancedMesh;
  private citizenLegsInstanced: THREE.InstancedMesh;
  private citizenBodyInstanced: THREE.InstancedMesh;
  private citizenHeadInstanced: THREE.InstancedMesh;
  private dogInstanced: THREE.InstancedMesh;
  private craneMastInstanced: THREE.InstancedMesh;
  private craneJibInstanced: THREE.InstancedMesh;
  private subwayTrainInstanced: THREE.InstancedMesh;
  private fireInstanced: THREE.InstancedMesh;

  // Persistent Reusable Helicopter & Tornado Meshes (Zero-GC!)
  private heliMeshes: { group: THREE.Group; body: THREE.Mesh; rotor: THREE.Mesh }[] = [];
  private tornadoGroup: THREE.Group;
  private tornadoRings: THREE.Mesh[] = [];

  private lastSeed = -1;
  private lastSeason: SeasonType | null = null;
  private lastBuildingSig = '';
  private lastPowerSig = '';
  private lastOverlayMode: OverlayMode = 'normal';
  private lastSelectedBuildingKey = '';
  private lastSelectedBusLineId: string | null = null;
  private lastUndergroundActive = false;
  private lastShadowCamX = -99999;
  private lastShadowCamY = -99999;
  private lastShadowZoom = -1;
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;

    this.scene = new THREE.Scene();
    this.envMap = createEnvironmentMap(this.renderer);
    this.scene.environment = this.envMap;
    this.scene.background = new THREE.Color('#f0d4b0');
    this.fog = new THREE.Fog('#f2d6b3', 1900, 6800);
    this.scene.fog = this.fog;

    // Warm Golden-Hour Clouded 3D Sky Dome (matches reference image!)
    this.skyDayTex = createSkyDomeTexture('day');
    this.skyGoldenTex = createSkyDomeTexture('golden');
    this.skyNightTex = createSkyDomeTexture('night');
    this.skyDomeMesh = new THREE.Mesh(
      new THREE.SphereGeometry(7200, 24, 14),
      new THREE.MeshBasicMaterial({ map: this.skyDayTex, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    this.skyDomeMesh.position.set(WORLD_W * 0.5, 0, WORLD_H * 0.5);
    this.scene.add(this.skyDomeMesh);

    this.perspCamera = new THREE.PerspectiveCamera(44, 16 / 9, 4, 12000);
    this.orthoCamera = new THREE.OrthographicCamera(-600, 600, 340, -340, -2500, 12000);

    this.hemiLight = new THREE.HemisphereLight('#fff2db', '#6c7a52', 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#ffeed4', 2.8);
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

    for (let i = 0; i < 6; i++) {
      const pl = new THREE.PointLight('#ffbe5c', 0, 140, 1.6);
      pl.position.set(0, 22, 0);
      this.scene.add(pl);
      this.streetPointLights.push(pl);
    }

    const skirtGeo = new THREE.PlaneGeometry(WORLD_W * 6, WORLD_H * 6);
    skirtGeo.rotateX(-Math.PI / 2);
    this.skirtMesh = new THREE.Mesh(
      skirtGeo,
      new THREE.MeshStandardMaterial({ color: '#6f9d57', roughness: 0.92 })
    );
    this.skirtMesh.position.set(WORLD_W * 0.5, -0.7, WORLD_H * 0.5);
    this.scene.add(this.skirtMesh);

    this.terrainCanvas = document.createElement('canvas');
    this.terrainTexture = new THREE.CanvasTexture(this.terrainCanvas);
    this.terrainTexture.colorSpace = THREE.SRGBColorSpace;
    this.terrainTexture.anisotropy = 4;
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
    this.scene.add(this.specialBuildingsGroup);
    this.scene.add(this.treesGroup);
    this.scene.add(this.lampsGroup);
    this.scene.add(this.powerOverheadGroup);
    this.scene.add(this.overlayGroup);
    this.scene.add(this.busLineGroup);
    this.scene.add(this.undergroundGroup);
    this.scene.add(this.interiorGroup);
    this.scene.add(this.dynamicGroup);

    // Persistent InstancedMeshes (ZERO per-frame geometry/material creation!)
    this.vehicleChassisInstanced = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.55, 1),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.28, metalness: 0.45 }),
      600
    );
    this.vehicleChassisInstanced.castShadow = true;
    this.vehicleChassisInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.vehicleChassisInstanced);

    this.vehicleCabinInstanced = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.62, 0.46, 0.86),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.12, metalness: 0.65 }),
      600
    );
    this.vehicleCabinInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.vehicleCabinInstanced);

    this.citizenLegsInstanced = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(1.1, 1.3, 3.2, 6),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 }),
      800
    );
    this.citizenLegsInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.citizenLegsInstanced);

    this.citizenBodyInstanced = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(1.55, 1.35, 3.8, 6),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.78 }),
      800
    );
    this.citizenBodyInstanced.castShadow = true;
    this.citizenBodyInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.citizenBodyInstanced);

    this.citizenHeadInstanced = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1.5, 6, 6),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72 }),
      800
    );
    this.citizenHeadInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.citizenHeadInstanced);

    this.dogInstanced = new THREE.InstancedMesh(
      new THREE.BoxGeometry(3.2, 2.0, 1.8),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 }),
      100
    );
    this.dogInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.dogInstanced);

    const craneMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.45, metalness: 0.4 });
    this.craneMastInstanced = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 1, 3), craneMat, 64);
    this.craneJibInstanced = new THREE.InstancedMesh(new THREE.BoxGeometry(36, 2.2, 2.2), craneMat, 64);
    this.craneMastInstanced.frustumCulled = false;
    this.craneJibInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.craneMastInstanced, this.craneJibInstanced);

    this.subwayTrainInstanced = new THREE.InstancedMesh(
      new THREE.BoxGeometry(18, 6, 7),
      new THREE.MeshBasicMaterial({ color: '#facc15' }),
      16
    );
    this.subwayTrainInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.subwayTrainInstanced);

    this.fireInstanced = new THREE.InstancedMesh(
      new THREE.SphereGeometry(4.5, 5, 5),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }),
      250
    );
    this.fireInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.fireInstanced);

    // Pre-allocate 4 reusable Helicopter meshes (Zero-GC!)
    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(16, 6, 7),
        new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.25, metalness: 0.35 })
      );
      body.castShadow = true;
      const tail = new THREE.Mesh(
        new THREE.BoxGeometry(14, 2.5, 2.2),
        new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35 })
      );
      tail.position.set(-13, 1, 0);
      const rotor = new THREE.Mesh(
        new THREE.BoxGeometry(26, 0.6, 1.8),
        new THREE.MeshBasicMaterial({ color: '#1e293b' })
      );
      rotor.position.set(0, 4.5, 0);
      group.add(body, tail, rotor);
      group.visible = false;
      this.dynamicGroup.add(group);
      this.heliMeshes.push({ group, body, rotor });
    }

    // Pre-allocate reusable Tornado Funnel (Zero-GC!)
    this.tornadoGroup = new THREE.Group();
    const funnelMat = new THREE.MeshStandardMaterial({ color: '#64748b', transparent: true, opacity: 0.72, roughness: 0.9 });
    for (let r = 0; r < 7; r++) {
      const rad = 6 + r * 7.5;
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.15, rad * 0.85, 16, 10), funnelMat);
      ring.position.y = 8 + r * 15;
      this.tornadoGroup.add(ring);
      this.tornadoRings.push(ring);
    }
    this.tornadoGroup.visible = false;
    this.dynamicGroup.add(this.tornadoGroup);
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
    // Inverted 3D camera yaw/orbit orientation
    const yaw = -cam.rotation;
    const camX = cam.x - Math.sin(yaw) * horizDist;
    const camZ = cam.y - Math.cos(yaw) * horizDist;
    const lookY = projection === 'perspective' && effTilt > 0.55 ? (effTilt - 0.55) * 18 : 0;

    if (projection === 'orthographic') {
      const halfH = 680 / zoomClamped;
      const halfW = halfH * this.viewportAspect;
      this.orthoCamera.left = -halfW;
      this.orthoCamera.right = halfW;
      this.orthoCamera.top = halfH;
      this.orthoCamera.bottom = -halfH;
      this.orthoCamera.position.set(
        cam.x - Math.sin(yaw) * Math.cos(elevRad) * 1400,
        Math.max(120, Math.sin(elevRad) * 1400),
        cam.y - Math.cos(yaw) * Math.cos(elevRad) * 1400
      );
      this.orthoCamera.lookAt(cam.x, 0, cam.y);
      this.orthoCamera.updateProjectionMatrix();
      this.orthoCamera.updateMatrixWorld();
    } else {
      this.perspCamera.position.set(camX, Math.max(10, heightY), camZ);
      this.perspCamera.lookAt(cam.x, lookY, cam.y);
      this.perspCamera.updateMatrixWorld();
    }

    // Only update shadow frustum when camera moves meaningfully (saves CPU/GPU!)
    if (
      Math.hypot(cam.x - this.lastShadowCamX, cam.y - this.lastShadowCamY) > 45 ||
      Math.abs(zoomClamped - this.lastShadowZoom) > 0.25
    ) {
      this.lastShadowCamX = cam.x;
      this.lastShadowCamY = cam.y;
      this.lastShadowZoom = zoomClamped;
      const shadowSpan = Math.max(240, Math.min(1700, 950 / Math.sqrt(zoomClamped)));
      this.sunLight.shadow.camera.left = -shadowSpan;
      this.sunLight.shadow.camera.right = shadowSpan;
      this.sunLight.shadow.camera.top = shadowSpan;
      this.sunLight.shadow.camera.bottom = -shadowSpan;
      this.sunLight.shadow.camera.updateProjectionMatrix();
      this.sunLight.target.position.set(cam.x, 0, cam.y);
      this.sunLight.position.set(cam.x + 750, 1250, cam.y - 620);
    }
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

  /** Batched InstancedMesh Building Builder — supports heatmap coloring for Mieten/Medizin/Polizei & ghost translucency for ÖPNV/Strom! */
  private rebuildBuildings(
    world: WorldState,
    facadeMode: 'day' | 'evening' | 'late_night',
    selectedBuildingId: string | null,
    overlay: OverlayMode
  ): void {
    this.clearGroup(this.buildingsGroup);
    this.clearGroup(this.specialBuildingsGroup);
    const facadeTex =
      facadeMode === 'day'
        ? this.dayFacadeTex
        : facadeMode === 'evening'
          ? this.eveningFacadeTex
          : this.lateNightFacadeTex;

    const isNetworkGhost = overlay === 'transit' || overlay === 'power';
    const buildingColorForOverlay = (b: Building, fallback: string): string => {
      if (overlay === 'land_value') {
        if (b.tier === 'luxus' || b.landValue >= 72) return '#22c55e';
        if (b.landValue >= 52) return '#eab308';
        return '#8b5cf6';
      }
      if (overlay === 'health') {
        if (b.type === 'hospital' || b.type === 'doctor' || b.type === 'pharmacy' || b.type === 'rehab') return '#10b981';
        return '#64748b';
      }
      if (overlay === 'crime') {
        if (b.type === 'police_station' || b.type === 'courthouse') return '#3b82f6';
        if (b.type === 'prison') return '#ef4444';
        return '#64748b';
      }
      return fallback;
    };

    const standardBuildings: Building[] = [];
    const specialBuildings: Building[] = [];
    const specialTypes = new Set([
      'nuclear_plant',
      'stadium',
      'outdoor_pool',
      'university',
      'cemetery',
      'animal_farm',
      'sewage_plant',
      'pump_station',
      'substation',
      'car_dealership',
    ]);

    for (const b of world.buildings) {
      if (b.id === selectedBuildingId) continue;
      if (specialTypes.has(b.type)) specialBuildings.push(b);
      else standardBuildings.push(b);
    }

    const pitchedList: Building[] = [];
    const flatList: Building[] = [];
    for (const b of standardBuildings) {
      if (b.roofStyle === 'gable_terracotta' || b.roofStyle === 'hip_terracotta' || b.roofStyle === 'farm_barn') {
        pitchedList.push(b);
      } else {
        flatList.push(b);
      }
    }

    if (standardBuildings.length > 0) {
      const wallInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          map: overlay === 'normal' || isNetworkGhost ? facadeTex : null,
          roughness: 0.72,
          metalness: 0.05,
          transparent: isNetworkGhost,
          opacity: isNetworkGhost ? 0.52 : 1.0,
        }),
        standardBuildings.length
      );
      wallInst.castShadow = !isNetworkGhost;
      wallInst.receiveShadow = true;
      for (let i = 0; i < standardBuildings.length; i++) {
        const b = standardBuildings[i];
        const bw = b.w * TILE_SIZE - 4;
        const bd = b.h * TILE_SIZE - 4;
        const bh = Math.max(10, b.height * 16);
        this.dummy.position.set((b.x + b.w * 0.5) * TILE_SIZE, bh * 0.5, (b.y + b.h * 0.5) * TILE_SIZE);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(bw, bh, bd);
        this.dummy.updateMatrix();
        wallInst.setMatrixAt(i, this.dummy.matrix);
        this.tmpColor.set(buildingColorForOverlay(b, '#f7f1e3'));
        wallInst.setColorAt(i, this.tmpColor);
      }
      if (wallInst.instanceColor) wallInst.instanceColor.needsUpdate = true;
      this.buildingsGroup.add(wallInst);
    }

    if (pitchedList.length > 0) {
      const pyrGeo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4);
      pyrGeo.rotateY(Math.PI / 4);
      const roofInst = new THREE.InstancedMesh(
        pyrGeo,
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          roughness: 0.65,
          metalness: 0.04,
          transparent: isNetworkGhost,
          opacity: isNetworkGhost ? 0.48 : 1.0,
        }),
        pitchedList.length
      );
      roofInst.castShadow = !isNetworkGhost;
      roofInst.receiveShadow = true;
      for (let i = 0; i < pitchedList.length; i++) {
        const b = pitchedList[i];
        const bw = b.w * TILE_SIZE - 4;
        const bd = b.h * TILE_SIZE - 4;
        const bh = Math.max(10, b.height * 16);
        const roofH = Math.min(18, Math.min(bw, bd) * 0.38);
        this.dummy.position.set((b.x + b.w * 0.5) * TILE_SIZE, bh + roofH * 0.5, (b.y + b.h * 0.5) * TILE_SIZE);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(bw + 2.8, roofH, bd + 2.8);
        this.dummy.updateMatrix();
        roofInst.setMatrixAt(i, this.dummy.matrix);
        // Vibrant warm terracotta orange like the reference image!
        const warmTerracotta = i % 3 === 0 ? '#e36f3b' : i % 3 === 1 ? '#d96232' : '#eb7c46';
        this.tmpColor.set(buildingColorForOverlay(b, warmTerracotta));
        roofInst.setColorAt(i, this.tmpColor);
      }
      if (roofInst.instanceColor) roofInst.instanceColor.needsUpdate = true;
      this.buildingsGroup.add(roofInst);
    }

    if (flatList.length > 0) {
      const flatInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 3.6, 1),
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          roughness: 0.68,
          metalness: 0.08,
          transparent: isNetworkGhost,
          opacity: isNetworkGhost ? 0.48 : 1.0,
        }),
        flatList.length
      );
      flatInst.castShadow = !isNetworkGhost;
      flatInst.receiveShadow = true;
      for (let i = 0; i < flatList.length; i++) {
        const b = flatList[i];
        const bw = b.w * TILE_SIZE - 4;
        const bd = b.h * TILE_SIZE - 4;
        const bh = Math.max(10, b.height * 16);
        this.dummy.position.set((b.x + b.w * 0.5) * TILE_SIZE, bh + 1.8, (b.y + b.h * 0.5) * TILE_SIZE);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(bw + 2.2, 1, bd + 2.2);
        this.dummy.updateMatrix();
        flatInst.setMatrixAt(i, this.dummy.matrix);
        this.tmpColor.set(buildingColorForOverlay(b, b.roofColor));
        flatInst.setColorAt(i, this.tmpColor);
      }
      if (flatInst.instanceColor) flatInst.instanceColor.needsUpdate = true;
      this.buildingsGroup.add(flatInst);

      // Hospital crosses & Cathedral spires (just a few landmarks!)
      for (const b of flatList) {
        const bx = (b.x + b.w * 0.5) * TILE_SIZE;
        const bz = (b.y + b.h * 0.5) * TILE_SIZE;
        const bh = Math.max(10, b.height * 16);
        if (b.roofStyle === 'hospital_cross') {
          const crossMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
          const c1 = new THREE.Mesh(new THREE.BoxGeometry(14, 1, 4), crossMat);
          const c2 = new THREE.Mesh(new THREE.BoxGeometry(4, 1, 14), crossMat);
          c1.position.set(bx, bh + 3.6, bz);
          c2.position.set(bx, bh + 3.6, bz);
          this.specialBuildingsGroup.add(c1, c2);
        } else if (b.roofStyle === 'cathedral_spires') {
          const spireMat = new THREE.MeshStandardMaterial({ color: '#3b8c78', roughness: 0.35, metalness: 0.4 });
          const bw = b.w * TILE_SIZE - 4;
          for (const ox of [-bw * 0.24, bw * 0.24]) {
            const spire = new THREE.Mesh(new THREE.ConeGeometry(7, 38, 8), spireMat);
            spire.position.set(bx + ox, bh + 21, bz);
            spire.castShadow = true;
            this.specialBuildingsGroup.add(spire);
          }
        }
      }
    }

    // 2. Special Iconic Landmarks (Nuclear Plant, Stadium, University, Cemetery, Pool, Dealership, Sewage, Substation, Animal Farm)
    for (const b of specialBuildings) {
      const grp = new THREE.Group();
      const bw = b.w * TILE_SIZE - 4;
      const bd = b.h * TILE_SIZE - 4;
      const bh = Math.max(10, b.height * 16);
      grp.position.set((b.x + b.w * 0.5) * TILE_SIZE, 0, (b.y + b.h * 0.5) * TILE_SIZE);

      if (b.type === 'nuclear_plant') {
        const pad = new THREE.Mesh(new THREE.BoxGeometry(bw, 3, bd), new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85 }));
        pad.position.y = 1.5;
        grp.add(pad);
        const towerMat = new THREE.MeshStandardMaterial({ color: '#dbe3ec', roughness: 0.72 });
        const towerR = Math.min(bw, bd) * 0.21;
        const towerH = bh * 1.18;
        const towerGeo = new THREE.CylinderGeometry(towerR * 0.68, towerR, towerH, 16);
        for (const ox of [-bw * 0.24, bw * 0.24]) {
          const tower = new THREE.Mesh(towerGeo, towerMat);
          tower.position.set(ox, towerH * 0.5 + 2, -bd * 0.2);
          tower.castShadow = true;
          grp.add(tower);
        }
        const domeR = Math.min(bw, bd) * 0.22;
        const dome = new THREE.Mesh(new THREE.SphereGeometry(domeR, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.45 }));
        dome.position.set(-bw * 0.14, bh * 0.45 + 2, bd * 0.22);
        const domeCyl = new THREE.Mesh(new THREE.CylinderGeometry(domeR, domeR, bh * 0.45, 14), new THREE.MeshStandardMaterial({ color: '#94a3b8' }));
        domeCyl.position.set(-bw * 0.14, bh * 0.225 + 2, bd * 0.22);
        grp.add(domeCyl, dome);
      } else if (b.type === 'stadium') {
        const bowlMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.45 });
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
        const pitch = new THREE.Mesh(new THREE.BoxGeometry(bw - tWall * 2, 1.5, bd - tWall * 2), new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.85 }));
        pitch.position.y = 0.8;
        grp.add(north, south, west, east, pitch);
      } else if (b.type === 'outdoor_pool') {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(bw, 2, bd), new THREE.MeshStandardMaterial({ color: '#e7e5e4' }));
        deck.position.y = 1;
        const pool = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.72, 2.4, bd * 0.62), new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.1, metalness: 0.45 }));
        pool.position.y = 1.1;
        grp.add(deck, pool);
      } else if (b.type === 'university') {
        const main = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), new THREE.MeshStandardMaterial({ color: '#e6dfd1', map: facadeTex }));
        main.position.y = bh * 0.5;
        main.castShadow = true;
        const dome = new THREE.Mesh(new THREE.SphereGeometry(Math.min(bw, bd) * 0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: '#3b8c78', roughness: 0.35, metalness: 0.4 }));
        dome.position.y = bh;
        grp.add(main, dome);
      } else if (b.type === 'cemetery') {
        const lawn = new THREE.Mesh(new THREE.BoxGeometry(bw, 1.4, bd), new THREE.MeshStandardMaterial({ color: '#4d7c49' }));
        lawn.position.y = 0.7;
        const chapel = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.26, 15, bd * 0.34), new THREE.MeshStandardMaterial({ color: '#e7e5e4' }));
        chapel.position.set(-bw * 0.3, 8, -bd * 0.22);
        grp.add(lawn, chapel);
      } else if (b.type === 'animal_farm') {
        const pasture = new THREE.Mesh(new THREE.BoxGeometry(bw, 1.2, bd), new THREE.MeshStandardMaterial({ color: '#6ca34d' }));
        pasture.position.y = 0.6;
        const barn = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.44, 16, bd * 0.45), new THREE.MeshStandardMaterial({ color: '#9a3412' }));
        barn.position.set(-bw * 0.22, 8.5, -bd * 0.2);
        grp.add(pasture, barn);
      } else if (b.type === 'sewage_plant' || b.type === 'pump_station') {
        const base = new THREE.Mesh(new THREE.BoxGeometry(bw, 2.5, bd), new THREE.MeshStandardMaterial({ color: '#64748b' }));
        base.position.y = 1.25;
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(bw, bd) * 0.34, Math.min(bw, bd) * 0.34, 7, 14), new THREE.MeshStandardMaterial({ color: '#0d9488', roughness: 0.15, metalness: 0.35 }));
        tank.position.y = 5;
        grp.add(base, tank);
      } else if (b.type === 'substation') {
        const pad = new THREE.Mesh(new THREE.BoxGeometry(bw, 2, bd), new THREE.MeshStandardMaterial({ color: '#475569' }));
        pad.position.y = 1;
        const tf = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.55, 12, bd * 0.55), new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.45 }));
        tf.position.y = 7;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.84, 1.5, 1.5), new THREE.MeshBasicMaterial({ color: '#facc15' }));
        bar.position.y = 18;
        grp.add(pad, tf, bar);
      } else if (b.type === 'car_dealership') {
        const show = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.62, bh * 0.8, bd * 0.72), new THREE.MeshStandardMaterial({ color: '#bae6fd', roughness: 0.1, metalness: 0.5, transparent: true, opacity: 0.78 }));
        show.position.set(-bw * 0.16, bh * 0.4, -bd * 0.1);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.66, 4, bd * 0.76), new THREE.MeshStandardMaterial({ color: '#1d4ed8' }));
        roof.position.set(-bw * 0.16, bh * 0.8 + 2, -bd * 0.1);
        grp.add(show, roof);
      }
      this.specialBuildingsGroup.add(grp);
    }

    // Reflective Animated River Water (1 single InstancedMesh draw call!)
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

    // Lush Multi-Species 3D Forests & Parks (4 InstancedMesh draw calls total!)
    this.clearGroup(this.treesGroup);
    const forestTiles = world.tiles.filter((t) => t.type === 'forest' || t.type === 'park');
    if (forestTiles.length > 0) {
      const pineList: { x: number; z: number; s: number }[] = [];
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
          if (t.type === 'forest' && hash % 2 === 0) pineList.push({ x: tx, z: tz, s });
          else oakList.push({ x: tx, z: tz, s, col: oakPalette[hash % oakPalette.length] });
        }
      }

      const totalTrees = pineList.length + oakList.length;
      if (totalTrees > 0) {
        const trunks = new THREE.InstancedMesh(
          new THREE.CylinderGeometry(1.1, 1.7, 8, 5),
          new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.92 }),
          totalTrees
        );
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
        const pineMat = new THREE.MeshStandardMaterial({ color: world.season === 'winter' ? '#b8ccd9' : '#255c34', roughness: 0.85 });
        const tier1 = new THREE.InstancedMesh(new THREE.ConeGeometry(7.2, 13, 6), pineMat, pineList.length);
        const tier2 = new THREE.InstancedMesh(new THREE.ConeGeometry(5.2, 11, 6), pineMat, pineList.length);
        tier1.castShadow = true;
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
        const crowns = new THREE.InstancedMesh(
          new THREE.DodecahedronGeometry(7.2, 0),
          new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 }),
          oakList.length
        );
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

    // Wind Turbines (Instanced!)
    const windTiles = world.tiles.filter((t) => t.type === 'wind_turbine');
    if (windTiles.length > 0) {
      const wMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.2 });
      const masts = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.1, 2.2, 44, 6), wMat, windTiles.length);
      const hubs = new THREE.InstancedMesh(new THREE.BoxGeometry(24, 1.5, 1.5), wMat, windTiles.length);
      for (let i = 0; i < windTiles.length; i++) {
        const wt = windTiles[i];
        this.dummy.position.set((wt.x + 0.5) * TILE_SIZE, 22, (wt.y + 0.5) * TILE_SIZE);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        masts.setMatrixAt(i, this.dummy.matrix);
        this.dummy.position.set((wt.x + 0.5) * TILE_SIZE, 44, (wt.y + 0.5) * TILE_SIZE);
        this.dummy.updateMatrix();
        hubs.setMatrixAt(i, this.dummy.matrix);
      }
      this.treesGroup.add(masts, hubs);
    }

    // Urban Streetlamps (Instanced!)
    this.clearGroup(this.lampsGroup);
    const lampTiles = world.tiles.filter((t) => t.type === 'road' && t.hasStreetLamp);
    if (lampTiles.length > 0) {
      const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.65 });
      const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.65, 14, 5), poleMat, lampTiles.length);
      const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(1.3, 5, 5), this.lampBulbMat, lampTiles.length);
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
      if (t.type === 'grass' || t.type === 'forest' || t.type === 'crop_field') {
        return { x: (tx + 0.5) * TILE_SIZE, z: (ty + 0.5) * TILE_SIZE };
      }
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
      linePositions.push(p1.x, h, p1.z, p2.x, h, p2.z);
      const k = `${Math.round(p2.x / TILE_SIZE)},${Math.round(p2.z / TILE_SIZE)}`;
      if (!pylonSet.has(k) && (Math.round(p2.x / TILE_SIZE) + Math.round(p2.z / TILE_SIZE)) % 2 === 0) {
        pylonSet.add(k);
        pylonCoords.push(p2);
      }
    }

    if (linePositions.length > 0) {
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
      this.powerOverheadGroup.add(new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: '#1e293b', transparent: true, opacity: 0.72 })));
    }
    if (pylonCoords.length > 0) {
      const pylonMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.5, metalness: 0.6 });
      const pylons = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.6, 1.8, 24, 4), pylonMat, pylonCoords.length);
      const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(9, 1.0, 1.0), pylonMat, pylonCoords.length);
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

  /** See-Through Overlay Networks (depthTest: false!) so ÖPNV, Strom/Wasser & Verkehr shine right through buildings! */
  private rebuildOverlay(world: WorldState, overlay: OverlayMode): void {
    this.clearGroup(this.overlayGroup);
    if (overlay === 'power') {
      const ugPos: number[] = [];
      const ohPos: number[] = [];
      const deadPos: number[] = [];
      for (const e of world.powerEdges) {
        if (!e.energized) deadPos.push(e.x1, 8, e.y1, e.x2, 8, e.y2);
        else if (e.lineKind === 'overhead') ohPos.push(e.x1, 24, e.y1, e.x2, 24, e.y2);
        else ugPos.push(e.x1, 6, e.y1, e.x2, 6, e.y2);
      }
      const addSegs = (arr: number[], color: string) => {
        if (arr.length === 0) return;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
        const mat = new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.92 });
        const seg = new THREE.LineSegments(g, mat);
        seg.renderOrder = 50;
        this.overlayGroup.add(seg);
      };
      addSegs(ugPos, '#38bdf8');
      addSegs(ohPos, '#facc15');
      addSegs(deadPos, '#ef4444');

      const sewOk: number[] = [];
      const sewHigh: number[] = [];
      for (const s of world.sewageEdges) {
        if (s.load > 1.0 || !s.connected) sewHigh.push(s.x1, 4, s.y1, s.x2, 4, s.y2);
        else sewOk.push(s.x1, 4, s.y1, s.x2, 4, s.y2);
      }
      addSegs(sewOk, '#14b8a6');
      addSegs(sewHigh, '#f97316');
    } else if (overlay === 'transit') {
      // Glowing thick 3D U-Bahn tubes & Bus lines with depthTest: false so they are 100% visible through all houses!
      for (const line of world.subwayLines) {
        if (line.stationTiles.length < 2) continue;
        const pts = line.stationTiles.map((st) => new THREE.Vector3((st.x + 0.5) * TILE_SIZE, 14, (st.y + 0.5) * TILE_SIZE));
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), line.stationTiles.length * 8, 4.5, 8, false),
          new THREE.MeshBasicMaterial({ color: line.color, depthTest: false, transparent: true, opacity: 0.92 })
        );
        tube.renderOrder = 55;
        this.overlayGroup.add(tube);

        const stGeo = new THREE.SphereGeometry(8.5, 10, 8);
        const stMat = new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false });
        for (const st of line.stationTiles) {
          const m = new THREE.Mesh(stGeo, stMat);
          m.position.set((st.x + 0.5) * TILE_SIZE, 14, (st.y + 0.5) * TILE_SIZE);
          m.renderOrder = 56;
          this.overlayGroup.add(m);
        }
      }
      for (const bl of world.busLines) {
        if (bl.stopTiles.length < 2) continue;
        const pts = bl.stopTiles.map((st) => new THREE.Vector3((st.x + 0.5) * TILE_SIZE, 10, (st.y + 0.5) * TILE_SIZE));
        pts.push(pts[0].clone());
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), bl.stopTiles.length * 6, 2.8, 6, false),
          new THREE.MeshBasicMaterial({ color: bl.color, depthTest: false, transparent: true, opacity: 0.85 })
        );
        tube.renderOrder = 52;
        this.overlayGroup.add(tube);
      }
    } else if (overlay === 'traffic') {
      // Glowing road traffic overlay visible right through buildings!
      const roadTiles = world.tiles.filter((t) => t.type === 'road' || t.type === 'bridge');
      if (roadTiles.length > 0) {
        const g = new THREE.PlaneGeometry(TILE_SIZE * 0.72, TILE_SIZE * 0.72);
        g.rotateX(-Math.PI / 2);
        const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: 0.65 });
        const inst = new THREE.InstancedMesh(g, mat, roadTiles.length);
        inst.renderOrder = 45;
        for (let i = 0; i < roadTiles.length; i++) {
          const rt = roadTiles[i];
          this.dummy.position.set((rt.x + 0.5) * TILE_SIZE, 4, (rt.y + 0.5) * TILE_SIZE);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(1, 1, 1);
          this.dummy.updateMatrix();
          inst.setMatrixAt(i, this.dummy.matrix);
          const col = rt.hasBikeLane
            ? '#38bdf8'
            : rt.trafficDensity > 0.65
              ? '#ef4444'
              : rt.trafficDensity > 0.3
                ? '#f59e0b'
                : '#22c55e';
          this.tmpColor.set(col);
          inst.setColorAt(i, this.tmpColor);
        }
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        this.overlayGroup.add(inst);
      }
    }
  }

  private updateSelectedBusLine(world: WorldState, busLineId: string | null): void {
    if (this.lastSelectedBusLineId === busLineId) return;
    this.lastSelectedBusLineId = busLineId;
    this.clearGroup(this.busLineGroup);
    if (!busLineId) return;
    const line = world.busLines.find((bl) => bl.id === busLineId);
    if (!line || line.stopTiles.length < 2) return;
    const pts = line.stopTiles.map((st) => new THREE.Vector3((st.x + 0.5) * TILE_SIZE, 8, (st.y + 0.5) * TILE_SIZE));
    pts.push(pts[0].clone());
    this.busLineGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: line.color })));
    const stopGeo = new THREE.CylinderGeometry(5, 5, 12, 10);
    const stopMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
    for (const st of line.stopTiles) {
      const pin = new THREE.Mesh(stopGeo, stopMat);
      pin.position.set((st.x + 0.5) * TILE_SIZE, 6, (st.y + 0.5) * TILE_SIZE);
      this.busLineGroup.add(pin);
    }
  }

  /** Rebuilds cutaway interior ONLY when selection or occupant count actually changes (Zero per-frame GC!) */
  private updateSelectedBuildingInterior(world: WorldState, selectedBuilding: Building | null): Citizen[] {
    const occupants = selectedBuilding
      ? world.citizens.filter(
          (c) =>
            c.insideBuilding &&
            (c.currentBuildingId === selectedBuilding.id ||
              (Math.floor(c.x / TILE_SIZE) >= selectedBuilding.x &&
                Math.floor(c.x / TILE_SIZE) < selectedBuilding.x + selectedBuilding.w &&
                Math.floor(c.y / TILE_SIZE) >= selectedBuilding.y &&
                Math.floor(c.y / TILE_SIZE) < selectedBuilding.y + selectedBuilding.h))
        )
      : [];

    const key = selectedBuilding ? `${selectedBuilding.id}:${occupants.length}` : '';
    if (key === this.lastSelectedBuildingKey) return occupants;
    this.lastSelectedBuildingKey = key;

    this.clearGroup(this.interiorGroup);
    if (!selectedBuilding) return [];

    const b = selectedBuilding;
    const bw = b.w * TILE_SIZE - 6;
    const bd = b.h * TILE_SIZE - 6;
    const bh = Math.max(12, b.height * 16);
    const bx = (b.x + b.w * 0.5) * TILE_SIZE;
    const bz = (b.y + b.h * 0.5) * TILE_SIZE;

    const floor = new THREE.Mesh(new THREE.BoxGeometry(bw, 1.4, bd), new THREE.MeshBasicMaterial({ color: '#fef3c7' }));
    floor.position.set(bx, 1.2, bz);
    const glassWalls = new THREE.Mesh(
      new THREE.BoxGeometry(bw + 2, bh, bd + 2),
      new THREE.MeshBasicMaterial({ color: b.facadeColor, transparent: true, opacity: 0.2, depthWrite: false })
    );
    glassWalls.position.set(bx, bh * 0.5, bz);
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(bw + 4, bh, bd + 4)),
      new THREE.LineBasicMaterial({ color: '#f59e0b' })
    );
    outline.position.set(bx, bh * 0.5, bz);
    this.interiorGroup.add(floor, glassWalls, outline);

    const cols = Math.max(1, Math.ceil(Math.sqrt(Math.max(1, occupants.length))));
    const rows = Math.max(1, Math.ceil(occupants.length / cols));
    for (let i = 0; i < Math.min(occupants.length, 16); i++) {
      const oc = occupants[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const ox = bx - bw * 0.34 + ((col + 0.5) / cols) * bw * 0.68;
      const oz = bz - bd * 0.34 + ((row + 0.5) / rows) * bd * 0.68;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 7.5, 6), new THREE.MeshBasicMaterial({ color: oc.shirtColor }));
      body.position.set(ox, 5.5, oz);
      const head = new THREE.Mesh(new THREE.SphereGeometry(2.1, 6, 6), new THREE.MeshBasicMaterial({ color: oc.appearance.skinColor }));
      head.position.set(ox, 10.6, oz);
      this.interiorGroup.add(body, head);
    }

    return occupants;
  }

  public render(world: WorldState, opts: Render3DOptions, hudCtx: CanvasRenderingContext2D | null): void {
    const { camera: cam, projection, overlay, selection, viewportW, viewportH } = opts;

    // 1. Lighting & Sky
    const t = world.timeOfDay;
    const isLateNight = t < 5.2 || t >= 22.8;
    const isEveningNight = !isLateNight && (t < 6.0 || t >= 20.0);
    const isNight = isLateNight || isEveningNight;
    const isDusk = !isNight && (t < 7.4 || t > 18.2);
    const facadeMode: 'day' | 'evening' | 'late_night' = isLateNight ? 'late_night' : isEveningNight ? 'evening' : 'day';

    let skyHex = '#f2d6b3';
    if (isLateNight) skyHex = '#070e1c';
    else if (isEveningNight) skyHex = '#101d36';
    else if (isDusk) skyHex = '#f0a66e';
    else if (world.weather === 'storm' || world.weather === 'rain') skyHex = '#5b6d82';
    else if (world.weather === 'fog') skyHex = '#c5d2de';
    else if (world.weather === 'cloudy') skyHex = '#9cb4cc';

    const skyMat = this.skyDomeMesh.material as THREE.MeshBasicMaterial;
    const desiredSkyTex = isNight ? this.skyNightTex : isDusk ? this.skyGoldenTex : this.skyDayTex;
    if (skyMat.map !== desiredSkyTex) {
      skyMat.map = desiredSkyTex;
      skyMat.needsUpdate = true;
    }
    this.skyDomeMesh.visible = projection === 'perspective';
    (this.scene.background as THREE.Color).set(skyHex);
    this.fog.color.set(skyHex);
    this.fog.near = projection === 'orthographic' ? 9000 : world.weather === 'fog' ? 350 : 1900;
    this.fog.far = projection === 'orthographic' ? 14000 : world.weather === 'fog' ? 1900 : 6800;

    this.sunLight.intensity = isLateNight ? 0.24 : isEveningNight ? 0.36 : isDusk ? 2.1 : world.weather === 'storm' ? 1.2 : 2.85;
    this.sunLight.color.set(isNight ? '#8cb4e8' : isDusk ? '#ffbe7d' : '#ffefd6');
    this.hemiLight.intensity = isLateNight ? 0.28 : isEveningNight ? 0.42 : 1.18;
    this.renderer.toneMappingExposure = isNight ? 1.05 : 1.24;
    this.lampBulbMat.color.set(isNight ? '#fde047' : '#94a3b8');

    if (isNight) {
      const cx = Math.floor(cam.x / TILE_SIZE);
      const cy = Math.floor(cam.y / TILE_SIZE);
      let used = 0;
      for (let dy = -9; dy <= 9 && used < this.streetPointLights.length; dy += 3) {
        for (let dx = -9; dx <= 9 && used < this.streetPointLights.length; dx += 3) {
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
      for (let i = used; i < this.streetPointLights.length; i++) this.streetPointLights[i].intensity = 0;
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

    // 3. Selected building + Batched InstancedMesh Buildings
    let selectedBuilding: Building | null = null;
    if (selection?.kind === 'tile') {
      const [tx, ty] = selection.id.split(',').map(Number);
      selectedBuilding = world.buildings.find((b) => b.cells.some((c) => c.x === tx && c.y === ty)) ?? null;
    }
    const selId = selectedBuilding ? selectedBuilding.id : null;
    const bSig = `${world.seed}:${world.buildings.length}:${world.season}:${facadeMode}:${selId ?? ''}:${overlay}`;
    if (bSig !== this.lastBuildingSig) {
      this.lastBuildingSig = bSig;
      this.rebuildBuildings(world, facadeMode, selId, overlay);
    }
    const interiorOccupants = this.updateSelectedBuildingInterior(world, selectedBuilding);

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

    let selectedBusLineId: string | null = null;
    if (selection?.kind === 'vehicle') {
      const sv = world.vehicles.find((v) => v.id === selection.id);
      if (sv?.busLineId) selectedBusLineId = sv.busLineId;
    }
    this.updateSelectedBusLine(world, selectedBusLineId);

    // 5. Update Zero-GC Instanced Vehicles
    const vehCount = Math.min(world.vehicles.length, 600);
    this.vehicleChassisInstanced.count = vehCount;
    this.vehicleCabinInstanced.count = vehCount;
    for (let i = 0; i < vehCount; i++) {
      const v = world.vehicles[i];
      const isBus = v.kind === 'bus';
      const isTruck = v.kind === 'truck' || v.kind === 'fire_truck' || v.kind === 'garbage_truck';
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

    // 6. Update Zero-GC Instanced Citizens & Pet Dogs
    let cIdx = 0;
    let dIdx = 0;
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

      if (c.hasDog && dIdx < 100) {
        this.dummy.position.set(c.x + 5, 1.1, c.y + 4);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.dogInstanced.setMatrixAt(dIdx, this.dummy.matrix);
        this.tmpColor.set(c.dogColor ?? '#a16207');
        this.dogInstanced.setColorAt(dIdx, this.tmpColor);
        dIdx++;
      }
    }
    this.citizenLegsInstanced.count = cIdx;
    this.citizenBodyInstanced.count = cIdx;
    this.citizenHeadInstanced.count = cIdx;
    this.dogInstanced.count = dIdx;
    this.citizenLegsInstanced.instanceMatrix.needsUpdate = true;
    this.citizenBodyInstanced.instanceMatrix.needsUpdate = true;
    this.citizenHeadInstanced.instanceMatrix.needsUpdate = true;
    this.dogInstanced.instanceMatrix.needsUpdate = true;
    if (this.citizenLegsInstanced.instanceColor) this.citizenLegsInstanced.instanceColor.needsUpdate = true;
    if (this.citizenBodyInstanced.instanceColor) this.citizenBodyInstanced.instanceColor.needsUpdate = true;
    if (this.citizenHeadInstanced.instanceColor) this.citizenHeadInstanced.instanceColor.needsUpdate = true;
    if (this.dogInstanced.instanceColor) this.dogInstanced.instanceColor.needsUpdate = true;

    // 7. Update Zero-GC Reusable Helicopters
    for (let i = 0; i < this.heliMeshes.length; i++) {
      const hm = this.heliMeshes[i];
      const h = world.helicopters[i];
      if (!h) {
        hm.group.visible = false;
        continue;
      }
      hm.group.visible = true;
      hm.group.position.set(h.x, 46 + h.altitude * 85, h.y);
      hm.group.rotation.y = -h.angle;
      hm.rotor.rotation.y = h.rotorPhase;
      (hm.body.material as THREE.MeshStandardMaterial).color.set(h.kind === 'firefighting' ? '#dc2626' : '#facc15');
    }

    // 8. Update Zero-GC Tornado Funnel
    if (world.tornado && world.tornado.active) {
      this.tornadoGroup.visible = true;
      this.tornadoGroup.position.set(world.tornado.x, 0, world.tornado.y);
      for (let r = 0; r < this.tornadoRings.length; r++) {
        this.tornadoRings[r].position.x = Math.sin(world.elapsedRealSeconds * 6 + r * 0.8) * (r * 1.8);
        this.tornadoRings[r].position.z = Math.cos(world.elapsedRealSeconds * 6 + r * 0.8) * (r * 1.8);
      }
    } else {
      this.tornadoGroup.visible = false;
    }

    // 9. Update Zero-GC Construction Tower Cranes
    let crIdx = 0;
    for (let i = 0; i < world.buildings.length && crIdx < 64; i++) {
      const b = world.buildings[i];
      if (b.constructionProgress >= 1) continue;
      const bx = (b.x + b.w * 0.5) * TILE_SIZE;
      const bz = (b.y + b.h * 0.5) * TILE_SIZE;
      const bh = Math.max(18, b.height * 16);
      this.dummy.position.set(bx, (bh + 28) * 0.5, bz);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, bh + 28, 1);
      this.dummy.updateMatrix();
      this.craneMastInstanced.setMatrixAt(crIdx, this.dummy.matrix);

      this.dummy.position.set(bx, bh + 27, bz);
      this.dummy.rotation.set(0, world.elapsedRealSeconds * 0.55 + b.x, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.craneJibInstanced.setMatrixAt(crIdx, this.dummy.matrix);
      crIdx++;
    }
    this.craneMastInstanced.count = crIdx;
    this.craneJibInstanced.count = crIdx;
    if (crIdx > 0) {
      this.craneMastInstanced.instanceMatrix.needsUpdate = true;
      this.craneJibInstanced.instanceMatrix.needsUpdate = true;
    }

    // 10. Underground X-Ray Mode (3D U-Bahn Tunnels, Moving Trains, Sewage & Power Cables)
    const xRayOn = Boolean(opts.undergroundXRay);
    const groundMat = this.terrainMesh.material as THREE.MeshStandardMaterial;
    if (xRayOn !== this.lastUndergroundActive) {
      this.lastUndergroundActive = xRayOn;
      groundMat.transparent = xRayOn;
      groundMat.opacity = xRayOn ? 0.22 : 1.0;
      groundMat.depthWrite = !xRayOn;
      groundMat.needsUpdate = true;
      this.skirtMesh.visible = !xRayOn;
      this.clearGroup(this.undergroundGroup);
      if (xRayOn) {
        for (const line of world.subwayLines) {
          if (line.stationTiles.length < 2) continue;
          const pts = line.stationTiles.map((st) => new THREE.Vector3((st.x + 0.5) * TILE_SIZE, -16, (st.y + 0.5) * TILE_SIZE));
          const tube = new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), line.stationTiles.length * 6, 4.2, 8, false),
            new THREE.MeshStandardMaterial({ color: line.color, roughness: 0.4, metalness: 0.3 })
          );
          this.undergroundGroup.add(tube);
        }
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

    let trIdx = 0;
    if (xRayOn) {
      for (const line of world.subwayLines) {
        if (line.stationTiles.length < 2 || trIdx >= 16) continue;
        const segCount = line.stationTiles.length - 1;
        const posF = line.trainProgress * segCount;
        const seg = Math.min(segCount - 1, Math.floor(posF));
        const frac = posF - seg;
        const a = line.stationTiles[seg];
        const b = line.stationTiles[seg + 1];
        this.dummy.position.set(((a.x + (b.x - a.x) * frac) + 0.5) * TILE_SIZE, -16, ((a.y + (b.y - a.y) * frac) + 0.5) * TILE_SIZE);
        this.dummy.rotation.set(0, -Math.atan2(b.y - a.y, b.x - a.x), 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.subwayTrainInstanced.setMatrixAt(trIdx++, this.dummy.matrix);
      }
    }
    this.subwayTrainInstanced.count = trIdx;
    if (trIdx > 0) this.subwayTrainInstanced.instanceMatrix.needsUpdate = true;

    // 11. Particles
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

    // 12. Render Frame (with POV Ride-Along support)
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
    if (!usedPov) this.syncCamera(cam, projection);
    this.renderer.render(this.scene, this.getActiveCamera());

    // 13. Crisp 2D HUD overlay labels
    if (hudCtx) {
      hudCtx.clearRect(0, 0, viewportW, viewportH);

      if (cam.zoom < 1.35) {
        hudCtx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        hudCtx.textAlign = 'center';
        for (const d of world.districts) {
          const p = this.projectToScreen((d.x + 0.5) * TILE_SIZE, 24, (d.y + 0.5) * TILE_SIZE, viewportW, viewportH);
          if (!p.visible || p.sx < -40 || p.sx > viewportW + 40 || p.sy < 30 || p.sy > viewportH - 30) continue;
          const tw = hudCtx.measureText(d.name).width + 12;
          hudCtx.fillStyle = 'rgba(22, 30, 42, 0.82)';
          hudCtx.beginPath();
          hudCtx.roundRect(p.sx - tw * 0.5, p.sy - 9, tw, 18, 5);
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

      if (overlay === 'health') {
        for (const c of world.citizens) {
          if (c.illness === 'none') continue;
          const p = this.projectToScreen(c.x, 12, c.y, viewportW, viewportH);
          if (!p.visible) continue;
          hudCtx.strokeStyle = c.illness === 'cancer' ? '#ef4444' : '#a3e635';
          hudCtx.lineWidth = 2.5;
          hudCtx.beginPath();
          hudCtx.arc(p.sx, p.sy, 10, 0, Math.PI * 2);
          hudCtx.stroke();
        }
      } else if (overlay === 'crime') {
        for (const c of world.citizens) {
          if (c.role !== 'dealer' && c.role !== 'thief' && c.wantedLevel <= 0) continue;
          const p = this.projectToScreen(c.x, 12, c.y, viewportW, viewportH);
          if (!p.visible) continue;
          hudCtx.strokeStyle = '#ef4444';
          hudCtx.lineWidth = 2.5;
          hudCtx.beginPath();
          hudCtx.arc(p.sx, p.sy, 11, 0, Math.PI * 2);
          hudCtx.stroke();
        }
      } else if (overlay === 'rumors') {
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
    this.clearGroup(this.specialBuildingsGroup);
    this.clearGroup(this.treesGroup);
    this.clearGroup(this.lampsGroup);
    this.clearGroup(this.powerOverheadGroup);
    this.clearGroup(this.overlayGroup);
    this.clearGroup(this.busLineGroup);
    this.clearGroup(this.undergroundGroup);
    this.clearGroup(this.interiorGroup);
    this.clearGroup(this.dynamicGroup);
    this.envMap.dispose();
    this.skyDayTex.dispose();
    this.skyGoldenTex.dispose();
    this.skyNightTex.dispose();
    this.waterRippleTex.dispose();
    this.terrainTexture.dispose();
    this.dayFacadeTex.dispose();
    this.eveningFacadeTex.dispose();
    this.lateNightFacadeTex.dispose();
    this.lampBulbMat.dispose();
    this.renderer.dispose();
  }
}
