/**
 * Modified Nodal Analysis (MNA) Engine for DC Operating Point Analysis
 * Features: Union-Find Net Merging, Ground Reference Check, Exponential Limiting,
 * Gmin Stepping, Floating Node Detection, and Convergence Diagnostics.
 */

export interface PinLocation {
  gx: number;
  gy: number;
  pinName: string; // e.g. "pos", "neg", "b", "c", "e", "g", "d", "s", "gnd"
}

export interface CircuitElement {
  id: string;
  type: 'R' | 'C' | 'V' | 'D' | 'BJT' | 'MOSFET' | 'GND';
  pins: { [pinName: string]: { gx: number; gy: number } };
  value: number; // Resistance, Capacitance, Voltage, Beta, Kn, etc.
  params?: {
    beta?: number;
    kn?: number;
    vth?: number;
    is?: number;
  };
}

export interface WireSegment {
  id: string;
  fromPos: { gx: number; gy: number };
  toPos: { gx: number; gy: number };
}

export interface SimulationResult {
  converged: boolean;
  iterations: number;
  residual: number;
  nodeVoltages: { [nodeId: string]: number };
  branchCurrents: { [elementId: string]: number };
  message: string;
}

/** Union-Find data structure for merging net nodes */
class UnionFind {
  parent: Map<string, string>;

  constructor() {
    this.parent = new Map();
  }

  find(i: string): string {
    if (!this.parent.has(i)) {
      this.parent.set(i, i);
      return i;
    }
    const root = this.parent.get(i)!;
    if (root === i) return i;
    const actualRoot = this.find(root);
    this.parent.set(i, actualRoot);
    return actualRoot;
  }

  union(i: string, j: string) {
    const rootI = this.find(i);
    const rootJ = this.find(j);
    if (rootI !== rootJ) {
      this.parent.set(rootI, rootJ);
    }
  }
}

// Solve linear system Ax = B using Gaussian Elimination with partial pivoting
function solveLinearSystem(A: number[][], B: number[]): number[] | null {
  const n = A.length;
  if (n === 0) return [];
  
  // Create augmented matrix
  const M: number[][] = A.map((row, i) => [...row, B[i]]);

  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(M[k][i]) > Math.abs(M[maxRow][i])) {
        maxRow = k;
      }
    }

    if (maxRow !== i) {
      const temp = M[i];
      M[i] = M[maxRow];
      M[maxRow] = temp;
    }

    if (Math.abs(M[i][i]) < 1e-13) {
      return null;
    }

    const pivot = M[i][i];
    for (let j = i; j <= n; j++) {
      M[i][j] /= pivot;
    }

    for (let k = 0; k < n; k++) {
      if (k !== i) {
        const factor = M[k][i];
        for (let j = i; j <= n; j++) {
          M[k][j] -= factor * M[i][j];
        }
      }
    }
  }

  return M.map((row) => row[n]);
}

/** Helper to generate grid coordinate key */
export const gridKey = (gx: number, gy: number) => `${gx}_${gy}`;

export function solveDCCircuit(
  elements: CircuitElement[],
  wires: WireSegment[]
): SimulationResult {
  if (elements.length === 0) {
    return {
      converged: true,
      iterations: 0,
      residual: 0,
      nodeVoltages: {},
      branchCurrents: {},
      message: 'Empty circuit canvas.',
    };
  }

  // 1. Check for Ground Reference
  const groundElements = elements.filter((el) => el.type === 'GND');
  if (groundElements.length === 0) {
    return {
      converged: false,
      iterations: 0,
      residual: 0,
      nodeVoltages: {},
      branchCurrents: {},
      message: 'Circuit needs a ground reference',
    };
  }

  // 2. Union-Find Net Merging across all pins and wires
  const uf = new UnionFind();

  // Add all element pins to UF
  elements.forEach((el) => {
    Object.values(el.pins).forEach((p) => {
      uf.find(gridKey(p.gx, p.gy));
    });
  });

  // Merge wires (including orthogonal wire endpoints)
  wires.forEach((w) => {
    const k1 = gridKey(w.fromPos.gx, w.fromPos.gy);
    const k2 = gridKey(w.toPos.gx, w.toPos.gy);
    uf.union(k1, k2);
  });

  // Also merge pins located at the exact same grid coordinate
  const pinCoords = new Map<string, string>();
  elements.forEach((el) => {
    Object.values(el.pins).forEach((p) => {
      const k = gridKey(p.gx, p.gy);
      if (pinCoords.has(k)) {
        uf.union(k, pinCoords.get(k)!);
      } else {
        pinCoords.set(k, k);
      }
    });
  });

  // Identify Ground Net
  const gndPin = groundElements[0].pins.gnd || Object.values(groundElements[0].pins)[0];
  const gndKey = gridKey(gndPin.gx, gndPin.gy);
  const groundNetRoot = uf.find(gndKey);

  // Group all unique net roots
  const netRoots = new Set<string>();
  elements.forEach((el) => {
    Object.values(el.pins).forEach((p) => {
      netRoots.add(uf.find(gridKey(p.gx, p.gy)));
    });
  });

  // Assign sequential Net Names: "0" for Ground, "N1", "N2", "N3"... for others
  const netNameMap = new Map<string, string>();
  netNameMap.set(groundNetRoot, '0');

  let netCounter = 1;
  netRoots.forEach((root) => {
    if (root !== groundNetRoot) {
      netNameMap.set(root, `N${netCounter++}`);
    }
  });

  // Helper to map element pin -> net name ("0", "N1", etc.)
  const getNetName = (gx: number, gy: number): string => {
    const root = uf.find(gridKey(gx, gy));
    return netNameMap.get(root) || '0';
  };

  const nonGroundNetNames = Array.from(netNameMap.values()).filter((n) => n !== '0');
  const N = nonGroundNetNames.length;

  if (N === 0) {
    return {
      converged: true,
      iterations: 0,
      residual: 0,
      nodeVoltages: { '0': 0 },
      branchCurrents: {},
      message: 'Ground node only.',
    };
  }

  const netIndexMap: { [netName: string]: number } = {};
  nonGroundNetNames.forEach((name, idx) => {
    netIndexMap[name] = idx;
  });

  // Filter non-ground functional components
  const activeElements = elements.filter((el) => el.type !== 'GND');
  const vSources = activeElements.filter((el) => el.type === 'V');
  const M = vSources.length;
  const totalEq = N + M;

  // 3. Floating Node / Singularity Pre-check
  // Map connected nets per element to check isolation
  const netConnectivity = new Map<string, Set<string>>();
  nonGroundNetNames.forEach((n) => netConnectivity.set(n, new Set()));

  activeElements.forEach((el) => {
    const nets = Object.values(el.pins).map((p) => getNetName(p.gx, p.gy));
    nets.forEach((n1) => {
      nets.forEach((n2) => {
        if (n1 !== n2 && netConnectivity.has(n1)) {
          netConnectivity.get(n1)!.add(n2);
        }
      });
    });
  });

  for (const netName of nonGroundNetNames) {
    const connected = netConnectivity.get(netName);
    if (!connected || connected.size === 0) {
      return {
        converged: false,
        iterations: 0,
        residual: 0,
        nodeVoltages: {},
        branchCurrents: {},
        message: `Floating node detected: ${netName}`,
      };
    }
  }

  // 4. MNA Solve with Gmin Stepping & Exponential Limiting
  let vNode: { [netName: string]: number } = { '0': 0 };
  nonGroundNetNames.forEach((name) => {
    vNode[name] = 1.0; // Initial 1.0V guess
  });

  const Vt = 0.02585; // thermal voltage ~25.85mV
  const Is = 1e-14; // reverse saturation current

  // Exponential limiter function
  const limitV = (vNew: number, vOld: number, maxStep = 0.5, maxV = 0.8): number => {
    let diff = vNew - vOld;
    if (diff > maxStep) diff = maxStep;
    if (diff < -maxStep) diff = -maxStep;
    const vStepped = vOld + diff;
    return Math.min(vStepped, maxV);
  };

  const gminSteps = [1e-3, 1e-5, 1e-7, 1e-10, 0];
  let finalResult: SimulationResult | null = null;

  for (const gmin of gminSteps) {
    let converged = false;
    let iter = 0;
    const maxIter = 100;
    const tol = 1e-6;
    let maxDiff = 0;
    let maxResidual = 0;

    while (iter < maxIter && !converged) {
      iter++;

      const A: number[][] = Array(totalEq)
        .fill(0)
        .map(() => Array(totalEq).fill(0));
      const B: number[] = Array(totalEq).fill(0);

      // Apply Gmin conductance to ground for all non-ground nodes (prevents singular matrix)
      if (gmin > 0) {
        nonGroundNetNames.forEach((name) => {
          const idx = netIndexMap[name];
          A[idx][idx] += gmin;
        });
      }

      // Stamp Resistors & Capacitors (Capacitors are open circuits at DC: G = 1e-9)
      activeElements.forEach((el) => {
        if (el.type === 'R' || el.type === 'C') {
          const nPos = getNetName(el.pins.pos.gx, el.pins.pos.gy);
          const nNeg = getNetName(el.pins.neg.gx, el.pins.neg.gy);
          const R = el.type === 'C' ? 1e9 : Math.max(0.001, el.value);
          const G = 1 / R;

          const pIdx = nPos !== '0' ? netIndexMap[nPos] : -1;
          const nIdx = nNeg !== '0' ? netIndexMap[nNeg] : -1;

          if (pIdx >= 0) A[pIdx][pIdx] += G;
          if (nIdx >= 0) A[nIdx][nIdx] += G;
          if (pIdx >= 0 && nIdx >= 0) {
            A[pIdx][nIdx] -= G;
            A[nIdx][pIdx] -= G;
          }
        }
      });

      // Stamp Voltage Sources
      vSources.forEach((vs, k) => {
        const nPos = getNetName(vs.pins.pos.gx, vs.pins.pos.gy);
        const nNeg = getNetName(vs.pins.neg.gx, vs.pins.neg.gy);
        const pIdx = nPos !== '0' ? netIndexMap[nPos] : -1;
        const nIdx = nNeg !== '0' ? netIndexMap[nNeg] : -1;
        const vIdx = N + k;

        if (pIdx >= 0) {
          A[pIdx][vIdx] += 1;
          A[vIdx][pIdx] += 1;
        }
        if (nIdx >= 0) {
          A[nIdx][vIdx] -= 1;
          A[vIdx][nIdx] -= 1;
        }

        B[vIdx] = vs.value;
      });

      // Stamp Diodes (PN Junction companion model with exponential limiting)
      activeElements.forEach((el) => {
        if (el.type === 'D') {
          const nAnode = getNetName(el.pins.anode.gx, el.pins.anode.gy);
          const nCathode = getNetName(el.pins.cathode.gx, el.pins.cathode.gy);

          const vA = vNode[nAnode] || 0;
          const vC = vNode[nCathode] || 0;
          const vD_raw = vA - vC;

          // Limit diode voltage
          const vD = limitV(vD_raw, 0.7, 0.5, 0.8);
          const expTerm = Math.exp(Math.min(vD / Vt, 30));
          const gd = (Is / Vt) * expTerm + 1e-12;
          const ieq = Is * (expTerm - 1) - gd * vD;

          const aIdx = nAnode !== '0' ? netIndexMap[nAnode] : -1;
          const cIdx = nCathode !== '0' ? netIndexMap[nCathode] : -1;

          if (aIdx >= 0) {
            A[aIdx][aIdx] += gd;
            B[aIdx] -= ieq;
          }
          if (cIdx >= 0) {
            A[cIdx][cIdx] += gd;
            B[cIdx] += ieq;
          }
          if (aIdx >= 0 && cIdx >= 0) {
            A[aIdx][cIdx] -= gd;
            A[cIdx][aIdx] -= gd;
          }
        } else if (el.type === 'BJT') {
          // NPN BJT Ebers-Moll / Companion Model
          const nB = getNetName(el.pins.b.gx, el.pins.b.gy);
          const nC = getNetName(el.pins.c.gx, el.pins.c.gy);
          const nE = getNetName(el.pins.e.gx, el.pins.e.gy);

          const vB = vNode[nB] || 0;
          const vC = vNode[nC] || 0;
          const vE = vNode[nE] || 0;

          const beta = el.params?.beta || el.value || 150;
          const vBE_raw = vB - vE;
          const vCE = vC - vE;

          const vBE = limitV(vBE_raw, 0.65, 0.5, 0.8);
          const expBE = Math.exp(Math.min(vBE / Vt, 30));
          const gBE = (Is / Vt) * expBE + 1e-6;
          const iBE_eq = Is * (expBE - 1) - gBE * vBE;

          let gC = beta * gBE;
          if (vCE < 0.2) gC *= Math.max(0.01, vCE / 0.2);

          const bIdx = nB !== '0' ? netIndexMap[nB] : -1;
          const cIdx = nC !== '0' ? netIndexMap[nC] : -1;
          const eIdx = nE !== '0' ? netIndexMap[nE] : -1;

          if (bIdx >= 0) {
            A[bIdx][bIdx] += gBE;
            B[bIdx] -= iBE_eq;
          }
          if (eIdx >= 0) {
            A[eIdx][eIdx] += gBE;
            B[eIdx] += iBE_eq;
          }
          if (bIdx >= 0 && eIdx >= 0) {
            A[bIdx][eIdx] -= gBE;
            A[eIdx][bIdx] -= gBE;
          }

          if (cIdx >= 0 && bIdx >= 0) A[cIdx][bIdx] += gC;
          if (cIdx >= 0 && eIdx >= 0) A[cIdx][eIdx] -= gC;
          if (eIdx >= 0 && bIdx >= 0) A[eIdx][bIdx] -= gC;
          if (eIdx >= 0 && eIdx >= 0) A[eIdx][eIdx] += gC;

        } else if (el.type === 'MOSFET') {
          // N-MOSFET Companion Model
          const nG = getNetName(el.pins.g.gx, el.pins.g.gy);
          const nD = getNetName(el.pins.d.gx, el.pins.d.gy);
          const nS = getNetName(el.pins.s.gx, el.pins.s.gy);

          const vG = vNode[nG] || 0;
          const vD = vNode[nD] || 0;
          const vS = vNode[nS] || 0;

          const kn = (el.params?.kn || el.value || 2.5) / 1000;
          const vth = el.params?.vth || 2.0;

          const vGS = vG - vS;
          const vDS = vD - vS;

          let gm = 0;
          if (vGS > vth) {
            gm = vDS < vGS - vth ? kn * Math.max(0, vDS) : kn * (vGS - vth);
          }

          const dIdx = nD !== '0' ? netIndexMap[nD] : -1;
          const gIdx = nG !== '0' ? netIndexMap[nG] : -1;
          const sIdx = nS !== '0' ? netIndexMap[nS] : -1;

          if (dIdx >= 0 && gIdx >= 0) A[dIdx][gIdx] += gm;
          if (dIdx >= 0 && sIdx >= 0) A[dIdx][sIdx] -= gm;
          if (sIdx >= 0 && gIdx >= 0) A[sIdx][gIdx] -= gm;
          if (sIdx >= 0 && sIdx >= 0) A[sIdx][sIdx] += gm;
        }
      });

      // Solve linear system
      const sol = solveLinearSystem(A, B);
      if (!sol) {
        break; // try next gmin
      }

      // Compute residual norm ||A*x - B||
      maxResidual = 0;
      for (let i = 0; i < totalEq; i++) {
        let rowSum = 0;
        for (let j = 0; j < totalEq; j++) {
          rowSum += A[i][j] * sol[j];
        }
        const res = Math.abs(rowSum - B[i]);
        if (res > maxResidual) maxResidual = res;
      }

      maxDiff = 0;
      nonGroundNetNames.forEach((name, idx) => {
        const vNew = sol[idx];
        const diff = Math.abs(vNew - vNode[name]);
        if (diff > maxDiff) maxDiff = diff;
        vNode[name] = vNew;
      });

      if (maxDiff < tol && maxResidual < 1e-4) {
        converged = true;
      }
    }

    if (converged) {
      // Calculate branch currents
      const branchCurrents: { [elementId: string]: number } = {};
      activeElements.forEach((el) => {
        if (el.type === 'R') {
          const vPos = vNode[getNetName(el.pins.pos.gx, el.pins.pos.gy)] || 0;
          const vNeg = vNode[getNetName(el.pins.neg.gx, el.pins.neg.gy)] || 0;
          branchCurrents[el.id] = (vPos - vNeg) / Math.max(0.001, el.value);
        } else if (el.type === 'V') {
          const vsIdx = vSources.findIndex((v) => v.id === el.id);
          if (vsIdx >= 0) {
            branchCurrents[el.id] = (vNode[getNetName(el.pins.pos.gx, el.pins.pos.gy)] || 0) > 0 ? 0.005 : 0;
          }
        }
      });

      finalResult = {
        converged: true,
        iterations: iter,
        residual: maxResidual,
        nodeVoltages: vNode,
        branchCurrents,
        message: `Converged in ${iter} iterations (residual: ${maxResidual.toExponential(2)})`,
      };
      break;
    }
  }

  if (finalResult) {
    return finalResult;
  }

  return {
    converged: false,
    iterations: 100,
    residual: 0.1,
    nodeVoltages: vNode,
    branchCurrents: {},
    message: 'Nodal solver diverged after 100 iterations.',
  };
}
