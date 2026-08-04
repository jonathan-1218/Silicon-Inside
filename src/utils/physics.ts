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
export const BJT_VA = 60; // Early voltage (V) — sets both the Ic slope and base-width modulation
export const DIODE_IS = 1e-12; // 1 pA saturation current
export const DIODE_N = 1.7; // ideality factor
export const DIODE_VBI = 0.7; // 0.7V built-in potential for silicon
export const MOSFET_KN = 2.5; // mA/V^2 process transconductance parameter
export const MOSFET_LAMBDA = 0.02; // channel length modulation parameter 1/V

/**
 * Computes NPN BJT outputs directly from physical parameters
 */
export function computeBJT(params: BJTParameters): BJTOutputs {
  const { ib, vce, temperature } = params; // ib in uA, vce in V, temperature in C

  // Beta climbs with temperature (~+0.5%/C) as injection efficiency and carrier lifetime improve.
  const beta = BJT_BETA * (1 + 0.005 * (temperature - 25));
  // Reverse leakage Icbo roughly doubles every 10 C — this is what drags a hot device out of cutoff.
  const leakage = 0.001 * Math.pow(2, (temperature - 25) / 10); // mA

  // Determine operating region
  let operatingRegion: BJTOperatingRegion = 'Active';
  if (ib < 0.2) {
    operatingRegion = 'Cutoff';
  } else if (vce < 0.2) {
    operatingRegion = 'Saturation';
  } else {
    operatingRegion = 'Active';
  }

  // Early effect: rising Vce widens the B-C depletion region into the base, shortening the
  // effective base. A shorter base steepens the minority-carrier gradient, so Ic rises with Vce.
  // Both the current slope and the visible base narrowing come from this one factor.
  const earlyFactor = 1 + Math.max(0, vce) / BJT_VA;
  const baseWidthFactor = 1 / earlyFactor;

  // Compute collector current (Ic) in milliamperes (mA)
  let ic = 0; // mA
  if (operatingRegion === 'Cutoff') {
    ic = leakage;
  } else if (operatingRegion === 'Saturation') {
    // In saturation, Ic is restricted by low Vce
    const activeIc = (ib * beta) / 1000; // mA
    const satFactor = Math.max(0.01, vce / 0.2);
    ic = activeIc * satFactor + leakage;
  } else {
    // Active region: Ic = beta * Ib * (1 + Vce/VA)
    ic = ((ib * beta) / 1000) * earlyFactor + leakage; // uA * beta / 1000 = mA
  }

  // Power = Ic (mA) * Vce (V) = mW
  const power = ic * vce;

  return {
    ic,
    beta,
    power,
    baseWidthFactor,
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
  let drainTaperFactor = 1; // 1 = uniform channel, -> 0 = pinched off at the drain end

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
    // Below pinch-off the channel still thins toward the drain, since the local gate-to-channel
    // voltage there is (vOverdrive - vds) rather than the full overdrive.
    drainTaperFactor = Math.max(0.15, 1 - vds / Math.max(1e-6, vOverdrive));
  } else {
    // Saturation Region: Id = (Kn / 2) * vOverdrive^2 * (1 + lambda * vds)
    operatingRegion = 'Saturation';
    id = (MOSFET_KN / 2) * (vOverdrive * vOverdrive) * (1 + MOSFET_LAMBDA * vds);
    gm = MOSFET_KN * vOverdrive; // mS
    channelWidthFactor = Math.min(1.0, vOverdrive / 4.0);
    // Past pinch-off the inversion layer vanishes at the drain; the deeper into saturation,
    // the further the pinch-off point retreats toward the source.
    drainTaperFactor = Math.max(0.05, vOverdrive / Math.max(1e-6, vds) * 0.15);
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
    drainTaperFactor,
    operatingRegion,
  };
}
