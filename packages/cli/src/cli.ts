import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileSpell, runCast } from '@arcane/core';
import { ELEMENT_IDS, ContentError } from '@arcane/schema';
import type { CastResult, CompileResult, Diagnostic, SpellEffect } from '@arcane/schema';
import { loadContent } from './content';
import { MockWorld } from './mock-world';
import {
  DEFAULT_SCENARIO_MAX_TICKS,
  DEFAULT_SCENARIO_MP,
  DEFAULT_SCENARIO_MT,
  runScenario,
} from './scenario';
import type { ScenarioResult } from './scenario';

export interface CliIo {
  cwd: string;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

const USAGE = `Arcane World — headless rune runner (v0)

Usage:
  npm run arcane -- run <spell.arcane> [options]
  npm run arcane -- compile <spell.arcane> [options]
  npm run arcane -- scenario <spell.arcane> [options]
  npm run arcane -- help

Run options:
  --spell <name>        Spell to compile (default: first spell in the file)
  --biome <id>          Biome for the mock world (default: temperate)
  --mp <n>              Starting MP (default: 50)
  --mt <n>              Available MT for casting (default: 100)
  --mt-capacity <n>     MT capacity gate on spell complexity (default: 100)
  --content <dir>       Content directory (default: content)
  --json                Print machine-readable JSON
  --verbose             Print the execution trace

Compile options:
  --spell <name>        Spell to compile (default: first spell in the file)
  --mt-capacity <n>     MT capacity gate on spell complexity (default: 100)
  --content <dir>       Content directory (default: content)
  --json                Print machine-readable JSON

Scenario options:
  --spell <name>        Spell to compile (default: first spell in the file)
  --biome <id>          Biome for the live simulation (default: temperate)
  --mp <n>              Starting MP (default: 50)
  --mt <n>              Live domain MT for the simulation (default: 20; 0 = ballistic)
  --max-ticks <n>       Tick limit before stopping a scenario (default: 1200)
  --mt-capacity <n>     MT capacity gate on spell complexity (default: 100)
  --content <dir>       Content directory (default: content)
  --json                Print machine-readable JSON
  --verbose             Print the execution trace

Scenarios cast against the live @arcane/sim world with a 100 MT cast
budget, then step until all bodies and tail parcels are gone.
`;

const VALUE_FLAGS = new Set(['spell', 'biome', 'mp', 'mt', 'mt-capacity', 'max-ticks', 'content']);
const BOOL_FLAGS = new Set(['json', 'verbose', 'help']);

interface ParsedArgs {
  command: string | undefined;
  positionals: string[];
  flags: Map<string, string | true>;
  errors: string[];
}

function parseArgs(argv: string[]): ParsedArgs {
  const errors: string[] = [];
  const positionals: string[] = [];
  const flags = new Map<string, string | true>();

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i] as string;
    if (!token.startsWith('--')) {
      positionals.push(token);
      continue;
    }
    const body = token.slice(2);
    const eq = body.indexOf('=');
    const name = (eq === -1 ? body : body.slice(0, eq)).toLowerCase();
    const inlineValue = eq === -1 ? undefined : body.slice(eq + 1);

    if (BOOL_FLAGS.has(name)) {
      if (inlineValue !== undefined) {
        errors.push(`Option --${name} does not take a value`);
        continue;
      }
      flags.set(name, true);
      continue;
    }
    if (VALUE_FLAGS.has(name)) {
      let value = inlineValue;
      if (value === undefined) {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith('--')) {
          errors.push(`Option --${name} requires a value`);
          continue;
        }
        value = next;
        i += 1;
      }
      flags.set(name, value);
      continue;
    }
    errors.push(`Unknown option --${name}`);
  }

  return { command: positionals[0], positionals: positionals.slice(1), flags, errors };
}

function formatDiagnostic(diagnostic: Diagnostic): string {
  const location = diagnostic.line !== undefined ? ` (${diagnostic.line}:${diagnostic.column ?? 1})` : '';
  return `error[${diagnostic.code}]${location}: ${diagnostic.message}`;
}

function formatDiagnostics(diagnostics: Diagnostic[]): string {
  return diagnostics.map(formatDiagnostic).join('\n');
}

function parseNonNegative(name: string, raw: string): { ok: true; value: number } | { ok: false; error: string } {
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    return { ok: false, error: `Option --${name} must be a non-negative number (got "${raw}")` };
  }
  return { ok: true, value };
}

function parseNonNegativeInteger(
  name: string,
  raw: string,
): { ok: true; value: number } | { ok: false; error: string } {
  const parsed = parseNonNegative(name, raw);
  if (!parsed.ok) return parsed;
  if (!Number.isInteger(parsed.value)) {
    return { ok: false, error: `Option --${name} must be a non-negative integer (got "${raw}")` };
  }
  return parsed;
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(4)));
}

function formatEffect(effect: SpellEffect): string[] {
  const lines: string[] = [];
  const parts = ELEMENT_IDS.filter((id) => effect.composition[id] > 0).map(
    (id) => `${id} ${formatNumber(effect.composition[id])}`,
  );
  lines.push(
    `  Effect: ${effect.kind} (${effect.form}) — mass ${formatNumber(effect.mass)}, density ${formatNumber(effect.density)}, ${formatNumber(effect.temperatureK)} K, speed ${formatNumber(effect.speed)}, velocity (${formatNumber(effect.velocity.x)}, ${formatNumber(effect.velocity.y)}), life ${effect.lifetimeMs} ms`,
  );
  lines.push(`    origin (${effect.origin.x}, ${effect.origin.y}); composition: ${parts.join(', ') || 'none'}`);
  return lines;
}

function formatTrace(trace: CastResult['trace']): string[] {
  return trace.map((event) => {
    const data = event.data
      ? ` ${JSON.stringify(event.data)}`
      : '';
    return `  [t=${event.timeSeconds.toFixed(3)}s tick ${event.tick}] ${event.kind}: ${event.message}${data}`;
  });
}

function formatCastSummary(result: CastResult): string[] {
  const lines: string[] = [];
  lines.push(`Cast in ${result.biome}: ${result.ok ? 'success' : 'failed'}`);
  if (result.error) {
    lines.push(`  error: ${result.error.code} — ${result.error.message}`);
  }
  lines.push(`  time: ${formatNumber(result.durationSeconds)}s (${result.ticks} ticks)`);
  lines.push(
    `  MP: ${formatNumber(result.mpStart)} -> ${formatNumber(result.mpRemaining)} (spent ${formatNumber(result.mpSpent)})`,
  );
  lines.push(
    `  MT: ${formatNumber(result.mtStart)} -> ${formatNumber(result.mtRemaining)} (spent ${formatNumber(result.mtSpent)})`,
  );
  for (const effect of result.effects) {
    lines.push(...formatEffect(effect));
  }
  return lines;
}

function formatScenarioSummary(summary: ScenarioResult): string[] {
  const scenario = summary.scenario;
  if (!scenario) return [];
  const lines: string[] = [];
  lines.push(`Scenario in ${summary.biome}: ${summary.ok ? 'complete' : 'incomplete'}`);
  lines.push(
    `  live domain: MT ${formatNumber(scenario.domainMt)} (${formatNumber(scenario.domainRadius)} cells)`,
  );
  lines.push(`  simulation: ${scenario.ticks} ticks (${formatNumber(scenario.timeSeconds)}s)`);
  for (const body of scenario.bodies) {
    lines.push(
      `  Body #${body.id} (${body.form}): ${body.removed ? 'removed' : 'alive'} at (${formatNumber(body.position.x)}, ${formatNumber(body.position.y)}), velocity (${formatNumber(body.velocity.x)}, ${formatNumber(body.velocity.y)}), mass ${formatNumber(body.mass)}, age ${formatNumber(body.ageMs)} ms`,
    );
  }
  lines.push(`  Remaining: ${scenario.bodiesRemaining} bodies, ${scenario.tailsRemaining} tails`);
  lines.push(
    `  Grid totals: ${ELEMENT_IDS.map((id) => `${id} ${formatNumber(scenario.gridTotals[id] ?? 0)}`).join(', ')}`,
  );
  if (scenario.timedOut) {
    lines.push('  Stopped at --max-ticks before bodies and tails cleared');
  }
  return lines;
}

function loadSpellSource(cwd: string, file: string): { ok: true; source: string } | { ok: false; error: string } {
  const path = resolve(cwd, file);
  try {
    return { ok: true, source: readFileSync(path, 'utf8') };
  } catch (error) {
    return { ok: false, error: `Cannot read spell file "${path}": ${(error as Error).message}` };
  }
}

export function runCli(argv: string[], io: CliIo): number {
  const parsed = parseArgs(argv);
  if (parsed.errors.length > 0) {
    io.stderr(`${parsed.errors.join('\n')}\n`);
    return 1;
  }

  const helpRequested = parsed.flags.has('help');
  const command = parsed.command;

  if (helpRequested || command === 'help' || command === undefined) {
    io.stdout(USAGE);
    return command === undefined && !helpRequested ? 1 : 0;
  }

  if (command !== 'run' && command !== 'compile' && command !== 'scenario') {
    io.stderr(`Unknown command "${command}". Use "run", "compile", or "scenario".\n`);
    return 1;
  }

  const allowed = command === 'run'
    ? new Set(['spell', 'biome', 'mp', 'mt', 'mt-capacity', 'content', 'json', 'verbose', 'help'])
    : command === 'scenario'
      ? new Set([
          'spell',
          'biome',
          'mp',
          'mt',
          'max-ticks',
          'mt-capacity',
          'content',
          'json',
          'verbose',
          'help',
        ])
      : new Set(['spell', 'mt-capacity', 'content', 'json', 'help']);
  for (const flag of parsed.flags.keys()) {
    if (!allowed.has(flag)) {
      io.stderr(`Option --${flag} is not valid for the "${command}" command\n`);
      return 1;
    }
  }

  const file = parsed.positionals[0];
  if (file === undefined) {
    io.stderr(`Missing spell file. Run "arcane ${command} <spell.arcane>".\n`);
    return 1;
  }
  if (parsed.positionals.length > 1) {
    io.stderr(`Unexpected extra argument "${parsed.positionals[1]}"\n`);
    return 1;
  }

  const json = parsed.flags.has('json');
  const verbose = parsed.flags.has('verbose');

  const contentFlag = parsed.flags.get('content');
  const contentDir = resolve(io.cwd, typeof contentFlag === 'string' ? contentFlag : 'content');
  let content;
  try {
    content = loadContent(contentDir);
  } catch (error) {
    const message = error instanceof ContentError ? error.message : `Content error: ${(error as Error).message}`;
    if (json) {
      io.stdout(`${JSON.stringify({ ok: false, phase: 'content', error: { code: 'CONTENT_ERROR', message } }, null, 2)}\n`);
    }
    io.stderr(`${message}\n`);
    return 1;
  }

  const loaded = loadSpellSource(io.cwd, file);
  if (!loaded.ok) {
    io.stderr(`${loaded.error}\n`);
    return 1;
  }

  const spellFlag = parsed.flags.get('spell');
  const spellName = typeof spellFlag === 'string' ? spellFlag : undefined;

  const mtCapFlag = parsed.flags.get('mt-capacity');
  let mtCapacity: number | undefined;
  if (mtCapFlag !== undefined) {
    const raw = typeof mtCapFlag === 'string' ? mtCapFlag : '';
    const cap = parseNonNegative('mt-capacity', raw);
    if (!cap.ok) {
      io.stderr(`${cap.error}\n`);
      return 1;
    }
    mtCapacity = cap.value;
  } else if (command === 'run' || command === 'scenario') {
    mtCapacity = 100;
  }

  const compileOptions: Parameters<typeof compileSpell>[1] = { content };
  if (spellName !== undefined) compileOptions.spellName = spellName;
  if (mtCapacity !== undefined) compileOptions.mtCapacity = mtCapacity;

  const compiled: CompileResult = compileSpell(loaded.source, compileOptions);

  if (!compiled.ok || !compiled.spell) {
    if (json) {
      io.stdout(`${JSON.stringify({ ok: false, phase: 'compile', diagnostics: compiled.diagnostics }, null, 2)}\n`);
    }
    io.stderr(`${formatDiagnostics(compiled.diagnostics)}\n`);
    io.stderr('Compilation failed.\n');
    return 1;
  }

  const ir = compiled.spell;

  if (command === 'compile') {
    if (json) {
      io.stdout(`${JSON.stringify({ ok: true, spell: ir, diagnostics: [] }, null, 2)}\n`);
    } else {
      io.stdout(`Compiled ${ir.name}: complexity ${formatNumber(ir.complexity)}, cast MT cost ${ir.castMtCost}\n`);
      io.stdout(`${JSON.stringify(ir, null, 2)}\n`);
    }
    return 0;
  }

  const biomeFlag = parsed.flags.get('biome');
  const biomeId = typeof biomeFlag === 'string' ? biomeFlag : 'temperate';

  const defaultMp = command === 'scenario' ? DEFAULT_SCENARIO_MP : 50;
  const mpFlag = parsed.flags.get('mp');
  const parsedMp = mpFlag === undefined ? ({ ok: true, value: defaultMp } as const) : parseNonNegative('mp', String(mpFlag));
  if (!parsedMp.ok) {
    io.stderr(`${parsedMp.error}\n`);
    return 1;
  }
  const defaultMt = command === 'scenario' ? DEFAULT_SCENARIO_MT : 100;
  const mtFlag = parsed.flags.get('mt');
  const parsedMt = mtFlag === undefined ? ({ ok: true, value: defaultMt } as const) : parseNonNegative('mt', String(mtFlag));
  if (!parsedMt.ok) {
    io.stderr(`${parsedMt.error}\n`);
    return 1;
  }

  if (command === 'scenario') {
    let maxTicks = DEFAULT_SCENARIO_MAX_TICKS;
    const maxTicksFlag = parsed.flags.get('max-ticks');
    if (maxTicksFlag !== undefined) {
      const parsedMaxTicks = parseNonNegativeInteger('max-ticks', String(maxTicksFlag));
      if (!parsedMaxTicks.ok) {
        io.stderr(`${parsedMaxTicks.error}\n`);
        return 1;
      }
      maxTicks = parsedMaxTicks.value;
    }
    const summary = runScenario(ir, {
      content,
      biomeId,
      mp: parsedMp.value,
      mt: parsedMt.value,
      maxTicks,
    });
    if (json) {
      io.stdout(`${JSON.stringify(summary, null, 2)}\n`);
    } else {
      io.stdout(`Compiled ${ir.name}: complexity ${formatNumber(ir.complexity)}, cast MT cost ${ir.castMtCost}\n`);
      if (verbose) {
        io.stdout('Trace:\n');
        io.stdout(`${formatTrace(summary.cast.trace).join('\n')}\n`);
      }
      io.stdout(`${formatCastSummary(summary.cast).join('\n')}\n`);
      const scenarioLines = formatScenarioSummary(summary);
      if (scenarioLines.length > 0) io.stdout(`${scenarioLines.join('\n')}\n`);
    }
    return summary.ok ? 0 : 1;
  }

  const biome = content.biomes[biomeId];
  const world = new MockWorld(biome);
  const result = runCast(ir, {
    content,
    biomeId,
    mp: parsedMp.value,
    mt: parsedMt.value,
    world,
  });

  if (json) {
    io.stdout(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    io.stdout(`Compiled ${ir.name}: complexity ${formatNumber(ir.complexity)}, cast MT cost ${ir.castMtCost}\n`);
    if (verbose) {
      io.stdout('Trace:\n');
      io.stdout(`${formatTrace(result.trace).join('\n')}\n`);
    }
    io.stdout(`${formatCastSummary(result).join('\n')}\n`);
  }

  return result.ok ? 0 : 1;
}
