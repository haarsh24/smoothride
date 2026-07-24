import * as THREE from 'three';
import { EnvironmentPreset, LaneState, PlayerBikeState } from '../types';
import { sound } from '../services/audio';

// Road Curve Helper Functions (Continuous S-curves & sweeping mountain turns)
export function getRoadX(z: number): number {
  return Math.sin(z * 0.015) * 14.0 + Math.cos(z * 0.035) * 7.0 + Math.sin(z * 0.006) * 10.0;
}

export function getRoadAngle(z: number): number {
  const delta = 0.5;
  const x1 = getRoadX(z - delta);
  const x2 = getRoadX(z + delta);
  return Math.atan2(x2 - x1, 2 * delta);
}

interface GateData {
  mesh: THREE.Group;
  ringMesh?: THREE.Mesh;
  worldZ: number;
  lateralOffset: number;
  collected: boolean;
}

export class SlowRoadsEngine {
  private container: HTMLElement | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private animFrameId: number | null = null;

  // Lights
  private dirLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;

  // Scene Objects
  private bikeGroup: THREE.Group;
  private wheels: THREE.Mesh[] = [];
  private frontWheelGroups: THREE.Group[] = [];
  private roadGroup: THREE.Group;
  private terrainGroup: THREE.Group;
  private sceneryGroup: THREE.Group;
  private turbines: THREE.Group[] = [];

  // Real Vehicle Physics State
  private targetSteeringInput = 0; // -1.0 (full left) to 1.0 (full right)
  private currentSteeringInput = 0; // smoothed rack position
  private vehicleHeading = 0; // vehicle yaw angle in radians
  private worldZ = 0; // total distance driven along continuous road track
  private laneOffset = 0; // car's lateral offset from road center line (-5.0 to +5.0)

  // Road Curve & Chunks Data
  private chunkLength = 150;
  private numChunks = 8;
  private roadChunks: THREE.Group[] = [];
  private activeChunksZ = 0;

  // Gameplay State
  private bikeState: PlayerBikeState = {
    currentLane: 'center',
    targetX: 0,
    currentX: 0,
    speed: 75, // km/h base
    distance: 0, // km
    timeDriven: 0,
    leanAngle: 0,
    throttle: 0.7,
    isOffRoad: false,
    score: 0,
  };

  private environmentPreset: EnvironmentPreset = 'sunset';
  private cameraPreset: 'chase' | 'close' | 'far' | 'cockpit' = 'chase';

  private onStatsUpdate?: (state: PlayerBikeState) => void;

  // Lane positions (-1 = Left, 0 = Center, +1 = Right)
  private readonly laneWidth = 3.2; // units apart
  private readonly roadHalfWidth = 6.0; // 12 units total road width
  private gates: GateData[] = [];

  constructor() {
    // 1. Scene setup
    this.scene = new THREE.Scene();

    // 2. Camera setup
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);

    // 3. Renderer setup
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Groups
    this.bikeGroup = new THREE.Group();
    this.roadGroup = new THREE.Group();
    this.terrainGroup = new THREE.Group();
    this.sceneryGroup = new THREE.Group();

    this.scene.add(this.bikeGroup);
    this.scene.add(this.roadGroup);
    this.scene.add(this.terrainGroup);
    this.scene.add(this.sceneryGroup);

    // Lights
    this.hemiLight = new THREE.HemisphereLight(0xffeeb1, 0x080820, 0.8);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff0dd, 1.2);
    this.dirLight.position.set(50, 100, -50);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.width = 1024;
    this.dirLight.shadow.mapSize.height = 1024;
    this.dirLight.shadow.camera.near = 0.5;
    this.dirLight.shadow.camera.far = 250;
    this.dirLight.shadow.camera.left = -60;
    this.dirLight.shadow.camera.right = 60;
    this.dirLight.shadow.camera.top = 60;
    this.dirLight.shadow.camera.bottom = -60;
    this.scene.add(this.dirLight);

    // Initial environment setup
    this.applyEnvironment(this.environmentPreset);

    // Build Motorcycle Mesh
    this.buildMotorcycle();

    // Generate initial road chunks
    this.generateInitialTrack();
  }

  public init(container: HTMLElement, onStats?: (state: PlayerBikeState) => void) {
    this.container = container;
    this.onStatsUpdate = onStats;

    const width = container.clientWidth;
    const height = container.clientHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(width, height);
    container.appendChild(this.renderer.domElement);

    window.addEventListener('resize', this.onResize);

    // Start loop
    this.startLoop();
  }

  public destroy() {
    this.stopLoop();
    window.removeEventListener('resize', this.onResize);
    if (this.renderer.domElement && this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
    this.renderer.dispose();
  }

  public setLane(lane: LaneState, throttle: number = 0.7, continuousSteer?: number) {
    this.bikeState.currentLane = lane;
    this.bikeState.throttle = throttle;

    if (continuousSteer !== undefined) {
      // Direct continuous steering wheel control (maps -1.0 left to +1.0 right continuously)
      this.targetSteeringInput = continuousSteer;
      this.bikeState.targetX = continuousSteer * (this.laneWidth * 1.35);
    } else {
      // Fallback discrete lane control
      if (lane === 'left') {
        this.targetSteeringInput = -0.85;
        this.bikeState.targetX = -this.laneWidth;
      } else if (lane === 'right') {
        this.targetSteeringInput = 0.85;
        this.bikeState.targetX = this.laneWidth;
      } else {
        this.targetSteeringInput = 0;
        this.bikeState.targetX = 0;
      }
    }
  }

  public setEnvironment(preset: EnvironmentPreset) {
    this.environmentPreset = preset;
    this.applyEnvironment(preset);
  }

  public setCameraPreset(preset: 'chase' | 'close' | 'far' | 'cockpit') {
    this.cameraPreset = preset;
  }

  private onResize = () => {
    if (!this.container) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private applyEnvironment(preset: EnvironmentPreset) {
    if (preset === 'sunset') {
      // Golden hour Slow Roads classic
      this.scene.background = new THREE.Color(0xfdba74); // Warm peach orange
      this.scene.fog = new THREE.FogExp2(0xfdba74, 0.005);
      this.hemiLight.color.setHex(0xffedd5);
      this.hemiLight.groundColor.setHex(0x78350f);
      this.dirLight.color.setHex(0xffedd5);
      this.dirLight.intensity = 1.3;
      this.dirLight.position.set(60, 80, -100);
    } else if (preset === 'daylight') {
      // Bright crisp azure sky
      this.scene.background = new THREE.Color(0xbae6fd); // Sky blue
      this.scene.fog = new THREE.FogExp2(0xbae6fd, 0.004);
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0x15803d);
      this.dirLight.color.setHex(0xffffff);
      this.dirLight.intensity = 1.5;
      this.dirLight.position.set(40, 120, -40);
    } else if (preset === 'autumn') {
      // Warm terra cotta / amber foliage atmosphere
      this.scene.background = new THREE.Color(0xfed7aa);
      this.scene.fog = new THREE.FogExp2(0xfed7aa, 0.006);
      this.hemiLight.color.setHex(0xffedd5);
      this.hemiLight.groundColor.setHex(0x9a3412);
      this.dirLight.color.setHex(0xfeb272);
      this.dirLight.intensity = 1.2;
      this.dirLight.position.set(80, 60, -60);
    } else if (preset === 'night') {
      // Atmospheric cyberpunk indigo night
      this.scene.background = new THREE.Color(0x0f172a);
      this.scene.fog = new THREE.FogExp2(0x0f172a, 0.008);
      this.hemiLight.color.setHex(0x38bdf8);
      this.hemiLight.groundColor.setHex(0x0284c7);
      this.dirLight.color.setHex(0x818cf8);
      this.dirLight.intensity = 0.6;
      this.dirLight.position.set(30, 90, -50);
    }
  }

  // Build Low-Poly Tesla Cybertruck
  private buildMotorcycle() {
    this.bikeGroup.clear();
    this.wheels = [];

    // Materials
    const stainlessMat = new THREE.MeshStandardMaterial({
      color: 0xc8d1dc, // Cold brushed stainless steel
      roughness: 0.2,
      metalness: 0.92,
      flatShading: true,
    });

    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a, // Dark matte cyber trim
      roughness: 0.8,
      flatShading: true,
    });

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      transmission: 0.7,
      transparent: true,
      opacity: 0.95,
      roughness: 0.1,
      metalness: 0.1,
    });

    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.9,
      flatShading: true,
    });

    const cyberWheelCapMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.3,
      metalness: 0.8,
      flatShading: true,
    });

    const frontLightbarMat = new THREE.MeshBasicMaterial({ color: 0xf0f9ff });
    const tailLightbarMat = new THREE.MeshBasicMaterial({ color: 0xf87171 });

    // 1. Lower Chassis & Base Platform
    const baseGeo = new THREE.BoxGeometry(1.8, 0.45, 3.8);
    const baseMesh = new THREE.Mesh(baseGeo, darkTrimMat);
    baseMesh.position.y = 0.42;
    baseMesh.castShadow = true;
    this.bikeGroup.add(baseMesh);

    // 2. Stainless Steel Wedge Body (Main Lower Panels)
    const bodyGeo = new THREE.BoxGeometry(1.82, 0.65, 3.7);
    const bodyMesh = new THREE.Mesh(bodyGeo, stainlessMat);
    bodyMesh.position.y = 0.85;
    bodyMesh.castShadow = true;
    this.bikeGroup.add(bodyMesh);

    // 3. Iconic Angular Triangular Roof Cabin
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-1.8, 0); // front bonnet point
    roofShape.lineTo(-0.3, 0.85); // apex peak over B-pillar
    roofShape.lineTo(1.8, 0.25); // slanted bed tail
    roofShape.lineTo(1.8, -0.1);
    roofShape.lineTo(-1.8, -0.1);

    const extrudeSettings = {
      steps: 1,
      depth: 1.68,
      bevelEnabled: false,
    };

    const roofGeo = new THREE.ExtrudeGeometry(roofShape, extrudeSettings);
    roofGeo.center();
    roofGeo.rotateY(Math.PI / 2);
    const roofMesh = new THREE.Mesh(roofGeo, stainlessMat);
    roofMesh.position.set(0, 1.42, -0.05);
    roofMesh.castShadow = true;
    this.bikeGroup.add(roofMesh);

    // 4. Armored Glass Canopy
    const glassGeo = new THREE.BoxGeometry(1.58, 0.52, 1.7);
    const glassMesh = new THREE.Mesh(glassGeo, glassMat);
    glassMesh.position.set(0, 1.48, -0.15);
    glassMesh.rotation.x = -0.08;
    this.bikeGroup.add(glassMesh);

    // 5. Front LED Horizon Lightbar
    const frontBarGeo = new THREE.BoxGeometry(1.76, 0.06, 0.08);
    const frontBarMesh = new THREE.Mesh(frontBarGeo, frontLightbarMat);
    frontBarMesh.position.set(0, 1.08, -1.86);
    this.bikeGroup.add(frontBarMesh);

    // Front Headlight Beam Projection
    const headSpot = new THREE.SpotLight(0xe0f2fe, 4.0, 50, Math.PI / 5, 0.4, 1);
    headSpot.position.set(0, 1.08, -1.9);
    headSpot.target.position.set(0, 0, -30);
    this.bikeGroup.add(headSpot);
    this.bikeGroup.add(headSpot.target);

    // 6. Rear Full-Width LED Tail Lightbar
    const tailBarGeo = new THREE.BoxGeometry(1.74, 0.08, 0.08);
    const tailBarMesh = new THREE.Mesh(tailBarGeo, tailLightbarMat);
    tailBarMesh.position.set(0, 1.22, 1.86);
    this.bikeGroup.add(tailBarMesh);

    // 7. 4 Cyber Wheels with Aero Rim Caps
    const wheelPositions = [
      { x: -0.92, y: 0.4, z: -1.15 }, // Front Left
      { x: 0.92, y: 0.4, z: -1.15 },  // Front Right
      { x: -0.92, y: 0.4, z: 1.15 },  // Rear Left
      { x: 0.92, y: 0.4, z: 1.15 },   // Rear Right
    ];

    const wheelRadius = 0.42;
    const wheelWidth = 0.28;
    const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 16);
    tireGeo.rotateZ(Math.PI / 2);

    const capGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.04, 6);
    capGeo.rotateZ(Math.PI / 2);

    this.frontWheelGroups = [];

    wheelPositions.forEach((pos, idx) => {
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(pos.x, pos.y, pos.z);

      const tireMesh = new THREE.Mesh(tireGeo, tireMat);
      tireMesh.castShadow = true;
      wheelGroup.add(tireMesh);

      const capMesh = new THREE.Mesh(capGeo, cyberWheelCapMat);
      wheelGroup.add(capMesh);

      // Black Angular Wheel Well Flares
      const flareGeo = new THREE.BoxGeometry(0.22, 0.48, 0.98);
      const flareMesh = new THREE.Mesh(flareGeo, darkTrimMat);
      flareMesh.position.set(pos.x > 0 ? -0.06 : 0.06, 0.2, 0);
      this.bikeGroup.add(flareMesh);

      this.bikeGroup.add(wheelGroup);
      this.wheels.push(tireMesh);

      if (idx < 2) {
        // Front Left & Front Right wheels turn for steering
        this.frontWheelGroups.push(wheelGroup);
      }
    });

    this.bikeGroup.position.set(0, 0, 0);
  }

  // Generate track and low-poly landscape chunks
  private generateInitialTrack() {
    this.roadChunks = [];
    this.turbines = [];
    this.roadGroup.clear();
    this.terrainGroup.clear();
    this.sceneryGroup.clear();
    this.worldZ = 0;

    for (let i = 0; i < this.numChunks; i++) {
      this.createChunk(i * this.chunkLength);
    }
  }

  private createChunk(startZ: number, existingGroup?: THREE.Group): THREE.Group {
    const chunkGroup = existingGroup || new THREE.Group();
    chunkGroup.clear();
    chunkGroup.userData.startZ = startZ;

    // Grass / Ground color material
    const groundColor =
      this.environmentPreset === 'autumn' ? 0xc2410c : this.environmentPreset === 'night' ? 0x0f172a : 0x15803d;

    const grassMat = new THREE.MeshStandardMaterial({
      color: groundColor,
      flatShading: true,
      roughness: 0.9,
    });

    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x334155, // Dark slate asphalt
      flatShading: true,
      roughness: 0.8,
    });

    const lineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 }); // Golden center lane marker

    // 1. Road Surface (Width 12 units for smooth driving)
    const roadGeo = new THREE.PlaneGeometry(12, this.chunkLength, 1, 14);
    roadGeo.rotateX(-Math.PI / 2);

    const pos = roadGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const zVal = pos.getZ(i); // ranges from -chunkLength/2 to +chunkLength/2
      const absZ = startZ + (this.chunkLength / 2 - zVal);
      const rX = getRoadX(absZ);
      pos.setX(i, pos.getX(i) + rX);
    }
    roadGeo.computeVertexNormals();

    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.position.y = 0.05;
    roadMesh.receiveShadow = true;
    chunkGroup.add(roadMesh);

    // Golden center divider line
    const lineGeo = new THREE.PlaneGeometry(0.35, this.chunkLength, 1, 20);
    lineGeo.rotateX(-Math.PI / 2);
    const lPos = lineGeo.attributes.position;
    for (let i = 0; i < lPos.count; i++) {
      const zVal = lPos.getZ(i);
      const absZ = startZ + (this.chunkLength / 2 - zVal);
      const rX = getRoadX(absZ);
      lPos.setX(i, lPos.getX(i) + rX);
    }
    lineGeo.computeVertexNormals();
    const lineMesh = new THREE.Mesh(lineGeo, lineMat);
    lineMesh.position.y = 0.07;
    chunkGroup.add(lineMesh);

    // White road edge markings
    const edgeLineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    [-1, 1].forEach((side) => {
      const edgeGeo = new THREE.PlaneGeometry(0.25, this.chunkLength, 1, 20);
      edgeGeo.rotateX(-Math.PI / 2);
      const ePos = edgeGeo.attributes.position;
      for (let i = 0; i < ePos.count; i++) {
        const zVal = ePos.getZ(i);
        const absZ = startZ + (this.chunkLength / 2 - zVal);
        const rX = getRoadX(absZ);
        ePos.setX(i, ePos.getX(i) + rX + side * (this.roadHalfWidth - 0.2));
      }
      edgeGeo.computeVertexNormals();
      const edgeMesh = new THREE.Mesh(edgeGeo, edgeLineMat);
      edgeMesh.position.y = 0.07;
      chunkGroup.add(edgeMesh);
    });

    // Spawn 1-2 Gameplay Gates per chunk
    const numGates = 2;
    for (let g = 0; g < numGates; g++) {
      const gateGroup = new THREE.Group();
      const pylonMat = new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        emissive: 0x0891b2,
        emissiveIntensity: 0.8,
        roughness: 0.2,
      });
      const pylonGeo = new THREE.CylinderGeometry(0.18, 0.25, 4.2, 8);
      const leftPylon = new THREE.Mesh(pylonGeo, pylonMat);
      leftPylon.position.set(-1.8, 2.1, 0);
      const rightPylon = new THREE.Mesh(pylonGeo, pylonMat);
      rightPylon.position.set(1.8, 2.1, 0);

      const archBeamGeo = new THREE.BoxGeometry(4.0, 0.3, 0.3);
      const archBeam = new THREE.Mesh(archBeamGeo, pylonMat);
      archBeam.position.set(0, 4.1, 0);
      gateGroup.add(leftPylon, rightPylon, archBeam);

      const ringGeo = new THREE.TorusGeometry(1.2, 0.08, 8, 16);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(0, 2.2, 0);
      gateGroup.add(ring);

      const zOffset = (g + 0.5) * (this.chunkLength / numGates);
      const gateOffset = (Math.random() - 0.5) * 6.5; // within road bounds
      const absZ = startZ + zOffset;
      const rX = getRoadX(absZ);

      gateGroup.position.set(rX + gateOffset, 0, this.chunkLength / 2 - zOffset);
      chunkGroup.add(gateGroup);

      this.gates.push({
        mesh: gateGroup,
        ringMesh: ring,
        worldZ: absZ,
        lateralOffset: gateOffset,
        collected: false,
      });
    }

    // 2. Terrain Hills Mesh (Rolling low poly landscape left & right)
    const terrainGeo = new THREE.PlaneGeometry(180, this.chunkLength, 20, 14);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position;

    for (let i = 0; i < tPos.count; i++) {
      const xVal = tPos.getX(i);
      const zVal = tPos.getZ(i);
      const absZ = startZ + (this.chunkLength / 2 - zVal);
      const rX = getRoadX(absZ);
      const distFromRoad = Math.abs(xVal - rX);

      // Flatten center where road runs
      if (distFromRoad < 14) {
        tPos.setY(i, -0.2);
      } else {
        const height =
          Math.pow(distFromRoad - 14, 1.25) * 0.08 +
          Math.sin(xVal * 0.1) * 3.5 +
          Math.cos(absZ * 0.08) * 4.5;
        tPos.setY(i, height);
      }
    }
    terrainGeo.computeVertexNormals();

    const terrainMesh = new THREE.Mesh(terrainGeo, grassMat);
    terrainMesh.position.y = 0;
    terrainMesh.receiveShadow = true;
    chunkGroup.add(terrainMesh);

    // 3. Low-Poly Trees & Scenery along road edges
    const treeMat = new THREE.MeshStandardMaterial({
      color: this.environmentPreset === 'autumn' ? 0xeab308 : 0x166534,
      flatShading: true,
    });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, flatShading: true });

    const treeTrunkGeo = new THREE.CylinderGeometry(0.2, 0.3, 2, 5);
    const treeTopGeo = new THREE.ConeGeometry(2, 5, 5);

    for (let z = 0; z < this.chunkLength; z += 18) {
      const absZ = startZ + z;
      const rX = getRoadX(absZ);

      [-1, 1].forEach((side) => {
        if (Math.random() > 0.25) {
          const treeGroup = new THREE.Group();
          const treeTrunk = new THREE.Mesh(treeTrunkGeo, trunkMat);
          treeTrunk.position.y = 1;
          treeTrunk.castShadow = true;
          treeGroup.add(treeTrunk);

          const treeTop = new THREE.Mesh(treeTopGeo, treeMat);
          treeTop.position.y = 4;
          treeTop.castShadow = true;
          treeGroup.add(treeTop);

          const offsetX = rX + side * (16 + Math.random() * 25);
          treeGroup.position.set(offsetX, 0, this.chunkLength / 2 - z);
          chunkGroup.add(treeGroup);
        }
      });
    }

    // 4. Wind Turbines on distant rolling hills
    if (Math.random() > 0.4) {
      const turbineGroup = this.createWindTurbine();
      const side = Math.random() > 0.5 ? 1 : -1;
      const rX = getRoadX(startZ + this.chunkLength / 2);
      turbineGroup.position.set(rX + side * (45 + Math.random() * 20), 10, 0);
      chunkGroup.add(turbineGroup);
      this.turbines.push(turbineGroup);
    }

    if (!existingGroup) {
      this.roadGroup.add(chunkGroup);
      this.roadChunks.push(chunkGroup);
    }

    return chunkGroup;
  }

  private createWindTurbine(): THREE.Group {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, flatShading: true });

    // Tower
    const towerGeo = new THREE.CylinderGeometry(0.4, 0.8, 30, 8);
    const tower = new THREE.Mesh(towerGeo, mat);
    tower.position.y = 15;
    group.add(tower);

    // Nacelle
    const nacelleGeo = new THREE.BoxGeometry(1.2, 1.2, 2.5);
    const nacelle = new THREE.Mesh(nacelleGeo, mat);
    nacelle.position.y = 30;
    group.add(nacelle);

    // Blades
    const bladeHub = new THREE.Group();
    bladeHub.position.set(0, 30, -1.3);

    const bladeGeo = new THREE.BoxGeometry(0.3, 12, 0.1);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(bladeGeo, mat);
      blade.position.y = 6;
      const pivot = new THREE.Group();
      pivot.rotation.z = (i * Math.PI * 2) / 3;
      pivot.add(blade);
      bladeHub.add(pivot);
    }

    group.add(bladeHub);
    group.userData = { bladeHub };
    return group;
  }

  // Animation & Rendering Loop
  private startLoop = () => {
    let lastTime = performance.now();

    const loop = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      this.update(dt);
      this.render();

      this.animFrameId = requestAnimationFrame(loop);
    };

    loop();
  };

  private stopLoop() {
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }

  private update(dt: number) {
    // 1. Off-Road State & Precision Speed Curve controlled by Hand Throttle
    this.bikeState.timeDriven += dt;
    const isOffRoad = Math.abs(this.laneOffset) > this.roadHalfWidth;
    this.bikeState.isOffRoad = isOffRoad;

    const baseTargetSpeed = 15 + (this.bikeState.throttle ?? 0.7) * 145; // 15 km/h idle to ~160 km/h max
    const targetSpeed = baseTargetSpeed * (isOffRoad ? 0.55 : 1.0); // 45% off-road grass speed penalty
    this.bikeState.speed += (targetSpeed - this.bikeState.speed) * dt * 2.2;

    const speedMs = (this.bikeState.speed * 1000) / 3600; // convert km/h to m/s
    const moveZ = speedMs * dt;

    // Advance total track driving distance
    this.worldZ += moveZ;
    this.bikeState.distance += (moveZ / 1000); // add to km

    // 2. Real Automobile Steering Kinematics (Ackermann Front-Wheel Lead)
    // Power Steering Rack (Inertial rack movement responding to driver hand steering input)
    const rackSpeed = 5.0;
    this.currentSteeringInput += (this.targetSteeringInput - this.currentSteeringInput) * Math.min(1.0, dt * rackSpeed);

    // Speed-sensitive steering ratio: reduce steering authority at higher speeds
    const speedFactor = 1.0 - 0.35 * Math.min(1, this.bikeState.speed / 160);

    // Front Wheels turn on their Y-axis immediately on steering input
    const maxWheelTurnAngle = 0.52 * speedFactor; // ~30 degrees max wheel angle scaled by speed
    const frontSteerAngle = -this.currentSteeringInput * maxWheelTurnAngle;

    this.frontWheelGroups.forEach((fw) => {
      fw.rotation.y = frontSteerAngle;
    });

    // Target lateral offset relative to road's own centerline
    // Smoothed toward with fixed response rate — never something the curve can out-run
    const targetOffset = this.currentSteeringInput * this.laneWidth * 1.6 * speedFactor;
    this.laneOffset += (targetOffset - this.laneOffset) * Math.min(1.0, dt * 4.0);

    // Soft bounds for grass shoulder (-7.2 to +7.2)
    const maxRoadWidth = 7.2;
    this.laneOffset = Math.max(-maxRoadWidth, Math.min(maxRoadWidth, this.laneOffset));

    // Road tangent rate & angle at current world position for body roll and visual yaw
    const roadX1 = getRoadX(this.worldZ - 0.5);
    const roadX2 = getRoadX(this.worldZ + 0.5);
    const roadTangent = (roadX2 - roadX1) / 1.0;
    const roadAngle = getRoadAngle(this.worldZ);

    // Vehicle Body Yaw: Front nose leads the turn direction relative to road angle
    const steerYawLead = -this.currentSteeringInput * 0.28; // ~16 degrees front nose lead
    const totalCarYaw = roadAngle + steerYawLead;

    // Total Car 3D position
    const roadX = getRoadX(this.worldZ);
    const totalCarX = roadX + this.laneOffset;

    // Realistic Chassis Cornering Body Roll & Suspension Pitch
    const bodyRoll = -this.currentSteeringInput * 0.18 - roadTangent * 0.12;
    const frontDive = Math.abs(frontSteerAngle) * 0.04;

    // Update Car Mesh transform in 3D scene
    this.bikeGroup.position.set(totalCarX, 0, 0);
    this.bikeGroup.rotation.y = totalCarYaw;
    this.bikeGroup.rotation.z = bodyRoll;
    this.bikeGroup.rotation.x = frontDive;

    this.bikeState.currentX = totalCarX;
    this.bikeState.leanAngle = bodyRoll;

    // Update Audio Synthesizer
    sound.updateEngine(this.bikeState.speed / 160, this.bikeState.throttle ?? 0.7);
    sound.updateSteeringSound(this.currentSteeringInput * 1.5);
    sound.setOffRoadRumble(isOffRoad);
    sound.updateAmbientTheme(this.environmentPreset);

    // Gameplay Gates Collection Logic
    this.gates.forEach((gate) => {
      if (!gate.collected) {
        const zDiff = Math.abs(this.worldZ - gate.worldZ);
        const xDiff = Math.abs(this.laneOffset - gate.lateralOffset);
        if (zDiff < 2.0 && xDiff < 2.2) {
          gate.collected = true;
          this.bikeState.score += 100;
          const best = parseInt(localStorage.getItem('smoothride_best_score') || '0', 10);
          if (this.bikeState.score > best) {
            localStorage.setItem('smoothride_best_score', this.bikeState.score.toString());
          }
          sound.playGateChime();
        }
      } else {
        if (gate.mesh.scale.x < 1.8) {
          gate.mesh.scale.addScalar(dt * 3.0);
          gate.mesh.position.y += dt * 4.0;
          if (gate.ringMesh) {
            (gate.ringMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - (gate.mesh.scale.x - 1.0));
            (gate.ringMesh.material as THREE.MeshBasicMaterial).transparent = true;
          }
        } else {
          gate.mesh.visible = false;
        }
      }
    });

    // Spin Wheels & Wind Turbines
    this.wheels.forEach((w) => {
      w.rotation.x += speedMs * dt * 2.5;
    });

    this.turbines.forEach((t) => {
      if (t.userData.bladeHub) {
        t.userData.bladeHub.rotation.z += dt * 0.8;
      }
    });

    // 3. Move Road Chunks along track so track distance this.worldZ passes through 3D Z = 0
    this.roadChunks.forEach((chunk) => {
      const startZ = chunk.userData.startZ;
      chunk.position.z = -(startZ + this.chunkLength / 2 - this.worldZ);
    });

    // Recycle chunk when it passes completely behind the camera
    const firstChunk = this.roadChunks[0];
    if (firstChunk && (this.worldZ - (firstChunk.userData.startZ + this.chunkLength)) > 20) {
      const lastChunk = this.roadChunks[this.roadChunks.length - 1];
      const newStartZ = lastChunk.userData.startZ + this.chunkLength;
      
      // Remove gates from recycled chunk
      this.gates = this.gates.filter((g) => g.worldZ >= firstChunk.userData.startZ + this.chunkLength);

      this.createChunk(newStartZ, firstChunk);
      this.roadChunks.shift();
      this.roadChunks.push(firstChunk);
    }

    // 4. Update Camera position (Smooth third-person chase / cockpit camera looking down road)
    this.updateCamera(dt, totalCarX, totalCarYaw);

    // 5. Notify React UI stats
    if (this.onStatsUpdate) {
      this.onStatsUpdate({ ...this.bikeState });
    }
  }

  private updateCamera(dt: number, carX: number, carYaw: number) {
    const lookAheadDist = 26.0;
    const aheadRoadX = getRoadX(this.worldZ + lookAheadDist);
    const aheadX = aheadRoadX + this.laneOffset * 0.5;

    let targetCamX = carX;
    let targetCamY = 3.6;
    let targetCamZ = 8.5;

    if (this.cameraPreset === 'chase') {
      targetCamX = carX - Math.sin(carYaw) * 1.2;
      targetCamY = 3.6;
      targetCamZ = 8.5;
    } else if (this.cameraPreset === 'close') {
      targetCamX = carX;
      targetCamY = 2.2;
      targetCamZ = 4.8;
    } else if (this.cameraPreset === 'far') {
      targetCamX = carX * 0.6;
      targetCamY = 7.0;
      targetCamZ = 16.0;
    } else if (this.cameraPreset === 'cockpit') {
      targetCamX = carX;
      targetCamY = 1.35;
      targetCamZ = -0.3;
    }

    // Smooth lerp for all camera presets
    this.camera.position.x += (targetCamX - this.camera.position.x) * dt * 5.0;
    this.camera.position.y += (targetCamY - this.camera.position.y) * dt * 5.0;
    this.camera.position.z += (targetCamZ - this.camera.position.z) * dt * 5.0;

    // Subtle off-road camera shake
    if (this.bikeState.isOffRoad) {
      this.camera.position.x += (Math.random() - 0.5) * 0.08;
      this.camera.position.y += (Math.random() - 0.5) * 0.08;
    }

    if (this.cameraPreset === 'cockpit') {
      this.camera.lookAt(aheadRoadX + this.laneOffset, 1.25, -lookAheadDist);
    } else {
      this.camera.lookAt(aheadX, 1.2, -lookAheadDist);
    }
  }

  private render() {
    this.renderer.render(this.scene, this.camera);
  }
}
