export type ComponentType = 'bjt' | 'diode' | 'mosfet';

export interface BJTParameters {
  ib: number; // microamperes (uA), 0-100
  vce: number; // volts (V), 0-15
  temperature: number; // celsius (°C), 0-125
}

export interface DiodeParameters {
  vf: number; // volts (V), 0-1.0
  vr: number; // volts (V), 0-60
  temperature: number; // celsius (°C), 0-125
}

export interface MOSFETParameters {
  vgs: number; // Gate-Source voltage (V), 0-10
  vds: number; // Drain-Source voltage (V), 0-15
  temperature: number; // celsius (°C), 0-125
}

export type BJTOperatingRegion = 'Cutoff' | 'Active' | 'Saturation';
export type DiodeOperatingRegion = 'Forward Bias' | 'Zero Bias' | 'Reverse Bias' | 'Breakdown';
export type MOSFETOperatingRegion = 'Cutoff' | 'Triode' | 'Saturation';

export interface BJTOutputs {
  ic: number; // milliamperes (mA)
  beta: number; // 150
  power: number; // milliwatts (mW)
  baseWidthFactor: number; // effective base width, 1.0 at Vce=0, shrinking via the Early effect
  operatingRegion: BJTOperatingRegion;
}

export interface DiodeOutputs {
  current: number; // display value, scaled to currentUnit — not comparable across units
  currentUnit: 'mA' | 'µA' | 'pA';
  currentAmps: number; // true current in amperes, for any math that must compare magnitudes
  vt: number; // thermal voltage in millivolts (mV)
  power: number; // milliwatts (mW)
  depletionWidthFactor: number; // for 3D visual scaling
  operatingRegion: DiodeOperatingRegion;
}

export interface MOSFETOutputs {
  id: number; // Drain current in mA
  vth: number; // Threshold voltage in V
  gm: number; // Transconductance in mS
  power: number; // milliwatts (mW)
  channelWidthFactor: number; // for 3D visual inversion channel opacity/thickness
  drainTaperFactor: number; // channel thickness at the drain end relative to the source end
  operatingRegion: MOSFETOperatingRegion;
}

export type DepthLevel = 'School' | 'College' | 'Deep dive';

export type BJTRegionChip = 'Emitter' | 'Base' | 'Collector' | 'B-E Junction' | 'B-C Junction';
export type DiodeRegionChip = 'Anode (P)' | 'Cathode (N)' | 'P-N Junction' | 'Depletion Region';
export type MOSFETRegionChip = 'Source (N+)' | 'Drain (N+)' | 'Gate Oxide (SiO2)' | 'P-Substrate' | 'Inversion Channel';

export type RegionChip = BJTRegionChip | DiodeRegionChip | MOSFETRegionChip | null;

export interface ExplainRequestPayload {
  component: 'NPN Bipolar Junction Transistor' | 'Silicon Diode' | 'N-Channel MOSFET';
  parameters: BJTParameters | DiodeParameters | MOSFETParameters;
  outputs: BJTOutputs | DiodeOutputs | MOSFETOutputs;
  operatingRegion: string;
  selectedRegion: string | null;
  depthLevel: DepthLevel;
}
