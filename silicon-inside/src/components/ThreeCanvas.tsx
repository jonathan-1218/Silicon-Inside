import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  ComponentType,
  BJTParameters,
  DiodeParameters,
  BJTOutputs,
  DiodeOutputs,
  RegionChip,
} from '../types';

interface ThreeCanvasProps {
  componentType: ComponentType;
  bjtParams: BJTParameters;
  diodeParams: DiodeParameters;
  bjtOutputs: BJTOutputs;
  diodeOutputs: DiodeOutputs;
  dissectionValue: number; // 0 (full) to 1 (midline/cut)
  carrierAnimation: boolean;
  selectedRegion: RegionChip;
  onToggleCarrierAnimation: () => void;
  onDissectionChange: (val: number) => void;
}

export const ThreeCanvas: React.FC<ThreeCanvasProps> = ({
  componentType,
  bjtParams,
  diodeParams,
  bjtOutputs,
  diodeOutputs,
  dissectionValue,
  carrierAnimation,
  selectedRegion,
  onToggleCarrierAnimation,
  onDissectionChange,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const clippingPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(0, 0, -1), 10));

  // Dynamic references to meshes for updates
  const bjtGroupRef = useRef<THREE.Group | null>(null);
  const diodeGroupRef = useRef<THREE.Group | null>(null);
  const carrierInstancedMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const particleDataRef = useRef<
    Array<{
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      isRecombining: boolean;
    }>
  >([]);

  // Materials refs for highlight effects
  const materialsRef = useRef<{ [key: string]: THREE.MeshStandardMaterial }>({});

  // Setup Three.js scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    // 1. Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d0a0e);
    sceneRef.current = scene;

    // Grid helper subtle
    const grid = new THREE.GridHelper(20, 20, 0x322836, 0x1f1a21);
    grid.position.y = -2;
    scene.add(grid);

    // 2. Camera
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(4, 3, 5);

    // 3. Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.localClippingEnabled = true; // Enable local clipping for dissection
    rendererRef.current = renderer;

    container.appendChild(renderer.domElement);

    // 4. OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 + 0.1; // allow slight under-view
    controlsRef.current = controls;

    // 5. Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 1.2);
    dirLight1.position.set(5, 8, 5);
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0xc87941, 0.5); // copper fill light
    dirLight2.position.set(-5, -2, -5);
    scene.add(dirLight2);

    // Common Clipping Plane setup
    // Constant ranges from 2.5 (fully unclipped) to 0.0 (sliced at Z=0 midline)
    const clippingPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 2.5);
    clippingPlaneRef.current = clippingPlane;

    // Common Materials
    const nTypeMat = new THREE.MeshStandardMaterial({
      color: 0x4a7fb5, // Cool blue
      roughness: 0.3,
      metalness: 0.1,
      clippingPlanes: [clippingPlane],
      clipShadows: true,
    });

    const pTypeMat = new THREE.MeshStandardMaterial({
      color: 0xb5504a, // Warm red
      roughness: 0.3,
      metalness: 0.1,
      clippingPlanes: [clippingPlane],
      clipShadows: true,
    });

    const copperMat = new THREE.MeshStandardMaterial({
      color: 0xc87941, // Copper
      roughness: 0.2,
      metalness: 0.8,
      clippingPlanes: [clippingPlane],
    });

    const depletionMat = new THREE.MeshStandardMaterial({
      color: 0x8b6fd4, // Violet
      roughness: 0.1,
      transparent: true,
      opacity: 0.65,
      clippingPlanes: [clippingPlane],
    });

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x1f1a21,
      roughness: 0.5,
      transparent: true,
      opacity: 0.35,
      clippingPlanes: [clippingPlane],
    });

    materialsRef.current = {
      nType: nTypeMat,
      pType: pTypeMat,
      copper: copperMat,
      depletion: depletionMat,
      body: bodyMat,
    };

    // ==========================================
    // BUILD BJT SCENE GROUP
    // ==========================================
    const bjtGroup = new THREE.Group();

    // 1. Emitter Slab (N-Type) - Left/X-negative side
    // Width: 1.5, Height: 1.2, Depth: 1.2
    const emitterGeo = new THREE.BoxGeometry(1.5, 1.2, 1.2);
    const emitterMesh = new THREE.Mesh(emitterGeo, nTypeMat);
    emitterMesh.position.set(-1.05, 0, 0);
    emitterMesh.name = 'Emitter';
    bjtGroup.add(emitterMesh);

    // 2. Base Slab (P-Type) - Center, thin ~ 15% width (0.3)
    const baseGeo = new THREE.BoxGeometry(0.3, 1.2, 1.2);
    const baseMesh = new THREE.Mesh(baseGeo, pTypeMat);
    baseMesh.position.set(0, 0, 0);
    baseMesh.name = 'Base';
    bjtGroup.add(baseMesh);

    // 3. Collector Slab (N-Type) - Right/X-positive side
    const collectorGeo = new THREE.BoxGeometry(1.5, 1.2, 1.2);
    const collectorMesh = new THREE.Mesh(collectorGeo, nTypeMat);
    collectorMesh.position.set(1.05, 0, 0);
    collectorMesh.name = 'Collector';
    bjtGroup.add(collectorMesh);

    // 4. Copper Terminals (Cylinders) rising from top face (Y = +0.6)
    const terminalGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.5, 16);
    
    // Emitter Terminal
    const emitterTerminal = new THREE.Mesh(terminalGeo, copperMat);
    emitterTerminal.position.set(-1.05, 0.85, 0);
    bjtGroup.add(emitterTerminal);

    // Base Terminal
    const baseTerminal = new THREE.Mesh(terminalGeo, copperMat);
    baseTerminal.position.set(0, 0.85, 0);
    bjtGroup.add(baseTerminal);

    // Collector Terminal
    const collectorTerminal = new THREE.Mesh(terminalGeo, copperMat);
    collectorTerminal.position.set(1.05, 0.85, 0);
    bjtGroup.add(collectorTerminal);

    // Contact Pad plates
    const padGeo = new THREE.BoxGeometry(0.4, 0.05, 0.4);
    const padE = new THREE.Mesh(padGeo, copperMat);
    padE.position.set(-1.05, 0.625, 0);
    bjtGroup.add(padE);

    const padB = new THREE.Mesh(padGeo, copperMat);
    padB.position.set(0, 0.625, 0);
    bjtGroup.add(padB);

    const padC = new THREE.Mesh(padGeo, copperMat);
    padC.position.set(1.05, 0.625, 0);
    bjtGroup.add(padC);

    bjtGroupRef.current = bjtGroup;
    scene.add(bjtGroup);

    // ==========================================
    // BUILD DIODE SCENE GROUP
    // ==========================================
    const diodeGroup = new THREE.Group();

    // Cylindrical outer body
    const diodeBodyGeo = new THREE.CylinderGeometry(0.8, 0.8, 3.2, 32);
    diodeBodyGeo.rotateZ(Math.PI / 2);
    const diodeBody = new THREE.Mesh(diodeBodyGeo, bodyMat);
    diodeGroup.add(diodeBody);

    // Anode P-Type Slab
    const pDiodeGeo = new THREE.BoxGeometry(1.2, 1.0, 1.0);
    const pDiodeMesh = new THREE.Mesh(pDiodeGeo, pTypeMat);
    pDiodeMesh.position.set(-0.8, 0, 0);
    pDiodeMesh.name = 'Anode (P)';
    diodeGroup.add(pDiodeMesh);

    // Cathode N-Type Slab
    const nDiodeGeo = new THREE.BoxGeometry(1.2, 1.0, 1.0);
    const nDiodeMesh = new THREE.Mesh(nDiodeGeo, nTypeMat);
    nDiodeMesh.position.set(0.8, 0, 0);
    nDiodeMesh.name = 'Cathode (N)';
    diodeGroup.add(nDiodeMesh);

    // Depletion Region Violet Slab
    const depletionGeo = new THREE.BoxGeometry(0.2, 1.05, 1.05);
    const depletionMesh = new THREE.Mesh(depletionGeo, depletionMat);
    depletionMesh.position.set(0, 0, 0);
    depletionMesh.name = 'Depletion Region';
    diodeGroup.add(depletionMesh);

    // Metal Leads
    const leadGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.2, 16);
    leadGeo.rotateZ(Math.PI / 2);

    const leadP = new THREE.Mesh(leadGeo, copperMat);
    leadP.position.set(-1.8, 0, 0);
    diodeGroup.add(leadP);

    const leadN = new THREE.Mesh(leadGeo, copperMat);
    leadN.position.set(1.8, 0, 0);
    diodeGroup.add(leadN);

    diodeGroupRef.current = diodeGroup;
    diodeGroup.visible = false; // Initial component is BJT
    scene.add(diodeGroup);

    // ==========================================
    // INSTANCED MESH CARRIERS (ELECTRONS / HOLES)
    // ==========================================
    const particleCount = 300;
    const particleGeo = new THREE.SphereGeometry(0.035, 8, 8);
    const particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const carrierInstancedMesh = new THREE.InstancedMesh(particleGeo, particleMat, particleCount);
    carrierInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    // Initialize particle data positions
    const pData: Array<{
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      isRecombining: boolean;
    }> = [];

    const dummy = new THREE.Object3D();

    for (let i = 0; i < particleCount; i++) {
      // BJT range: Emitter x = -1.8 to Collector x = 1.8
      const x = (Math.random() - 0.5) * 3.6;
      const y = (Math.random() - 0.5) * 0.9;
      const z = (Math.random() - 0.5) * 0.9;
      const isRecombining = Math.random() < 0.015; // 1.5% recombination rate

      pData.push({ x, y, z, vx: 0.02, vy: 0, isRecombining });

      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      carrierInstancedMesh.setMatrixAt(i, dummy.matrix);
    }
    carrierInstancedMesh.instanceMatrix.needsUpdate = true;
    particleDataRef.current = pData;
    carrierInstancedMeshRef.current = carrierInstancedMesh;
    scene.add(carrierInstancedMesh);

    // ==========================================
    // RESIZE OBSERVER
    // ==========================================
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const newWidth = entry.contentRect.width;
        const newHeight = entry.contentRect.height;
        if (newWidth > 0 && newHeight > 0) {
          camera.aspect = newWidth / newHeight;
          camera.updateProjectionMatrix();
          renderer.setSize(newWidth, newHeight);
        }
      }
    });

    resizeObserver.observe(container);

    // ==========================================
    // ANIMATION LOOP
    // ==========================================
    let animationFrameId: number;

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);

      controls.update();

      // Update Carrier Particles if enabled
      if (carrierInstancedMeshRef.current && carrierAnimation) {
        const mesh = carrierInstancedMeshRef.current;
        mesh.visible = true;
        const particles = particleDataRef.current;
        const dummyObj = new THREE.Object3D();

        // Determine particle speed based on active component & outputs
        let speedMultiplier = 1;
        if (componentType === 'bjt') {
          speedMultiplier = Math.max(0.05, bjtOutputs.ic / 10); // scale with Ic
        } else {
          speedMultiplier = Math.max(0.05, Math.abs(diodeOutputs.current) / 5);
        }

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];

          if (componentType === 'bjt') {
            // Emitter (-1.8) -> Collector (+1.8)
            p.x += 0.015 * speedMultiplier;

            // Base contact recombination diversion at Base region (x approx [-0.15, 0.15])
            if (p.isRecombining && p.x > -0.15 && p.x < 0.15) {
              p.y += 0.02; // move upward to base contact
            }

            // Reset particle when out of bounds
            if (p.x > 1.8 || p.y > 0.8) {
              p.x = -1.8;
              p.y = (Math.random() - 0.5) * 0.9;
              p.z = (Math.random() - 0.5) * 0.9;
              p.isRecombining = Math.random() < 0.015;
            }
          } else {
            // Diode carrier flow
            // Forward bias: P (-1.4) -> N (+1.4)
            if (diodeOutputs.operatingRegion === 'Forward Bias') {
              p.x += 0.02 * speedMultiplier;
              if (p.x > 1.4) {
                p.x = -1.4;
                p.y = (Math.random() - 0.5) * 0.8;
                p.z = (Math.random() - 0.5) * 0.8;
              }
            } else if (diodeOutputs.operatingRegion === 'Reverse Bias' || diodeOutputs.operatingRegion === 'Breakdown') {
              // Minimal leakage flow
              p.x -= 0.005;
              if (p.x < -1.4) {
                p.x = 1.4;
                p.y = (Math.random() - 0.5) * 0.8;
                p.z = (Math.random() - 0.5) * 0.8;
              }
            } else {
              // Zero bias: random drift
              p.x += (Math.random() - 0.5) * 0.002;
              p.y += (Math.random() - 0.5) * 0.002;
            }
          }

          dummyObj.position.set(p.x, p.y, p.z);
          dummyObj.updateMatrix();
          mesh.setMatrixAt(i, dummyObj.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
      } else if (carrierInstancedMeshRef.current) {
        carrierInstancedMeshRef.current.visible = false;
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animationFrameId);
      resizeObserver.disconnect();
      if (renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []); // Run once on mount

  // Handle Component Switch (BJT vs Diode)
  useEffect(() => {
    if (bjtGroupRef.current && diodeGroupRef.current) {
      if (componentType === 'bjt') {
        bjtGroupRef.current.visible = true;
        diodeGroupRef.current.visible = false;
      } else {
        bjtGroupRef.current.visible = false;
        diodeGroupRef.current.visible = true;
      }
    }
  }, [componentType]);

  // Handle Dissection Slider Plane Constant Update
  useEffect(() => {
    if (clippingPlaneRef.current) {
      // Dissection value: 0 -> plane constant = 2.5 (no cut), 1 -> constant = 0.0 (sliced at midline Z=0)
      const planeConstant = 2.5 * (1 - dissectionValue);
      clippingPlaneRef.current.constant = planeConstant;
    }
  }, [dissectionValue]);

  // Handle Dynamic Diode Depletion Region Scaling
  useEffect(() => {
    if (diodeGroupRef.current && componentType === 'diode') {
      const depletionMesh = diodeGroupRef.current.getObjectByName('Depletion Region');
      if (depletionMesh) {
        // Base width is 0.2, scales with diodeOutputs.depletionWidthFactor (0.2x to 3.0x)
        const scaleX = Math.max(0.1, Math.min(3.0, diodeOutputs.depletionWidthFactor));
        depletionMesh.scale.set(scaleX, 1, 1);
      }
    }
  }, [diodeOutputs.depletionWidthFactor, componentType]);

  // Handle Selected Region Highlighting
  useEffect(() => {
    const mats = materialsRef.current;
    if (!mats) return;

    // Reset default colors
    mats.nType.emissive.setHex(0x000000);
    mats.pType.emissive.setHex(0x000000);
    mats.depletion.emissive.setHex(0x000000);

    if (!selectedRegion) return;

    if (selectedRegion === 'Emitter' || selectedRegion === 'Cathode (N)') {
      mats.nType.emissive.setHex(0x1a3a5e);
    } else if (selectedRegion === 'Base' || selectedRegion === 'Anode (P)') {
      mats.pType.emissive.setHex(0x5e1a1a);
    } else if (selectedRegion === 'Collector') {
      mats.nType.emissive.setHex(0x1a3a5e);
    } else if (selectedRegion === 'Depletion Region' || selectedRegion === 'B-E Junction' || selectedRegion === 'B-C Junction' || selectedRegion === 'P-N Junction') {
      mats.depletion.emissive.setHex(0x3a2060);
    }
  }, [selectedRegion]);

  return (
    <div className="relative w-full h-full bg-[#0D0A0E] overflow-hidden flex flex-col">
      {/* Top Left Engine Active Overlay */}
      <div className="absolute top-5 left-5 z-10 flex gap-3 items-center pointer-events-none">
        <div className="bg-[#1F1A21]/90 backdrop-blur border border-white/10 px-3 py-1.5 rounded text-[10px] font-mono flex items-center gap-2 shadow-lg">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          ENGINE ACTIVE
        </div>
        <div className="text-[10px] opacity-40 uppercase tracking-widest font-mono text-[#EDE6E0]">
          {componentType === 'bjt' ? 'NPN_BJT_3D_MODEL' : 'DIODE_PN_JUNCTION'}
        </div>
      </div>

      {/* Main 3D Canvas Mount Point */}
      <div ref={mountRef} className="w-full flex-1 cursor-grab active:cursor-grabbing" />

      {/* Viewport Floating 3D Region Overlay Badges */}
      <div className="absolute top-5 right-5 z-10 flex flex-col gap-1.5 text-[10px] font-mono pointer-events-none bg-[#1F1A21]/80 backdrop-blur p-2.5 rounded border border-white/10">
        <div className="text-[9px] uppercase tracking-wider text-[#C87941] font-bold mb-1">Region Legend</div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#4A7FB5]"></span>
          <span>N-type Silicon</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#B5504A]"></span>
          <span>P-type Silicon</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#8B6FD4]"></span>
          <span>Depletion Layer</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#C87941]"></span>
          <span>Copper Contacts</span>
        </div>
      </div>

      {/* Bottom Viewport Dissection & View Controls Bar */}
      <div className="h-20 px-6 flex items-center justify-between bg-[#151016]/90 border-t border-white/5 backdrop-blur z-10">
        {/* Dissection Slider */}
        <div className="flex flex-col gap-1.5 w-72">
          <div className="flex justify-between text-[10px] uppercase tracking-widest opacity-60 font-semibold text-[#EDE6E0]">
            <span>Dissection Plane</span>
            <span className="font-mono text-[#C87941]">
              Z: {(dissectionValue * 1.5).toFixed(2)} mm
            </span>
          </div>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={dissectionValue}
            onChange={(e) => onDissectionChange(parseFloat(e.target.value))}
            className="w-full accent-[#C87941] cursor-pointer h-1.5 bg-white/10 rounded-lg"
          />
        </div>

        {/* Carrier Toggle Button */}
        <div className="flex gap-3">
          <button
            onClick={onToggleCarrierAnimation}
            className={`px-4 py-2 border rounded text-[10px] uppercase font-bold tracking-widest transition-all ${
              carrierAnimation
                ? 'border-[#C87941] text-[#C87941] bg-[#C87941]/10'
                : 'border-white/20 text-white/40 hover:text-white/70'
            }`}
          >
            Carrier Animation: {carrierAnimation ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>
    </div>
  );
};
