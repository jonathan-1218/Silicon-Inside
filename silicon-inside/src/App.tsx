import React, { useState, useEffect, useRef } from 'react';
import {
  ComponentType,
  BJTParameters,
  DiodeParameters,
  MOSFETParameters,
  BJTOutputs,
  DiodeOutputs,
  MOSFETOutputs,
  DepthLevel,
  RegionChip,
} from './types';
import { computeBJT, computeDiode, computeMOSFET } from './utils/physics';
import { LeftRail, WorkspaceTab } from './components/LeftRail';
import { SemiconductorCanvas } from './components/SemiconductorCanvas';
import { RightPanel } from './components/RightPanel';
import { CircuitSchematic, BJTCircuitMode } from './components/CircuitSchematic';
import { CircuitBuilder } from './components/CircuitBuilder';

const DEFAULT_CIRCUIT_VALUES = {
  bjtCe: { vcc: 12, rc: 1000, rb: 100000, vin: 5.7 },
  bjtVd: { vcc: 12, r1: 33000, r2: 10000, rc: 2200, re: 1000 },
  diode: { vac: 5.0, rl: 100 },
  mosfet: { vdd: 10, rd: 1000, vgsIn: 3.5 },
};

export default function App() {
  // Top-level View Tab State (Priority 5)
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('3d');

  // Active 3D Component Selection
  const [component, setComponent] = useState<ComponentType>('bjt');

  // BJT Topology Selection (Priority 4)
  const [bjtCircuitMode, setBjtCircuitMode] = useState<BJTCircuitMode>('common-emitter');

  // Passive Circuit Values (Priority 3 & 4)
  const [circuitValues, setCircuitValues] = useState(DEFAULT_CIRCUIT_VALUES);

  // Physical Parameters State
  const [bjtParams, setBjtParams] = useState<BJTParameters>({
    ib: 50, // 50 uA
    vce: 5.0, // 5 V
    temperature: 25,
  });

  const [diodeParams, setDiodeParams] = useState<DiodeParameters>({
    vf: 0.7,
    vr: 0.0,
    temperature: 25,
  });

  const [mosfetParams, setMosfetParams] = useState<MOSFETParameters>({
    vgs: 3.5,
    vds: 5.0,
    temperature: 25,
  });

  // Viewport & AI states
  const [dissectionValue, setDissectionValue] = useState<number>(1.0);
  const [carrierAnimationEnabled, setCarrierAnimationEnabled] = useState<boolean>(true);
  const [autoOrbitEnabled, setAutoOrbitEnabled] = useState<boolean>(false);
  const [depthLevel, setDepthLevel] = useState<DepthLevel>('College');
  const [selectedRegion, setSelectedRegion] = useState<RegionChip>(null);

  // Resizable Panels State (Priority 2)
  const [leftRailWidth, setLeftRailWidth] = useState<number>(() => {
    const saved = localStorage.getItem('si_left_width');
    return saved ? Math.max(180, Math.min(380, parseInt(saved, 10))) : 220;
  });

  const [rightPanelWidth, setRightPanelWidth] = useState<number>(() => {
    const saved = localStorage.getItem('si_right_width');
    return saved ? Math.max(280, Math.min(500, parseInt(saved, 10))) : 360;
  });

  const [circuitHeight, setCircuitHeight] = useState<number>(() => {
    const saved = localStorage.getItem('si_circuit_height');
    return saved ? Math.max(120, Math.min(380, parseInt(saved, 10))) : 210;
  });

  const isDraggingLeft = useRef(false);
  const isDraggingRight = useRef(false);
  const isDraggingCircuit = useRef(false);

  // Synchronize circuit passive values -> physical parameters
  const updatePhysicsFromCircuits = (cvs = circuitValues, mode = bjtCircuitMode) => {
    if (component === 'bjt') {
      if (mode === 'common-emitter') {
        const { vcc, rc, rb, vin } = cvs.bjtCe;
        const ibuA = Math.max(0, ((vin - 0.7) / Math.max(1, rb)) * 1e6);
        const icmA = (ibuA * 150) / 1000;
        const vce = Math.max(0.2, vcc - (icmA / 1000) * rc);
        setBjtParams((prev) => ({ ...prev, ib: ibuA, vce }));
      } else {
        const { vcc, r1, r2, rc, re } = cvs.bjtVd;
        const vTh = (vcc * r2) / Math.max(1, r1 + r2);
        const rTh = (r1 * r2) / Math.max(1, r1 + r2);
        const beta = 150;
        const ibAmp = Math.max(0, (vTh - 0.7) / (rTh + (beta + 1) * re));
        const ibuA = ibAmp * 1e6;
        const icmA = (ibuA * beta) / 1000;
        const ieA = (beta + 1) * (ibuA / 1e6);
        const veV = ieA * re;
        const vce = Math.max(0.2, vcc - (icmA / 1000) * rc - veV);
        setBjtParams((prev) => ({ ...prev, ib: ibuA, vce }));
      }
    } else if (component === 'diode') {
      const { vac } = cvs.diode;
      if (vac >= 0.05) {
        setDiodeParams((prev) => ({ ...prev, vf: Math.min(1.0, vac), vr: 0 }));
      } else {
        setDiodeParams((prev) => ({ ...prev, vf: 0, vr: Math.abs(vac) }));
      }
    } else if (component === 'mosfet') {
      const { vdd, rd, vgsIn } = cvs.mosfet;
      const vgs = Math.max(0, vgsIn);
      const vth = 2.0;
      const kn = 2.5; // mA/V^2
      let idmA = 0;
      if (vgs > vth) {
        idmA = (kn / 2) * Math.pow(vgs - vth, 2);
      }
      const vds = Math.max(0.2, vdd - (idmA / 1000) * rd);
      setMosfetParams((prev) => ({ ...prev, vgs, vds }));
    }
  };

  const handleUpdateCircuitValue = (circuitKey: string, field: string, value: number) => {
    setCircuitValues((prev: any) => {
      const updated = {
        ...prev,
        [circuitKey]: {
          ...prev[circuitKey],
          [field]: value,
        },
      };
      updatePhysicsFromCircuits(updated, bjtCircuitMode);
      return updated;
    });
  };

  const handleResetDefaults = () => {
    setCircuitValues(DEFAULT_CIRCUIT_VALUES);
    updatePhysicsFromCircuits(DEFAULT_CIRCUIT_VALUES, bjtCircuitMode);
  };

  // Compute physics outputs synchronously
  const bjtOutputs: BJTOutputs = computeBJT(bjtParams);
  const diodeOutputs: DiodeOutputs = computeDiode(diodeParams);
  const mosfetOutputs: MOSFETOutputs = computeMOSFET(mosfetParams);

  // Resize Listeners
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDraggingLeft.current) {
        const newW = Math.max(180, Math.min(380, e.clientX));
        setLeftRailWidth(newW);
        localStorage.setItem('si_left_width', newW.toString());
      } else if (isDraggingRight.current) {
        const newW = Math.max(280, Math.min(500, window.innerWidth - e.clientX));
        setRightPanelWidth(newW);
        localStorage.setItem('si_right_width', newW.toString());
      } else if (isDraggingCircuit.current) {
        const mainRect = document.getElementById('center-main-col')?.getBoundingClientRect();
        if (mainRect) {
          const newH = Math.max(120, Math.min(380, mainRect.bottom - e.clientY));
          setCircuitHeight(newH);
          localStorage.setItem('si_circuit_height', newH.toString());
        }
      }
    };

    const handleMouseUp = () => {
      isDraggingLeft.current = false;
      isDraggingRight.current = false;
      isDraggingCircuit.current = false;
      document.body.style.cursor = 'default';
      document.body.style.userSelect = 'auto';
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const handleSelectComponent = (comp: ComponentType) => {
    setComponent(comp);
    setSelectedRegion(null);
  };

  return (
    <div className="flex w-screen h-screen bg-[#0A0E1A] text-[#E8ECF4] font-sans overflow-hidden select-none relative">
      {/* LEFT RAIL */}
      <div style={{ width: `${leftRailWidth}px` }} className="flex-shrink-0 h-full">
        <LeftRail
          activeComponent={component}
          onSelectComponent={handleSelectComponent}
          activeTab={activeTab}
          onChangeTab={setActiveTab}
        />
      </div>

      {/* Resizable Divider (Left <-> Center) */}
      <div
        className="w-1.5 h-full bg-white/5 hover:bg-[#D4C05A]/50 cursor-col-resize transition-colors flex-shrink-0 z-30"
        onMouseDown={(e) => {
          e.preventDefault();
          isDraggingLeft.current = true;
          document.body.style.cursor = 'col-resize';
          document.body.style.userSelect = 'none';
        }}
      />

      {/* CENTER & RIGHT CONTENT AREA */}
      {activeTab === 'builder' ? (
        <div className="flex-1 h-full overflow-hidden">
          <CircuitBuilder />
        </div>
      ) : (
        <>
          {/* CENTER COLUMN (3D Viewport + Circuit Schematic) */}
          <main id="center-main-col" className="flex-1 relative bg-[#060912] flex flex-col overflow-hidden h-full">
            {/* 3D Viewport Canvas */}
            <div className="flex-1 min-h-0 relative">
              <SemiconductorCanvas
                component={component}
                bjtOutputs={bjtOutputs}
                diodeOutputs={diodeOutputs}
                mosfetOutputs={mosfetOutputs}
                dissectionValue={dissectionValue}
                onDissectionChange={setDissectionValue}
                carrierAnimationEnabled={carrierAnimationEnabled}
                onToggleCarriers={() => setCarrierAnimationEnabled(!carrierAnimationEnabled)}
                autoOrbitEnabled={autoOrbitEnabled}
                onToggleAutoOrbit={() => setAutoOrbitEnabled(!autoOrbitEnabled)}
                selectedRegion={selectedRegion}
                onSelectRegion={setSelectedRegion}
              />
            </div>

            {/* Resizable Divider (Canvas <-> Circuit Schematic) */}
            <div
              className="h-1.5 w-full bg-white/5 hover:bg-[#D4C05A]/50 cursor-row-resize transition-colors flex-shrink-0 z-20"
              onMouseDown={(e) => {
                e.preventDefault();
                isDraggingCircuit.current = true;
                document.body.style.cursor = 'row-resize';
                document.body.style.userSelect = 'none';
              }}
            />

            {/* Priority 3 & 4: Interactive Circuit Schematic Panel */}
            <div style={{ height: `${circuitHeight}px` }} className="flex-shrink-0 w-full overflow-hidden">
              <CircuitSchematic
                component={component}
                bjtParams={bjtParams}
                diodeParams={diodeParams}
                mosfetParams={mosfetParams}
                bjtOutputs={bjtOutputs}
                diodeOutputs={diodeOutputs}
                mosfetOutputs={mosfetOutputs}
                bjtCircuitMode={bjtCircuitMode}
                onChangeBJTCircuitMode={(mode) => {
                  setBjtCircuitMode(mode);
                  updatePhysicsFromCircuits(circuitValues, mode);
                }}
                circuitValues={circuitValues}
                onUpdateCircuitValue={handleUpdateCircuitValue}
                onResetDefaults={handleResetDefaults}
              />
            </div>
          </main>

          {/* Resizable Divider (Center <-> Right) */}
          <div
            className="w-1.5 h-full bg-white/5 hover:bg-[#D4C05A]/50 cursor-col-resize transition-colors flex-shrink-0 z-30"
            onMouseDown={(e) => {
              e.preventDefault();
              isDraggingRight.current = true;
              document.body.style.cursor = 'col-resize';
              document.body.style.userSelect = 'none';
            }}
          />

          {/* RIGHT PANEL */}
          <div style={{ width: `${rightPanelWidth}px` }} className="flex-shrink-0 h-full">
            <RightPanel
              componentType={component}
              bjtParams={bjtParams}
              diodeParams={diodeParams}
              mosfetParams={mosfetParams}
              bjtOutputs={bjtOutputs}
              diodeOutputs={diodeOutputs}
              mosfetOutputs={mosfetOutputs}
              selectedRegion={selectedRegion}
              depthLevel={depthLevel}
              onUpdateBJTParams={(p) => setBjtParams((prev) => ({ ...prev, ...p }))}
              onUpdateDiodeParams={(p) => setDiodeParams((prev) => ({ ...prev, ...p }))}
              onUpdateMOSFETParams={(p) => setMosfetParams((prev) => ({ ...prev, ...p }))}
              onSelectRegion={setSelectedRegion}
              onChangeDepthLevel={setDepthLevel}
            />
          </div>
        </>
      )}
    </div>
  );
}
