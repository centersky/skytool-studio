import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { PhotoBackground } from '../utils/photoStudio';
import type { PhotoCutawayPlane } from './photoStageVisibility';

/** Deterministic authored surface maps; never photographs containing somebody else's car. */
export function detailingSurfacePixels(kind: 'floor' | 'wall', size = 512) {
  const color = new Uint8Array(size * size * 4), height = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = (y * size + x) * 4, u = x / size, v = y / size;
    const noise = ((Math.imul(x + 17, 374761393) ^ Math.imul(y + 53, 668265263)) >>> 0) % 13 - 6;
    let tone: number, relief: number;
    if (kind === 'floor') {
      const tileX = Math.floor(u * 2), tileY = Math.floor(v * 2), px = (u * 2 % 1), py = (v * 2 % 1);
      const edge = Math.min(px, py, 1 - px, 1 - py), rings = Math.max(Math.abs(px - .5), Math.abs(py - .5));
      const ridge = rings * 32 % 1 > .39, base = (tileX + tileY) % 2 ? 116 : 126;
      tone = edge < .012 ? 70 : ridge ? base + noise * .35 : base * .76 + noise * .5;
      relief = edge < .012 ? 72 : ridge ? 150 : 108;
    } else {
      const row = Math.floor(v * 4), bx = (u * 2 + (row % 2) * .5) % 1, by = v * 4 % 1;
      const joint = Math.min(bx, 1 - bx) < .009 || Math.min(by, 1 - by) < .024;
      const grain = Math.sin(x * .087) * Math.cos(y * .071) * 5 + Math.sin((x + y) * .029) * 4;
      tone = joint ? 13 : 33 + noise * 1.8 + grain; relief = joint ? 20 : 120 + noise * 5 + grain * 2;
    }
    const value = Math.round(THREE.MathUtils.clamp(tone, 0, 255));
    color.set([value, value, value, 255], at); height.set([relief, relief, relief, 255], at);
  }
  return { color, height };
}

export function createPhotoStage(background: PhotoBackground) {
  const group = new THREE.Group(); group.name = 'skytool_photo_stage';
  const section = (name: string, normal: PhotoCutawayPlane['normal'], distance: number) => {
    const part = new THREE.Group(); part.name = name; part.userData.photoCutaway = { normal, distance } satisfies PhotoCutawayPlane;
    group.add(part); return part;
  };
  // Planes include the nearest fitted furniture, rather than only the wall surface.
  const back = section('photo_back_wall_set', [0, 0, -1], background === 'garage' ? 4.8 : 6.8);
  const front = section('photo_entrance_set', [0, 0, 1], 5.7);
  const left = section('photo_left_wall_set', [-1, 0, 0], 4.75);
  const right = section('photo_right_wall_set', [1, 0, 0], 3.85);
  const ceilingSet = section('photo_ceiling_set', [0, 1, 0], 3.42);
  let parent: THREE.Group = group;
  const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>();
  const instances: THREE.InstancedMesh[] = [];
  const lights: Array<{ light: THREE.Light; intensity: number }> = [];
  const ownGeometry = <T extends THREE.BufferGeometry>(geometry: T) => { geometries.add(geometry); return geometry; };
  const ownMaterial = <T extends THREE.Material>(material: T) => { materials.add(material); return material; };
  const surface = (color: string, metalness = .05, roughness = .55) => ownMaterial(new THREE.MeshStandardMaterial({ color, metalness, roughness }));
  const steel = surface('#16191D', .55, .34), black = surface('#111418', .12, .62), trim = surface('#42474D', .6, .28);
  const led = ownMaterial(new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 7, 7), toneMapped: false }));
  const warmLed = ownMaterial(new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.65, 3.2), toneMapped: false }));
  const glowMaterials = new Set<THREE.Material>([led, warmLed]);
  const red = surface('#782D2D', .25, .42), silver = surface('#B9BFC5', .78, .22), wood = surface('#80633F', .02, .62);
  const cube = ownGeometry(new THREE.BoxGeometry(1, 1, 1));
  const bevels = new Map<string, THREE.BufferGeometry>();
  const box = (name: string, size: [number, number, number], position: [number, number, number], material: THREE.Material) => {
    const rounded = /cabinet|drawer|workbench|worktop|trolley/.test(name) && Math.min(...size) > .02;
    let geometry: THREE.BufferGeometry = cube;
    if (rounded) {
      const key = size.join(':');
      if (!bevels.has(key)) bevels.set(key, ownGeometry(new RoundedBoxGeometry(...size, 2, Math.min(.018, Math.min(...size) * .2))));
      geometry = bevels.get(key)!;
    }
    const mesh = new THREE.Mesh(geometry, material); mesh.name = name; mesh.position.set(...position); if (!rounded) mesh.scale.set(...size); parent.add(mesh); return mesh;
  };
  const mappedSurface = (kind: 'floor' | 'wall') => {
    const maps = detailingSurfacePixels(kind), make = (data: Uint8Array, color: boolean) => {
      const texture = new THREE.DataTexture(data, 512, 512); texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.magFilter = THREE.LinearFilter;
      texture.minFilter = THREE.LinearMipmapLinearFilter; texture.generateMipmaps = true; texture.needsUpdate = true; textures.add(texture); return texture;
    };
    const roughness = kind === 'floor' ? new Uint8Array(maps.height.length) : null;
    if (roughness) for (let at = 0; at < roughness.length; at += 4) {
      const value = maps.height[at] < 100 ? 210 : 145 + (maps.color[at] % 9);
      roughness.set([value, value, value, 255], at);
    }
    return ownMaterial(new THREE.MeshPhysicalMaterial({ map: make(maps.color, true), bumpMap: make(maps.height, false), roughnessMap: roughness ? make(roughness, false) : null,
      bumpScale: kind === 'floor' ? .0012 : .018, roughness: kind === 'floor' ? .62 : .9, clearcoat: kind === 'floor' ? .25 : 0, clearcoatRoughness: .26, metalness: 0 }));
  };
  const floor = mappedSurface('floor'), wall = mappedSurface('wall');
  floor.map!.repeat.set(16, 18); floor.bumpMap!.repeat.copy(floor.map!.repeat);
  floor.roughnessMap!.repeat.copy(floor.map!.repeat);
  wall.map!.repeat.set(6, 1); wall.bumpMap!.repeat.copy(wall.map!.repeat);
  const floorMesh = new THREE.Mesh(ownGeometry(new THREE.PlaneGeometry(16, 18)), floor); floorMesh.name = 'photo_grating_floor'; floorMesh.rotation.x = -Math.PI / 2; floorMesh.position.y = -.017; floorMesh.receiveShadow = true; group.add(floorMesh);

  const panel = (name: string, width: number, height: number, position: [number, number, number], yaw = 0) => {
    const mesh = new THREE.Mesh(ownGeometry(new THREE.PlaneGeometry(width, height)), wall); mesh.name = name; mesh.position.set(...position); mesh.rotation.y = yaw; parent.add(mesh); return mesh;
  };
  if (background === 'garage') {
    parent = back;
    panel('black_masonry_back', 10, 3.8, [0, 1.88, -5.8]);
    parent = left;
    panel('black_masonry_left', 12, 3.8, [-5, 1.88, .2], Math.PI / 2);
    parent = right;
    panel('black_masonry_right', 12, 3.8, [5, 1.88, .2], -Math.PI / 2);
    parent = front;
    panel('black_masonry_entrance', 10, 3.8, [0, 1.88, 6.1], Math.PI);
    const shutter = surface('#343A40', .32, .48);
    box('sectional_garage_door', [6.4, 3.12, .075], [0, 1.56, 6.02], shutter);
    for (const y of [.52, 1.04, 1.56, 2.08, 2.6]) box('garage_door_seam', [6.38, .018, .014], [0, y, 5.972], steel);
    for (const x of [-3.28, 3.28]) box('garage_door_rail', [.08, 3.3, .09], [x, 1.65, 5.96], trim);
    box('entrance_light_channel', [6.8, .08, .08], [0, 3.4, 5.96], trim);
    box('entrance_led_strip', [6.65, .032, .025], [0, 3.39, 5.9], led);
    parent = ceilingSet;
    const ceiling = box('dark_ceiling', [10, .12, 12], [0, 3.86, .2], black); ceiling.material = ownMaterial(new THREE.MeshStandardMaterial({ color: '#101113', roughness: .95, side: THREE.FrontSide }));
    for (const x of [-4.9, 4.9]) { parent = x < 0 ? left : right; box('wall_skirting', [.055, .12, 12], [x, .04, .2], steel); }
    parent = back;
    box('wall_skirting_back', [10, .12, .045], [0, .04, -5.74], steel);

    // Real tube meshes: these exact fixtures also appear in the reflection capture.
    const tubeGeo = ownGeometry(new THREE.CylinderGeometry(.018, .018, 1, 8));
    const casingGeo = ownGeometry(new THREE.CylinderGeometry(.032, .032, 1, 8));
    const edges: Array<[THREE.Vector3, THREE.Vector3]> = [], seen = new Set<string>();
    const addEdge = (a: THREE.Vector3, b: THREE.Vector3) => {
      const key = [a.toArray().map(v => v.toFixed(3)).join(','), b.toArray().map(v => v.toFixed(3)).join(',')].sort().join('|');
      if (!seen.has(key)) { seen.add(key); edges.push([a, b]); }
    };
    const radius = .62, spacing = Math.sqrt(3) * radius;
    for (let row = 0; row < 5; row++) for (let column = 0; column < 5; column++) {
      const cx = (column - 2) * spacing + (row % 2) * spacing / 2 - spacing / 4, cz = (row - 2) * 1.5 * radius;
      const vertices = Array.from({ length: 6 }, (_, index) => new THREE.Vector3(cx + radius * Math.cos(Math.PI / 6 + index * Math.PI / 3), 3.57, cz + radius * Math.sin(Math.PI / 6 + index * Math.PI / 3)));
      for (let index = 0; index < 6; index++) addEdge(vertices[index], vertices[(index + 1) % 6]);
    }
    const border = [[-3.3, -2.65], [3.3, -2.65], [3.3, 2.65], [-3.3, 2.65]].map(([x, z]) => new THREE.Vector3(x, 3.57, z));
    for (let index = 0; index < 4; index++) addEdge(border[index], border[(index + 1) % 4]);
    const tubes = new THREE.InstancedMesh(tubeGeo, led, edges.length), casings = new THREE.InstancedMesh(casingGeo, trim, edges.length), dummy = new THREE.Object3D(), yAxis = new THREE.Vector3(0, 1, 0);
    tubes.name = 'honeycomb_ceiling_leds'; casings.name = 'honeycomb_ceiling_housings';
    edges.forEach(([a, b], index) => {
      dummy.position.copy(a).add(b).multiplyScalar(.5); dummy.quaternion.setFromUnitVectors(yAxis, b.clone().sub(a).normalize()); dummy.scale.set(1, a.distanceTo(b), 1); dummy.updateMatrix(); tubes.setMatrixAt(index, dummy.matrix);
      dummy.position.y += .025; dummy.updateMatrix(); casings.setMatrixAt(index, dummy.matrix);
    });
    ceilingSet.add(casings, tubes);
    instances.push(casings, tubes);
    const wallLedGeo = ownGeometry(new THREE.PlaneGeometry(1, .036));
    const bar = (name: string, a: THREE.Vector3, b: THREE.Vector3, material: THREE.Material = led) => {
      // Wall-mounted diffusers face the room, like the masonry itself. From an
      // outside/cutaway camera they must not become floating foreground tubes.
      const direction = b.clone().sub(a).normalize(), normal = new THREE.Vector3(a.x < 0 ? 1 : -1, 0, 0);
      const up = new THREE.Vector3().crossVectors(normal, direction);
      const mesh = new THREE.Mesh(wallLedGeo, material); mesh.name = name; mesh.position.copy(a).add(b).multiplyScalar(.5);
      mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(direction, up, normal)); mesh.scale.x = a.distanceTo(b); left.add(mesh); return mesh;
    };
    for (const [diamond, z] of [-2.1, -.5, 1.1].entries()) {
      const fixture = new THREE.Group(); fixture.name = `wall_diamond_${diamond}`; fixture.userData.photoFixture = true; left.add(fixture);
      const points = [[.98, z], [1.78, z + .8], [2.58, z], [1.78, z - .8]].map(([y, depth]) => new THREE.Vector3(-4.93, y, depth));
      for (let index = 0; index < 4; index++) fixture.attach(bar('wall_diamond_led', points[index], points[(index + 1) % 4]));
    }

    const door = surface('#D0D1CF', .03, .62);
    box('service_door_frame', [1.13, 2.48, .11], [-3.9, 1.23, -5.72], trim);
    box('white_service_door', [.96, 2.3, .1], [-3.9, 1.16, -5.64], door);
    box('door_inset', [.79, 1.95, .025], [-3.9, 1.24, -5.577], door);
    box('door_handle', [.16, .025, .07], [-3.55, 1.05, -5.53], silver);
    for (const x of [-2.7, 3.7]) {
      box('tall_tool_cabinet', [.87, 2.38, .62], [x, 1.19, -5.42], steel);
      for (const sign of [-1, 1]) { box('cabinet_door', [.414, 2.28, .025], [x + sign * .214, 1.2, -5.085], black); box('cabinet_handle', [.014, .42, .025], [x + sign * .035, 1.25, -5.06], trim); }
    }
    box('workbench_base', [4.5, .91, .66], [.5, .455, -5.39], steel);
    box('oak_worktop', [4.6, .065, .73], [.5, .945, -5.35], wood);
    box('tool_pegboard', [4.5, 1.05, .035], [.5, 1.56, -5.68], black);
    for (let column = 0; column < 5; column++) {
      const x = -1.28 + column * .89;
      for (let drawer = 0; drawer < 5; drawer++) {
        box('tool_drawer', [.85, .145, .035], [x, .16 + drawer * .158, -5.04], black);
        box('drawer_handle', [.63, .012, .018], [x, .208 + drawer * .158, -5.015], trim);
      }
      box('upper_cabinet', [.85, .44, .39], [x, 2.32, -5.45], steel);
      box('cabinet_red_trim', [.7, .009, .016], [x, 2.13, -5.238], red);
      box('cabinet_brushed_handle', [.56, .018, .025], [x, 2.15, -5.23], silver);
    }
    box('under_cabinet_diffuser', [4.4, .018, .025], [.5, 2.08, -5.21], warmLed);
    const counterLight = new THREE.RectAreaLight('#FFF1DD', 1.4, 4.3, .28); counterLight.position.set(.5, 2.065, -5.23); counterLight.lookAt(.5, .95, -5.35); group.add(counterLight); lights.push({ light: counterLight, intensity: 1.4 });
    const bottleGeo = ownGeometry(new THREE.CylinderGeometry(.045, .05, .2, 12)), capGeo = ownGeometry(new THREE.CylinderGeometry(.023, .023, .04, 10));
    for (let index = 0; index < 8; index++) {
      const bottle = new THREE.Mesh(bottleGeo, index % 3 ? surface('#ABB5A0', .01, .28) : red); bottle.name = 'detailing_bottle'; bottle.position.set(-1.3 + index * .16, 1.075, -5.3); back.add(bottle);
      const cap = new THREE.Mesh(capGeo, black); cap.position.copy(bottle.position).add(new THREE.Vector3(0, .12, 0)); back.add(cap);
    }
    box('microfiber_towels', [.27, .035, .21], [1.7, 1.0, -5.25], surface('#B9A84D', 0, .95));
    box('rear_light_channel', [4.6, .085, .07], [.5, 3.26, -5.7], trim);
    box('rear_wall_led_strip', [4.45, .034, .025], [.5, 3.25, -5.65], led);
    parent = right;
    box('tool_trolley', [.55, .75, .5], [4.2, .43, -3.65], red);
    for (const y of [.22, .44, .66]) box('trolley_handle', [.38, .016, .035], [4.2, y, -3.378], silver);
    const wheelGeo = ownGeometry(new THREE.CylinderGeometry(.068, .068, .035, 12));
    for (const x of [3.99, 4.41]) for (const z of [-3.83, -3.47]) { const wheel = new THREE.Mesh(wheelGeo, black); wheel.rotation.z = Math.PI / 2; wheel.position.set(x, .06, z); right.add(wheel); }
    // Low inspection ramps/grates outside the tyre footprint.
    parent = group;
    for (const x of [-2.4, 2.4]) box('floor_drain', [.09, .014, 7], [x, -.008, 0], black);
  } else {
    parent = back;
    floor.map = null; floor.bumpMap = null; floor.roughnessMap = null; floor.color.set('#20252D'); floor.roughness = .55;
    panel('studio_backdrop', 16, 6, [0, 2.98, -7]);
    for (const x of [-4.5, 4.5]) box('studio_softbox', [.1, 4.8, .025], [x, 2.5, -6.9], led);
  }

  const area = (name: string, intensity: number, width: number, height: number, position: [number, number, number], target: [number, number, number]) => {
    const light = new THREE.RectAreaLight('#FFFFFF', intensity, width, height); light.name = name; light.position.set(...position); light.lookAt(...target); group.add(light); lights.push({ light, intensity });
  };
  area('overhead_photo_softbox', 1.7, 7, 6, [0, 3.45, 0], [0, 0, 0]);
  area('left_photo_fill', 1, 6, 2.2, [-4.65, 1.9, .5], [0, 1, 0]);
  area('right_photo_fill', .75, 6, 2.2, [4.65, 1.9, .5], [0, 1, 0]);
  area('front_photo_fill', .8, 5, 2, [0, 2.5, 5.3], [0, 1, 0]);
  area('rear_photo_softbox', 1.05, 4.4, 1.7, [0, 2.65, -4.65], [0, 1.05, 0]);
  const key = new THREE.DirectionalLight('#FFFFFF', .7); key.name = 'photo_shadow_key'; key.position.set(-3, 7, 4); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { near: .1, far: 20, left: -5, right: 5, top: 5, bottom: -5 });
  key.shadow.bias = -.00015; key.shadow.normalBias = .012; key.shadow.radius = 4; group.add(key, key.target); lights.push({ light: key, intensity: .7 });
  const ambient = new THREE.HemisphereLight('#FFFFFF', '#2A2C30', .17); group.add(ambient); lights.push({ light: ambient, intensity: .17 });
  let disposed = false;
  return { group, floor: floorMesh, reflective: background === 'garage', glowMaterials, color: '#101215', setLight: (strength: number) => {
    led.color.setScalar(7 * strength);
    warmLed.color.setRGB(4 * strength, 3.65 * strength, 3.2 * strength);
    for (const entry of lights) entry.light.intensity = entry.intensity * strength;
  }, setAnisotropy: (value: number) => { for (const texture of textures) { texture.anisotropy = value; texture.needsUpdate = true; } }, dispose: () => {
    if (disposed) return; disposed = true; group.removeFromParent();
    for (const light of lights) if (light.light instanceof THREE.DirectionalLight) light.light.shadow.dispose();
    for (const instance of instances) instance.dispose();
    for (const geometry of geometries) geometry.dispose(); for (const material of materials) material.dispose(); for (const texture of textures) texture.dispose();
  } };
}
