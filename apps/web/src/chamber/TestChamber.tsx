import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DOMAIN_CELLS_PER_MT, ELEMENT_IDS } from '@arcane/schema';
import type { AmbientSample, CastResult, Diagnostic, SpellEffect, WorldPort } from '@arcane/schema';
import { compileSpell, runCast } from '@arcane/core';
import { SimWorld, createSimulation } from '@arcane/sim';
import type { Simulation } from '@arcane/sim';
import { CanvasRenderer, createGatherPlan, paletteFromContent } from '@arcane/renderer';
import type { ActiveGather, RenderOverlay } from '@arcane/renderer';
import { BIOME_IDS, content, fireballSource } from './content';

const palette = paletteFromContent(content);
const AMBIENT_RADIUS = 4;
const MAX_STEPS_PER_FRAME = 10;
const HUD_INTERVAL_MS = 100;
const TIME_EPSILON = 1e-9;
const DEFAULT_MP_INPUT = '50';
const DEFAULT_MT_INPUT = '20';

interface QueuedEffect {
  dueTimeSeconds: number;
  effect: SpellEffect;
}

interface ChamberStats {
  timeSeconds: number;
  tick: number;
  bodies: number;
  reachCells: number;
  ambient: AmbientSample;
}

type CastOutcome =
  | { kind: 'idle' }
  | { kind: 'compile-error'; diagnostics: Diagnostic[] }
  | { kind: 'runtime'; result: CastResult };

function parseNonNegative(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

function formatCells(cells: number): string {
  return Number.isInteger(cells) ? String(cells) : cells.toFixed(1);
}

function snapshot(sim: Simulation): ChamberStats {
  const { x, y } = sim.caster;
  const reachX = Math.max(x, sim.width - 1 - x);
  const reachY = Math.max(y, sim.height - 1 - y);
  return {
    timeSeconds: sim.timeSeconds,
    tick: sim.tick,
    bodies: sim.bodies.length,
    reachCells: Math.hypot(reachX, reachY),
    ambient: new SimWorld(sim).sampleAmbient(AMBIENT_RADIUS),
  };
}

function initialBiomeId(): string {
  if (BIOME_IDS.includes('temperate')) return 'temperate';
  return BIOME_IDS[0] ?? 'temperate';
}

function biomeName(id: string): string {
  return content.biomes[id]?.name ?? id;
}

function formatLocation(diagnostic: Diagnostic): string {
  if (diagnostic.line === undefined) return '';
  if (diagnostic.column === undefined) return ` (line ${diagnostic.line})`;
  return ` (line ${diagnostic.line}, col ${diagnostic.column})`;
}

export function TestChamber() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<Simulation | null>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const queueRef = useRef<QueuedEffect[]>([]);
  const gathersRef = useRef<ActiveGather[]>([]);
  const castSeqRef = useRef(0);
  const pausedRef = useRef(false);
  const biomeRef = useRef(initialBiomeId());
  const mtRef = useRef<number | null>(parseNonNegative(DEFAULT_MT_INPUT));
  const overlayDirtyRef = useRef(false);
  const accumulatorRef = useRef(0);
  const lastFrameRef = useRef(0);
  const lastHudRef = useRef(0);

  const [source, setSource] = useState(fireballSource);
  const [biomeId, setBiomeId] = useState(initialBiomeId);
  const [mpInput, setMpInput] = useState(DEFAULT_MP_INPUT);
  const [mtInput, setMtInput] = useState(DEFAULT_MT_INPUT);
  const [paused, setPaused] = useState(false);
  const [outcome, setOutcome] = useState<CastOutcome>({ kind: 'idle' });
  const [stats, setStats] = useState<ChamberStats | null>(null);

  const mp = parseNonNegative(mpInput);
  const mt = parseNonNegative(mtInput);
  const canCast = mp !== null && mt !== null;
  const domainCells = mt !== null ? mt * DOMAIN_CELLS_PER_MT : null;
  const preview = useMemo(() => compileSpell(source, { content }), [source]);

  useEffect(() => {
    mtRef.current = mt;
    overlayDirtyRef.current = true;
  }, [mt]);

  const buildOverlay = useCallback(
    (sim: Simulation): RenderOverlay => ({
      caster: sim.caster,
      domainRadius: (mtRef.current ?? 0) * DOMAIN_CELLS_PER_MT,
      gathers: gathersRef.current,
      timeSeconds: sim.timeSeconds,
    }),
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new CanvasRenderer(canvas, { palette, scale: 6 });
    rendererRef.current = renderer;
    const sim = createSimulation(content, biomeRef.current);
    simRef.current = sim;
    queueRef.current = [];
    gathersRef.current = [];
    accumulatorRef.current = 0;
    lastFrameRef.current = 0;
    lastHudRef.current = 0;
    overlayDirtyRef.current = false;
    renderer.render(sim, buildOverlay(sim));
    setStats(snapshot(sim));

    let raf = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const activeSim = simRef.current;
      const activeRenderer = rendererRef.current;
      if (!activeSim || !activeRenderer) return;
      if (lastFrameRef.current === 0) lastFrameRef.current = now;
      const elapsedMs = Math.min(250, Math.max(0, now - lastFrameRef.current));
      lastFrameRef.current = now;
      let stepped = false;
      if (!pausedRef.current) {
        accumulatorRef.current += elapsedMs / 1000;
        let steps = 0;
        while (accumulatorRef.current + TIME_EPSILON >= activeSim.dt && steps < MAX_STEPS_PER_FRAME) {
          accumulatorRef.current -= activeSim.dt;
          activeSim.step();
          steps += 1;
          stepped = true;
          const queue = queueRef.current;
          if (queue.length > 0) {
            const remaining: QueuedEffect[] = [];
            for (const item of queue) {
              if (activeSim.timeSeconds + TIME_EPSILON >= item.dueTimeSeconds) {
                activeSim.spawnEffect(item.effect);
              } else {
                remaining.push(item);
              }
            }
            queueRef.current = remaining;
          }
          if (gathersRef.current.length > 0) {
            gathersRef.current = gathersRef.current.filter(
              (gather) =>
                activeSim.timeSeconds - gather.startTimeSeconds <
                gather.plan.durationSeconds + TIME_EPSILON,
            );
          }
        }
        if (accumulatorRef.current > activeSim.dt * MAX_STEPS_PER_FRAME) {
          accumulatorRef.current = activeSim.dt * MAX_STEPS_PER_FRAME;
        }
      }
      if (stepped || overlayDirtyRef.current) {
        overlayDirtyRef.current = false;
        activeRenderer.render(activeSim, buildOverlay(activeSim));
        if (now - lastHudRef.current >= HUD_INTERVAL_MS) {
          lastHudRef.current = now;
          setStats(snapshot(activeSim));
        }
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
    };
  }, [buildOverlay]);

  const resetWorld = useCallback(
    (nextBiome: string) => {
      const sim = createSimulation(content, nextBiome);
      simRef.current = sim;
      queueRef.current = [];
      gathersRef.current = [];
      accumulatorRef.current = 0;
      lastFrameRef.current = 0;
      overlayDirtyRef.current = true;
      rendererRef.current?.render(sim, buildOverlay(sim));
      setStats(snapshot(sim));
    },
    [buildOverlay],
  );

  const handleBiomeChange = useCallback(
    (nextBiome: string) => {
      setBiomeId(nextBiome);
      biomeRef.current = nextBiome;
      resetWorld(nextBiome);
      setOutcome({ kind: 'idle' });
    },
    [resetWorld],
  );

  const handleReset = useCallback(() => {
    resetWorld(biomeRef.current);
    setOutcome({ kind: 'idle' });
  }, [resetWorld]);

  const handleTogglePause = useCallback(() => {
    const next = !paused;
    pausedRef.current = next;
    setPaused(next);
    lastFrameRef.current = 0;
  }, [paused]);

  const handleCast = useCallback(() => {
    const sim = simRef.current;
    const mpValue = parseNonNegative(mpInput);
    const mtValue = parseNonNegative(mtInput);
    if (!sim || mpValue === null || mtValue === null) return;
    const compiled = compileSpell(source, { content });
    if (!compiled.ok || !compiled.spell) {
      setOutcome({ kind: 'compile-error', diagnostics: compiled.diagnostics });
      return;
    }
    const liveWorld = new SimWorld(sim);
    const collectingWorld: WorldPort = {
      sampleAmbient: (radius) => liveWorld.sampleAmbient(radius),
      emitEffect: () => {},
    };
    const castStart = sim.timeSeconds;
    const result = runCast(compiled.spell, {
      content,
      biomeId,
      mp: mpValue,
      mt: mtValue,
      world: collectingWorld,
    });
    if (result.ok) {
      for (const effect of result.effects) {
        queueRef.current.push({
          dueTimeSeconds: castStart + result.durationSeconds,
          effect,
        });
      }
      const domainRadius = mtValue * DOMAIN_CELLS_PER_MT;
      if (domainRadius > 0 && result.effects.length > 0 && result.durationSeconds > 0) {
        castSeqRef.current += 1;
        const plan = createGatherPlan(sim, palette, {
          caster: sim.caster,
          radiusCells: domainRadius,
          durationSeconds: result.durationSeconds,
          seed: castSeqRef.current,
        });
        gathersRef.current.push({ plan, startTimeSeconds: castStart });
        overlayDirtyRef.current = true;
      }
    }
    setOutcome({ kind: 'runtime', result });
  }, [biomeId, mpInput, mtInput, source]);

  const coversChamber = domainCells !== null && stats !== null && domainCells >= stats.reachCells;

  return (
    <section className="chamber">
      <div className="chamber-panel">
        <div className="panel-head">
          <h1>Research</h1>
          <p className="muted">
            Write a spell, pick a biome, and cast it into the mana grid. The dashed ring is your
            domain: 2 cells per MT.
          </p>
        </div>

        <label className="field">
          <span className="field-label">Spell source</span>
          <textarea
            className="spell-editor"
            value={source}
            spellCheck={false}
            onChange={(event) => setSource(event.target.value)}
          />
        </label>
        <p className={preview.ok ? 'compile-preview' : 'compile-preview error'}>
          {preview.ok && preview.spell
            ? `${preview.spell.name} · complexity ${preview.spell.complexity} → cast MT cost ${preview.spell.castMtCost}`
            : preview.diagnostics[0]
              ? `${preview.diagnostics[0].code}: ${preview.diagnostics[0].message}`
              : 'Compile failed'}
        </p>

        <div className="field-row">
          <label className="field">
            <span className="field-label">Biome</span>
            <select value={biomeId} onChange={(event) => handleBiomeChange(event.target.value)}>
              {BIOME_IDS.map((id) => (
                <option key={id} value={id}>
                  {biomeName(id)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">MP</span>
            <input
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={mpInput}
              onChange={(event) => setMpInput(event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">MT</span>
            <input
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={mtInput}
              onChange={(event) => setMtInput(event.target.value)}
            />
          </label>
        </div>
        {!canCast && <p className="field-error">MP and MT must be numbers greater than or equal to 0.</p>}

        <div className="button-row">
          <button type="button" className="btn primary" onClick={handleCast} disabled={!canCast}>
            Cast
          </button>
          <button type="button" className="btn" onClick={handleTogglePause}>
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button type="button" className="btn" onClick={handleReset}>
            Reset
          </button>
        </div>

        <div className="result-panel">
          {outcome.kind === 'idle' && (
            <p className="muted">
              Cast a spell to see its compile diagnostics or runtime result. Fireball releases after 1.3 s.
            </p>
          )}
          {outcome.kind === 'compile-error' && (
            <div className="diagnostics">
              <p className="cast-status error">Compile failed</p>
              {outcome.diagnostics.map((diagnostic, index) => (
                <p key={`${diagnostic.code}-${index}`}>
                  <code>{diagnostic.code}</code> {diagnostic.message}
                  {formatLocation(diagnostic)}
                </p>
              ))}
            </div>
          )}
          {outcome.kind === 'runtime' && (
            <>
              <p className={outcome.result.ok ? 'cast-status ok' : 'cast-status error'}>
                {outcome.result.spell}{' '}
                {outcome.result.ok ? 'cast' : `failed: ${outcome.result.error?.code ?? 'UNKNOWN'}`}
              </p>
              <dl className="result-grid">
                <dt>Ticks</dt>
                <dd>
                  {outcome.result.ticks} ({outcome.result.durationSeconds.toFixed(1)} s)
                </dd>
                <dt>MP spent</dt>
                <dd>
                  {outcome.result.mpSpent} / {outcome.result.mpStart}
                </dd>
                <dt>MT spent</dt>
                <dd>
                  {outcome.result.mtSpent} / {outcome.result.mtStart}
                </dd>
                <dt>Complexity</dt>
                <dd>
                  {outcome.result.complexity} → cast cost {outcome.result.castMtCost}
                </dd>
              </dl>
              {outcome.result.error && <p className="error-text">{outcome.result.error.message}</p>}
              {outcome.result.ok && outcome.result.body && (
                <p className="muted">
                  Body: mass {outcome.result.body.mass}, {outcome.result.body.temperatureK} K, velocity{' '}
                  {Math.hypot(outcome.result.body.velocity.x, outcome.result.body.velocity.y)} cells/s
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <div className="chamber-view">
        <div className="canvas-frame">
          <canvas
            ref={canvasRef}
            className="chamber-canvas"
            width={960}
            height={540}
            role="img"
            aria-label="Mana grid with arcane tower and domain ring"
          />
        </div>

        <div className="hud">
          <div className="hud-box">
            <h2 className="hud-title">Simulation</h2>
            <dl className="hud-grid">
              <dt>Time</dt>
              <dd>{stats ? `${stats.timeSeconds.toFixed(1)} s` : '—'}</dd>
              <dt>Tick</dt>
              <dd>{stats ? stats.tick : '—'}</dd>
              <dt>Bodies</dt>
              <dd>{stats ? stats.bodies : '—'}</dd>
              <dt>Density</dt>
              <dd>{stats ? stats.ambient.density.toFixed(2) : '—'}</dd>
              <dt>Domain</dt>
              <dd>
                {domainCells === null
                  ? '—'
                  : `${formatCells(domainCells)} cells${coversChamber ? ' (covers chamber)' : ''}`}
              </dd>
            </dl>
          </div>
          <div className="hud-box">
            <h2 className="hud-title">Local ambient at caster</h2>
            <div className="ambient-list">
              {ELEMENT_IDS.map((id) => {
                const fraction = stats ? stats.ambient.mix[id] : 0;
                return (
                  <div className="ambient-item" key={id}>
                    <span
                      className="ambient-swatch"
                      style={{ background: content.elements[id].color }}
                    />
                    <span className="ambient-name">{id}</span>
                    <span className="ambient-track">
                      <span
                        className="ambient-fill"
                        style={{
                          width: `${Math.round(fraction * 100)}%`,
                          background: content.elements[id].color,
                        }}
                      />
                    </span>
                    <span className="ambient-value">{Math.round(fraction * 100)}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
