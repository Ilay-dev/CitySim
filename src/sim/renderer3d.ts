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

export interface Render3DOptions {
  camera: CameraState;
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

/** Creates a crisp procedural window-facade texture so building sides look detailed up close */
function createFacadeTexture(isNight: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);

  // Subtle architectural floor bands
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let y = 0; y < 128; y += 32) {
    ctx.fillRect(0, y, 128, 3);
  }

  // Windows grid (4 columns x 4 floors)
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = 8 + col * 30;
      const wy = 7 + row * 32;
      const lit = ((row * 7 + col * 13) % 5) !== 0;
      if (isNight && lit) {
        ctx.fillStyle = '#fde68a';
      } else if (isNight) {
        ctx.fillStyle = '#1e293b';
      } else {
        ctx.fillStyle = '#334155';
      }
      ctx.fillRect(wx, wy, 18, 19);
      // Window frame / mullion
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(wx, wy, 18, 19);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Draws the full 148x108 terrain map onto a 2D canvas for the Three.js ground plane */
function drawTerrainToCanvas(canvas: HTMLCanvasElement, world: WorldState): void {
  const scale = 0.5;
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
      ? '#c8d3dc'
      : world.season === 'autumn'
        ? '#68764b'
        : world.season === 'spring'
          ? '#5b824d'
          : '#517648';
  const parkBase =
    world.season === 'winter'
      ? '#bccad6'
      : world.season === 'autumn'
        ? '#778349'
        : '#5e9150';
  const ruralGrass =
    world.season === 'winter'
      ? '#d3dde6'
      : world.season === 'autumn'
        ? '#7e7d4b'
        : '#678c50';

  ctx.fillStyle = grassBase;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const t = world.tiles[y * GRID_W + x];
      const px = x * TILE_SIZE;
      const py = y * TILE_SIZE;

      if (t.type === 'grass') {
        if (t.district === 'umland_west' || t.district === 'umland_ost') {
          ctx.fillStyle = (x + y) % 5 === 0 ? '#7c8750' : ruralGrass;
          ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        }
      } else if (t.type === 'park' || t.type === 'forest') {
        ctx.fillStyle = t.type === 'park' ? parkBase : '#3c5c39';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        if (t.type === 'park') {
          ctx.fillStyle = 'rgba(218, 206, 184, 0.28)';
          ctx.fillRect(px + 13, py, 6, TILE_SIZE);
        }
      } else if (t.type === 'river') {
        ctx.fillStyle = world.season === 'winter' ? '#365872' : '#24668a';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.fillStyle = 'rgba(148, 210, 236, 0.22)';
        ctx.fillRect(px + 4, py + ((x * 7 + y * 5) % 20), 16, 2);
      } else if (t.type === 'plaza') {
        const isRunway = t.name === 'Start- & Landebahn';
        ctx.fillStyle = isRunway ? '#333a45' : '#9b9488';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        if (isRunway) {
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(px + 6, py + TILE_SIZE * 0.5 - 1.5, 20, 3);
        }
      } else if (t.type === 'road' || t.type === 'bridge') {
        if (t.type === 'bridge') {
          ctx.fillStyle = '#24668a';
          ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = '#5f6773';
          ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        } else {
          ctx.fillStyle = '#8b8a84';
          ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = '#383e48';
          ctx.fillRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);
        }
        if (t.hasBikeLane) {
          ctx.fillStyle = '#1f7a6e';
          ctx.fillRect(px + 3, py + 3, TILE_SIZE - 6, 3.2);
        }
        if (t.hasCrosswalk) {
          ctx.fillStyle = 'rgba(241, 245, 249, 0.8)';
          for (let s = 5; s < TILE_SIZE - 6; s += 5) {
            ctx.fillRect(px + s, py + 5, 2.5, 6);
            ctx.fillRect(px + s, py + TILE_SIZE - 11, 2.5, 6);
          }
        } else if (t.isRoundabout) {
          ctx.fillStyle = '#5e8850';
          ctx.beginPath();
          ctx.arc(px + TILE_SIZE * 0.5, py + TILE_SIZE * 0.5, 6.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(226, 232, 240, 0.3)';
          ctx.fillRect(px + TILE_SIZE * 0.5 - 1, py + 12, 2, 8);
        }
      } else {
        ctx.fillStyle = '#6f736d';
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
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.Fog;

  private terrainCanvas: HTMLCanvasElement;
  private terrainTexture: THREE.CanvasTexture;
  private terrainMesh: THREE.Mesh;

  private dayFacadeTex: THREE.CanvasTexture;
  private nightFacadeTex: THREE.CanvasTexture;
  private lastIsNight = false;

  private buildingsGroup = new THREE.Group();
  private buildingRecords = new Map<string, BuildingMeshRecord>();
  private treesGroup = new THREE.Group();
  private powerOverheadGroup = new THREE.Group();
  private overlayGroup = new THREE.Group();
  private interiorGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();

  // Instanced meshes for high-FPS vehicles & citizens
  private vehicleInstanced: THREE.InstancedMesh;
  private citizenBodyInstanced: THREE.InstancedMesh;
  private citizenHeadInstanced: THREE.InstancedMesh;
  private fireInstanced: THREE.InstancedMesh;
  private airplaneGroup = new THREE.Group();

  private lastSeed = -1;
  private lastSeason: SeasonType | null = null;
  private lastBuildingSig = '';
  private lastPowerSig = '';
  private lastOverlayMode: OverlayMode = 'normal';
  private lastSelectedBuildingId: string | null = null;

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
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#7db4e8');
    this.fog = new THREE.Fog('#9cc5ea', 1200, 4800);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(46, 16 / 9, 4, 9500);

    this.hemiLight = new THREE.HemisphereLight('#d8ecff', '#4b5c42', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff6e5', 1.45);
    this.sunLight.position.set(WORLD_W * 0.65, 1600, WORLD_H * 0.3);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 200;
    this.sunLight.shadow.camera.far = 4800;
    const d = 2400;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Ground terrain plane (with extended outer horizon skirt like Google Earth!)
    const skirtGeo = new THREE.PlaneGeometry(WORLD_W * 6, WORLD_H * 6);
    skirtGeo.rotateX(-Math.PI / 2);
    const skirtMat = new THREE.MeshLambertMaterial({ color: '#5c7c4f' });
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    skirtMesh.position.set(WORLD_W * 0.5, -0.6, WORLD_H * 0.5);
    this.scene.add(skirtMesh);

    this.terrainCanvas = document.createElement('canvas');
    this.terrainTexture = new THREE.CanvasTexture(this.terrainCanvas);
    this.terrainTexture.colorSpace = THREE.SRGBColorSpace;
    this.terrainTexture.anisotropy = 4;
    const groundGeo = new THREE.PlaneGeometry(WORLD_W, WORLD_H);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshLambertMaterial({ map: this.terrainTexture });
    this.terrainMesh = new THREE.Mesh(groundGeo, groundMat);
    this.terrainMesh.position.set(WORLD_W * 0.5, 0, WORLD_H * 0.5);
    this.terrainMesh.receiveShadow = true;
    this.scene.add(this.terrainMesh);

    this.dayFacadeTex = createFacadeTexture(false);
    this.nightFacadeTex = createFacadeTexture(true);

    this.scene.add(this.buildingsGroup);
    this.scene.add(this.treesGroup);
    this.scene.add(this.powerOverheadGroup);
    this.scene.add(this.overlayGroup);
    this.scene.add(this.interiorGroup);
    this.scene.add(this.dynamicGroup);
    this.scene.add(this.airplaneGroup);

    // Instanced vehicles (max 600)
    const vehGeo = new THREE.BoxGeometry(1, 1, 1);
    const vehMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    this.vehicleInstanced = new THREE.InstancedMesh(vehGeo, vehMat, 600);
    this.vehicleInstanced.castShadow = true;
    this.vehicleInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.vehicleInstanced);

    // Instanced citizens (max 800)
    const bodyGeo = new THREE.CylinderGeometry(1.7, 2.1, 6.2, 7);
    const bodyMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    this.citizenBodyInstanced = new THREE.InstancedMesh(bodyGeo, bodyMat, 800);
    this.citizenBodyInstanced.castShadow = true;
    this.citizenBodyInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.citizenBodyInstanced);

    const headGeo = new THREE.SphereGeometry(1.65, 8, 8);
    const headMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    this.citizenHeadInstanced = new THREE.InstancedMesh(headGeo, headMat, 800);
    this.citizenHeadInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.citizenHeadInstanced);

    // Instanced fire/radiation particles (max 250)
    const fireGeo = new THREE.SphereGeometry(4.5, 6, 6);
    const fireMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 });
    this.fireInstanced = new THREE.InstancedMesh(fireGeo, fireMat, 250);
    this.fireInstanced.frustumCulled = false;
    this.dynamicGroup.add(this.fireInstanced);
  }

  public resize(w: number, h: number): void {
    this.renderer.setSize(Math.max(1, w), Math.max(1, h), false);
    this.camera.aspect = Math.max(0.1, w / Math.max(1, h));
    this.camera.updateProjectionMatrix();
  }

  /** Syncs Three.js PerspectiveCamera with CameraState (Google Earth tilt & deep street zoom!) */
  public syncCamera(cam: CameraState): void {
    const zoomClamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom));
    // Map zoom [0.28 .. 14.0] -> camera distance [1900 .. 46] smoothly (exponential curve)
    const tZoom = (Math.log(zoomClamped) - Math.log(MIN_ZOOM)) / (Math.log(MAX_ZOOM) - Math.log(MIN_ZOOM));
    const dist = 1950 * Math.pow(46 / 1950, tZoom);

    // Tilt 0 -> top-down (86° elevation), Tilt 1 -> dramatic Google Earth horizon (13° elevation)!
    // When zoomed in very deeply (tZoom > 0.65), nudge effective tilt so you see building sides nicely!
    const minCloseTilt = tZoom > 0.65 ? (tZoom - 0.65) * 1.45 : 0;
    const effTilt = Math.max(cam.tilt, Math.min(0.82, minCloseTilt));
    const elevRad = THREE.MathUtils.lerp(THREE.MathUtils.degToRad(86), THREE.MathUtils.degToRad(13), Math.max(0, Math.min(1, effTilt)));

    const horizDist = Math.cos(elevRad) * dist;
    const heightY = Math.sin(elevRad) * dist;

    // Camera orbits around (cam.x, 0, cam.y)
    const yaw = cam.rotation;
    const camX = cam.x + Math.sin(yaw) * horizDist;
    const camZ = cam.y + Math.cos(yaw) * horizDist;

    this.camera.position.set(camX, Math.max(10, heightY), camZ);
    // Look slightly above ground when very tilted & close so horizon & building facades frame like Google Earth
    const lookY = effTilt > 0.55 ? (effTilt - 0.55) * 18 : 0;
    this.camera.lookAt(cam.x, lookY, cam.y);
    this.camera.updateMatrixWorld();
  }

  /** Exact 3D ground-plane raycast from screen coordinates (sx, sy) -> world (x, y) */
  public screenToWorld(sx: number, sy: number, viewportW: number, viewportH: number, cam: CameraState): { x: number; y: number } {
    this.syncCamera(cam);
    const ndcX = (sx / Math.max(1, viewportW)) * 2 - 1;
    const ndcY = -(sy / Math.max(1, viewportH)) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(GROUND_PLANE, hit);
    if (!ok) {
      return { x: cam.x, y: cam.y };
    }
    return { x: hit.x, y: hit.z };
  }

  /** Projects a 3D world point (wx, elevY, wy) to 2D viewport pixel coordinates */
  public projectToScreen(wx: number, elevY: number, wy: number, viewportW: number, viewportH: number): { sx: number; sy: number; visible: boolean } {
    this.tmpVec.set(wx, elevY, wy);
    this.tmpVec.project(this.camera);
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
        if (mesh.material) {
          if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
          else mesh.material.dispose();
        }
      });
    }
  }

  private rebuildBuildings(world: WorldState, isNight: boolean): void {
    this.clearGroup(this.buildingsGroup);
    this.buildingRecords.clear();
    const facadeTex = isNight ? this.nightFacadeTex : this.dayFacadeTex;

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
        // Massive realistic Nuclear Power Plant: 2 tall hyperbolic cooling towers + big containment dome + turbine hall!
        const padMat = new THREE.MeshLambertMaterial({ color: '#64748b' });
        const pad = new THREE.Mesh(new THREE.BoxGeometry(bw, 3, bd), padMat);
        pad.position.y = 1.5;
        pad.receiveShadow = true;
        grp.add(pad);

        // Twin cooling towers
        const towerMat = new THREE.MeshLambertMaterial({ color: '#cbd5e1' });
        const towerR = Math.min(bw, bd) * 0.21;
        const towerH = bh * 1.18;
        const towerGeo = new THREE.CylinderGeometry(towerR * 0.68, towerR, towerH, 18);
        for (const ox of [-bw * 0.24, bw * 0.24]) {
          const tower = new THREE.Mesh(towerGeo, towerMat);
          tower.position.set(ox, towerH * 0.5 + 2, -bd * 0.2);
          tower.castShadow = true;
          tower.receiveShadow = true;
          grp.add(tower);
          // Dark inner cooling rim
          const rim = new THREE.Mesh(
            new THREE.CylinderGeometry(towerR * 0.6, towerR * 0.6, 2, 16),
            new THREE.MeshBasicMaterial({ color: '#1e293b' })
          );
          rim.position.set(ox, towerH + 1.5, -bd * 0.2);
          grp.add(rim);
          roofObjects.push(rim);
        }

        // Reactor Containment Dome
        const domeBaseH = bh * 0.45;
        const domeR = Math.min(bw, bd) * 0.22;
        const domeCyl = new THREE.Mesh(
          new THREE.CylinderGeometry(domeR, domeR, domeBaseH, 20),
          new THREE.MeshLambertMaterial({ color: '#94a3b8' })
        );
        domeCyl.position.set(-bw * 0.14, domeBaseH * 0.5 + 2, bd * 0.22);
        domeCyl.castShadow = true;
        grp.add(domeCyl);
        wallMesh = domeCyl;

        const domeCap = new THREE.Mesh(
          new THREE.SphereGeometry(domeR, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
          new THREE.MeshLambertMaterial({ color: '#e2e8f0' })
        );
        domeCap.position.set(-bw * 0.14, domeBaseH + 2, bd * 0.22);
        domeCap.castShadow = true;
        grp.add(domeCap);
        roofObjects.push(domeCap);

        // Turbine Hall
        const hall = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.42, bh * 0.36, bd * 0.38),
          new THREE.MeshLambertMaterial({ color: '#475569' })
        );
        hall.position.set(bw * 0.22, bh * 0.18 + 2, bd * 0.22);
        hall.castShadow = true;
        grp.add(hall);
        roofObjects.push(hall);
      } else if (b.type === 'sewage_plant' || b.type === 'pump_station') {
        // Klärwerk: Circular water treatment clarifier basins + pump house
        const base = new THREE.Mesh(
          new THREE.BoxGeometry(bw, 2.5, bd),
          new THREE.MeshLambertMaterial({ color: '#5b6470' })
        );
        base.position.y = 1.25;
        grp.add(base);

        const count = b.type === 'sewage_plant' ? 2 : 1;
        const tankR = Math.min(bw / (count * 2.3), bd * 0.38);
        for (let k = 0; k < count; k++) {
          const ox = count === 2 ? (k === 0 ? -bw * 0.24 : bw * 0.24) : 0;
          const ring = new THREE.Mesh(
            new THREE.CylinderGeometry(tankR, tankR, 7, 18),
            new THREE.MeshLambertMaterial({ color: '#94a3b8' })
          );
          ring.position.set(ox, 5, 0);
          ring.castShadow = true;
          grp.add(ring);

          const water = new THREE.Mesh(
            new THREE.CylinderGeometry(tankR * 0.86, tankR * 0.86, 7.4, 18),
            new THREE.MeshLambertMaterial({ color: '#0d9488' })
          );
          water.position.set(ox, 5.1, 0);
          grp.add(water);
          roofObjects.push(water);
        }
        const house = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.28, bh * 0.65, bd * 0.32),
          new THREE.MeshLambertMaterial({ color: '#cbd5e1' })
        );
        house.position.set(0, bh * 0.32 + 2, -bd * 0.28);
        house.castShadow = true;
        grp.add(house);
        wallMesh = house;
      } else if (b.type === 'substation') {
        // Umspannwerk: Concrete pad + transformer banks + high-voltage steel gantry
        const pad = new THREE.Mesh(
          new THREE.BoxGeometry(bw, 2, bd),
          new THREE.MeshLambertMaterial({ color: '#475569' })
        );
        pad.position.y = 1;
        grp.add(pad);

        const tfMat = new THREE.MeshLambertMaterial({ color: '#94a3b8' });
        for (let k = -1; k <= 1; k += 2) {
          const tf = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.28, 12, bd * 0.48), tfMat);
          tf.position.set(k * bw * 0.22, 7, 0);
          tf.castShadow = true;
          grp.add(tf);
          wallMesh = tf;
        }
        const gantry = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.84, 1.5, 1.5),
          new THREE.MeshLambertMaterial({ color: '#facc15' })
        );
        gantry.position.set(0, 18, 0);
        grp.add(gantry);
        roofObjects.push(gantry);
      } else if (b.type === 'car_dealership') {
        // Autohaus: Glass showroom + blue dealership canopy + colorful 3D display cars!
        const showW = bw * 0.62;
        const showH = bh * 0.82;
        const showroomMat = new THREE.MeshLambertMaterial({
          color: '#bae6fd',
          transparent: true,
          opacity: 0.72,
        });
        const showroom = new THREE.Mesh(new THREE.BoxGeometry(showW, showH, bd * 0.72), showroomMat);
        showroom.position.set(-bw * 0.16, showH * 0.5, -bd * 0.1);
        showroom.castShadow = true;
        grp.add(showroom);
        wallMesh = showroom;

        const roof = new THREE.Mesh(
          new THREE.BoxGeometry(showW + 3, 4, bd * 0.76),
          new THREE.MeshLambertMaterial({ color: '#1d4ed8' })
        );
        roof.position.set(-bw * 0.16, showH + 2, -bd * 0.1);
        roof.castShadow = true;
        grp.add(roof);
        roofObjects.push(roof);

        // Display cars parked on the outdoor lot
        const carColors = ['#ef4444', '#facc15', '#10b981', '#f8fafc'];
        for (let k = 0; k < 3; k++) {
          const car = new THREE.Mesh(
            new THREE.BoxGeometry(9, 4.2, 5.2),
            new THREE.MeshLambertMaterial({ color: carColors[k % carColors.length] })
          );
          car.position.set(bw * 0.3, 2.2, -bd * 0.28 + k * (bd * 0.28));
          car.castShadow = true;
          grp.add(car);
        }
      } else {
        // Standard architectural buildings with textured window facades & distinct 3D roofs!
        const wallMat = new THREE.MeshLambertMaterial({
          color: b.facadeColor,
          map: facadeTex,
        });
        const wall = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), wallMat);
        wall.position.y = bh * 0.5;
        wall.castShadow = true;
        wall.receiveShadow = true;
        grp.add(wall);
        wallMesh = wall;

        const roofMat = new THREE.MeshLambertMaterial({ color: b.roofColor });
        if (b.roofStyle === 'gable_terracotta' || b.roofStyle === 'hip_terracotta' || b.roofStyle === 'farm_barn') {
          const roofH = Math.min(18, Math.min(bw, bd) * 0.36);
          const pyramid = new THREE.Mesh(new THREE.ConeGeometry(Math.max(bw, bd) * 0.72, roofH, 4), roofMat);
          pyramid.rotation.y = Math.PI / 4;
          pyramid.scale.set(bw / Math.max(bw, bd), 1, bd / Math.max(bw, bd));
          pyramid.position.y = bh + roofH * 0.5;
          pyramid.castShadow = true;
          grp.add(pyramid);
          roofObjects.push(pyramid);
        } else if (b.roofStyle === 'cathedral_spires') {
          const cap = new THREE.Mesh(new THREE.BoxGeometry(bw + 1, 3, bd + 1), roofMat);
          cap.position.y = bh + 1.5;
          grp.add(cap);
          roofObjects.push(cap);
          const spireMat = new THREE.MeshLambertMaterial({ color: '#3b7d6c' });
          for (const ox of [-bw * 0.24, bw * 0.24]) {
            const spire = new THREE.Mesh(new THREE.ConeGeometry(7, 36, 8), spireMat);
            spire.position.set(ox, bh + 20, 0);
            spire.castShadow = true;
            grp.add(spire);
            roofObjects.push(spire);
          }
        } else {
          // Flat / Mansard / Civic / Hospital / Solar / Airport roof slab
          const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(bw + 1.5, 3.2, bd + 1.5), roofMat);
          roofSlab.position.y = bh + 1.6;
          roofSlab.castShadow = true;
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
          }
        }
      }

      this.buildingsGroup.add(grp);
      this.buildingRecords.set(b.id, { buildingId: b.id, group: grp, roofObjects, wallMesh });
    }

    // Also rebuild 3D trees & wind turbines
    this.clearGroup(this.treesGroup);
    const trunkGeo = new THREE.CylinderGeometry(1.3, 1.8, 7, 6);
    const trunkMat = new THREE.MeshLambertMaterial({ color: '#5c4033' });
    const leafGeo = new THREE.ConeGeometry(6.5, 16, 7);
    const leafColor = world.season === 'autumn' ? '#b45309' : world.season === 'winter' ? '#cbd5e1' : '#2f6b3c';
    const leafMat = new THREE.MeshLambertMaterial({ color: leafColor });

    const treeTiles = world.tiles.filter((t) => (t.type === 'forest' || t.type === 'park') && (t.x + t.y) % 2 === 0);
    if (treeTiles.length > 0) {
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeTiles.length);
      const leaves = new THREE.InstancedMesh(leafGeo, leafMat, treeTiles.length);
      leaves.castShadow = true;
      for (let i = 0; i < treeTiles.length; i++) {
        const t = treeTiles[i];
        const tx = (t.x + 0.5) * TILE_SIZE;
        const tz = (t.y + 0.5) * TILE_SIZE;
        this.dummy.position.set(tx, 3.5, tz);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        trunks.setMatrixAt(i, this.dummy.matrix);

        this.dummy.position.set(tx, 14, tz);
        const s = t.type === 'forest' ? 1.15 : 0.85;
        this.dummy.scale.set(s, s, s);
        this.dummy.updateMatrix();
        leaves.setMatrixAt(i, this.dummy.matrix);
      }
      this.treesGroup.add(trunks, leaves);
    }

    // Wind Turbines
    const windTiles = world.tiles.filter((t) => t.type === 'wind_turbine');
    for (const wt of windTiles) {
      const wx = (wt.x + 0.5) * TILE_SIZE;
      const wz = (wt.y + 0.5) * TILE_SIZE;
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 2.2, 42, 8),
        new THREE.MeshLambertMaterial({ color: '#f1f5f9' })
      );
      mast.position.set(wx, 21, wz);
      mast.castShadow = true;
      this.treesGroup.add(mast);

      const hub = new THREE.Mesh(
        new THREE.BoxGeometry(22, 1.5, 1.5),
        new THREE.MeshLambertMaterial({ color: '#e2e8f0' })
      );
      hub.position.set(wx, 42, wz);
      this.treesGroup.add(hub);
    }
  }

  /** Builds always-visible rural overhead power pylons (Strommasten) & catenary cables */
  private rebuildOverheadPowerLines(world: WorldState): void {
    this.clearGroup(this.powerOverheadGroup);
    const overheadEdges = world.powerEdges.filter((e) => e.lineKind === 'overhead');
    if (overheadEdges.length === 0) return;

    const linePositions: number[] = [];
    const pylonSet = new Set<string>();
    const pylonCoords: { x: number; z: number }[] = [];

    for (let i = 0; i < overheadEdges.length; i++) {
      const e = overheadEdges[i];
      const h = e.isTrunk ? 26 : 18;
      // Slight catenary sag midpoint
      const mx = (e.x1 + e.x2) * 0.5;
      const mz = (e.y1 + e.y2) * 0.5;
      linePositions.push(e.x1, h, e.y1, mx, h - 2.2, mz);
      linePositions.push(mx, h - 2.2, mz, e.x2, h, e.y2);

      // Place a pylon every 2nd node so countryside looks clean and realistic
      const k = `${Math.round(e.x2 / TILE_SIZE)},${Math.round(e.y2 / TILE_SIZE)}`;
      if (!pylonSet.has(k) && (Math.round(e.x2 / TILE_SIZE) + Math.round(e.y2 / TILE_SIZE)) % 2 === 0) {
        pylonSet.add(k);
        pylonCoords.push({ x: e.x2, z: e.y2 });
      }
    }

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
    const lineMat = new THREE.LineBasicMaterial({ color: '#1e293b', transparent: true, opacity: 0.78 });
    this.powerOverheadGroup.add(new THREE.LineSegments(lineGeo, lineMat));

    if (pylonCoords.length > 0) {
      const pylonGeo = new THREE.CylinderGeometry(0.6, 1.8, 24, 4);
      const pylonMat = new THREE.MeshLambertMaterial({ color: '#64748b' });
      const pylons = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonCoords.length);
      const armGeo = new THREE.BoxGeometry(9, 1.0, 1.0);
      const arms = new THREE.InstancedMesh(armGeo, pylonMat, pylonCoords.length);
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

  /** Builds overlay lines for Strom & Abwasser (underground + overhead power & sewage pipes) or U-Bahn */
  private rebuildOverlay(world: WorldState, overlay: OverlayMode): void {
    this.clearGroup(this.overlayGroup);
    if (overlay === 'power') {
      // 1. Power edges (cyan = underground, yellow/amber = overhead, red = blackout)
      const ugPos: number[] = [];
      const ohPos: number[] = [];
      const deadPos: number[] = [];
      for (const e of world.powerEdges) {
        if (!e.energized) {
          deadPos.push(e.x1, 4, e.y1, e.x2, 4, e.y2);
        } else if (e.lineKind === 'overhead') {
          ohPos.push(e.x1, 22, e.y1, e.x2, 22, e.y2);
        } else {
          ugPos.push(e.x1, 2.5, e.y1, e.x2, 2.5, e.y2);
        }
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

      // 2. Sewage pipes (emerald/teal = connected, orange/brown = high load/overflow)
      const sewOk: number[] = [];
      const sewHigh: number[] = [];
      for (const s of world.sewageEdges) {
        if (s.load > 1.0 || !s.connected) {
          sewHigh.push(s.x1, 1.5, s.y1, s.x2, 1.5, s.y2);
        } else {
          sewOk.push(s.x1, 1.5, s.y1, s.x2, 1.5, s.y2);
        }
      }
      addSegs(sewOk, '#14b8a6');
      addSegs(sewHigh, '#f97316');
    } else if (overlay === 'transit') {
      for (const line of world.subwayLines) {
        if (line.stationTiles.length < 2) continue;
        const pts = line.stationTiles.map((st) => new THREE.Vector3((st.x + 0.5) * TILE_SIZE, 5, (st.y + 0.5) * TILE_SIZE));
        const g = new THREE.BufferGeometry().setFromPoints(pts);
        this.overlayGroup.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: line.color })));
      }
    }
  }

  /** Makes clicked building's roof transparent and shows 3D interior room + citizens inside! */
  private updateSelectedBuildingInterior(world: WorldState, selectedBuilding: Building | null): Citizen[] {
    const newId = selectedBuilding ? selectedBuilding.id : null;
    if (this.lastSelectedBuildingId !== newId) {
      // Restore previous building roof opacity
      if (this.lastSelectedBuildingId) {
        const prev = this.buildingRecords.get(this.lastSelectedBuildingId);
        if (prev) {
          for (const ro of prev.roofObjects) ro.visible = true;
          if (prev.wallMesh) {
            const mat = prev.wallMesh.material as THREE.MeshLambertMaterial;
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
            const mat = cur.wallMesh.material as THREE.MeshLambertMaterial;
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

    // Warm glowing interior floor slab + amber selection outline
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

    // Find all citizens currently inside this building
    const occupants = world.citizens.filter(
      (c) =>
        c.insideBuilding &&
        (c.currentBuildingId === b.id ||
          (Math.floor(c.x / TILE_SIZE) >= b.x &&
            Math.floor(c.x / TILE_SIZE) < b.x + b.w &&
            Math.floor(c.y / TILE_SIZE) >= b.y &&
            Math.floor(c.y / TILE_SIZE) < b.y + b.h))
    );

    // Render 3D miniature figures for every occupant inside the transparent building!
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
    const { camera: cam, overlay, selection, viewportW, viewportH } = opts;

    // 1. Update Sky, Fog & Sun Lighting based on Time of Day & Weather
    const t = world.timeOfDay;
    const isNight = t < 5.6 || t > 20.4;
    const isDusk = !isNight && (t < 7.3 || t > 18.0);
    let skyHex = '#7cb8ef';
    if (isNight) skyHex = '#0b1428';
    else if (isDusk) skyHex = '#d98a5b';
    else if (world.weather === 'storm' || world.weather === 'rain') skyHex = '#4b5c72';
    else if (world.weather === 'fog') skyHex = '#b8c4d0';
    else if (world.weather === 'cloudy') skyHex = '#8da4bc';

    (this.scene.background as THREE.Color).set(skyHex);
    this.fog.color.set(skyHex);
    this.fog.near = world.weather === 'fog' ? 350 : 1200;
    this.fog.far = world.weather === 'fog' ? 1900 : 5400;

    this.sunLight.intensity = isNight ? 0.32 : isDusk ? 0.95 : world.weather === 'storm' ? 0.65 : 1.45;
    this.hemiLight.intensity = isNight ? 0.38 : 0.85;

    // 2. Update cached terrain texture if dirty
    if (world.terrainDirty || this.lastSeed !== world.seed || this.lastSeason !== world.season) {
      drawTerrainToCanvas(this.terrainCanvas, world);
      this.terrainTexture.needsUpdate = true;
      this.lastSeed = world.seed;
      this.lastSeason = world.season;
      world.terrainDirty = false;
    }

    // 3. Rebuild buildings only when layout or night-window state changes
    const bSig = `${world.seed}:${world.buildings.length}:${world.season}:${isNight}`;
    if (bSig !== this.lastBuildingSig) {
      this.lastBuildingSig = bSig;
      this.lastIsNight = isNight;
      this.lastSelectedBuildingId = null;
      this.rebuildBuildings(world, isNight);
    }

    // 4. Rebuild rural overhead power pylons & wires if grid changed
    const pSig = `${world.seed}:${world.powerEdges.length}:${world.sewageEdges.length}`;
    if (pSig !== this.lastPowerSig) {
      this.lastPowerSig = pSig;
      this.rebuildOverheadPowerLines(world);
      if (overlay !== 'normal') {
        this.rebuildOverlay(world, overlay);
      }
    }
    if (overlay !== this.lastOverlayMode) {
      this.lastOverlayMode = overlay;
      this.rebuildOverlay(world, overlay);
    }

    // 5. Find selected building for transparent roof + interior people view
    let selectedBuilding: Building | null = null;
    if (selection?.kind === 'tile') {
      const [tx, ty] = selection.id.split(',').map(Number);
      selectedBuilding =
        world.buildings.find((b) => b.cells.some((c) => c.x === tx && c.y === ty)) ?? null;
    }
    const interiorOccupants = this.updateSelectedBuildingInterior(world, selectedBuilding);

    // 6. Update dynamic instanced vehicles
    const vehCount = Math.min(world.vehicles.length, 600);
    this.vehicleInstanced.count = vehCount;
    for (let i = 0; i < vehCount; i++) {
      const v = world.vehicles[i];
      const isBus = v.kind === 'bus';
      const isTruck = v.kind === 'truck' || v.kind === 'fire_truck';
      const isMoto = v.kind === 'motorcycle';
      const len = isBus ? 20 : isTruck ? 18 : isMoto ? 8 : 12;
      const wid = isBus ? 7.8 : isTruck ? 7.5 : isMoto ? 3.5 : 6.2;
      const h = isBus ? 7.5 : isTruck ? 8.2 : isMoto ? 4.2 : 5.2;

      this.dummy.position.set(v.x, h * 0.5 + 0.5, v.y);
      this.dummy.rotation.set(0, -v.angle, 0);
      this.dummy.scale.set(len, h, wid);
      this.dummy.updateMatrix();
      this.vehicleInstanced.setMatrixAt(i, this.dummy.matrix);
      this.tmpColor.set(v.color);
      this.vehicleInstanced.setColorAt(i, this.tmpColor);
    }
    this.vehicleInstanced.instanceMatrix.needsUpdate = true;
    if (this.vehicleInstanced.instanceColor) this.vehicleInstanced.instanceColor.needsUpdate = true;

    // 7. Update dynamic instanced outdoor citizens
    let cIdx = 0;
    const outdoorCitizens: Citizen[] = [];
    for (let i = 0; i < world.citizens.length && cIdx < 800; i++) {
      const c = world.citizens[i];
      if (c.insideBuilding || c.inVehicleId || c.ridingSubwayTimer > 0) continue;
      outdoorCitizens.push(c);
      const hs = c.appearance.heightScale;
      this.dummy.position.set(c.x, 3.2 * hs, c.y);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(c.appearance.widthScale, hs, c.appearance.widthScale);
      this.dummy.updateMatrix();
      this.citizenBodyInstanced.setMatrixAt(cIdx, this.dummy.matrix);
      this.tmpColor.set(c.homeless ? '#64748b' : c.shirtColor);
      this.citizenBodyInstanced.setColorAt(cIdx, this.tmpColor);

      this.dummy.position.set(c.x, 7.6 * hs, c.y);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.citizenHeadInstanced.setMatrixAt(cIdx, this.dummy.matrix);
      this.tmpColor.set(c.appearance.skinColor);
      this.citizenHeadInstanced.setColorAt(cIdx, this.tmpColor);
      cIdx++;
    }
    this.citizenBodyInstanced.count = cIdx;
    this.citizenHeadInstanced.count = cIdx;
    this.citizenBodyInstanced.instanceMatrix.needsUpdate = true;
    this.citizenHeadInstanced.instanceMatrix.needsUpdate = true;
    if (this.citizenBodyInstanced.instanceColor) this.citizenBodyInstanced.instanceColor.needsUpdate = true;
    if (this.citizenHeadInstanced.instanceColor) this.citizenHeadInstanced.instanceColor.needsUpdate = true;

    // 8. Update active fire / radiation particles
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

    // 9. Sync Three.js camera and render 3D WebGL frame!
    this.syncCamera(cam);
    this.renderer.render(this.scene, this.camera);

    // 10. Render crisp 2D screen-space HUD labels (Interior occupants, Street citizen labels, District names, Hover tile)
    if (hudCtx) {
      hudCtx.clearRect(0, 0, viewportW, viewportH);

      // District labels when zoomed out
      if (cam.zoom < 1.35) {
        hudCtx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        hudCtx.textAlign = 'center';
        for (const d of world.districts) {
          const p = this.projectToScreen((d.x + 0.5) * TILE_SIZE, 24, (d.y + 0.5) * TILE_SIZE, viewportW, viewportH);
          if (!p.visible || p.sx < -40 || p.sx > viewportW + 40 || p.sy < 30 || p.sy > viewportH - 30) continue;
          const tw = hudCtx.measureText(d.name).width + 12;
          hudCtx.fillStyle = 'rgba(12, 16, 24, 0.72)';
          hudCtx.beginPath();
          hudCtx.roundRect(p.sx - tw * 0.5, p.sy - 9, tw, 18, 6);
          hudCtx.fill();
          hudCtx.fillStyle = '#e2e8f0';
          hudCtx.fillText(d.name, p.sx, p.sy + 4);
        }
      }

      // Transparent-roof building interior occupant labels!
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
          hudCtx.fillStyle = 'rgba(15, 23, 42, 0.88)';
          hudCtx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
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
          hudCtx.fillStyle = 'rgba(15, 23, 42, 0.82)';
          hudCtx.beginPath();
          hudCtx.roundRect(p.sx - tw * 0.5, p.sy - 10, tw, 18, 5);
          hudCtx.fill();
          hudCtx.fillStyle = '#cbd5e1';
          hudCtx.fillText(label, p.sx, p.sy + 3);
        }
      }

      // Close-up outdoor street citizen activity labels (shows "Auf dem Weg zur Schule", etc.)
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

      // Selected citizen / vehicle reticle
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

      // Hover build cursor indicator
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

      // Rumor bubbles in rumor overlay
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
    this.clearGroup(this.buildingsGroup);
    this.clearGroup(this.treesGroup);
    this.clearGroup(this.powerOverheadGroup);
    this.clearGroup(this.overlayGroup);
    this.clearGroup(this.interiorGroup);
    this.clearGroup(this.airplaneGroup);
    this.terrainTexture.dispose();
    this.dayFacadeTex.dispose();
    this.nightFacadeTex.dispose();
    this.vehicleInstanced.geometry.dispose();
    (this.vehicleInstanced.material as THREE.Material).dispose();
    this.citizenBodyInstanced.geometry.dispose();
    (this.citizenBodyInstanced.material as THREE.Material).dispose();
    this.citizenHeadInstanced.geometry.dispose();
    (this.citizenHeadInstanced.material as THREE.Material).dispose();
    this.fireInstanced.geometry.dispose();
    (this.fireInstanced.material as THREE.Material).dispose();
    this.renderer.dispose();
  }
}
