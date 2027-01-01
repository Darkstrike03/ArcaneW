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
