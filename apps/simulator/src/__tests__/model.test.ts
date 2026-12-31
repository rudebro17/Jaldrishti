import { describe, expect, it } from 'vitest';
import { SensorFrameSchema } from '@jaldrishti/core';
import { assertSimNodeAllowed, SCENARIOS, TankSimulation } from '../model.js';

describe('TankSimulation (apps/simulator)', () => {
  it('refuses any node other than sim_tank', () => {
    expect(() => assertSimNodeAllowed('sim_tank')).not.toThrow();
    expect(() => assertSimNodeAllowed('tank_1')).toThrow(/refuses node/);
    expect(() => assertSimNodeAllowed('river_demo')).toThrow(/refuses node/);
  });

  it('produces identical sequences for the same seed (repeatable)', () => {
    const simA = new TankSimulation({ seed: 123, scenario: 'normal' });
    const simB = new TankSimulation({ seed: 123, scenario: 'normal' });

    for (let i = 0; i < 10; i++) {
      const a = simA.step(2, 1000 + i * 2000);
      const b = simB.step(2, 1000 + i * 2000);
      expect(a).toEqual(b);
      expect(a.source).toBe('simulated');
      expect(SensorFrameSchema.safeParse(a).success).toBe(true);
    }
  });

  it('validates every scenario frame against SensorFrameSchema and tags source="simulated"', () => {
    for (const scenario of SCENARIOS) {
      const sim = new TankSimulation({ seed: 42, scenario });
      for (let i = 0; i < 10; i++) {
        const frame = sim.step(2, 1000 + i * 2000);
        expect(frame.source).toBe('simulated');
        expect(SensorFrameSchema.safeParse(frame).success).toBe(true);
      }
    }
  });

  it('do_crash ramps DO down to critical (<= 2.0 mg/L) within 60-90 s', () => {
    const sim = new TankSimulation({ seed: 42, scenario: 'do_crash', initial: { do_mg_l: 6.2 } });
    let lastFrame = sim.step(2, 1000);
    for (let t = 4; t <= 88; t += 2) {
      lastFrame = sim.step(2, 1000 + t * 1000);
    }
    expect(lastFrame.do_mg_l).not.toBeNull();
    expect(lastFrame.do_mg_l!).toBeLessThanOrEqual(2.0);
  });

  it('do_fall and post_feed lower DO over time', () => {
    const fall = new TankSimulation({ seed: 7, scenario: 'do_fall', initial: { do_mg_l: 6.2 } });
    const postFeed = new TankSimulation({
      seed: 7,
      scenario: 'post_feed',
      initial: { do_mg_l: 6.2, tds_ppm: 320 },
    });

    for (let i = 0; i < 30; i++) {
      fall.step(2, i * 2000);
      postFeed.step(2, i * 2000);
    }

    expect(fall.getState().do_mg_l).toBeLessThan(6.0);
    expect(postFeed.getState().do_mg_l).toBeLessThan(6.0);
    expect(postFeed.getState().tds_ppm).toBeGreaterThan(320);
  });

  it('temp_low decreases temp and temp_high increases temp', () => {
    const low = new TankSimulation({ seed: 9, scenario: 'temp_low', initial: { temp_c: 27.5 } });
    const high = new TankSimulation({ seed: 9, scenario: 'temp_high', initial: { temp_c: 27.5 } });

    for (let i = 0; i < 20; i++) {
      low.step(2, i * 2000, { heater: 0, air_pump: 1, filter_pump: 1, grow_light: 0 });
      high.step(2, i * 2000, { heater: 0, air_pump: 1, filter_pump: 1, grow_light: 1 });
    }

    expect(low.getState().temp_c).toBeLessThan(26.5);
    expect(high.getState().temp_c).toBeGreaterThan(29.0);
  });

  it('probe_fault emits null for -127 temp, null for disconnected DO, and frozen pH', () => {
    const sim = new TankSimulation({ seed: 42, scenario: 'probe_fault', initial: { ph: 7.35 } });
    const f1 = sim.step(2, 1000);
    const f2 = sim.step(2, 3000);

    expect(f1.temp_c).toBeNull();
    expect(f1.temp_smoothed).toBeNull();
    expect(f1.do_mg_l).toBeNull();
    expect(f1.do_smoothed).toBeNull();
    expect(f1.ph).toBe(7.35);
    expect(f2.ph).toBe(7.35);
  });

  it('recovery restores DO and temp toward nominal values', () => {
    const sim = new TankSimulation({
      seed: 42,
      scenario: 'recovery',
      initial: { temp_c: 21.0, do_mg_l: 2.2 },
    });
    for (let i = 0; i < 25; i++) {
      sim.step(2, i * 2000, { heater: 1, air_pump: 1, filter_pump: 1, grow_light: 1 });
    }
    expect(sim.getState().do_mg_l).toBeGreaterThan(5.0);
    expect(sim.getState().temp_c).toBeGreaterThan(26.0);
  });

  it('internet_drop suppresses publishing while evolving internally', () => {
    const sim = new TankSimulation({ seed: 42, scenario: 'internet_drop' });
    expect(sim.shouldPublish()).toBe(false);
    sim.setScenario('normal');
    expect(sim.shouldPublish()).toBe(true);
  });

  it('relay inputs affect tank physics (air_pump ON raises DO vs OFF)', () => {
    const onSim = new TankSimulation({ seed: 1, scenario: 'do_fall', initial: { do_mg_l: 6.0 } });
    const offSim = new TankSimulation({ seed: 1, scenario: 'do_fall', initial: { do_mg_l: 6.0 } });

    for (let i = 0; i < 20; i++) {
      onSim.step(2, i * 2000, { heater: 0, air_pump: 1, filter_pump: 1, grow_light: 0 });
      offSim.step(2, i * 2000, { heater: 0, air_pump: 0, filter_pump: 1, grow_light: 0 });
    }

    expect(onSim.getState().do_mg_l).toBeGreaterThan(offSim.getState().do_mg_l);
  });
});
