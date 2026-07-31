import React, { useState } from 'react';
import {
  ComponentType,
  BJTParameters,
  DiodeParameters,
  MOSFETParameters,
  BJTOutputs,
  DiodeOutputs,
  MOSFETOutputs,
} from '../types';
import { parseEngineeringValue, formatEngineeringValue } from '../utils/units';

export type BJTCircuitMode = 'common-emitter' | 'voltage-divider';

export interface CircuitSchematicProps {
  component: ComponentType;
  bjtParams: BJTParameters;
  diodeParams: DiodeParameters;
  mosfetParams: MOSFETParameters;
  bjtOutputs: BJTOutputs;
  diodeOutputs: DiodeOutputs;
  mosfetOutputs: MOSFETOutputs;
  bjtCircuitMode: BJTCircuitMode;
  onChangeBJTCircuitMode: (mode: BJTCircuitMode) => void;
  // Circuit passive parameters passed from App state
  circuitValues: {
    bjtCe: { vcc: number; rc: number; rb: number; vin: number };
    bjtVd: { vcc: number; r1: number; r2: number; rc: number; re: number };
    diode: { vac: number; rl: number };
    mosfet: { vdd: number; rd: number; vgsIn: number };
  };
  onUpdateCircuitValue: (circuitKey: string, field: string, value: number) => void;
  onResetDefaults: () => void;
}

export const CircuitSchematic: React.FC<CircuitSchematicProps> = ({
  component,
  bjtParams,
  diodeParams,
  mosfetParams,
  bjtOutputs,
  diodeOutputs,
  mosfetOutputs,
  bjtCircuitMode,
  onChangeBJTCircuitMode,
  circuitValues,
  onUpdateCircuitValue,
  onResetDefaults,
}) => {
  // Inline editing state
  const [editingField, setEditingField] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState<string>('');

  const startEdit = (field: string, currentVal: number, unit = '') => {
    setEditingField(field);
    setInputValue(formatEngineeringValue(currentVal, unit));
  };

  const commitEdit = (circuitKey: string, field: string, defaultVal: number) => {
    if (!editingField) return;
    const parsed = parseEngineeringValue(inputValue, defaultVal);
    onUpdateCircuitValue(circuitKey, field, parsed);
    setEditingField(null);
  };

  // Extract circuit parameters
  const ceVals = circuitValues.bjtCe;
  const vdVals = circuitValues.bjtVd;
  const diodeVals = circuitValues.diode;
  const mosfetVals = circuitValues.mosfet;

  // Compute Voltage Divider Bias Q-point node voltages for annotation
  const vdVcc = vdVals.vcc;
  const vdR1 = vdVals.r1;
  const vdR2 = vdVals.r2;
  const vdRc = vdVals.rc;
  const vdRe = vdVals.re;

  const vTh = (vdVcc * vdR2) / (vdR1 + vdR2);
  const rTh = (vdR1 * vdR2) / (vdR1 + vdR2);
  const beta = bjtOutputs.beta || 150;
  const ibAmp = Math.max(0, (vTh - 0.7) / (rTh + (beta + 1) * vdRe));
  const ibuA = ibAmp * 1e6;
  const icmA = (ibuA * beta) / 1000;
  const ieA = (beta + 1) * (ibuA / 1e6);
  const veV = ieA * vdRe;
  const vbV = veV + 0.7;
  const vceV = Math.max(0.2, vdVcc - (icmA / 1000) * vdRc - veV);

  return (
    <div className="w-full h-full bg-[#141A2B] border-t border-white/10 flex flex-col p-3 select-none relative overflow-hidden flex-shrink-0">
      {/* 1px top edge highlight */}
      <div className="absolute top-0 left-0 right-0 h-[1px] bg-white/15" />

      {/* Header Controls & Dropdown */}
      <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-[#3DD6C4] animate-pulse" />
          <span className="text-[10px] uppercase font-mono tracking-widest font-bold text-[#E8ECF4]">
            Circuit Schematic — Equivalent Application
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Dropdown for BJT circuit selection */}
          {component === 'bjt' && (
            <div className="flex items-center gap-1.5 bg-[#0A0E1A] border border-white/15 rounded px-2 py-0.5 text-[10px] font-mono">
              <span className="text-[#8892A8]">Topology:</span>
              <select
                value={bjtCircuitMode}
                onChange={(e) => onChangeBJTCircuitMode(e.target.value as BJTCircuitMode)}
                className="bg-transparent text-[#D4C05A] font-bold outline-none cursor-pointer"
              >
                <option value="common-emitter" className="bg-[#141A2B] text-white">
                  Common-Emitter Amp
                </option>
                <option value="voltage-divider" className="bg-[#141A2B] text-white">
                  Voltage-Divider Bias
                </option>
              </select>
            </div>
          )}

          {component === 'diode' && (
            <div className="text-[10px] font-mono text-[#D4C05A] bg-[#D4C05A]/10 border border-[#D4C05A]/30 px-2 py-0.5 rounded font-semibold">
              Half-Wave Rectifier
            </div>
          )}

          {component === 'mosfet' && (
            <div className="text-[10px] font-mono text-[#D4C05A] bg-[#D4C05A]/10 border border-[#D4C05A]/30 px-2 py-0.5 rounded font-semibold">
              Common-Source Amp
            </div>
          )}

          {/* Reset to defaults button */}
          <button
            onClick={onResetDefaults}
            className="text-[9.5px] font-mono px-2 py-0.5 bg-white/5 hover:bg-white/10 text-[#8892A8] hover:text-[#E8ECF4] border border-white/10 rounded transition-colors"
            title="Reset circuit component values to default"
          >
            Reset Defaults
          </button>
        </div>
      </div>

      {/* SVG Diagram Area */}
      <div className="flex-1 min-h-0 relative flex items-center justify-center bg-[#0A0E1A]/80 rounded border border-white/5 p-1">
        {/* BJT COMMON-EMITTER */}
        {component === 'bjt' && bjtCircuitMode === 'common-emitter' && (
          <div className="w-full h-full flex items-center justify-center relative">
            <svg viewBox="0 0 500 130" className="w-full h-full max-w-[540px]">
              {/* Power Rail VCC */}
              <line x1="220" y1="15" x2="380" y2="15" stroke="#8892A8" strokeWidth="2" />
              <g
                className="cursor-pointer hover:opacity-80"
                onClick={() => startEdit('bjtCe_vcc', ceVals.vcc, 'V')}
              >
                <text x="300" y="12" fill="#D4C05A" fontSize="10" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
                  +VCC ({ceVals.vcc}V) ✎
                </text>
              </g>

              {/* RC Resistor */}
              <line x1="300" y1="15" x2="300" y2="35" stroke="#3DD6C4" strokeWidth="2" />
              <rect x="293" y="35" width="14" height="24" fill="#0A0E1A" stroke="#3DD6C4" strokeWidth="1.5" />
              <g
                className="cursor-pointer hover:opacity-80"
                onClick={() => startEdit('bjtCe_rc', ceVals.rc, 'Ω')}
              >
                <text x="315" y="50" fill="#3DD6C4" fontSize="9" fontFamily="monospace" fontWeight="bold">
                  Rc = {formatEngineeringValue(ceVals.rc, 'Ω')} ✎
                </text>
              </g>
              <line x1="300" y1="59" x2="300" y2="72" stroke="#3DD6C4" strokeWidth="2" />

              {/* VIN Source & RB Resistor */}
              <g
                className="cursor-pointer hover:opacity-80"
                onClick={() => startEdit('bjtCe_vin', ceVals.vin, 'V')}
              >
                <text x="55" y="75" fill="#E8ECF4" fontSize="9" fontFamily="monospace" fontWeight="bold">
                  Vin = {ceVals.vin}V ✎
                </text>
              </g>
              <line x1="100" y1="72" x2="115" y2="72" stroke="#3DD6C4" strokeWidth="2" />

              {/* RB Resistor */}
              <rect x="115" y="65" width="28" height="14" fill="#0A0E1A" stroke="#3DD6C4" strokeWidth="1.5" />
              <g
                className="cursor-pointer hover:opacity-80"
                onClick={() => startEdit('bjtCe_rb', ceVals.rb, 'Ω')}
              >
                <text x="129" y="60" fill="#3DD6C4" fontSize="8" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
                  Rb = {formatEngineeringValue(ceVals.rb, 'Ω')} ✎
                </text>
              </g>
              <line x1="143" y1="72" x2="190" y2="72" stroke="#3DD6C4" strokeWidth="2" />

              {/* Transistor Symbol */}
              <circle cx="210" cy="72" r="22" fill="#D4C05A" fillOpacity="0.1" stroke="#D4C05A" strokeWidth="1.5" className="animate-pulse" />
              <line x1="190" y1="58" x2="190" y2="86" stroke="#D4C05A" strokeWidth="3" />
              <line x1="190" y1="65" x2="210" y2="52" stroke="#D4C05A" strokeWidth="2" />
              <line x1="210" y1="52" x2="300" y2="72" stroke="#3DD6C4" strokeWidth="2" />
              <line x1="190" y1="79" x2="210" y2="92" stroke="#D4C05A" strokeWidth="2" />
              <polygon points="208,91 198,84 202,93" fill="#D4C05A" />
              <line x1="210" y1="92" x2="210" y2="110" stroke="#3DD6C4" strokeWidth="2" />

              {/* Ground */}
              <line x1="195" y1="110" x2="225" y2="110" stroke="#8892A8" strokeWidth="2" />
              <line x1="202" y1="114" x2="218" y2="114" stroke="#8892A8" strokeWidth="1.5" />
              <line x1="207" y1="118" x2="213" y2="118" stroke="#8892A8" strokeWidth="1" />

              {/* Annotations */}
              <g transform="translate(110, 85)">
                <rect x="0" y="0" width="75" height="18" rx="3" fill="#141A2B" stroke="#D4C05A" strokeWidth="1" />
                <text x="37" y="12" fill="#D4C05A" fontSize="9" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
                  Ib = {bjtParams.ib.toFixed(1)} µA
                </text>
              </g>

              <g transform="translate(325, 40)">
                <rect x="0" y="0" width="85" height="18" rx="3" fill="#141A2B" stroke="#3DD6C4" strokeWidth="1" />
                <text x="42" y="12" fill="#3DD6C4" fontSize="9" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
                  Ic = {bjtOutputs.ic.toFixed(2)} mA
                </text>
              </g>

              <g transform="translate(245, 80)">
                <rect x="0" y="0" width="85" height="18" rx="3" fill="#141A2B" stroke="#D4C05A" strokeWidth="1" />
                <text x="42" y="12" fill="#D4C05A" fontSize="9" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
                  Vce = {bjtParams.vce.toFixed(2)} V
                </text>
              </g>
            </svg>
          </div>
        )}

        {/* BJT VOLTAGE-DIVIDER BIAS */}
        {component === 'bjt' && bjtCircuitMode === 'voltage-divider' && (
          <div className="w-full h-full flex items-center justify-center relative">
            <svg viewBox="0 0 520 130" className="w-full h-full max-w-[560px]">
              {/* VCC Top Rail */}
              <line x1="120" y1="12" x2="360" y2="12" stroke="#8892A8" strokeWidth="2" />
              <g className="cursor-pointer hover:opacity-80" onClick={() => startEdit('bjtVd_vcc', vdVcc, 'V')}>
                <text x="240" y="10" fill="#D4C05A" fontSize="9" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
                  +VCC ({vdVcc}V) ✎
                </text>
              </g>

              {/* R1 Resistor */}
              <line x1="150" y1="12" x2="150" y2="28" stroke="#3DD6C4" strokeWidth="1.5" />
              <rect x="143" y="28" width="14" height="24" fill="#0A0E1A" stroke="#3DD6C4" strokeWidth="1.5" />
              <g className="cursor-pointer hover:opacity-80" onClick={() => startEdit('bjtVd_r1', vdR1, 'Ω')}>
                <text x="135" y="42" fill="#3DD6C4" fontSize="8" fontFamily="monospace" textAnchor="end" fontWeight="bold">
                  R1={formatEngineeringValue(vdR1, 'Ω')}✎
                </text>
              </g>
              <line x1="150" y1="52" x2="150" y2="72" stroke="#3DD6C4" strokeWidth="1.5" />

              {/* R2 Resistor */}
              <rect x="143" y="72" width="14" height="24" fill="#0A0E1A" stroke="#3DD6C4" strokeWidth="1.5" />
              <g className="cursor-pointer hover:opacity-80" onClick={() => startEdit('bjtVd_r2', vdR2, 'Ω')}>
                <text x="135" y="86" fill="#3DD6C4" fontSize="8" fontFamily="monospace" textAnchor="end" fontWeight="bold">
                  R2={formatEngineeringValue(vdR2, 'Ω')}✎
                </text>
              </g>
              <line x1="150" y1="96" x2="150" y2="115" stroke="#3DD6C4" strokeWidth="1.5" />

              {/* Base Wire from divider junction */}
              <line x1="150" y1="62" x2="210" y2="62" stroke="#3DD6C4" strokeWidth="1.5" />

              {/* RC Resistor */}
              <line x1="320" y1="12" x2="320" y2="28" stroke="#3DD6C4" strokeWidth="1.5" />
              <rect x="313" y="28" width="14" height="24" fill="#0A0E1A" stroke="#3DD6C4" strokeWidth="1.5" />
              <g className="cursor-pointer hover:opacity-80" onClick={() => startEdit('bjtVd_rc', vdRc, 'Ω')}>
                <text x="332" y="42" fill="#3DD6C4" fontSize="8" fontFamily="monospace" fontWeight="bold">
                  Rc={formatEngineeringValue(vdRc, 'Ω')}✎
                </text>
              </g>
              <line x1="320" y1="52" x2="320" y2="58" stroke="#3DD6C4" strokeWidth="1.5" />

              {/* Transistor Symbol */}
              <circle cx="230" cy="62" r="20" fill="#D4C05A" fillOpacity="0.1" stroke="#D4C05A" strokeWidth="1.5" className="animate-pulse" />
              <line x1="210" y1="50" x2="210" y2="74" stroke="#D4C05A" strokeWidth="2.5" />
              <line x1="210" y1="54" x2="230" y2="44" stroke="#D4C05A" strokeWidth="1.5" />
              <line x1="230" y1="44" x2="320" y2="58" stroke="#3DD6C4" strokeWidth="1.5" />
              <line x1="210" y1="70" x2="230" y2="80" stroke="#D4C05A" strokeWidth="1.5" />
              <polygon points="228,79 219,73 222,81" fill="#D4C05A" />
              <line x1="230" y1="80" x2="230" y2="88" stroke="#3DD6C4" strokeWidth="1.5" />

              {/* RE Resistor */}
              <rect x="223" y="88" width="14" height="22" fill="#0A0E1A" stroke="#3DD6C4" strokeWidth="1.5" />
              <g className="cursor-pointer hover:opacity-80" onClick={() => startEdit('bjtVd_re', vdRe, 'Ω')}>
                <text x="242" y="102" fill="#3DD6C4" fontSize="8" fontFamily="monospace" fontWeight="bold">
                  Re={formatEngineeringValue(vdRe, 'Ω')}✎
                </text>
              </g>
              <line x1="230" y1="110" x2="230" y2="115" stroke="#3DD6C4" strokeWidth="1.5" />

              {/* Ground Rail */}
              <line x1="120" y1="115" x2="360" y2="115" stroke="#8892A8" strokeWidth="1.5" />
              <line x1="230" y1="115" x2="230" y2="122" stroke="#8892A8" strokeWidth="1.5" />
              <line x1="220" y1="122" x2="240" y2="122" stroke="#8892A8" strokeWidth="1.5" />
              <line x1="224" y1="125" x2="236" y2="125" stroke="#8892A8" strokeWidth="1" />

              {/* Q-point computed readouts */}
              <g transform="translate(370, 20)">
                <rect x="0" y="0" width="140" height="95" rx="4" fill="#0A0E1A" stroke="#D4C05A" strokeWidth="1" />
                <text x="70" y="14" fill="#D4C05A" fontSize="9" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
                  Q-Point Analysis
                </text>
                <text x="10" y="30" fill="#E8ECF4" fontSize="8.5" fontFamily="monospace">
                  V_B = {vbV.toFixed(2)} V
                </text>
                <text x="10" y="44" fill="#E8ECF4" fontSize="8.5" fontFamily="monospace">
                  V_E = {veV.toFixed(2)} V
                </text>
                <text x="10" y="58" fill="#3DD6C4" fontSize="8.5" fontFamily="monospace" fontWeight="bold">
                  I_C = {icmA.toFixed(2)} mA
                </text>
                <text x="10" y="72" fill="#D4C05A" fontSize="8.5" fontFamily="monospace" fontWeight="bold">
                  V_CE = {vceV.toFixed(2)} V
                </text>
                <text x="10" y="86" fill="#3DD6C4" fontSize="8" fontFamily="monospace" fontWeight="bold">
                  Region: {bjtOutputs.operatingRegion}
                </text>
              </g>
            </svg>
          </div>
        )}

        {/* DIODE HALF-WAVE RECTIFIER */}
        {component === 'diode' && (
          <div className="w-full h-full flex items-center justify-center relative">
            <svg viewBox="0 0 500 130" className="w-full h-full max-w-[540px]">
              {/* AC Source */}
              <circle cx="80" cy="65" r="16" fill="#0A0E1A" stroke="#8892A8" strokeWidth="2" />
              <path d="M72 65 Q76 58 80 65 T88 65" fill="none" stroke="#3DD6C4" strokeWidth="2" />
              <g className="cursor-pointer hover:opacity-80" onClick={() => startEdit('diode_vac', diodeVals.vac, 'V')}>
                <text x="80" y="96" fill="#3DD6C4" fontSize="9" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
                  Vac = {diodeVals.vac}V Peak ✎
                </text>
              </g>

              <line x1="96" y1="65" x2="190" y2="65" stroke="#3DD6C4" strokeWidth="2" />

              {/* Diode Symbol */}
              <circle cx="210" cy="65" r="22" fill="#D4C05A" fillOpacity="0.1" stroke="#D4C05A" strokeWidth="1.5" className="animate-pulse" />
              <polygon points="198,52 198,78 218,65" fill="#D4C05A" stroke="#D4C05A" strokeWidth="1.5" />
              <line x1="218" y1="52" x2="218" y2="78" stroke="#D4C05A" strokeWidth="3" />

              <line x1="218" y1="65" x2="350" y2="65" stroke="#3DD6C4" strokeWidth="2" />
              <line x1="350" y1="65" x2="350" y2="78" stroke="#3DD6C4" strokeWidth="2" />

              {/* RL Resistor */}
              <rect x="343" y="78" width="14" height="26" fill="#0A0E1A" stroke="#3DD6C4" strokeWidth="1.5" />
              <g className="cursor-pointer hover:opacity-80" onClick={() => startEdit('diode_rl', diodeVals.rl, 'Ω')}>
                <text x="365" y="93" fill="#3DD6C4" fontSize="9" fontFamily="monospace" fontWeight="bold">
                  RL = {formatEngineeringValue(diodeVals.rl, 'Ω')} ✎
                </text>
              </g>
              <line x1="350" y1="104" x2="350" y2="115" stroke="#3DD6C4" strokeWidth="2" />

              <line x1="80" y1="81" x2="80" y2="115" stroke="#8892A8" strokeWidth="2" />
              <line x1="80" y1="115" x2="350" y2="115" stroke="#8892A8" strokeWidth="2" />

              <line x1="200" y1="115" x2="230" y2="115" stroke="#8892A8" strokeWidth="2" />
              <line x1="207" y1="119" x2="223" y2="119" stroke="#8892A8" strokeWidth="1.5" />
              <line x1="212" y1="123" x2="218" y2="123" stroke="#8892A8" strokeWidth="1" />

              {/* Readouts */}
              <g transform="translate(160, 20)">
                <rect x="0" y="0" width="100" height="18" rx="3" fill="#141A2B" stroke="#D4C05A" strokeWidth="1" />
                <text x="50" y="12" fill="#D4C05A" fontSize="9" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
                  {diodeParams.vf > 0 ? `Vf = ${diodeParams.vf.toFixed(2)} V` : `Vr = ${diodeParams.vr.toFixed(1)} V`}
                </text>
              </g>

              <g transform="translate(240, 42)">
                <rect x="0" y="0" width="105" height="18" rx="3" fill="#141A2B" stroke="#3DD6C4" strokeWidth="1" />
                <text x="52" y="12" fill="#3DD6C4" fontSize="9" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
                  Id = {diodeOutputs.current.toFixed(2)} {diodeOutputs.currentUnit}
                </text>
              </g>
            </svg>
          </div>
        )}

        {/* MOSFET COMMON-SOURCE */}
        {component === 'mosfet' && (
          <div className="w-full h-full flex items-center justify-center relative">
            <svg viewBox="0 0 500 130" className="w-full h-full max-w-[540px]">
              {/* VDD Supply Rail */}
              <line x1="220" y1="15" x2="380" y2="15" stroke="#8892A8" strokeWidth="2" />
              <g className="cursor-pointer hover:opacity-80" onClick={() => startEdit('mosfet_vdd', mosfetVals.vdd, 'V')}>
                <text x="300" y="12" fill="#D4C05A" fontSize="10" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
                  +VDD ({mosfetVals.vdd}V) ✎
                </text>
              </g>

              {/* RD Resistor */}
              <line x1="300" y1="15" x2="300" y2="35" stroke="#3DD6C4" strokeWidth="2" />
              <rect x="293" y="35" width="14" height="24" fill="#0A0E1A" stroke="#3DD6C4" strokeWidth="1.5" />
              <g className="cursor-pointer hover:opacity-80" onClick={() => startEdit('mosfet_rd', mosfetVals.rd, 'Ω')}>
                <text x="315" y="50" fill="#3DD6C4" fontSize="9" fontFamily="monospace" fontWeight="bold">
                  Rd = {formatEngineeringValue(mosfetVals.rd, 'Ω')} ✎
                </text>
              </g>
              <line x1="300" y1="59" x2="300" y2="72" stroke="#3DD6C4" strokeWidth="2" />

              {/* VGS Input Source */}
              <g className="cursor-pointer hover:opacity-80" onClick={() => startEdit('mosfet_vgsIn', mosfetVals.vgsIn, 'V')}>
                <text x="60" y="75" fill="#E8ECF4" fontSize="9" fontFamily="monospace" fontWeight="bold">
                  Vgs In = {mosfetVals.vgsIn}V ✎
                </text>
              </g>
              <line x1="125" y1="72" x2="182" y2="72" stroke="#3DD6C4" strokeWidth="2" />

              {/* MOSFET Symbol */}
              <circle cx="210" cy="72" r="22" fill="#D4C05A" fillOpacity="0.1" stroke="#D4C05A" strokeWidth="1.5" className="animate-pulse" />
              <line x1="185" y1="58" x2="185" y2="86" stroke="#D4C05A" strokeWidth="2.5" />
              <line x1="192" y1="58" x2="192" y2="86" stroke="#D4C05A" strokeWidth="1.5" strokeDasharray="6,3" />
              <line x1="192" y1="60" x2="300" y2="60" stroke="#3DD6C4" strokeWidth="2" />
              <line x1="192" y1="84" x2="210" y2="84" stroke="#3DD6C4" strokeWidth="2" />
              <polygon points="198,72 206,68 206,76" fill="#D4C05A" />
              <line x1="206" y1="72" x2="210" y2="72" stroke="#D4C05A" strokeWidth="1.5" />
              <line x1="210" y1="72" x2="210" y2="110" stroke="#3DD6C4" strokeWidth="2" />
              <line x1="210" y1="84" x2="210" y2="110" stroke="#3DD6C4" strokeWidth="2" />

              {/* Ground */}
              <line x1="195" y1="110" x2="225" y2="110" stroke="#8892A8" strokeWidth="2" />
              <line x1="202" y1="114" x2="218" y2="114" stroke="#8892A8" strokeWidth="1.5" />
              <line x1="207" y1="118" x2="213" y2="118" stroke="#8892A8" strokeWidth="1" />

              {/* Annotations */}
              <g transform="translate(100, 85)">
                <rect x="0" y="0" width="80" height="18" rx="3" fill="#141A2B" stroke="#D4C05A" strokeWidth="1" />
                <text x="40" y="12" fill="#D4C05A" fontSize="9" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
                  Vgs = {mosfetParams.vgs.toFixed(2)} V
                </text>
              </g>

              <g transform="translate(325, 40)">
                <rect x="0" y="0" width="85" height="18" rx="3" fill="#141A2B" stroke="#3DD6C4" strokeWidth="1" />
                <text x="42" y="12" fill="#3DD6C4" fontSize="9" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
                  Id = {mosfetOutputs.id.toFixed(2)} mA
                </text>
              </g>

              <g transform="translate(240, 80)">
                <rect x="0" y="0" width="85" height="18" rx="3" fill="#141A2B" stroke="#D4C05A" strokeWidth="1" />
                <text x="42" y="12" fill="#D4C05A" fontSize="9" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
                  Vds = {mosfetParams.vds.toFixed(2)} V
                </text>
              </g>
            </svg>
          </div>
        )}
      </div>

      {/* Inline Modal/Input Popover for component editing */}
      {editingField && (
        <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-2">
          <div className="bg-[#141A2B] border border-[#D4C05A]/50 rounded p-3 w-64 shadow-xl flex flex-col gap-2">
            <div className="text-[11px] font-mono text-[#D4C05A] font-bold">
              Edit Parameter Value
            </div>
            <div className="text-[10px] text-[#8892A8] font-mono">
              Accepts suffixes: k, M, µ (u), n, p (e.g. 10k, 2.2k, 100u, 12V)
            </div>
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const parts = editingField.split('_');
                  commitEdit(parts[0], parts[1], 1000);
                } else if (e.key === 'Escape') {
                  setEditingField(null);
                }
              }}
              autoFocus
              className="bg-[#0A0E1A] border border-white/20 text-[#E8ECF4] px-2 py-1 rounded font-mono text-xs outline-none focus:border-[#3DD6C4]"
            />
            <div className="flex justify-end gap-2 mt-1">
              <button
                onClick={() => setEditingField(null)}
                className="px-2 py-1 bg-white/5 text-[#8892A8] rounded text-[10px] font-mono hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const parts = editingField.split('_');
                  commitEdit(parts[0], parts[1], 1000);
                }}
                className="px-3 py-1 bg-[#D4C05A] text-[#0A0E1A] font-bold rounded text-[10px] font-mono hover:bg-[#E5D26B]"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Caption Bar */}
      <div className="mt-1 text-center text-[10px] font-medium text-[#8892A8] tracking-wide truncate">
        Click any value label (✎) to edit. Recomputes Q-point & drives 3D simulation in real time.
      </div>
    </div>
  );
};
