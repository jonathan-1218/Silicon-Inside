// Run: npx tsx src/utils/physics.test.ts
import assert from 'node:assert';
import { computeDiode, computeMOSFET } from './physics';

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

console.log('physics ok');
