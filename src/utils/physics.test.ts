// Run: npx tsx src/utils/physics.test.ts
import assert from 'node:assert';
import { computeBJT, computeDiode, computeMOSFET } from './physics';

// currentAmps must stay in amperes across the whole sweep, while `current` is only a
// display number whose unit floats. Anything scaling visuals must use currentAmps.
{
  const off = computeDiode({ vf: 0, vr: 0, temperature: 25 });
  const on = computeDiode({ vf: 1.0, vr: 0, temperature: 25 });
  assert.ok(Math.abs(off.currentAmps) < 1e-9, `off leakage too large: ${off.currentAmps}`);
  assert.ok(on.currentAmps > 1e-5, `forward current too small: ${on.currentAmps}`);
  assert.ok(on.currentAmps > off.currentAmps * 1000, 'forward bias must dwarf zero bias');
  // The display value alone is misleading: it can shrink while the real current grows.
  assert.ok(on.current < computeDiode({ vf: 0.3, vr: 0, temperature: 25 }).current);
}

// MOSFET must actually form a channel above threshold — channelWidthFactor drives both
// the inversion-layer mesh and carrier flow.
{
  const cutoff = computeMOSFET({ vgs: 1.0, vds: 5, temperature: 25 });
  const on = computeMOSFET({ vgs: 5.0, vds: 5, temperature: 25 });
  assert.equal(cutoff.channelWidthFactor, 0, 'no channel below Vth');
  assert.ok(on.channelWidthFactor > 0.02, `channel too weak to render: ${on.channelWidthFactor}`);
  assert.ok(on.id > 0, 'drain current must flow above threshold');
}

// depletionWidthFactor is NOT normalised to 0..1 — it exceeds 9 under deep reverse bias.
// SemiconductorCanvas clamps it before using it as a mesh width; this pins the range that
// clamp was written against.
{
  const fwd = computeDiode({ vf: 1.0, vr: 0, temperature: 25 });
  const rev = computeDiode({ vf: 0, vr: 60, temperature: 25 });
  assert.ok(fwd.depletionWidthFactor < 0.3, 'forward bias must narrow the depletion region');
  assert.ok(rev.depletionWidthFactor > 5, 'reverse bias must widen it well past 1');
}

// Early effect: Vce must move Ic in the active region, and must narrow the base by the same
// factor — the 3D base slab and the Ic readout are driven off one shared number.
{
  const lo = computeBJT({ ib: 20, vce: 1, temperature: 25 });
  const hi = computeBJT({ ib: 20, vce: 10, temperature: 25 });
  assert.equal(lo.operatingRegion, 'Active');
  assert.ok(hi.ic > lo.ic, 'Ic must rise with Vce in the active region');
  assert.ok(hi.baseWidthFactor < lo.baseWidthFactor, 'base must narrow as Vce rises');
  assert.ok(hi.ic / lo.ic < 1.5, `Early slope unreasonably steep: ${hi.ic / lo.ic}`);
}

// Channel taper must fall monotonically with Vds and stay continuous across the
// triode -> saturation boundary, or the 3D channel snaps.
{
  const tapers = [0.5, 1, 2, 3, 4, 6, 10].map(
    (vds) => computeMOSFET({ vgs: 5, vds, temperature: 25 }).drainTaperFactor
  );
  for (let i = 1; i < tapers.length; i++) {
    assert.ok(tapers[i] <= tapers[i - 1], `taper must not rise with Vds (step ${i})`);
  }
  assert.ok(tapers[0] > 0.5, 'deep triode channel should be close to uniform');
  assert.ok(tapers[tapers.length - 1] < 0.1, 'deep saturation should be nearly pinched off');
}

// The BJT temperature slider used to be wired to nothing: computeBJT ignored the parameter.
{
  const cold = computeBJT({ ib: 20, vce: 5, temperature: 0 });
  const hot = computeBJT({ ib: 20, vce: 5, temperature: 125 });
  assert.ok(hot.beta > cold.beta, 'beta must rise with temperature');
  assert.ok(hot.ic > cold.ic, 'Ic must rise with temperature');
  const coldOff = computeBJT({ ib: 0, vce: 5, temperature: 0 });
  const hotOff = computeBJT({ ib: 0, vce: 5, temperature: 125 });
  assert.ok(hotOff.ic > coldOff.ic * 10, 'cutoff leakage must grow sharply with temperature');
}

console.log('physics ok');
