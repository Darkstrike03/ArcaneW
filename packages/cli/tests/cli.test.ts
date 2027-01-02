import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runCli } from '../src/cli';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));

interface CliOutput {
  code: number;
  stdout: string;
  stderr: string;
}

function cli(...args: string[]): CliOutput {
  let stdout = '';
  let stderr = '';
  const code = runCli(args, {
    cwd: repoRoot,
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
  });
  return { code, stdout, stderr };
}

function cliJson(...args: string[]): { code: number; json: Record<string, unknown>; stdout: string; stderr: string } {
  const output = cli(...args);
  return { ...output, json: JSON.parse(output.stdout) as Record<string, unknown> };
}

describe('arcane CLI — run', () => {
  it('runs fireball in hell with --mp 0 and prints JSON', () => {
    const { code, json, stderr } = cliJson('run', 'content/spells/fireball.arcane', '--biome', 'hell', '--mp', '0', '--json');
    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(json.ok).toBe(true);
    expect(json.spell).toBe('Fireball');
    expect(json.biome).toBe('hell');
    expect(json.complexity).toBe(26);
    expect(json.castMtCost).toBe(13);
    expect(json.ticks).toBe(13);
    expect(json.mpSpent).toBe(0);
    expect(json.mtSpent).toBe(13);
    expect(Array.isArray(json.effects)).toBe(true);
    expect((json.effects as unknown[]).length).toBe(1);
    expect((json.error ?? null)).toBeNull();
  });

  it('prints a human summary by default', () => {
    const { code, stdout } = cli('run', 'content/spells/fireball.arcane', '--biome', 'ice', '--mp', '50');
    expect(code).toBe(0);
    expect(stdout).toContain('Compiled Fireball: complexity 26, cast MT cost 13');
    expect(stdout).toContain('Cast in ice: success');
    expect(stdout).toContain('time: 1.3s (13 ticks)');
    expect(stdout).toContain('MP: 50 -> 29.72 (spent 20.28)');
    expect(stdout).toContain('MT: 100 -> 87 (spent 13)');
    expect(stdout).toContain('Effect: projectile (projectile)');
    expect(stdout).toContain('900 K');
    expect(stdout).toContain('composition: Fire 10.4');
  });

  it('fails with INSUFFICIENT_RESONANCE for ice with 15 MP', () => {
    const { code, json } = cliJson('run', 'content/spells/fireball.arcane', '--biome=ice', '--mp=15', '--json');
    expect(code).toBe(1);
    expect(json.ok).toBe(false);
    expect(json.mpSpent).toBe(0);
    expect(json.mtSpent).toBe(0);
    expect(json.error).toMatchObject({ code: 'INSUFFICIENT_RESONANCE' });
  });

  it('succeeds for ice with 25 MP', () => {
    const { code, json } = cliJson('run', 'content/spells/fireball.arcane', '--biome', 'ice', '--mp', '25', '--json');
    expect(code).toBe(0);
    expect(json.ok).toBe(true);
    expect(json.mpSpent).toBe(20.28);
    expect(json.mpRemaining).toBe(4.72);
  });

  it('fails at compile time with MT_EXCEEDED when capacity is 20', () => {
    const { code, json, stderr } = cliJson(
      'run', 'content/spells/fireball.arcane', '--biome', 'hell', '--mt-capacity', '20', '--json',
    );
    expect(code).toBe(1);
    expect(json.ok).toBe(false);
    expect(json.phase).toBe('compile');
    expect(json.diagnostics).toEqual([
      expect.objectContaining({ code: 'MT_EXCEEDED', severity: 'error' }),
    ]);
    expect(stderr).toContain('MT_EXCEEDED');
  });

  it('fails at runtime with MT_EXHAUSTED when available MT is 10', () => {
    const { code, json } = cliJson('run', 'content/spells/fireball.arcane', '--biome', 'hell', '--mt', '10', '--json');
    expect(code).toBe(1);
    expect(json.ok).toBe(false);
    expect(json.error).toMatchObject({ code: 'MT_EXHAUSTED' });
    expect(json.mtSpent).toBe(0);
  });

  it('prints the trace with --verbose', () => {
    const { code, stdout } = cli('run', 'content/spells/fireball.arcane', '--biome', 'hell', '--mp', '0', '--verbose');
    expect(code).toBe(0);
    expect(stdout).toContain('Trace:');
    expect(stdout).toContain('cast-start: Casting Fireball in Hell');
    expect(stdout).toContain('release: Released projectile');
  });

  it('reports compile diagnostics in human mode and exits 1', () => {
    const { code, stderr } = cli('run', 'content/spells/fireball.arcane', '--spell', 'Missing');
    expect(code).toBe(1);
    expect(stderr).toContain('error[UNKNOWN_SPELL]');
    expect(stderr).toContain('Compilation failed.');
  });

  it('handles unknown biomes gracefully', () => {
    const { code, json } = cliJson('run', 'content/spells/fireball.arcane', '--biome', 'moon', '--json');
    expect(code).toBe(1);
    expect(json.ok).toBe(false);
    expect(json.error).toMatchObject({ code: 'UNKNOWN_BIOME' });
  });

  it('reports usage errors', () => {
    expect(cli('run').code).toBe(1);
    expect(cli('run', 'content/spells/fireball.arcane', '--unknown').stderr).toContain('Unknown option');
    expect(cli('run', 'content/spells/fireball.arcane', '--mp', 'abc').stderr).toContain('--mp');
    expect(cli('nope').stderr).toContain('Unknown command');
    expect(cli('run', 'does-not-exist.arcane').stderr).toContain('Cannot read spell file');
    expect(cli('help').code).toBe(0);
  });
});

describe('arcane CLI — scenario', () => {
  it('runs the reference Fireball scenario with the chamber default MT 20 and prints JSON', () => {
    const { code, json, stderr } = cliJson('scenario', 'content/spells/fireball.arcane', '--json');
    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(json.ok).toBe(true);
    expect(json.spell).toBe('Fireball');
    expect(json.biome).toBe('temperate');
    const cast = json.cast as Record<string, unknown>;
    expect(cast.ok).toBe(true);
    expect(cast.mpSpent).toBe(15.6);
    expect(cast.mtSpent).toBe(13);
    expect(cast.ticks).toBe(13);
    const scenario = json.scenario as Record<string, unknown>;
    expect(scenario.width).toBe(160);
    expect(scenario.height).toBe(90);
    expect(scenario.dt).toBe(0.1);
    expect(scenario.domainMt).toBe(20);
    expect(scenario.domainRadius).toBe(40);
    expect(scenario.ticks).toBe(51);
    expect(scenario.timeSeconds).toBeCloseTo(5.1, 6);
    expect(scenario.timedOut).toBe(false);
    expect(scenario.bodiesRemaining).toBe(0);
    expect(scenario.tailsRemaining).toBe(0);
    expect(scenario.finite).toBe(true);
    const bodies = scenario.bodies as Record<string, unknown>[];
    expect(bodies).toHaveLength(1);
    const body = bodies[0]!;
    expect(body.id).toBe(1);
    expect(body.form).toBe('projectile');
    expect(body.removed).toBe(true);
    expect(body.mass).toBe(0);
    expect(body.ageMs).toBe(3000);
    expect((body.position as { x: number; y: number }).x).toBeCloseTo(68, 3);
    expect((body.position as { x: number; y: number }).y).toBeCloseTo(45, 3);
    expect((body.velocity as { x: number; y: number }).x).toBeCloseTo(12, 6);
    expect((body.velocity as { x: number; y: number }).y).toBeCloseTo(0, 6);
    const totals = scenario.gridTotals as Record<string, number>;
    for (const value of Object.values(totals)) expect(Number.isFinite(value)).toBe(true);
    expect(totals.Fire).toBeGreaterThan(28800);
  });

  it('is ballistic with --mt 0', () => {
    const { code, json } = cliJson('scenario', 'content/spells/fireball.arcane', '--mt', '0', '--json');
    expect(code).toBe(0);
    const scenario = json.scenario as Record<string, unknown>;
    expect(scenario.domainMt).toBe(0);
    expect(scenario.domainRadius).toBe(0);
    expect(scenario.ticks).toBe(51);
    const body = (scenario.bodies as Record<string, unknown>[])[0]!;
    expect(body.removed).toBe(true);
    expect((body.position as { x: number; y: number }).x).toBeCloseTo(65.3403, 3);
    expect((body.position as { x: number; y: number }).y).toBeCloseTo(85.9454, 3);
    expect((body.velocity as { x: number; y: number }).x).toBeCloseTo(10.3246, 3);
    expect((body.velocity as { x: number; y: number }).y).toBeCloseTo(27.3647, 3);
  });

  it('prints a human scenario summary by default', () => {
    const { code, stdout } = cli('scenario', 'content/spells/fireball.arcane');
    expect(code).toBe(0);
    expect(stdout).toContain('Compiled Fireball: complexity 26, cast MT cost 13');
    expect(stdout).toContain('Cast in temperate: success');
    expect(stdout).toContain('time: 1.3s (13 ticks)');
    expect(stdout).toContain('Scenario in temperate: complete');
    expect(stdout).toContain('live domain: MT 20 (40 cells)');
    expect(stdout).toContain('simulation: 51 ticks (5.1s)');
    expect(stdout).toContain('Body #1 (projectile): removed at (68, 45), velocity (12, 0)');
    expect(stdout).toContain('Remaining: 0 bodies, 0 tails');
    expect(stdout).toContain('Grid totals:');
  });

  it('is deterministic across repeated runs', () => {
    const first = cliJson('scenario', 'content/spells/fireball.arcane', '--json');
    const second = cliJson('scenario', 'content/spells/fireball.arcane', '--json');
    expect(first.json).toEqual(second.json);
  });

  it('stops at --max-ticks while bodies and tails are still live', () => {
    const { code, json } = cliJson(
      'scenario', 'content/spells/fireball.arcane', '--max-ticks', '20', '--json',
    );
    expect(code).toBe(1);
    expect(json.ok).toBe(false);
    const scenario = json.scenario as Record<string, unknown>;
    expect(scenario.ticks).toBe(20);
    expect(scenario.timedOut).toBe(true);
    expect(scenario.bodiesRemaining).toBe(1);
    expect(scenario.tailsRemaining).toBeGreaterThan(0);
    const body = (scenario.bodies as Record<string, unknown>[])[0]!;
    expect(body.removed).toBe(false);
    expect(Number(body.mass)).toBeGreaterThan(0);
    const human = cli('scenario', 'content/spells/fireball.arcane', '--max-ticks', '20');
    expect(human.code).toBe(1);
    expect(human.stdout).toContain('Scenario in temperate: incomplete');
    expect(human.stdout).toContain('Stopped at --max-ticks');
  });

  it('reports cast failures and unknown biomes without simulating', () => {
    const noMp = cliJson('scenario', 'content/spells/fireball.arcane', '--biome', 'chaos', '--mp', '0', '--json');
    expect(noMp.code).toBe(1);
    expect(noMp.json.ok).toBe(false);
    expect(noMp.json.scenario).toBeNull();
    expect((noMp.json.cast as Record<string, unknown>).error).toMatchObject({
      code: 'INSUFFICIENT_RESONANCE',
    });
    const unknown = cliJson('scenario', 'content/spells/fireball.arcane', '--biome', 'moon', '--json');
    expect(unknown.code).toBe(1);
    expect(unknown.json.scenario).toBeNull();
    expect((unknown.json.cast as Record<string, unknown>).error).toMatchObject({ code: 'UNKNOWN_BIOME' });
  });

  it('validates scenario options', () => {
    expect(cli('scenario', 'content/spells/fireball.arcane', '--max-ticks', '1.5').stderr).toContain(
      '--max-ticks',
    );
    expect(cli('scenario', 'content/spells/fireball.arcane', '--mt', 'abc').stderr).toContain('--mt');
    expect(cli('scenario', 'content/spells/fireball.arcane', '--max-ticks', '10', '--mt-capacity', '20').code).toBe(1);
    expect(cli('help').stdout).toContain('scenario <spell.arcane>');
  });
});

describe('arcane CLI — compile', () => {
  it('prints the IR as JSON', () => {
    const { code, json, stderr } = cliJson('compile', 'content/spells/fireball.arcane', '--json');
    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(json.ok).toBe(true);
    expect(json.diagnostics).toEqual([]);
    const spell = json.spell as Record<string, unknown>;
    expect(spell.version).toBe(1);
    expect(spell.name).toBe('Fireball');
    expect(spell.complexity).toBe(26);
    expect(spell.castMtCost).toBe(13);
    expect((spell.stages as unknown[]).length).toBe(7);
  });

  it('rejects complex spells when --mt-capacity is too low', () => {
    const { code, json } = cliJson('compile', 'content/spells/fireball.arcane', '--mt-capacity', '20', '--json');
    expect(code).toBe(1);
    expect(json.ok).toBe(false);
    expect((json.diagnostics as { code: string }[])[0]?.code).toBe('MT_EXCEEDED');
  });

  it('prints a human summary and IR', () => {
    const { code, stdout } = cli('compile', 'content/spells/fireball.arcane');
    expect(code).toBe(0);
    expect(stdout).toContain('Compiled Fireball: complexity 26, cast MT cost 13');
    expect(stdout).toContain('"castMtCost": 13');
  });
});
