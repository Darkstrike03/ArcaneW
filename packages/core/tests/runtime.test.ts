import { describe, expect, it } from 'vitest';
import type { CastResult } from '@arcane/schema';
import { compileSpell, runCast } from '../src';
import {
  ATTUNED_FIREBALL_SOURCE,
  FIREBALL_SOURCE,
  TestWorld,
  compileAndRun,
  content,
  worldForBiome,
} from './helpers';

function fireball(options: Parameters<typeof compileAndRun>[1] = {}) {
  return compileAndRun(FIREBALL_SOURCE, options);
}

function expectFailure(result: CastResult, code: string): void {
  expect(result.ok).toBe(false);
  expect(result.error?.code).toBe(code);
  expect(result.effects).toEqual([]);
}

describe('runtime — fireball across biomes', () => {
  it('hell: succeeds with zero MP and releases a 900 K fire projectile', () => {
    const { world, result } = fireball({ biomeId: 'hell', mp: 0, mt: 100 });
    expect(result.ok).toBe(true);
    expect(result.error).toBeUndefined();
    expect(result.complexity).toBe(26);
    expect(result.castMtCost).toBe(13);
    expect(result.ticks).toBe(13);
    expect(result.durationSeconds).toBe(1.3);
    expect(result.mpStart).toBe(0);
    expect(result.mpSpent).toBe(0);
    expect(result.mpRemaining).toBe(0);
    expect(result.mtStart).toBe(100);
    expect(result.mtSpent).toBe(13);
    expect(result.mtRemaining).toBe(87);
    expect(result.effects).toHaveLength(1);
    expect(world.effects).toHaveLength(1);
    const effect = result.effects[0];
    expect(effect).toMatchObject({
      kind: 'projectile',
      form: 'projectile',
      origin: { x: 0, y: 0 },
      velocity: { x: 12, y: 0 },
      speed: 12,
      direction: 'AIM',
      lifetimeMs: 3000,
      mass: 10.4,
      density: 3,
      temperatureK: 900,
      composition: { Air: 0, Water: 0, Fire: 10.4, Earth: 0 },
    });
    expect(world.effects[0]).toEqual(effect);
    expect(result.body).toMatchObject({
      mass: 10.4,
      density: 3,
      temperatureK: 900,
      composition: { Fire: 10.4 },
      position: { x: 0, y: 0 },
      velocity: { x: 12, y: 0 },
      direction: 'AIM',
    });
    const kinds = result.trace.map((event) => event.kind);
    expect(kinds[0]).toBe('cast-start');
    expect(kinds).toContain('resonance');
    expect(kinds).toContain('tick');
    expect(kinds).toContain('body-formed');
    expect(kinds.filter((kind) => kind === 'modifier')).toHaveLength(2);
    expect(kinds).toContain('release');
    expect(kinds[kinds.length - 1]).toBe('cast-end');
  });

  it('temperate: tops up 6 Fire/s from MP and spends 15.6 MP', () => {
    const { result } = fireball({ biomeId: 'temperate', mp: 50 });
    expect(result.ok).toBe(true);
    expect(result.ticks).toBe(13);
    expect(result.durationSeconds).toBe(1.3);
    expect(result.mpSpent).toBe(15.6);
    expect(result.mpRemaining).toBe(34.4);
    expect(result.effects[0]).toMatchObject({ mass: 10.4, temperatureK: 900, speed: 12 });
  });

  it('ice with --mp 15 fails INSUFFICIENT_RESONANCE before spending anything', () => {
    const { world, result } = fireball({ biomeId: 'ice', mp: 15 });
    expectFailure(result, 'INSUFFICIENT_RESONANCE');
    expect(result.ticks).toBe(0);
    expect(result.durationSeconds).toBe(0);
    expect(result.mpSpent).toBe(0);
    expect(result.mpRemaining).toBe(15);
    expect(result.mtSpent).toBe(0);
    expect(result.mtRemaining).toBe(100);
    expect(result.error).toMatchObject({ tick: 0, timeSeconds: 0 });
    expect(result.error?.message).toContain('15.6');
    expect(world.effects).toHaveLength(0);
    expect(result.trace.some((event) => event.kind === 'resonance' && event.message.includes('15.6'))).toBe(true);
    const errorEvent = result.trace.find((event) => event.kind === 'error');
    expect(errorEvent?.data?.code).toBe('INSUFFICIENT_RESONANCE');
  });

  it('ice with --mp 25 succeeds and spends 20.28 MP', () => {
    const { result } = fireball({ biomeId: 'ice', mp: 25 });
    expect(result.ok).toBe(true);
    expect(result.ticks).toBe(13);
    expect(result.mpSpent).toBe(20.28);
    expect(result.mpRemaining).toBe(4.72);
    expect(result.effects[0]).toMatchObject({ mass: 10.4, temperatureK: 900, speed: 12 });
  });

  it('ice with exactly enough resonance MP (15.6) runs out mid-cast with MP_EXHAUSTED', () => {
    const { world, result } = fireball({ biomeId: 'ice', mp: 15.6 });
    expectFailure(result, 'MP_EXHAUSTED');
    expect(result.ticks).toBe(10);
    expect(result.durationSeconds).toBe(1);
    expect(result.mpSpent).toBe(15.6);
    expect(result.mpRemaining).toBe(0);
    expect(result.mtSpent).toBe(13);
    expect(result.mtRemaining).toBe(87);
    expect(result.error).toMatchObject({ tick: 11, timeSeconds: 1.1 });
    expect(world.effects).toHaveLength(0);
  });

  it('fails at runtime with MT_EXHAUSTED when available MT is below cast cost', () => {
    const { world, result } = fireball({ biomeId: 'hell', mp: 50, mt: 10 });
    expectFailure(result, 'MT_EXHAUSTED');
    expect(result.ticks).toBe(0);
    expect(result.mpSpent).toBe(0);
    expect(result.mtSpent).toBe(0);
    expect(result.mtRemaining).toBe(10);
    expect(result.error?.message).toContain('13');
    expect(world.effects).toHaveLength(0);
  });

  it('succeeds with exactly the cast MT cost', () => {
    const { result } = fireball({ biomeId: 'hell', mp: 50, mt: 13 });
    expect(result.ok).toBe(true);
    expect(result.mtSpent).toBe(13);
    expect(result.mtRemaining).toBe(0);
  });

  it('is deterministic: repeated runs produce identical results and traces', () => {
    const first = fireball({ biomeId: 'ice', mp: 25 }).result;
    const second = fireball({ biomeId: 'ice', mp: 25 }).result;
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});

describe('runtime — other runes and edge cases', () => {
  it('ATTUNE converts the whole stream at 50% efficiency without MP', () => {
    const { result } = compileAndRun(ATTUNED_FIREBALL_SOURCE, { biomeId: 'ice', mp: 50 });
    expect(result.ok).toBe(true);
    expect(result.complexity).toBe(25);
    expect(result.castMtCost).toBe(13);
    expect(result.ticks).toBe(13);
    expect(result.mpSpent).toBe(7.8);
    expect(result.mpRemaining).toBe(42.2);
    expect(result.effects[0]).toMatchObject({
      mass: 10.4,
      temperatureK: 900,
      composition: { Air: 0, Water: 0, Fire: 10.4, Earth: 0 },
    });

    const tooPoor = compileAndRun(ATTUNED_FIREBALL_SOURCE, { biomeId: 'ice', mp: 5 }).result;
    expectFailure(tooPoor, 'INSUFFICIENT_RESONANCE');
    expect(tooPoor.mpSpent).toBe(0);
  });

  it('SELF conjures personal mana at 4 units/s for 1 MP per unit', () => {
    const source = `
      spell Spark = SELF(Fire) |> CONDENSE(mass=2, density=1) |> RELEASE(projectile)
    `;
    const { result } = compileAndRun(source, { biomeId: 'ice', mp: 50, mt: 20 });
    expect(result.ok).toBe(true);
    expect(result.complexity).toBe(9);
    expect(result.castMtCost).toBe(5);
    expect(result.ticks).toBe(5);
    expect(result.durationSeconds).toBe(0.5);
    expect(result.mpSpent).toBe(2);
    expect(result.mpRemaining).toBe(48);
    expect(result.mtSpent).toBe(5);
    expect(result.mtRemaining).toBe(15);
    const effect = result.effects[0];
    expect(effect).toMatchObject({
      kind: 'projectile',
      form: 'projectile',
      mass: 2,
      density: 1,
      temperatureK: 700,
      speed: 0,
      velocity: { x: 0, y: 0 },
      lifetimeMs: 3000,
      composition: { Air: 0, Water: 0, Fire: 2, Earth: 0 },
    });
    expect(effect && 'direction' in effect).toBe(false);
  });

  it('runs out of MP for SELF with MP_EXHAUSTED', () => {
    const source = `
      spell Spark = SELF(Fire) |> CONDENSE(mass=2, density=1) |> RELEASE(projectile)
    `;
    const { result } = compileAndRun(source, { biomeId: 'hell', mp: 0.5, mt: 20 });
    expectFailure(result, 'MP_EXHAUSTED');
    expect(result.ticks).toBe(1);
    expect(result.durationSeconds).toBe(0.1);
    expect(result.mpSpent).toBe(0.4);
    expect(result.mpRemaining).toBe(0.1);
    expect(result.mtSpent).toBe(5);
    expect(result.error).toMatchObject({ tick: 2, timeSeconds: 0.2 });
  });

  it('condenses a mixed stream with mass-weighted base temperature', () => {
    const source = 'spell Cloud = DRAW(r=4) |> CONDENSE(mass=10) |> RELEASE(projectile)';
    const { result } = compileAndRun(source, { biomeId: 'temperate', mp: 50 });
    expect(result.ok).toBe(true);
    expect(result.ticks).toBe(10);
    expect(result.durationSeconds).toBe(1);
    expect(result.mpSpent).toBe(0);
    expect(result.effects[0]).toMatchObject({
      mass: 10,
      density: 3,
      temperatureK: 374.4,
      speed: 0,
      composition: { Air: 3, Water: 2.5, Fire: 2, Earth: 2.5 },
    });
  });

  it('supports HEAT negative deltas and directional PROPEL', () => {
    const source = `
      spell Toss = SELF(Water) |> CONDENSE(mass=1) |> HEAT(-50) |> PROPEL(LEFT, speed=5) |> RELEASE(projectile, life=500ms)
    `;
    const { result } = compileAndRun(source, { biomeId: 'hell', mp: 50 });
    expect(result.ok).toBe(true);
    expect(result.ticks).toBe(3);
    expect(result.mpSpent).toBe(1.2);
    expect(result.effects[0]).toMatchObject({
      mass: 1.2,
      density: 3,
      temperatureK: 243,
      velocity: { x: -5, y: 0 },
      speed: 5,
      direction: 'LEFT',
      lifetimeMs: 500,
    });
  });

  it('times out when no body can form', () => {
    const source = 'spell Still = DRAW(r=4) |> CONDENSE(mass=1) |> RELEASE(projectile)';
    const world = new TestWorld({ density: 0, mix: { Air: 0, Water: 0, Fire: 0, Earth: 0 } });
    const { result } = compileAndRun(source, { biomeId: 'temperate', world, maxTicks: 5 });
    expectFailure(result, 'CAST_TIMEOUT');
    expect(result.ticks).toBe(5);
    expect(result.durationSeconds).toBe(0.5);
    expect(result.error).toMatchObject({ tick: 5, timeSeconds: 0.5 });
    expect(result.mpSpent).toBe(0);
  });

  it('reports UNKNOWN_BIOME at runtime', () => {
    const world = worldForBiome('hell');
    const compiled = compileSpell(FIREBALL_SOURCE, { content });
    if (!compiled.ok || !compiled.spell) throw new Error('compile failed');
    const unknown = runCast(compiled.spell, { content, biomeId: 'moon', mp: 50, mt: 100, world });
    expectFailure(unknown, 'UNKNOWN_BIOME');
    expect(unknown.ticks).toBe(0);
    expect(unknown.mtSpent).toBe(0);
    expect(world.effects).toHaveLength(0);
  });
});
