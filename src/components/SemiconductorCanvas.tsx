import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ComponentType, BJTOutputs, DiodeOutputs, MOSFETOutputs } from '../types';

interface CanvasProps {
  component: ComponentType;
  bjtOutputs: BJTOutputs;
  diodeOutputs: DiodeOutputs;
  mosfetOutputs: MOSFETOutputs;
  dissectionValue: number; // 0 to 1
  onDissectionChange: (val: number) => void;
  carrierAnimationEnabled: boolean;
  onToggleCarriers: () => void;
  autoOrbitEnabled: boolean;
  onToggleAutoOrbit: () => void;
  selectedRegion: string | null;
  onSelectRegion: (region: string | null) => void;
}

const CARRIER_COUNT = 300;

// Real base-width modulation over the Vce slider range is only ~14%, which is invisible on a
// 0.2-unit base. Exaggerate it for teaching; lower the gain for a physically literal render.
const BASE_MODULATION_GAIN = 3;

// Diode current spans ~1e-12 A (leakage) to 0.5 A (clamped forward), so anything visual driven
// by it has to be log-scaled or the whole useful range collapses to "off". Returns 0..1.
const diodeDrive = (amps: number) =>
  Math.min(1, Math.max(0, (Math.log10(Math.max(1e-12, Math.abs(amps))) + 12) / 12));

export const SemiconductorCanvas: React.FC<CanvasProps> = ({
  component,
  bjtOutputs,
  diodeOutputs,
  mosfetOutputs,
  dissectionValue,
  onDissectionChange,
  carrierAnimationEnabled,
  onToggleCarriers,
  autoOrbitEnabled,
  onToggleAutoOrbit,
  selectedRegion,
  onSelectRegion,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const clippingPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(0, 0, 1), 2.0));

  // Animation refs for particle systems
  const animFrameRef = useRef<number | null>(null);
  const electronMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const holeMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const autoOrbitRef = useRef<boolean>(autoOrbitEnabled);

  useEffect(() => {
    autoOrbitRef.current = autoOrbitEnabled;
  }, [autoOrbitEnabled]);

  const electronDataRef = useRef<Array<{ x: number; y: number; z: number; isBaseRecombination?: boolean }>>([]);
  const holeDataRef = useRef<Array<{ x: number; y: number; z: number }>>([]);

  // Region meshes reference for hover/click highlighting
  const regionMeshesRef = useRef<{ [key: string]: THREE.Mesh }>({});

  // Setup 3D Scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    // 1. Scene setup with deep indigo-black (#060912) atmosphere
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#060912');
    scene.fog = new THREE.FogExp2('#060912', 0.12);
    sceneRef.current = scene;

    // 2. Camera setup
    const camera = new THREE.PerspectiveCamera(
      45,
      width / height,
      0.1,
      100
    );
    camera.position.set(3.6, 2.6, 4.6);

    // 3. Renderer setup with local clipping
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // 4. Orbit Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI * 0.85;
    controls.minDistance = 1.5;
    controls.maxDistance = 10;
    controlsRef.current = controls;

    // 5. Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.85);
    scene.add(ambientLight);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 1.4);
    dirLight1.position.set(5, 8, 5);
    dirLight1.castShadow = true;
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0xd4c05a, 0.5); // Lime-gold rim light
    dirLight2.position.set(-5, -3, -5);
    scene.add(dirLight2);

    const pointLight = new THREE.PointLight(0x3dd6c4, 0.8, 10); // Teal point light
    pointLight.position.set(0, 0.5, 2);
    scene.add(pointLight);

    // Grid Floor
    const gridHelper = new THREE.GridHelper(10, 20, 0x1e293b, 0x0f172a);
    gridHelper.position.y = -1.0;
    scene.add(gridHelper);

    const mirrorPlaneGeo = new THREE.PlaneGeometry(10, 10);
    const mirrorPlaneMat = new THREE.MeshStandardMaterial({
      color: 0x0a0e1a,
      roughness: 0.1,
      metalness: 0.5,
      opacity: 0.3,
      transparent: true,
    });
    const mirrorPlane = new THREE.Mesh(mirrorPlaneGeo, mirrorPlaneMat);
    mirrorPlane.rotation.x = -Math.PI / 2;
    mirrorPlane.position.y = -1.01;
    scene.add(mirrorPlane);

    // 6. Semiconductor Group
    const group = new THREE.Group();
    group.name = 'semiconductor_group';
    scene.add(group);

    // Carrier particles setup (Electrons = Teal 0x3DD6C4, Holes = Gold 0xD4C05A)
    const particleGeo = new THREE.SphereGeometry(0.024, 8, 8);

    const electronMat = new THREE.MeshBasicMaterial({
      color: 0x3dd6c4,
      transparent: true,
      opacity: 0.95,
    });
    const holeMat = new THREE.MeshBasicMaterial({
      color: 0xd4c05a,
      transparent: true,
      opacity: 0.95,
    });

    const electronMesh = new THREE.InstancedMesh(particleGeo, electronMat, CARRIER_COUNT / 2);
    electronMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(electronMesh);
    electronMeshRef.current = electronMesh;

    const holeMesh = new THREE.InstancedMesh(particleGeo, holeMat, CARRIER_COUNT / 2);
    holeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(holeMesh);
    holeMeshRef.current = holeMesh;

    // Initialize particle data
    const eData: Array<{ x: number; y: number; z: number; isBaseRecombination?: boolean }> = [];
    const hData: Array<{ x: number; y: number; z: number }> = [];

    for (let i = 0; i < CARRIER_COUNT / 2; i++) {
      eData.push({
        x: (Math.random() - 0.5) * 2.0,
        y: (Math.random() - 0.5) * 0.5,
        z: (Math.random() - 0.5) * 0.5,
        isBaseRecombination: i % 40 === 0,
      });
      hData.push({
        x: (Math.random() - 0.5) * 2.0,
        y: (Math.random() - 0.5) * 0.5,
        z: (Math.random() - 0.5) * 0.5,
      });
    }
    electronDataRef.current = eData;
    holeDataRef.current = hData;

    // Raycaster for clicking regions
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const handleCanvasClick = (event: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      const groupObj = scene.getObjectByName('semiconductor_group');
      if (groupObj) {
        const intersects = raycaster.intersectObjects(groupObj.children, true);
        if (intersects.length > 0) {
          const hit = intersects[0].object;
          if (hit.userData && hit.userData.regionName) {
            onSelectRegion(hit.userData.regionName);
          }
        }
      }
    };

    renderer.domElement.addEventListener('click', handleCanvasClick);

    // Resize Observer
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w === 0 || h === 0) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(container);

    // Animation Loop
    const animate = () => {
      animFrameRef.current = requestAnimationFrame(animate);

      if (controlsRef.current) {
        controlsRef.current.autoRotate = autoOrbitRef.current;
        controlsRef.current.autoRotateSpeed = 1.5;
        controlsRef.current.update();
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('click', handleCanvasClick);
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  // Update clipping plane constant when dissectionValue changes
  useEffect(() => {
    const c = dissectionValue * 2.0;
    clippingPlaneRef.current.constant = c;
  }, [dissectionValue]);

  // Rebuild 3D Mesh structure when `component`, `selectedRegion`, or outputs change
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const group = scene.getObjectByName('semiconductor_group') as THREE.Group;
    if (!group) return;

    // Clear previous objects
    while (group.children.length > 0) {
      const obj = group.children[0];
      group.remove(obj);
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    }

    regionMeshesRef.current = {};
    const plane = clippingPlaneRef.current;

    // Calculate current density factor (0 to 1) for emissive glow
    let conductionGlow = 0;
    if (component === 'bjt') {
      conductionGlow = Math.min(1.0, bjtOutputs.ic / 12.0);
    } else if (component === 'diode') {
      conductionGlow = diodeDrive(diodeOutputs.currentAmps);
    } else {
      conductionGlow = Math.min(1.0, mosfetOutputs.id / 15.0);
    }

    // Material helpers
    const createMat = (colorHex: number, opacity = 1.0, isTransparent = false, glowRatio = conductionGlow) => {
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.25,
        metalness: 0.3,
        clippingPlanes: [plane],
        clipShadows: true,
        side: THREE.DoubleSide,
        transparent: isTransparent,
        opacity: opacity,
      });

      if (glowRatio > 0) {
        mat.emissive = new THREE.Color(colorHex);
        mat.emissiveIntensity = glowRatio * 0.45;
      }
      return mat;
    };

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd4c05a,
      roughness: 0.2,
      metalness: 0.85,
      clippingPlanes: [plane],
      clipShadows: true,
    });

    const highlightEmissive = (mesh: THREE.Mesh, regionName: string) => {
      if (selectedRegion === regionName) {
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.emissive = new THREE.Color(0xd4c05a);
        mat.emissiveIntensity = 0.7;
      }
    };

    if (component === 'bjt') {
      // Build NPN BJT:
      // Collector (N-type #3B82F6 blue), Base (P-type #EF4444 red), Emitter (N-type #3B82F6 blue)
      const height = 0.8;
      const depth = 0.8;

      // Collector
      const collectorGeo = new THREE.BoxGeometry(1.1, height, depth);
      const collectorMat = createMat(0x3b82f6);
      const collectorMesh = new THREE.Mesh(collectorGeo, collectorMat);
      collectorMesh.position.set(-0.65, 0, 0);
      collectorMesh.userData = { regionName: 'Collector' };
      highlightEmissive(collectorMesh, 'Collector');
      group.add(collectorMesh);
      regionMeshesRef.current['Collector'] = collectorMesh;

      // Base (thin) — narrows as Vce widens the B-C depletion region into it (Early effect)
      const baseNarrowing = Math.max(0.25, 1 - (1 - bjtOutputs.baseWidthFactor) * BASE_MODULATION_GAIN);
      const baseWidth = 0.2 * baseNarrowing;
      const baseGeo = new THREE.BoxGeometry(baseWidth, height, depth);
      const baseMat = createMat(0xef4444);
      const baseMesh = new THREE.Mesh(baseGeo, baseMat);
      baseMesh.position.set(0, 0, 0);
      baseMesh.userData = { regionName: 'Base' };
      highlightEmissive(baseMesh, 'Base');
      group.add(baseMesh);
      regionMeshesRef.current['Base'] = baseMesh;

      // Emitter
      const emitterGeo = new THREE.BoxGeometry(1.1, height, depth);
      const emitterMat = createMat(0x3b82f6);
      const emitterMesh = new THREE.Mesh(emitterGeo, emitterMat);
      emitterMesh.position.set(0.65, 0, 0);
      emitterMesh.userData = { regionName: 'Emitter' };
      highlightEmissive(emitterMesh, 'Emitter');
      group.add(emitterMesh);
      regionMeshesRef.current['Emitter'] = emitterMesh;

      // B-E Junction plane indicator
      const beJunctionGeo = new THREE.PlaneGeometry(depth, height);
      const junctionMatBE = new THREE.MeshStandardMaterial({
        color: 0x3dd6c4,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.5,
        clippingPlanes: [plane],
      });
      const beJunctionMesh = new THREE.Mesh(beJunctionGeo, junctionMatBE);
      beJunctionMesh.rotation.y = Math.PI / 2;
      beJunctionMesh.position.set(baseWidth / 2, 0, 0);
      beJunctionMesh.userData = { regionName: 'B-E Junction' };
      if (selectedRegion === 'B-E Junction') {
        junctionMatBE.opacity = 0.9;
        junctionMatBE.emissive = new THREE.Color(0xd4c05a);
      }
      group.add(beJunctionMesh);

      // B-C Junction plane indicator
      const bcJunctionGeo = new THREE.PlaneGeometry(depth, height);
      const junctionMatBC = new THREE.MeshStandardMaterial({
        color: 0x3dd6c4,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.5,
        clippingPlanes: [plane],
      });
      const bcJunctionMesh = new THREE.Mesh(bcJunctionGeo, junctionMatBC);
      bcJunctionMesh.rotation.y = Math.PI / 2;
      bcJunctionMesh.position.set(-baseWidth / 2, 0, 0);
      bcJunctionMesh.userData = { regionName: 'B-C Junction' };
      if (selectedRegion === 'B-C Junction') {
        junctionMatBC.opacity = 0.9;
        junctionMatBC.emissive = new THREE.Color(0xd4c05a);
      }
      group.add(bcJunctionMesh);

      // Three Gold/Metal Terminals
      const cylGeoLarge = new THREE.CylinderGeometry(0.12, 0.12, 0.4, 16);
      const cylGeoSmall = new THREE.CylinderGeometry(0.06, 0.06, 0.4, 16);

      const termC = new THREE.Mesh(cylGeoLarge, goldMat);
      termC.position.set(-0.65, height / 2 + 0.2, 0);
      group.add(termC);

      const termB = new THREE.Mesh(cylGeoSmall, goldMat);
      termB.position.set(0, height / 2 + 0.2, 0);
      group.add(termB);

      const termE = new THREE.Mesh(cylGeoLarge, goldMat);
      termE.position.set(0.65, height / 2 + 0.2, 0);
      group.add(termE);

    } else if (component === 'diode') {
      // Build Silicon Diode:
      // Anode (P-type #EF4444 red) + Depletion Region (#3DD6C4 teal/violet) + Cathode (N-type #3B82F6 blue)
      const radius = 0.5;
      const totalLen = 2.4;
      // depletionWidthFactor runs ~0.12 (hard forward) to ~9.3 (60 V reverse). Unclamped, the
      // depletion slab grows past totalLen and the P and N slabs shrink to invisible slivers.
      const depletionWidth = Math.min(totalLen * 0.6, Math.max(0.06, 0.25 * diodeOutputs.depletionWidthFactor));
      const slabLen = (totalLen - depletionWidth) / 2;

      // Anode (P-type)
      const pGeo = new THREE.BoxGeometry(slabLen, 0.7, 0.7);
      const pMat = createMat(0xef4444);
      const pMesh = new THREE.Mesh(pGeo, pMat);
      pMesh.position.set(-slabLen / 2 - depletionWidth / 2, 0, 0);
      pMesh.userData = { regionName: 'Anode (P)' };
      highlightEmissive(pMesh, 'Anode (P)');
      group.add(pMesh);

      // Cathode (N-type)
      const nGeo = new THREE.BoxGeometry(slabLen, 0.7, 0.7);
      const nMat = createMat(0x3b82f6);
      const nMesh = new THREE.Mesh(nGeo, nMat);
      nMesh.position.set(slabLen / 2 + depletionWidth / 2, 0, 0);
      nMesh.userData = { regionName: 'Cathode (N)' };
      highlightEmissive(nMesh, 'Cathode (N)');
      group.add(nMesh);

      // Depletion region with teal glow that brightens under reverse bias
      const depGeo = new THREE.BoxGeometry(depletionWidth, 0.72, 0.72);
      const isReverseBias =
        diodeOutputs.operatingRegion === 'Reverse Bias' || diodeOutputs.operatingRegion === 'Breakdown';
      const depGlowIntensity = isReverseBias ? 0.8 : 0.3;

      const depMat = new THREE.MeshStandardMaterial({
        color: 0x3dd6c4,
        emissive: 0x3dd6c4,
        emissiveIntensity: depGlowIntensity,
        transparent: true,
        opacity: isReverseBias ? 0.85 : 0.6,
        clippingPlanes: [plane],
      });

      const depMesh = new THREE.Mesh(depGeo, depMat);
      depMesh.position.set(0, 0, 0);
      depMesh.userData = { regionName: 'Depletion Region' };
      if (selectedRegion === 'Depletion Region' || selectedRegion === 'P-N Junction') {
        depMat.opacity = 0.95;
        depMat.emissive = new THREE.Color(0xd4c05a);
        depMat.emissiveIntensity = 0.9;
      }
      group.add(depMesh);

      // Outer translucent glass cylinder
      const bodyGeo = new THREE.CylinderGeometry(radius, radius, totalLen + 0.1, 24);
      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x141a2b,
        transparent: true,
        opacity: 0.22,
        roughness: 0.1,
        clippingPlanes: [plane],
      });
      const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
      bodyMesh.rotation.z = Math.PI / 2;
      group.add(bodyMesh);

      // Leads
      const leadGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.8, 16);
      const leadAnode = new THREE.Mesh(leadGeo, goldMat);
      leadAnode.rotation.z = Math.PI / 2;
      leadAnode.position.set(-totalLen / 2 - 0.4, 0, 0);
      group.add(leadAnode);

      const leadCathode = new THREE.Mesh(leadGeo, goldMat);
      leadCathode.rotation.z = Math.PI / 2;
      leadCathode.position.set(totalLen / 2 + 0.4, 0, 0);
      group.add(leadCathode);

    } else {
      // Build N-Channel MOSFET:
      // P-Substrate (#8C3A48 red/aubergine)
      // Source & Drain (N+ heavily doped cyan-blue #2563EB)
      // Gate Oxide (SiO2 dielectric thin layer #A5F3FC clear cyan glass)
      // Gate Metal Contact (#D4C05A gold)
      // Inversion Channel (#3DD6C4 electric teal forming dynamically beneath oxide!)

      const subWidth = 2.4;
      const subHeight = 0.5;
      const subDepth = 0.8;

      // P-Substrate
      const subGeo = new THREE.BoxGeometry(subWidth, subHeight, subDepth);
      const subMat = createMat(0x8c3a48, 1.0, false, 0);
      const subMesh = new THREE.Mesh(subGeo, subMat);
      subMesh.position.set(0, -0.25, 0);
      subMesh.userData = { regionName: 'P-Substrate' };
      highlightEmissive(subMesh, 'P-Substrate');
      group.add(subMesh);

      // Source (N+)
      const srcGeo = new THREE.BoxGeometry(0.5, 0.3, subDepth);
      const srcMat = createMat(0x2563eb);
      const srcMesh = new THREE.Mesh(srcGeo, srcMat);
      srcMesh.position.set(-0.85, 0.15, 0);
      srcMesh.userData = { regionName: 'Source (N+)' };
      highlightEmissive(srcMesh, 'Source (N+)');
      group.add(srcMesh);

      // Drain (N+)
      const drnGeo = new THREE.BoxGeometry(0.5, 0.3, subDepth);
      const drnMat = createMat(0x2563eb);
      const drnMesh = new THREE.Mesh(drnGeo, drnMat);
      drnMesh.position.set(0.85, 0.15, 0);
      drnMesh.userData = { regionName: 'Drain (N+)' };
      highlightEmissive(drnMesh, 'Drain (N+)');
      group.add(drnMesh);

      // Gate Oxide (SiO2)
      const oxGeo = new THREE.BoxGeometry(1.2, 0.06, subDepth);
      const oxMat = new THREE.MeshStandardMaterial({
        color: 0xa5f3fc,
        roughness: 0.1,
        transparent: true,
        opacity: 0.75,
        clippingPlanes: [plane],
      });
      const oxMesh = new THREE.Mesh(oxGeo, oxMat);
      oxMesh.position.set(0, 0.03, 0);
      oxMesh.userData = { regionName: 'Gate Oxide (SiO2)' };
      if (selectedRegion === 'Gate Oxide (SiO2)') {
        oxMat.emissive = new THREE.Color(0xd4c05a);
        oxMat.emissiveIntensity = 0.8;
      }
      group.add(oxMesh);

      // Gate Metal Contact
      const gateGeo = new THREE.BoxGeometry(1.2, 0.1, subDepth * 0.9);
      const gateMesh = new THREE.Mesh(gateGeo, goldMat);
      gateMesh.position.set(0, 0.11, 0);
      group.add(gateMesh);

      // Dynamic Inversion Channel
      if (mosfetOutputs.channelWidthFactor > 0.02) {
        // Inversion layer is thin; map the 0..1 strength factor onto a visible thickness.
        const chanHeight = 0.02 + mosfetOutputs.channelWidthFactor * 0.1;
        const chanGeo = new THREE.BoxGeometry(1.2, chanHeight, subDepth * 0.95);
        // Thin the +x (drain) end so the channel visibly pinches off in saturation. The inversion
        // layer hangs off the oxide, so hold the top face flat and lift the underside instead of
        // shrinking both ways.
        const taperPos = chanGeo.attributes.position;
        const chanTop = chanHeight / 2;
        for (let i = 0; i < taperPos.count; i++) {
          if (taperPos.getX(i) > 0) {
            taperPos.setY(i, chanTop - (chanTop - taperPos.getY(i)) * mosfetOutputs.drainTaperFactor);
          }
        }
        taperPos.needsUpdate = true;
        chanGeo.computeVertexNormals();
        const chanMat = new THREE.MeshStandardMaterial({
          color: 0x3dd6c4,
          emissive: 0x3dd6c4,
          emissiveIntensity: 0.8,
          transparent: true,
          opacity: 0.9,
          clippingPlanes: [plane],
        });
        const chanMesh = new THREE.Mesh(chanGeo, chanMat);
        chanMesh.position.set(0, -chanHeight / 2, 0);
        chanMesh.userData = { regionName: 'Inversion Channel' };
        if (selectedRegion === 'Inversion Channel') {
          chanMat.emissive = new THREE.Color(0xd4c05a);
          chanMat.emissiveIntensity = 1.0;
        }
        group.add(chanMesh);
      }
    }
  }, [component, selectedRegion, bjtOutputs, diodeOutputs, mosfetOutputs]);

  // Particle carrier animation loop
  useEffect(() => {
    let animId: number;

    const animateCarriers = () => {
      animId = requestAnimationFrame(animateCarriers);
      if (!carrierAnimationEnabled) return;

      const eMesh = electronMeshRef.current;
      const hMesh = holeMeshRef.current;
      const eData = electronDataRef.current;
      const hData = holeDataRef.current;

      if (!eMesh || !hMesh || !eData || !hData) return;

      const dummy = new THREE.Object3D();

      // ponytail: modulo wrap, not snap-to-edge. Snapping puts every overshooting particle at the
      // exact same x, so within a few frames the cloud collapses into a single moving sheet.
      const wrap = (x: number, limit: number) => (((x + limit) % (2 * limit)) + 2 * limit) % (2 * limit) - limit;

      // Electron motion
      let eSpeed = 0.02;
      if (component === 'bjt') {
        eSpeed = 0.005 + (bjtOutputs.ic / 15.0) * 0.04;
      } else if (component === 'diode') {
        // diodeOutputs.current is a display value whose unit floats (pA -> uA -> mA) and cannot
        // be scaled directly; diodeDrive works off true amperes.
        eSpeed = diodeOutputs.operatingRegion === 'Forward Bias'
          ? 0.004 + diodeDrive(diodeOutputs.currentAmps) * 0.05
          : 0.002;
      } else {
        eSpeed = 0.005 + (mosfetOutputs.id / 15.0) * 0.04;
      }

      for (let i = 0; i < eData.length; i++) {
        const p = eData[i];

        if (component === 'bjt') {
          p.x += eSpeed;
          if (p.isBaseRecombination && p.x > -0.1 && p.x < 0.1) {
            p.y += (Math.random() - 0.5) * 0.02;
          }
          p.x = wrap(p.x, 1.2);
        } else if (component === 'diode') {
          if (diodeOutputs.operatingRegion === 'Forward Bias') {
            p.x += eSpeed;
            p.x = wrap(p.x, 1.2);
          } else {
            p.x += (Math.random() - 0.5) * 0.003;
            p.y += (Math.random() - 0.5) * 0.003;
          }
        } else {
          // MOSFET: flow through channel under oxide
          if (mosfetOutputs.channelWidthFactor > 0.02) {
            p.x += eSpeed;
            p.y = -0.02 - Math.random() * 0.05;
            p.x = wrap(p.x, 1.1);
          } else {
            p.x += (Math.random() - 0.5) * 0.002;
          }
        }

        dummy.position.set(p.x, p.y, p.z);
        dummy.updateMatrix();
        eMesh.setMatrixAt(i, dummy.matrix);
      }
      eMesh.instanceMatrix.needsUpdate = true;

      // Hole motion (opposite direction)
      for (let i = 0; i < hData.length; i++) {
        const p = hData[i];

        if (component === 'bjt') {
          p.x = wrap(p.x - eSpeed * 0.6, 1.2);
        } else if (component === 'diode') {
          if (diodeOutputs.operatingRegion === 'Forward Bias') {
            p.x = wrap(p.x - eSpeed * 0.6, 1.2);
          } else {
            p.x += (Math.random() - 0.5) * 0.003;
            p.y += (Math.random() - 0.5) * 0.003;
          }
        } else {
          p.x += (Math.random() - 0.5) * 0.002;
        }

        dummy.position.set(p.x, p.y, p.z);
        dummy.updateMatrix();
        hMesh.setMatrixAt(i, dummy.matrix);
      }
      hMesh.instanceMatrix.needsUpdate = true;
    };

    animateCarriers();

    return () => {
      cancelAnimationFrame(animId);
    };
  }, [carrierAnimationEnabled, component, bjtOutputs, diodeOutputs, mosfetOutputs]);

  return (
    <div className="relative w-full h-full flex flex-col bg-[#060912]">
      {/* 3D Canvas Mount */}
      <div ref={mountRef} className="w-full flex-1 min-h-0 cursor-grab active:cursor-grabbing" />

      {/* Top Header Overlay */}
      <div className="absolute top-6 left-6 z-10 flex gap-4 items-center pointer-events-none">
        <div className="bg-[#141A2B]/90 backdrop-blur-md px-4 py-2 rounded border border-white/10 shadow-lg">
          <div className="text-[10px] uppercase font-mono tracking-widest text-[#3DD6C4] font-bold">
            Interactive 3D Solid-State Viewport
          </div>
          <div className="text-xs font-bold text-[#E8ECF4] mt-0.5">
            {component === 'bjt'
              ? 'NPN BJT (Collector - Base - Emitter)'
              : component === 'diode'
              ? 'Silicon Diode (Anode P-type - Depletion - Cathode N-type)'
              : 'N-Channel MOSFET (Source - Gate Oxide - Drain - Inversion)'}
          </div>
        </div>
      </div>

      {/* Click-to-focus prompt overlay */}
      <div className="absolute top-6 right-6 z-10 text-[10px] font-mono text-[#8892A8] bg-[#141A2B]/80 px-3 py-1.5 rounded border border-white/10 pointer-events-none">
        Click any 3D region to focus AI insight
      </div>

      {/* Bottom Viewport Controls (Absolute Floating Bar) */}
      <div className="absolute bottom-0 left-0 right-0 h-20 px-6 flex items-center justify-between bg-[#141A2B]/90 backdrop-blur-md border-t border-white/10 z-20 shadow-2xl">
        <div className="flex items-center gap-6">
          <div className="flex flex-col gap-1.5 w-72">
            <div className="flex justify-between text-[10px] uppercase tracking-widest font-semibold font-mono">
              <span className="opacity-80 text-[#E8ECF4]">3D Dissection Cut (Z-Plane)</span>
              <span className="text-[#D4C05A] font-bold">
                {dissectionValue === 1
                  ? 'FULL (1.00)'
                  : dissectionValue === 0
                  ? 'CUTAWAY (0.00)'
                  : `Z: ${(dissectionValue * 2 - 1).toFixed(2)} mm`}
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={dissectionValue}
              onChange={(e) => onDissectionChange(parseFloat(e.target.value))}
              className="w-full accent-[#D4C05A] cursor-pointer h-2 bg-[#0A0E1A] rounded border border-white/10"
            />
          </div>

          {/* Preset Buttons for Dissection */}
          <div className="flex gap-1.5 self-end mb-0.5">
            <button
              onClick={() => onDissectionChange(1.0)}
              className={`px-2.5 py-1 text-[9px] font-bold uppercase rounded border transition-colors ${
                dissectionValue === 1.0
                  ? 'border-[#D4C05A] text-[#D4C05A] bg-[#D4C05A]/20'
                  : 'border-white/10 text-[#8892A8] hover:bg-white/5 hover:text-[#E8ECF4]'
              }`}
            >
              Full
            </button>
            <button
              onClick={() => onDissectionChange(0.5)}
              className={`px-2.5 py-1 text-[9px] font-bold uppercase rounded border transition-colors ${
                Math.abs(dissectionValue - 0.5) < 0.05
                  ? 'border-[#D4C05A] text-[#D4C05A] bg-[#D4C05A]/20'
                  : 'border-white/10 text-[#8892A8] hover:bg-white/5 hover:text-[#E8ECF4]'
              }`}
            >
              50% Cut
            </button>
            <button
              onClick={() => onDissectionChange(0.0)}
              className={`px-2.5 py-1 text-[9px] font-bold uppercase rounded border transition-colors ${
                dissectionValue === 0.0
                  ? 'border-[#D4C05A] text-[#D4C05A] bg-[#D4C05A]/20'
                  : 'border-white/10 text-[#8892A8] hover:bg-white/5 hover:text-[#E8ECF4]'
              }`}
            >
              Section
            </button>
          </div>
        </div>

        <div className="flex gap-3 items-center">
          <button
            onClick={onToggleCarriers}
            className={`px-3 py-1.5 border rounded text-[10px] uppercase font-bold tracking-widest transition-colors ${
              carrierAnimationEnabled
                ? 'border-[#3DD6C4] bg-[#3DD6C4]/20 text-[#3DD6C4]'
                : 'border-white/10 bg-white/5 text-[#8892A8]'
            }`}
          >
            Carriers: {carrierAnimationEnabled ? 'ON' : 'OFF'}
          </button>

          <button
            onClick={onToggleAutoOrbit}
            className={`px-3 py-1.5 border rounded text-[10px] uppercase font-bold tracking-widest transition-colors ${
              autoOrbitEnabled
                ? 'border-[#3DD6C4] bg-[#3DD6C4]/20 text-[#3DD6C4]'
                : 'border-white/10 bg-white/5 text-[#8892A8]'
            }`}
          >
            Auto-Rotate
          </button>
        </div>
      </div>
    </div>
  );
};
