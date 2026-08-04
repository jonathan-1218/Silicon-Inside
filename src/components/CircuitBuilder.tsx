import React, { useState, useEffect, useRef } from 'react';
import {
  solveDCCircuit,
  CircuitElement,
  WireSegment,
  SimulationResult,
  gridKey,
} from '../utils/nodalSolver';
import { parseEngineeringValue, formatEngineeringValue } from '../utils/units';

export type PartType = 'R' | 'C' | 'V' | 'D' | 'BJT' | 'MOSFET' | 'GND';

export interface PlacedPart {
  id: string;
  type: PartType;
  gx: number; // grid column (0..30)
  gy: number; // grid row (0..20)
  rotation: number; // 0, 90, 180, 270
  value: number; // Resistance, Capacitance, Voltage, Beta, etc.
  label: string;
  params?: { beta?: number; kn?: number; vth?: number };
}

export interface WireConnection {
  id: string;
  fromPos: { gx: number; gy: number };
  toPos: { gx: number; gy: number };
}

const GRID_SIZE = 30; // 30px per grid cell
const CANVAS_COLS = 32;
const CANVAS_ROWS = 22;

export function getPartPinMap(
  type: PartType,
  gx: number,
  gy: number,
  rotation: number
): { [pinName: string]: { gx: number; gy: number } } {
  const rot = ((rotation % 360) + 360) % 360;

  if (type === 'GND') {
    return { gnd: { gx, gy: gy - 1 } };
  }

  if (type === 'R' || type === 'C' || type === 'V' || type === 'D') {
    let posOffset = { dx: 0, dy: -1 };
    let negOffset = { dx: 0, dy: 1 };

    if (rot === 90) {
      posOffset = { dx: 1, dy: 0 };
      negOffset = { dx: -1, dy: 0 };
    } else if (rot === 180) {
      posOffset = { dx: 0, dy: 1 };
      negOffset = { dx: 0, dy: -1 };
    } else if (rot === 270) {
      posOffset = { dx: -1, dy: 0 };
      negOffset = { dx: 1, dy: 0 };
    }

    if (type === 'D') {
      return {
        anode: { gx: gx + posOffset.dx, gy: gy + posOffset.dy },
        cathode: { gx: gx + negOffset.dx, gy: gy + negOffset.dy },
      };
    }

    return {
      pos: { gx: gx + posOffset.dx, gy: gy + posOffset.dy },
      neg: { gx: gx + negOffset.dx, gy: gy + negOffset.dy },
    };
  }

  if (type === 'BJT') {
    let bOffset = { dx: -1, dy: 0 };
    let cOffset = { dx: 0, dy: -1 };
    let eOffset = { dx: 0, dy: 1 };

    if (rot === 90) {
      bOffset = { dx: 0, dy: -1 };
      cOffset = { dx: 1, dy: 0 };
      eOffset = { dx: -1, dy: 0 };
    } else if (rot === 180) {
      bOffset = { dx: 1, dy: 0 };
      cOffset = { dx: 0, dy: 1 };
      eOffset = { dx: 0, dy: -1 };
    } else if (rot === 270) {
      bOffset = { dx: 0, dy: 1 };
      cOffset = { dx: -1, dy: 0 };
      eOffset = { dx: 1, dy: 0 };
    }

    return {
      b: { gx: gx + bOffset.dx, gy: gy + bOffset.dy },
      c: { gx: gx + cOffset.dx, gy: gy + cOffset.dy },
      e: { gx: gx + eOffset.dx, gy: gy + eOffset.dy },
    };
  }

  if (type === 'MOSFET') {
    let gOffset = { dx: -1, dy: 0 };
    let dOffset = { dx: 0, dy: -1 };
    let sOffset = { dx: 0, dy: 1 };

    if (rot === 90) {
      gOffset = { dx: 0, dy: -1 };
      dOffset = { dx: 1, dy: 0 };
      sOffset = { dx: -1, dy: 0 };
    } else if (rot === 180) {
      gOffset = { dx: 1, dy: 0 };
      dOffset = { dx: 0, dy: 1 };
      sOffset = { dx: 0, dy: -1 };
    } else if (rot === 270) {
      gOffset = { dx: 0, dy: 1 };
      dOffset = { dx: -1, dy: 0 };
      sOffset = { dx: 1, dy: 0 };
    }

    return {
      g: { gx: gx + gOffset.dx, gy: gy + gOffset.dy },
      d: { gx: gx + dOffset.dx, gy: gy + dOffset.dy },
      s: { gx: gx + sOffset.dx, gy: gy + sOffset.dy },
    };
  }

  return {};
}

export const CircuitBuilder: React.FC = () => {
  const [parts, setParts] = useState<PlacedPart[]>([]);
  const [wires, setWires] = useState<WireConnection[]>([]);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);

  // Dragging placed part state
  const [draggingPartId, setDraggingPartId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ gx: number; gy: number }>({ gx: 0, gy: 0 });

  // Wiring state
  const [activeWireStart, setActiveWireStart] = useState<{ gx: number; gy: number } | null>(null);
  const [wireHoverPos, setWireHoverPos] = useState<{ gx: number; gy: number } | null>(null);

  // Hover pin state for generous hit radius
  const [hoveredPin, setHoveredPin] = useState<{ gx: number; gy: number } | null>(null);

  // Inline editing state
  const [editingPartId, setEditingPartId] = useState<string | null>(null);
  const [editInputValue, setEditInputValue] = useState<string>('');

  // Canvas Viewport Pan & Zoom state
  const [zoom, setZoom] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const startPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const isSpacePressedRef = useRef<boolean>(false);

  // Simulation output
  const [simResult, setSimResult] = useState<SimulationResult>({
    converged: true,
    iterations: 0,
    residual: 0,
    nodeVoltages: {},
    branchCurrents: {},
    message: '',
  });

  const canvasContainerRef = useRef<HTMLDivElement>(null);

  // Load Example 1 (NPN Voltage Divider Bias with explicit Ground)
  const loadExample1 = () => {
    const exParts: PlacedPart[] = [
      { id: 'vcc', type: 'V', gx: 4, gy: 5, rotation: 0, value: 12, label: 'Vcc' },
      { id: 'r1', type: 'R', gx: 10, gy: 5, rotation: 0, value: 33000, label: 'R1' },
      { id: 'r2', type: 'R', gx: 10, gy: 13, rotation: 0, value: 10000, label: 'R2' },
      { id: 'rc', type: 'R', gx: 18, gy: 5, rotation: 0, value: 2200, label: 'Rc' },
      { id: 'q1', type: 'BJT', gx: 15, gy: 9, rotation: 0, value: 150, label: 'Q1 (NPN)', params: { beta: 150 } },
      { id: 're', type: 'R', gx: 18, gy: 13, rotation: 0, value: 1000, label: 'Re' },
      { id: 'gnd1', type: 'GND', gx: 10, gy: 18, rotation: 0, value: 0, label: 'GND' },
    ];

    const exWires: WireConnection[] = [
      // Top VCC rail
      { id: 'w1', fromPos: { gx: 4, gy: 4 }, toPos: { gx: 10, gy: 4 } },
      { id: 'w2', fromPos: { gx: 10, gy: 4 }, toPos: { gx: 18, gy: 4 } },
      // R1-R2 midpoint to Base of Q1
      { id: 'w3', fromPos: { gx: 10, gy: 6 }, toPos: { gx: 10, gy: 12 } },
      { id: 'w4', fromPos: { gx: 10, gy: 9 }, toPos: { gx: 14, gy: 9 } },
      // Rc to Collector
      { id: 'w5', fromPos: { gx: 18, gy: 6 }, toPos: { gx: 18, gy: 8 } },
      { id: 'w6', fromPos: { gx: 18, gy: 8 }, toPos: { gx: 15, gy: 8 } },
      // Emitter to Re
      { id: 'w7', fromPos: { gx: 15, gy: 10 }, toPos: { gx: 18, gy: 10 } },
      { id: 'w8', fromPos: { gx: 18, gy: 10 }, toPos: { gx: 18, gy: 12 } },
      // Bottom Ground rail
      { id: 'w9', fromPos: { gx: 4, gy: 6 }, toPos: { gx: 10, gy: 14 } },
      { id: 'w10', fromPos: { gx: 10, gy: 14 }, toPos: { gx: 18, gy: 14 } },
      { id: 'w11', fromPos: { gx: 10, gy: 14 }, toPos: { gx: 10, gy: 17 } },
    ];

    setParts(exParts);
    setWires(exWires);
    setSelectedPartId(null);
    setSelectedWireId(null);
  };

  // Load Example 2 (MOSFET Switch & Load with explicit Ground)
  const loadExample2 = () => {
    const exParts: PlacedPart[] = [
      { id: 'vdd', type: 'V', gx: 4, gy: 5, rotation: 0, value: 10, label: 'VDD' },
      { id: 'vgate', type: 'V', gx: 4, gy: 11, rotation: 0, value: 5, label: 'Vgate' },
      { id: 'rd', type: 'R', gx: 16, gy: 5, rotation: 0, value: 1000, label: 'Rd' },
      { id: 'm1', type: 'MOSFET', gx: 14, gy: 11, rotation: 0, value: 2.5, label: 'M1 (N-MOS)', params: { kn: 2.5, vth: 2.0 } },
      { id: 'c1', type: 'C', gx: 22, gy: 8, rotation: 0, value: 1e-6, label: 'C_filter' },
      { id: 'gnd1', type: 'GND', gx: 16, gy: 18, rotation: 0, value: 0, label: 'GND' },
    ];

    const exWires: WireConnection[] = [
      { id: 'w20', fromPos: { gx: 4, gy: 4 }, toPos: { gx: 16, gy: 4 } },
      { id: 'w21', fromPos: { gx: 16, gy: 4 }, toPos: { gx: 22, gy: 7 } },
      { id: 'w22', fromPos: { gx: 4, gy: 10 }, toPos: { gx: 13, gy: 11 } },
      { id: 'w23', fromPos: { gx: 16, gy: 6 }, toPos: { gx: 14, gy: 10 } },
      { id: 'w24', fromPos: { gx: 4, gy: 6 }, toPos: { gx: 16, gy: 12 } },
      { id: 'w25', fromPos: { gx: 14, gy: 12 }, toPos: { gx: 16, gy: 12 } },
      { id: 'w26', fromPos: { gx: 22, gy: 9 }, toPos: { gx: 16, gy: 12 } },
      { id: 'w27', fromPos: { gx: 16, gy: 12 }, toPos: { gx: 16, gy: 17 } },
    ];

    setParts(exParts);
    setWires(exWires);
    setSelectedPartId(null);
    setSelectedWireId(null);
  };

  useEffect(() => {
    loadExample1();
  }, []);

  // Run Solver whenever parts or wires change
  useEffect(() => {
    const elements: CircuitElement[] = parts.map((part) => ({
      id: part.id,
      type: part.type,
      pins: getPartPinMap(part.type, part.gx, part.gy, part.rotation),
      value: part.value,
      params: part.params,
    }));

    const wireSegs: WireSegment[] = wires.map((w) => ({
      id: w.id,
      fromPos: w.fromPos,
      toPos: w.toPos,
    }));

    const res = solveDCCircuit(elements, wireSegs);
    setSimResult(res);
  }, [parts, wires]);

  // Keyboard Shortcuts (R to Rotate, Delete to Delete)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        isSpacePressedRef.current = true;
      }

      if (editingPartId) return; // ignore shortcuts while editing input

      if (e.key === 'r' || e.key === 'R') {
        if (selectedPartId) {
          setParts((prev) =>
            prev.map((p) =>
              p.id === selectedPartId ? { ...p, rotation: (p.rotation + 90) % 360 } : p
            )
          );
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedPartId) {
          setParts((prev) => prev.filter((p) => p.id !== selectedPartId));
          setSelectedPartId(null);
        } else if (selectedWireId) {
          setWires((prev) => prev.filter((w) => w.id !== selectedWireId));
          setSelectedWireId(null);
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        isSpacePressedRef.current = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [selectedPartId, selectedWireId, editingPartId]);

  // Find all pin locations in circuit for hover & wiring target matching
  const allPinLocations = React.useMemo(() => {
    const pins: Array<{ gx: number; gy: number; partId: string; pinName: string }> = [];
    parts.forEach((part) => {
      const pinMap = getPartPinMap(part.type, part.gx, part.gy, part.rotation);
      Object.entries(pinMap).forEach(([pinName, pos]) => {
        pins.push({ ...pos, partId: part.id, pinName });
      });
    });
    return pins;
  }, [parts]);

  // Convert mouse screen coordinates to canvas grid (gx, gy)
  const getGridFromMouse = (e: React.MouseEvent) => {
    if (!canvasContainerRef.current) return { gx: 0, gy: 0 };
    const rect = canvasContainerRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left - pan.x) / zoom;
    const y = (e.clientY - rect.top - pan.y) / zoom;
    const gx = Math.round(x / GRID_SIZE);
    const gy = Math.round(y / GRID_SIZE);
    return { gx: Math.max(0, Math.min(CANVAS_COLS, gx)), gy: Math.max(0, Math.min(CANVAS_ROWS, gy)) };
  };

  // Find nearest pin within hit radius (1.2 grid units ~36px)
  const findNearestPin = (gx: number, gy: number) => {
    for (const pin of allPinLocations) {
      const dist = Math.hypot(pin.gx - gx, pin.gy - gy);
      if (dist <= 1.2) {
        return { gx: pin.gx, gy: pin.gy };
      }
    }
    return null;
  };

  // Handle Palette Part Drag Start (HTML5 DnD)
  const handlePaletteDragStart = (e: React.DragEvent, type: PartType) => {
    e.dataTransfer.setData('partType', type);
  };

  // Handle Canvas Drag Over & Drop
  const handleCanvasDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleCanvasDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const type = e.dataTransfer.getData('partType') as PartType;
    if (!type) return;

    const { gx, gy } = getGridFromMouse(e as any);
    const newId = `${type.toLowerCase()}_${Date.now().toString().slice(-4)}`;

    let defaultValue = 1000;
    if (type === 'V') defaultValue = 10;
    if (type === 'C') defaultValue = 1e-6;
    if (type === 'D') defaultValue = 0.7;
    if (type === 'BJT') defaultValue = 150;
    if (type === 'MOSFET') defaultValue = 2.5;
    if (type === 'GND') defaultValue = 0;

    const newPart: PlacedPart = {
      id: newId,
      type,
      gx,
      gy,
      rotation: 0,
      value: defaultValue,
      label: type === 'GND' ? 'GND' : `${type}${parts.length + 1}`,
      params: type === 'BJT' ? { beta: 150 } : type === 'MOSFET' ? { kn: 2.5, vth: 2.0 } : undefined,
    };

    setParts((prev) => [...prev, newPart]);
    setSelectedPartId(newId);
    setSelectedWireId(null);
  };

  // Canvas Mouse Event Handlers for Panning, Wiring, Part Dragging
  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1 || isSpacePressedRef.current) {
      // Middle click or Space-drag pan
      setIsPanning(true);
      startPanRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
      return;
    }

    const { gx, gy } = getGridFromMouse(e);
    const nearPin = findNearestPin(gx, gy);

    if (nearPin) {
      // Start wire creation from pin
      setActiveWireStart(nearPin);
      setWireHoverPos(nearPin);
      setSelectedPartId(null);
      setSelectedWireId(null);
      return;
    }

    // Check if clicked on placed part
    const clickedPart = parts.find(
      (p) => Math.abs(p.gx - gx) <= 1 && Math.abs(p.gy - gy) <= 1
    );

    if (clickedPart) {
      setSelectedPartId(clickedPart.id);
      setSelectedWireId(null);
      setDraggingPartId(clickedPart.id);
      setDragOffset({ gx: gx - clickedPart.gx, gy: gy - clickedPart.gy });
      return;
    }

    // Check if clicked on wire
    const clickedWire = wires.find((w) => {
      const midX = (w.fromPos.gx + w.toPos.gx) / 2;
      const midY = (w.fromPos.gy + w.toPos.gy) / 2;
      return Math.abs(midX - gx) <= 1 && Math.abs(midY - gy) <= 1;
    });

    if (clickedWire) {
      setSelectedWireId(clickedWire.id);
      setSelectedPartId(null);
      return;
    }

    // Clicked empty background
    setSelectedPartId(null);
    setSelectedWireId(null);
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (isPanning) {
      setPan({ x: e.clientX - startPanRef.current.x, y: e.clientY - startPanRef.current.y });
      return;
    }

    const { gx, gy } = getGridFromMouse(e);

    // Update generous pin hover highlight
    const nearPin = findNearestPin(gx, gy);
    setHoveredPin(nearPin);

    if (activeWireStart) {
      // Update wire live preview position
      setWireHoverPos(nearPin || { gx, gy });
      return;
    }

    if (draggingPartId) {
      // Move placed part dynamically along with its pins
      const newGx = Math.max(1, Math.min(CANVAS_COLS - 1, gx - dragOffset.gx));
      const newGy = Math.max(1, Math.min(CANVAS_ROWS - 1, gy - dragOffset.gy));

      setParts((prev) =>
        prev.map((p) => {
          if (p.id !== draggingPartId) return p;
          const oldGx = p.gx;
          const oldGy = p.gy;
          const deltaX = newGx - oldGx;
          const deltaY = newGy - oldGy;

          // Update wires attached to this part's pins
          if (deltaX !== 0 || deltaY !== 0) {
            const oldPins = getPartPinMap(p.type, oldGx, oldGy, p.rotation);
            const oldPinKeys = new Set(
              Object.values(oldPins).map((pos) => gridKey(pos.gx, pos.gy))
            );

            setWires((prevWires) =>
              prevWires.map((w) => {
                let updatedFrom = w.fromPos;
                let updatedTo = w.toPos;

                if (oldPinKeys.has(gridKey(w.fromPos.gx, w.fromPos.gy))) {
                  updatedFrom = { gx: w.fromPos.gx + deltaX, gy: w.fromPos.gy + deltaY };
                }
                if (oldPinKeys.has(gridKey(w.toPos.gx, w.toPos.gy))) {
                  updatedTo = { gx: w.toPos.gx + deltaX, gy: w.toPos.gy + deltaY };
                }

                return { ...w, fromPos: updatedFrom, toPos: updatedTo };
              })
            );
          }

          return { ...p, gx: newGx, gy: newGy };
        })
      );
    }
  };

  const handleCanvasMouseUp = () => {
    if (isPanning) {
      setIsPanning(false);
      return;
    }

    if (activeWireStart && wireHoverPos) {
      // Complete wire if endpoints are distinct
      if (
        activeWireStart.gx !== wireHoverPos.gx ||
        activeWireStart.gy !== wireHoverPos.gy
      ) {
        const newWire: WireConnection = {
          id: `w_${Date.now()}`,
          fromPos: activeWireStart,
          toPos: wireHoverPos,
        };
        setWires((prev) => [...prev, newWire]);
      }
      setActiveWireStart(null);
      setWireHoverPos(null);
      return;
    }

    if (draggingPartId) {
      setDraggingPartId(null);
    }
  };

  // Zoom Handler
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
    setZoom((prev) => Math.max(0.6, Math.min(2.2, prev * zoomFactor)));
  };

  const selectedPart = parts.find((p) => p.id === selectedPartId);

  return (
    <div className="w-full h-full bg-[#060912] flex flex-col overflow-hidden text-[#E8ECF4] select-none">
      {/* Top Header Bar & Presets */}
      <div className="h-11 border-b border-white/10 bg-[#141A2B] px-4 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono font-bold text-[#D4C05A] tracking-wider uppercase flex items-center gap-2">
            <span>⚡ Interactive DC Nodal Builder</span>
          </span>
          <div className="text-[10px] font-mono px-2 py-0.5 rounded border border-[#3DD6C4]/30 bg-[#3DD6C4]/10 text-[#3DD6C4]">
            v2.5 MNA Engine
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] text-[#8892A8] font-mono">Preloaded Circuits:</span>
          <button
            onClick={loadExample1}
            className="text-[10px] font-mono px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 border border-white/15 text-[#E8ECF4] font-semibold transition-colors"
          >
            NPN Bias Divider
          </button>
          <button
            onClick={loadExample2}
            className="text-[10px] font-mono px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 border border-white/15 text-[#E8ECF4] font-semibold transition-colors"
          >
            MOSFET Switch
          </button>
          <button
            onClick={() => {
              setParts([]);
              setWires([]);
              setSelectedPartId(null);
              setSelectedWireId(null);
            }}
            className="text-[10px] font-mono px-2.5 py-1 rounded bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 font-semibold transition-colors"
          >
            Clear Canvas
          </button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Left Drag & Drop Parts Palette */}
        <div className="w-52 bg-[#0A0E1A] border-r border-white/10 p-3 flex flex-col gap-3 flex-shrink-0 overflow-y-auto">
          <div className="text-[10px] font-mono font-bold text-[#8892A8] uppercase tracking-wider">
            Parts Palette (Drag & Drop)
          </div>

          <div className="flex flex-col gap-2">
            {[
              { type: 'GND' as PartType, label: '⏚ Ground (GND)', desc: 'Required net 0 reference' },
              { type: 'V' as PartType, label: '🔋 DC Voltage Source', desc: 'Fixed potential' },
              { type: 'R' as PartType, label: '⚡ Resistor (R)', desc: 'G = 1/R' },
              { type: 'C' as PartType, label: '🔋 Capacitor (C)', desc: 'DC open circuit' },
              { type: 'D' as PartType, label: '🔻 Silicon Diode', desc: 'PN junction' },
              { type: 'BJT' as PartType, label: '🔲 NPN Transistor', desc: 'β = 150 current gain' },
              { type: 'MOSFET' as PartType, label: '🔲 N-MOSFET', desc: 'Field-effect switch' },
            ].map((item) => (
              <div
                key={item.type}
                draggable
                onDragStart={(e) => handlePaletteDragStart(e, item.type)}
                className="p-2.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 cursor-grab active:cursor-grabbing transition-all hover:border-[#D4C05A]"
              >
                <div className="text-xs font-mono font-bold text-[#E8ECF4] flex items-center justify-between">
                  <span>{item.label}</span>
                  <span className="text-[9px] px-1 bg-[#D4C05A]/20 text-[#D4C05A] rounded">DRAG</span>
                </div>
                <div className="text-[9.5px] text-[#8892A8] font-mono mt-0.5">{item.desc}</div>
              </div>
            ))}
          </div>

          {/* Selected Part Inspector */}
          {selectedPart && (
            <div className="mt-auto p-3 rounded border border-[#D4C05A]/40 bg-[#141A2B] flex flex-col gap-2">
              <div className="text-[10px] font-mono font-bold text-[#D4C05A] uppercase flex justify-between">
                <span>Inspector: {selectedPart.label}</span>
                <span>R: {selectedPart.rotation}°</span>
              </div>
              <div className="text-[10px] font-mono text-[#8892A8]">
                Type: {selectedPart.type} | Pos: ({selectedPart.gx}, {selectedPart.gy})
              </div>

              {selectedPart.type !== 'GND' && (
                <div className="flex flex-col gap-1">
                  <label className="text-[9.5px] font-mono text-[#E8ECF4]">Value / Parameter:</label>
                  <input
                    type="text"
                    value={
                      editingPartId === selectedPart.id
                        ? editInputValue
                        : formatEngineeringValue(
                            selectedPart.value,
                            selectedPart.type === 'R' ? 'Ω' : selectedPart.type === 'V' ? 'V' : ''
                          )
                    }
                    onFocus={() => {
                      setEditingPartId(selectedPart.id);
                      setEditInputValue(selectedPart.value.toString());
                    }}
                    onChange={(e) => setEditInputValue(e.target.value)}
                    className="bg-[#0A0E1A] border border-white/20 px-2 py-1 text-xs font-mono text-[#E8ECF4] rounded outline-none focus:border-[#3DD6C4]"
                  />
                  <button
                    onClick={() => {
                      const parsed = parseEngineeringValue(editInputValue, selectedPart.value);
                      setParts((prev) =>
                        prev.map((p) => (p.id === selectedPart.id ? { ...p, value: parsed } : p))
                      );
                      setEditingPartId(null);
                    }}
                    className="mt-1 py-1 bg-[#D4C05A] text-[#0A0E1A] font-bold rounded text-[10px] font-mono hover:bg-[#E5D26B]"
                  >
                    Apply Value
                  </button>
                </div>
              )}

              <div className="flex gap-1.5 mt-1">
                <button
                  onClick={() =>
                    setParts((prev) =>
                      prev.map((p) =>
                        p.id === selectedPart.id ? { ...p, rotation: (p.rotation + 90) % 360 } : p
                      )
                    )
                  }
                  className="flex-1 py-1 bg-white/10 hover:bg-white/20 text-[#E8ECF4] font-bold rounded text-[10px] font-mono border border-white/10"
                >
                  Rotate (R)
                </button>
                <button
                  onClick={() => {
                    setParts((prev) => prev.filter((p) => p.id !== selectedPart.id));
                    setSelectedPartId(null);
                  }}
                  className="flex-1 py-1 bg-red-500/20 text-red-300 font-bold rounded text-[10px] font-mono border border-red-500/30 hover:bg-red-500/30"
                >
                  Delete
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Interactive Canvas Stage */}
        <div
          className="flex-1 relative overflow-hidden bg-[#060912] p-2 flex items-center justify-center cursor-crosshair"
          onDragOver={handleCanvasDragOver}
          onDrop={handleCanvasDrop}
          onWheel={handleWheel}
        >
          {/* Zoom & Pan Scale Container */}
          <div
            ref={canvasContainerRef}
            className="relative bg-[#0A0E1A] border border-white/10 rounded-lg shadow-2xl overflow-hidden"
            style={{
              width: CANVAS_COLS * GRID_SIZE,
              height: CANVAS_ROWS * GRID_SIZE,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            onMouseDown={handleCanvasMouseDown}
            onMouseMove={handleCanvasMouseMove}
            onMouseUp={handleCanvasMouseUp}
          >
            {/* SVG Canvas Content */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none">
              <defs>
                <pattern id="gridDots" width={GRID_SIZE} height={GRID_SIZE} patternUnits="userSpaceOnUse">
                  <circle cx={GRID_SIZE / 2} cy={GRID_SIZE / 2} r="1" fill="#8892A8" fillOpacity="0.3" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#gridDots)" />

              {/* Render Wires with Orthogonal Right-Angle Routing */}
              {wires.map((w) => {
                const x1 = w.fromPos.gx * GRID_SIZE;
                const y1 = w.fromPos.gy * GRID_SIZE;
                const x2 = w.toPos.gx * GRID_SIZE;
                const y2 = w.toPos.gy * GRID_SIZE;
                const isSelected = w.id === selectedWireId;

                // Orthogonal path points: from -> (x2, y1) -> to
                const pathData = `M ${x1} ${y1} L ${x2} ${y1} L ${x2} ${y2}`;

                return (
                  <g key={w.id}>
                    <path
                      d={pathData}
                      fill="none"
                      stroke={isSelected ? '#D4C05A' : '#3DD6C4'}
                      strokeWidth={isSelected ? '3.5' : '2.5'}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {/* Wire junction dots */}
                    <circle cx={x1} cy={y1} r="3" fill="#3DD6C4" />
                    <circle cx={x2} cy={y2} r="3" fill="#3DD6C4" />
                  </g>
                );
              })}

              {/* Live Wiring Preview Path */}
              {activeWireStart && wireHoverPos && (
                <path
                  d={`M ${activeWireStart.gx * GRID_SIZE} ${activeWireStart.gy * GRID_SIZE} L ${
                    wireHoverPos.gx * GRID_SIZE
                  } ${activeWireStart.gy * GRID_SIZE} L ${wireHoverPos.gx * GRID_SIZE} ${
                    wireHoverPos.gy * GRID_SIZE
                  }`}
                  fill="none"
                  stroke="#D4C05A"
                  strokeWidth="2.5"
                  strokeDasharray="4,4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Pin Hover Highlight Ring (Generous Hit Radius) */}
              {hoveredPin && (
                <circle
                  cx={hoveredPin.gx * GRID_SIZE}
                  cy={hoveredPin.gy * GRID_SIZE}
                  r="8"
                  fill="none"
                  stroke="#D4C05A"
                  strokeWidth="2"
                  className="animate-pulse"
                />
              )}

              {/* Render Placed Components */}
              {parts.map((part) => {
                const px = part.gx * GRID_SIZE;
                const py = part.gy * GRID_SIZE;
                const isSelected = part.id === selectedPartId;
                const pinMap = getPartPinMap(part.type, part.gx, part.gy, part.rotation);

                return (
                  <g
                    key={part.id}
                    transform={`translate(${px}, ${py}) rotate(${part.rotation})`}
                    className="cursor-pointer"
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setParts((prev) => prev.filter((p) => p.id !== part.id));
                      if (selectedPartId === part.id) setSelectedPartId(null);
                    }}
                  >
                    {/* Selection halo */}
                    {isSelected && (
                      <rect
                        x="-24"
                        y="-24"
                        width="48"
                        height="48"
                        fill="none"
                        stroke="#D4C05A"
                        strokeWidth="1.5"
                        strokeDasharray="3,3"
                        rx="4"
                      />
                    )}

                    {/* Ground Symbol (GND) */}
                    {part.type === 'GND' && (
                      <g>
                        <line x1="0" y1="-30" x2="0" y2="0" stroke="#3DD6C4" strokeWidth="2.5" />
                        <line x1="-16" y1="0" x2="16" y2="0" stroke="#3DD6C4" strokeWidth="2.5" />
                        <line x1="-10" y1="6" x2="10" y2="6" stroke="#3DD6C4" strokeWidth="2" />
                        <line x1="-4" y1="12" x2="4" y2="12" stroke="#3DD6C4" strokeWidth="1.5" />
                        <text x="18" y="4" fill="#3DD6C4" fontSize="10" fontFamily="monospace" fontWeight="bold">
                          GND
                        </text>
                      </g>
                    )}

                    {/* Resistor (R) */}
                    {part.type === 'R' && (
                      <g>
                        <line x1="0" y1="-30" x2="0" y2="-12" stroke="#3DD6C4" strokeWidth="2" />
                        <rect x="-8" y="-12" width="16" height="24" fill="#141A2B" stroke="#3DD6C4" strokeWidth="1.5" rx="2" />
                        <line x1="0" y1="12" x2="0" y2="30" stroke="#3DD6C4" strokeWidth="2" />
                        <text x="12" y="4" fill="#D4C05A" fontSize="9" fontFamily="monospace" fontWeight="bold">
                          {part.label} ({formatEngineeringValue(part.value, 'Ω')})
                        </text>
                      </g>
                    )}

                    {/* Capacitor (C) */}
                    {part.type === 'C' && (
                      <g>
                        <line x1="0" y1="-30" x2="0" y2="-5" stroke="#3DD6C4" strokeWidth="2" />
                        <line x1="-12" y1="-5" x2="12" y2="-5" stroke="#3DD6C4" strokeWidth="2.5" />
                        <line x1="-12" y1="5" x2="12" y2="5" stroke="#3DD6C4" strokeWidth="2.5" />
                        <line x1="0" y1="5" x2="0" y2="30" stroke="#3DD6C4" strokeWidth="2" />
                        <text x="14" y="4" fill="#D4C05A" fontSize="9" fontFamily="monospace" fontWeight="bold">
                          {part.label} ({formatEngineeringValue(part.value, 'F')})
                        </text>
                      </g>
                    )}

                    {/* Voltage Source (V) */}
                    {part.type === 'V' && (
                      <g>
                        <line x1="0" y1="-30" x2="0" y2="-14" stroke="#8892A8" strokeWidth="2" />
                        <circle cx="0" cy="0" r="14" fill="#141A2B" stroke="#D4C05A" strokeWidth="2" />
                        <text x="0" y="-3" fill="#D4C05A" fontSize="10" fontFamily="monospace" textAnchor="middle" fontWeight="bold">+</text>
                        <text x="0" y="8" fill="#8892A8" fontSize="10" fontFamily="monospace" textAnchor="middle" fontWeight="bold">-</text>
                        <line x1="0" y1="14" x2="0" y2="30" stroke="#8892A8" strokeWidth="2" />
                        <text x="18" y="4" fill="#D4C05A" fontSize="9" fontFamily="monospace" fontWeight="bold">
                          {part.label} ({part.value}V)
                        </text>
                      </g>
                    )}

                    {/* Diode (D) */}
                    {part.type === 'D' && (
                      <g>
                        <line x1="0" y1="-30" x2="0" y2="-10" stroke="#3DD6C4" strokeWidth="2" />
                        <polygon points="0,10 -10,-10 10,-10" fill="#141A2B" stroke="#3DD6C4" strokeWidth="2" />
                        <line x1="-10" y1="10" x2="10" y2="10" stroke="#3DD6C4" strokeWidth="2.5" />
                        <line x1="0" y1="10" x2="0" y2="30" stroke="#3DD6C4" strokeWidth="2" />
                        <text x="14" y="4" fill="#D4C05A" fontSize="9" fontFamily="monospace" fontWeight="bold">
                          {part.label}
                        </text>
                      </g>
                    )}

                    {/* NPN BJT */}
                    {part.type === 'BJT' && (
                      <g>
                        <line x1="-30" y1="0" x2="-8" y2="0" stroke="#3DD6C4" strokeWidth="2" />
                        <line x1="-8" y1="-12" x2="-8" y2="12" stroke="#D4C05A" strokeWidth="3" />
                        <line x1="-8" y1="-6" x2="0" y2="-30" stroke="#D4C05A" strokeWidth="2" />
                        <line x1="-8" y1="6" x2="0" y2="30" stroke="#D4C05A" strokeWidth="2" />
                        <polygon points="-1,28 -7,20 -2,20" fill="#D4C05A" />
                        <text x="8" y="4" fill="#D4C05A" fontSize="9" fontFamily="monospace" fontWeight="bold">
                          {part.label} (β={part.value})
                        </text>
                      </g>
                    )}

                    {/* MOSFET */}
                    {part.type === 'MOSFET' && (
                      <g>
                        <line x1="-30" y1="0" x2="-10" y2="0" stroke="#3DD6C4" strokeWidth="2" />
                        <line x1="-10" y1="-12" x2="-10" y2="12" stroke="#D4C05A" strokeWidth="2.5" />
                        <line x1="-4" y1="-12" x2="-4" y2="12" stroke="#D4C05A" strokeWidth="1.5" strokeDasharray="4,2" />
                        <line x1="-4" y1="-10" x2="0" y2="-30" stroke="#3DD6C4" strokeWidth="2" />
                        <line x1="-4" y1="10" x2="0" y2="30" stroke="#3DD6C4" strokeWidth="2" />
                        <text x="8" y="4" fill="#D4C05A" fontSize="9" fontFamily="monospace" fontWeight="bold">
                          {part.label}
                        </text>
                      </g>
                    )}

                    {/* Render Terminal Pins (Target circles) */}
                    {Object.entries(pinMap).map(([pName, pPos]) => {
                      // Convert world pin position back to component relative offset for SVG rendering
                      const relX = (pPos.gx - part.gx) * GRID_SIZE;
                      const relY = (pPos.gy - part.gy) * GRID_SIZE;
                      // Counter-rotate relative pin for SVG group coordinate space
                      const rad = (-part.rotation * Math.PI) / 180;
                      const localX = relX * Math.cos(rad) - relY * Math.sin(rad);
                      const localY = relX * Math.sin(rad) + relY * Math.cos(rad);

                      return (
                        <circle
                          key={pName}
                          cx={localX}
                          cy={localY}
                          r="3.5"
                          fill="#3DD6C4"
                          stroke="#0A0E1A"
                          strokeWidth="1.5"
                        />
                      );
                    })}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Right Console: MNA Solver Results & Node Table */}
        <div className="w-72 bg-[#0A0E1A] border-l border-white/10 p-3 flex flex-col gap-3 flex-shrink-0">
          <div className="text-[10px] font-mono font-bold text-[#8892A8] uppercase tracking-wider">
            Nodal Solver Diagnostics
          </div>

          <div
            className={`p-3 rounded border text-xs font-mono font-semibold flex flex-col gap-1 ${
              simResult.converged
                ? 'bg-[#3DD6C4]/10 border-[#3DD6C4]/40 text-[#3DD6C4]'
                : 'bg-red-500/10 border-red-500/40 text-red-400'
            }`}
          >
            <div className="flex justify-between items-center">
              <span>{simResult.converged ? '✓ Converged' : '⚠️ Diverged'}</span>
              <span className="text-[10px] opacity-80">{simResult.iterations} iters</span>
            </div>
            {simResult.message && (
              <div className="text-[10px] font-mono font-normal opacity-90 mt-0.5">
                {simResult.message}
              </div>
            )}
          </div>

          {/* Computed Net Voltages */}
          <div className="flex-1 overflow-auto flex flex-col gap-1 rounded border border-white/10 bg-[#141A2B] p-2.5">
            <div className="text-[10px] font-mono font-bold text-[#D4C05A] border-b border-white/10 pb-1.5 mb-1 flex justify-between">
              <span>Merged Electrical Nets</span>
              <span>DC Voltage</span>
            </div>
            {Object.keys(simResult.nodeVoltages).length === 0 ? (
              <div className="text-[10px] font-mono text-[#8892A8] italic p-1">
                No closed circuit detected.
              </div>
            ) : (
              Object.entries(simResult.nodeVoltages).map(([nodeId, v]) => (
                <div key={nodeId} className="flex justify-between items-center text-[10px] font-mono py-0.5 border-b border-white/5">
                  <span className="text-[#8892A8] font-bold">
                    Net {nodeId === '0' ? '0 (GND)' : nodeId}:
                  </span>
                  <span className="text-[#E8ECF4] font-bold">{(v as number).toFixed(2)} V</span>
                </div>
              ))
            )}
          </div>

          {/* User Controls & Shortcuts Legend */}
          <div className="text-[9.5px] font-mono text-[#8892A8] p-2.5 rounded bg-white/5 border border-white/5 leading-relaxed space-y-1">
            <div className="text-[10px] font-bold text-[#E8ECF4]">💡 Canvas Shortcuts</div>
            <div>• Drag parts from palette to grid</div>
            <div>• Drag placed parts to move (wires follow)</div>
            <div>• Click pin-to-pin to add wires</div>
            <div>• Select part & press <strong className="text-[#D4C05A]">R</strong> to rotate</div>
            <div>• Press <strong className="text-[#D4C05A]">Delete</strong> or right-click to remove</div>
            <div>• Pan: <strong className="text-[#D4C05A]">Space+Drag</strong> | Zoom: <strong className="text-[#D4C05A]">Scroll</strong></div>
          </div>
        </div>
      </div>
    </div>
  );
};
