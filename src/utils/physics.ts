import {
  BJTParameters,
  BJTOutputs,
  DiodeParameters,
  DiodeOutputs,
  MOSFETParameters,
  MOSFETOutputs,
  BJTOperatingRegion,
  DiodeOperatingRegion,
  MOSFETOperatingRegion,
} from '../types';

export const BOLTZMANN_K = 1.380649e-23; // J/K
export const ELECTRON_CHARGE_Q = 1.60217663e-19; // C
export const BJT_BETA = 150;
export const DIODE_IS = 1e-12; // 1 pA saturation current
export const DIODE_N = 1.7; // ideality factor
export const DIODE_VBI = 0.7; // 0.7V built-in potential for silicon
export const MOSFET_KN = 2.5; // mA/V^2 process transconductance parameter
export const MOSFET_LAMBDA = 0.02; // channel length modulation parameter 1/V

/**
 * Computes NPN BJT outputs directly from physical parameters
 */
export function computeBJT(params: BJTParameters): BJTOutputs {
  const { ib, vce } = params; // ib in uA, vce in V

  // Determine operating region
  let operatingRegion: BJTOperatingRegion = 'Active';
  if (ib < 0.2) {
    operatingRegion = 'Cutoff';
  } else if (vce < 0.2) {
    operatingRegion = 'Saturation';
  } else {
    operatingRegion = 'Active';
  }

  // Compute collector current (Ic) in milliamperes (mA)
  let ic = 0; // mA
  if (operatingRegion === 'Cutoff') {
    ic = 0.001; // minimal leakage ~1 uA
  } else if (operatingRegion === 'Saturation') {
    // In saturation, Ic is restricted by low Vce
    const activeIc = (ib * BJT_BETA) / 1000; // mA
    const satFactor = Math.max(0.01, vce / 0.2);
    ic = activeIc * satFactor;
  } else {
    // Active region: Ic = beta * Ib
    ic = (ib * BJT_BETA) / 1000; // uA * 150 / 1000 = mA
  }

  // Power = Ic (mA) * Vce (V) = mW
  const power = ic * vce;

  return {
    ic,
    beta: BJT_BETA,
    power,
    operatingRegion,
  };
}

/**
 * Computes Silicon Diode outputs directly from physical parameters
 */
export function computeDiode(params: DiodeParameters): DiodeOutputs {
  const { vf, vr, temperature } = params;

  // Temperature in Kelvin
  const tempK = temperature + 273.15;
  // Thermal voltage Vt = k * T / q in Volts
  const vtVolts = (BOLTZMANN_K * tempK) / ELECTRON_CHARGE_Q;
  const vt = vtVolts * 1000; // mV

  // Net applied voltage V
  // If Vf > 0, applied voltage is +Vf; if Vr > 0 and Vf == 0, applied voltage is -Vr
  let vApplied = 0;
  if (vf > 0) {
    vApplied = vf;
  } else if (vr > 0) {
    vApplied = -vr;
  }

  // Determine operating region
  let operatingRegion: DiodeOperatingRegion = 'Zero Bias';
  if (vr >= 50) {
    operatingRegion = 'Breakdown';
  } else if (vr >= 0.5) {
    operatingRegion = 'Reverse Bias';
  } else if (vf >= 0.05) {
    operatingRegion = 'Forward Bias';
  } else {
    operatingRegion = 'Zero Bias';
  }

  // Shockley Diode equation: I = Is * (exp(V / (n * Vt)) - 1)
  let currentAmperes = 0;
  if (operatingRegion === 'Breakdown') {
    // Avalanche breakdown current increases rapidly
    const breakdownOver = vr - 50;
    currentAmperes = -DIODE_IS - 0.001 * Math.exp(breakdownOver / 2);
  } else if (vApplied >= 0) {
    const exponent = vApplied / (DIODE_N * vtVolts);
    if (exponent > 30) {
      // Cap at 500 mA max for realistic component limits
      currentAmperes = 0.5;
    } else {
      currentAmperes = DIODE_IS * (Math.exp(exponent) - 1);
    }
  } else {
    // Reverse bias current ~ -Is
    currentAmperes = -DIODE_IS;
  }

  // Format current for display
  let currentDisplay = 0;
  let currentUnit: 'mA' | 'µA' | 'pA' = 'mA';
  const absAmp = Math.abs(currentAmperes);

  if (absAmp >= 1e-3) {
    currentDisplay = currentAmperes * 1000; // mA
    currentUnit = 'mA';
  } else if (absAmp >= 1e-6) {
    currentDisplay = currentAmperes * 1e6; // uA
    currentUnit = 'µA';
  } else {
    currentDisplay = currentAmperes * 1e12; // pA
    currentUnit = 'pA';
  }

  // Depletion width scaling
  // W scales as sqrt(built-in potential minus applied voltage)
  const barrierPotential = Math.max(0.01, DIODE_VBI - vApplied);
  const depletionWidthFactor = Math.sqrt(barrierPotential / DIODE_VBI);

  // Power dissipation P = |I * V| in mW
  const power = Math.abs(currentAmperes * vApplied) * 1000;

  return {
    current: currentDisplay,
    currentUnit,
    currentAmps: currentAmperes,
    vt,
    power,
    depletionWidthFactor,
    operatingRegion,
  };
}

/**
 * Computes N-Channel MOSFET outputs directly from physical equations
 */
export function computeMOSFET(params: MOSFETParameters): MOSFETOutputs {
  const { vgs, vds, temperature } = params;

  // Threshold voltage Vth decreases slightly with temperature (~ -2 mV/°C)
  const vth = 2.0 - 0.002 * (temperature - 25);

  let operatingRegion: MOSFETOperatingRegion = 'Cutoff';
  let id = 0; // Drain current in mA
  let gm = 0; // Transconductance in mS
  let channelWidthFactor = 0;

  const vOverdrive = vgs - vth;

  if (vOverdrive <= 0) {
    // Cutoff
    operatingRegion = 'Cutoff';
    id = 0.0001; // subthreshold leakage ~ 0.1 uA
    gm = 0;
    channelWidthFactor = 0;
  } else if (vds < vOverdrive) {
    // Triode (Linear) Region: Id = Kn * (vOverdrive * vds - vds^2 / 2)
    operatingRegion = 'Triode';
    id = MOSFET_KN * (vOverdrive * vds - (vds * vds) / 2);
    gm = MOSFET_KN * vds; // mS
    channelWidthFactor = Math.min(1.0, vOverdrive / 4.0);
  } else {
    // Saturation Region: Id = (Kn / 2) * vOverdrive^2 * (1 + lambda * vds)
    operatingRegion = 'Saturation';
    id = (MOSFET_KN / 2) * (vOverdrive * vOverdrive) * (1 + MOSFET_LAMBDA * vds);
    gm = MOSFET_KN * vOverdrive; // mS
    channelWidthFactor = Math.min(1.0, vOverdrive / 4.0);
  }

  // Ensure non-negative current
  id = Math.max(0, id);

  // Power P = Id (mA) * Vds (V) = mW
  const power = id * vds;

  return {
    id,
    vth,
    gm,
    power,
    channelWidthFactor,
    operatingRegion,
  };
}
