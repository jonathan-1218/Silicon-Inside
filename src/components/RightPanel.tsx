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
  BJTRegionChip,
  DiodeRegionChip,
  MOSFETRegionChip,
} from '../types';

interface RightPanelProps {
  componentType: ComponentType;
  bjtParams: BJTParameters;
  diodeParams: DiodeParameters;
  mosfetParams: MOSFETParameters;
  bjtOutputs: BJTOutputs;
  diodeOutputs: DiodeOutputs;
  mosfetOutputs: MOSFETOutputs;
  selectedRegion: RegionChip;
  depthLevel: DepthLevel;
  onUpdateBJTParams: (params: Partial<BJTParameters>) => void;
  onUpdateDiodeParams: (params: Partial<DiodeParameters>) => void;
  onUpdateMOSFETParams: (params: Partial<MOSFETParameters>) => void;
  onSelectRegion: (chip: RegionChip) => void;
  onChangeDepthLevel: (level: DepthLevel) => void;
}

export const RightPanel: React.FC<RightPanelProps> = ({
  componentType,
  bjtParams,
  diodeParams,
  mosfetParams,
  bjtOutputs,
  diodeOutputs,
  mosfetOutputs,
  selectedRegion,
  depthLevel,
  onUpdateBJTParams,
  onUpdateDiodeParams,
  onUpdateMOSFETParams,
  onSelectRegion,
  onChangeDepthLevel,
}) => {
  // Explanation API state
  const [explanation, setExplanation] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Flash animation state for numeric readouts
  const [isFlashing, setIsFlashing] = useState<boolean>(false);
  const flashTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Trigger brief flash on readouts whenever outputs change
  useEffect(() => {
    setIsFlashing(true);
    if (flashTimeoutRef.current) clearTimeout(flashTimeoutRef.current);
    flashTimeoutRef.current = setTimeout(() => setIsFlashing(false), 300);
    return () => {
      if (flashTimeoutRef.current) clearTimeout(flashTimeoutRef.current);
    };
  }, [bjtOutputs.ic, diodeOutputs.current, mosfetOutputs.id, bjtParams, diodeParams, mosfetParams]);

  // Region chips lists
  const bjtChips: BJTRegionChip[] = [
    'Emitter',
    'Base',
    'Collector',
    'B-E Junction',
    'B-C Junction',
  ];
  const diodeChips: DiodeRegionChip[] = [
    'Anode (P)',
    'Cathode (N)',
    'P-N Junction',
    'Depletion Region',
  ];
  const mosfetChips: MOSFETRegionChip[] = [
    'Source (N+)',
    'Drain (N+)',
    'Gate Oxide (SiO2)',
    'P-Substrate',
    'Inversion Channel',
  ];

  // Fetch AI explanation from server endpoint
  const fetchExplanation = async () => {
    setIsLoading(true);
    setError(null);

    const compName =
      componentType === 'bjt'
        ? 'NPN Bipolar Junction Transistor'
        : componentType === 'diode'
        ? 'Silicon Diode'
        : 'N-Channel MOSFET';

    const currentParams =
      componentType === 'bjt'
        ? bjtParams
        : componentType === 'diode'
        ? diodeParams
        : mosfetParams;

    const currentOutputs =
      componentType === 'bjt'
        ? bjtOutputs
        : componentType === 'diode'
        ? diodeOutputs
        : mosfetOutputs;

    const currentRegion =
      componentType === 'bjt'
        ? bjtOutputs.operatingRegion
        : componentType === 'diode'
        ? diodeOutputs.operatingRegion
        : mosfetOutputs.operatingRegion;

    const payload = {
      component: compName,
      parameters: currentParams,
      outputs: currentOutputs,
      operatingRegion: currentRegion,
      selectedRegion: selectedRegion,
      depthLevel: depthLevel,
    };

    try {
      const res = await fetch('/api/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Server responded with status ${res.status}`);
      }

      const data = await res.json();
      setExplanation(data.explanation || 'No explanation generated.');
    } catch (err: any) {
      console.error('Explanation request failed:', err);
      setError(err?.message || 'Unable to connect to AI explanation service.');
    } finally {
      setIsLoading(false);
    }
  };

  // Debounced fetch whenever parameters, selected region, depth level, or component type changes
  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      fetchExplanation();
    }, 400);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [componentType, bjtParams, diodeParams, mosfetParams, selectedRegion, depthLevel]);

  // Current power calculation
  const currentPower =
    componentType === 'bjt'
      ? bjtOutputs.power
      : componentType === 'diode'
      ? diodeOutputs.power
      : mosfetOutputs.power;
  const isOverpowered = currentPower > 250;

  return (
    <aside className="w-[360px] border-l border-white/10 flex flex-col bg-[#141A2B] flex-shrink-0 select-none overflow-y-auto relative">
      {/* 1px top highlight */}
      <div className="absolute top-0 left-0 right-0 h-[1px] bg-white/15" />

      <div className="p-6 space-y-6">
        {/* Presets Header & Chips */}
        <div>
          <div className="text-[10px] uppercase tracking-widest font-bold mb-3 text-[#8892A8]">
            Operating Presets
          </div>
          {componentType === 'bjt' ? (
            <div className="flex gap-2">
              <button
                onClick={() => onUpdateBJTParams({ ib: 0, vce: 5.0 })}
                className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider border rounded transition-all ${
                  bjtOutputs.operatingRegion === 'Cutoff'
                    ? 'border-[#D4C05A] bg-[#D4C05A]/15 text-[#D4C05A]'
                    : 'border-white/10 hover:bg-white/5 text-[#8892A8] hover:text-[#E8ECF4]'
                }`}
              >
                Cutoff
              </button>
              <button
                onClick={() => onUpdateBJTParams({ ib: 50, vce: 5.0 })}
                className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider border rounded transition-all ${
                  bjtOutputs.operatingRegion === 'Active'
                    ? 'border-[#D4C05A] bg-[#D4C05A]/15 text-[#D4C05A]'
                    : 'border-white/10 hover:bg-white/5 text-[#8892A8] hover:text-[#E8ECF4]'
                }`}
              >
                Active
              </button>
              <button
                onClick={() => onUpdateBJTParams({ ib: 80, vce: 0.1 })}
                className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider border rounded transition-all ${
                  bjtOutputs.operatingRegion === 'Saturation'
                    ? 'border-[#D4C05A] bg-[#D4C05A]/15 text-[#D4C05A]'
                    : 'border-white/10 hover:bg-white/5 text-[#8892A8] hover:text-[#E8ECF4]'
                }`}
              >
                Saturation
              </button>
            </div>
          ) : componentType === 'diode' ? (
            <div className="flex gap-2">
              <button
                onClick={() => onUpdateDiodeParams({ vf: 0, vr: 10.0 })}
                className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider border rounded transition-all ${
                  diodeOutputs.operatingRegion === 'Reverse Bias'
                    ? 'border-[#D4C05A] bg-[#D4C05A]/15 text-[#D4C05A]'
                    : 'border-white/10 hover:bg-white/5 text-[#8892A8] hover:text-[#E8ECF4]'
                }`}
              >
                Reverse Bias
              </button>
              <button
                onClick={() => onUpdateDiodeParams({ vf: 0, vr: 0 })}
                className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider border rounded transition-all ${
                  diodeOutputs.operatingRegion === 'Zero Bias'
                    ? 'border-[#D4C05A] bg-[#D4C05A]/15 text-[#D4C05A]'
                    : 'border-white/10 hover:bg-white/5 text-[#8892A8] hover:text-[#E8ECF4]'
                }`}
              >
                Zero Bias
              </button>
              <button
                onClick={() => onUpdateDiodeParams({ vf: 0.7, vr: 0 })}
                className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider border rounded transition-all ${
                  diodeOutputs.operatingRegion === 'Forward Bias'
                    ? 'border-[#D4C05A] bg-[#D4C05A]/15 text-[#D4C05A]'
                    : 'border-white/10 hover:bg-white/5 text-[#8892A8] hover:text-[#E8ECF4]'
                }`}
              >
                Forward Bias
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={() => onUpdateMOSFETParams({ vgs: 0, vds: 5.0 })}
                className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider border rounded transition-all ${
                  mosfetOutputs.operatingRegion === 'Cutoff'
                    ? 'border-[#D4C05A] bg-[#D4C05A]/15 text-[#D4C05A]'
                    : 'border-white/10 hover:bg-white/5 text-[#8892A8] hover:text-[#E8ECF4]'
                }`}
              >
                Cutoff
              </button>
              <button
                onClick={() => onUpdateMOSFETParams({ vgs: 5.0, vds: 1.0 })}
                className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider border rounded transition-all ${
                  mosfetOutputs.operatingRegion === 'Triode'
                    ? 'border-[#D4C05A] bg-[#D4C05A]/15 text-[#D4C05A]'
                    : 'border-white/10 hover:bg-white/5 text-[#8892A8] hover:text-[#E8ECF4]'
                }`}
              >
                Triode
              </button>
              <button
                onClick={() => onUpdateMOSFETParams({ vgs: 5.0, vds: 8.0 })}
                className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider border rounded transition-all ${
                  mosfetOutputs.operatingRegion === 'Saturation'
                    ? 'border-[#D4C05A] bg-[#D4C05A]/15 text-[#D4C05A]'
                    : 'border-white/10 hover:bg-white/5 text-[#8892A8] hover:text-[#E8ECF4]'
                }`}
              >
                Saturation
              </button>
            </div>
          )}
        </div>

        {/* Sliders Section */}
        <div className="space-y-5">
          {componentType === 'bjt' ? (
            <>
              {/* Base Current (Ib) */}
              <div className="space-y-2">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[#8892A8]">Base Current (Iʙ)</span>
                  <span className="text-[#D4C05A] font-bold">{bjtParams.ib.toFixed(1)} µA</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="0.5"
                  value={bjtParams.ib}
                  onChange={(e) => onUpdateBJTParams({ ib: parseFloat(e.target.value) })}
                  className="w-full accent-[#D4C05A] h-2 bg-[#0A0E1A] rounded border border-white/10 cursor-pointer"
                />
              </div>

              {/* Collector Voltage (Vce) */}
              <div className="space-y-2">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[#8892A8]">Collector Voltage (V_CE)</span>
                  <span className="text-[#D4C05A] font-bold">{bjtParams.vce.toFixed(2)} V</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="15"
                  step="0.1"
                  value={bjtParams.vce}
                  onChange={(e) => onUpdateBJTParams({ vce: parseFloat(e.target.value) })}
                  className="w-full accent-[#D4C05A] h-2 bg-[#0A0E1A] rounded border border-white/10 cursor-pointer"
                />
              </div>

              {/* Temperature */}
              <div className="space-y-2">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[#8892A8]">Temperature (T)</span>
                  <span className="text-[#D4C05A] font-bold">{bjtParams.temperature.toFixed(0)} °C</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="125"
                  step="1"
                  value={bjtParams.temperature}
                  onChange={(e) => onUpdateBJTParams({ temperature: parseFloat(e.target.value) })}
                  className="w-full accent-[#D4C05A] h-2 bg-[#0A0E1A] rounded border border-white/10 cursor-pointer"
                />
              </div>
            </>
          ) : componentType === 'diode' ? (
            <>
              {/* Forward Voltage (Vf) */}
              <div className="space-y-2">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[#8892A8]">Forward Voltage (V_F)</span>
                  <span className="text-[#D4C05A] font-bold">{diodeParams.vf.toFixed(2)} V</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1.0"
                  step="0.01"
                  value={diodeParams.vf}
                  onChange={(e) =>
                    onUpdateDiodeParams({
                      vf: parseFloat(e.target.value),
                      vr: parseFloat(e.target.value) > 0 ? 0 : diodeParams.vr,
                    })
                  }
                  className="w-full accent-[#D4C05A] h-2 bg-[#0A0E1A] rounded border border-white/10 cursor-pointer"
                />
              </div>

              {/* Reverse Voltage (Vr) */}
              <div className="space-y-2">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[#8892A8]">Reverse Voltage (V_R)</span>
                  <span className="text-[#D4C05A] font-bold">{diodeParams.vr.toFixed(1)} V</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="60"
                  step="0.5"
                  value={diodeParams.vr}
                  onChange={(e) =>
                    onUpdateDiodeParams({
                      vr: parseFloat(e.target.value),
                      vf: parseFloat(e.target.value) > 0 ? 0 : diodeParams.vf,
                    })
                  }
                  className="w-full accent-[#D4C05A] h-2 bg-[#0A0E1A] rounded border border-white/10 cursor-pointer"
                />
              </div>

              {/* Temperature */}
              <div className="space-y-2">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[#8892A8]">Temperature (T)</span>
                  <span className="text-[#D4C05A] font-bold">{diodeParams.temperature.toFixed(0)} °C</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="125"
                  step="1"
                  value={diodeParams.temperature}
                  onChange={(e) => onUpdateDiodeParams({ temperature: parseFloat(e.target.value) })}
                  className="w-full accent-[#D4C05A] h-2 bg-[#0A0E1A] rounded border border-white/10 cursor-pointer"
                />
              </div>
            </>
          ) : (
            <>
              {/* Gate Voltage (V_GS) */}
              <div className="space-y-2">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[#8892A8]">Gate Voltage (V_GS)</span>
                  <span className="text-[#D4C05A] font-bold">{mosfetParams.vgs.toFixed(2)} V</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="10.0"
                  step="0.1"
                  value={mosfetParams.vgs}
                  onChange={(e) => onUpdateMOSFETParams({ vgs: parseFloat(e.target.value) })}
                  className="w-full accent-[#D4C05A] h-2 bg-[#0A0E1A] rounded border border-white/10 cursor-pointer"
                />
              </div>

              {/* Drain Voltage (V_DS) */}
              <div className="space-y-2">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[#8892A8]">Drain Voltage (V_DS)</span>
                  <span className="text-[#D4C05A] font-bold">{mosfetParams.vds.toFixed(2)} V</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="15.0"
                  step="0.1"
                  value={mosfetParams.vds}
                  onChange={(e) => onUpdateMOSFETParams({ vds: parseFloat(e.target.value) })}
                  className="w-full accent-[#D4C05A] h-2 bg-[#0A0E1A] rounded border border-white/10 cursor-pointer"
                />
              </div>

              {/* Temperature */}
              <div className="space-y-2">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[#8892A8]">Temperature (T)</span>
                  <span className="text-[#D4C05A] font-bold">{mosfetParams.temperature.toFixed(0)} °C</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="125"
                  step="1"
                  value={mosfetParams.temperature}
                  onChange={(e) => onUpdateMOSFETParams({ temperature: parseFloat(e.target.value) })}
                  className="w-full accent-[#D4C05A] h-2 bg-[#0A0E1A] rounded border border-white/10 cursor-pointer"
                />
              </div>
            </>
          )}
        </div>

        {/* 2x2 Readout Grid + Coral Overpower Warning Banner */}
        <div className="relative pt-2">
          {/* Coral Warning Banner over readouts when Power > 250 mW */}
          {isOverpowered && (
            <div className="absolute inset-0 bg-[#FF6B5B] text-black p-4 z-20 flex flex-col justify-center items-center text-center rounded-md shadow-xl transition-all animate-fade-in">
              <div className="text-[11px] font-bold uppercase tracking-tight mb-1">
                EXCEEDING 250 mW RATING
              </div>
              <div className="text-[10px] leading-tight font-medium">
                Device damage due to thermal breakdown.
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            {/* Box 1 */}
            <div className="bg-[#0A0E1A] p-3 rounded border border-white/10">
              <div className="text-[9px] text-[#8892A8] uppercase tracking-widest mb-1 font-semibold">
                {componentType === 'bjt'
                  ? 'Collector Current'
                  : componentType === 'diode'
                  ? 'Diode Current'
                  : 'Drain Current (I_D)'}
              </div>
              <div
                className={`text-lg font-mono font-bold transition-all duration-300 ${
                  isFlashing ? 'text-[#3DD6C4] scale-105' : 'text-[#D4C05A]'
                }`}
              >
                {componentType === 'bjt'
                  ? `${bjtOutputs.ic.toFixed(2)} mA`
                  : componentType === 'diode'
                  ? `${diodeOutputs.current.toFixed(2)} ${diodeOutputs.currentUnit}`
                  : `${mosfetOutputs.id.toFixed(2)} mA`}
              </div>
            </div>

            {/* Box 2 */}
            <div className="bg-[#0A0E1A] p-3 rounded border border-white/10">
              <div className="text-[9px] text-[#8892A8] uppercase tracking-widest mb-1 font-semibold">
                {componentType === 'bjt'
                  ? 'DC Beta (hFE)'
                  : componentType === 'diode'
                  ? 'Thermal Voltage'
                  : 'Threshold (V_th)'}
              </div>
              <div
                className={`text-lg font-mono font-bold transition-all duration-300 ${
                  isFlashing ? 'text-[#3DD6C4] scale-105' : 'text-[#D4C05A]'
                }`}
              >
                {componentType === 'bjt'
                  ? bjtOutputs.beta.toFixed(0)
                  : componentType === 'diode'
                  ? `${diodeOutputs.vt.toFixed(1)} mV`
                  : `${mosfetOutputs.vth.toFixed(2)} V`}
              </div>
            </div>

            {/* Box 3 */}
            <div className="bg-[#0A0E1A] p-3 rounded border border-white/10">
              <div className="text-[9px] text-[#8892A8] uppercase tracking-widest mb-1 font-semibold">
                {componentType === 'mosfet' ? 'Transconductance' : 'Power Diss.'}
              </div>
              <div
                className={`text-lg font-mono font-bold transition-all duration-300 ${
                  isFlashing ? 'text-[#3DD6C4] scale-105' : 'text-[#D4C05A]'
                }`}
              >
                {componentType === 'mosfet'
                  ? `${mosfetOutputs.gm.toFixed(2)} mS`
                  : `${currentPower.toFixed(1)} mW`}
              </div>
            </div>

            {/* Box 4 */}
            <div className="bg-[#0A0E1A] p-3 rounded border border-white/10 flex flex-col justify-between">
              <div className="text-[9px] text-[#8892A8] uppercase tracking-widest mb-1 font-semibold">
                Operating Region
              </div>
              <div>
                <span
                  className={`inline-block px-2 py-0.5 text-[9px] font-bold rounded uppercase tracking-wider ${
                    componentType === 'bjt'
                      ? bjtOutputs.operatingRegion === 'Active'
                        ? 'bg-[#3DD6C4]/20 text-[#3DD6C4] border border-[#3DD6C4]/30'
                        : bjtOutputs.operatingRegion === 'Saturation'
                        ? 'bg-[#D4C05A]/20 text-[#D4C05A] border border-[#D4C05A]/30'
                        : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                      : componentType === 'diode'
                      ? diodeOutputs.operatingRegion === 'Forward Bias'
                        ? 'bg-[#3DD6C4]/20 text-[#3DD6C4] border border-[#3DD6C4]/30'
                        : diodeOutputs.operatingRegion === 'Breakdown'
                        ? 'bg-[#FF6B5B]/20 text-[#FF6B5B] border border-[#FF6B5B]/30'
                        : diodeOutputs.operatingRegion === 'Reverse Bias'
                        ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                        : 'bg-white/10 text-white/60 border border-white/10'
                      : mosfetOutputs.operatingRegion === 'Triode'
                      ? 'bg-[#3DD6C4]/20 text-[#3DD6C4] border border-[#3DD6C4]/30'
                      : mosfetOutputs.operatingRegion === 'Saturation'
                      ? 'bg-[#D4C05A]/20 text-[#D4C05A] border border-[#D4C05A]/30'
                      : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                  }`}
                >
                  {componentType === 'bjt'
                    ? bjtOutputs.operatingRegion
                    : componentType === 'diode'
                    ? diodeOutputs.operatingRegion
                    : mosfetOutputs.operatingRegion}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Gemini AI Explanation Card */}
      <div className="mt-auto p-6 bg-[#0A0E1A]/80 border-t border-white/10">
        <div className="text-[10px] uppercase tracking-widest font-bold mb-3 text-[#3DD6C4] flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-[#3DD6C4]" />
          Gemini Physics Assistant
        </div>

        {/* 3-way Depth Toggle */}
        <div className="flex gap-1 mb-4">
          {(['School', 'College', 'Deep dive'] as DepthLevel[]).map((level) => (
            <button
              key={level}
              onClick={() => onChangeDepthLevel(level)}
              className={`flex-1 py-1 text-[9px] font-bold uppercase rounded transition-all ${
                depthLevel === level
                  ? 'bg-[#D4C05A] text-black font-extrabold'
                  : 'bg-white/5 hover:bg-white/10 text-[#8892A8]'
              }`}
            >
              {level}
            </button>
          ))}
        </div>

        {/* Region Chips Row */}
        <div className="flex flex-wrap gap-1.5 mb-4">
          {(componentType === 'bjt'
            ? bjtChips
            : componentType === 'diode'
            ? diodeChips
            : mosfetChips
          ).map((chip) => {
            const isSelected = selectedRegion === chip;
            return (
              <button
                key={chip}
                onClick={() => onSelectRegion(isSelected ? null : chip)}
                className={`px-2 py-1 text-[9px] rounded uppercase font-medium transition-all ${
                  isSelected
                    ? 'bg-[#3DD6C4]/20 border border-[#3DD6C4] text-[#3DD6C4]'
                    : 'bg-white/5 border border-white/10 text-[#8892A8] hover:border-white/30 hover:text-[#E8ECF4]'
                }`}
              >
                {chip}
              </button>
            );
          })}
        </div>

        {/* AI Output Content Container */}
        <div className="min-h-[90px] text-xs leading-relaxed text-[#E8ECF4]">
          {isLoading ? (
            <div className="space-y-2 py-1">
              <div className="h-3.5 rounded shimmer-bg w-full" />
              <div className="h-3.5 rounded shimmer-bg w-5/6" />
              <div className="h-3.5 rounded shimmer-bg w-4/6" />
            </div>
          ) : error ? (
            <div className="p-3 bg-[#FF6B5B]/10 border border-[#FF6B5B]/20 rounded text-[#FF6B5B] space-y-2">
              <div className="text-[11px] font-semibold">{error}</div>
              <button
                onClick={fetchExplanation}
                className="px-2.5 py-1 bg-[#FF6B5B]/20 hover:bg-[#FF6B5B]/30 text-white text-[10px] uppercase font-bold rounded"
              >
                Retry Request
              </button>
            </div>
          ) : (
            <p className="italic">{explanation}</p>
          )}
        </div>

        {/* Ready Indicator Footer */}
        <div className="mt-4 flex items-center gap-2 text-[#8892A8]">
          <div className="w-1.5 h-1.5 rounded-full bg-[#3DD6C4]" />
          <div className="text-[9px] font-mono tracking-widest opacity-60">GEMINI_PHYSICS_READY</div>
        </div>
      </div>
    </aside>
  );
};
