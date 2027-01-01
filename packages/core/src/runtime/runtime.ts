import { ELEMENT_IDS, MAX_TICKS, TICK_SECONDS } from '@arcane/schema';
import type {
  AmbientSample,
  BodySnapshot,
  CastResult,
  Content,
  ElementId,
  ProjectileEffect,
  RuntimeError,
  RuntimeErrorCode,
  SpellEffect,
  SpellIR,
  TraceEvent,
  TraceKind,
  Vec2,
  WorldPort,
} from '@arcane/schema';
import { RUNE_REGISTRY, numParam, zeroFlow, zeroRates } from '../runes';
import type { BodyContext, BodyState, FlowContext, FlowState } from '../runes';
import { roundTo } from '../util/round';

export interface CastOptions {
  content: Content;
  biomeId: string;
  mp: number;
  mt: number;
  world: WorldPort;
  dt?: number;
  maxTicks?: number;
  origin?: Vec2;
}

const EPS = 1e-9;
const OUT_DECIMALS = 6;
const round = (value: number): number => roundTo(value, OUT_DECIMALS);

function roundRates(rates: Record<ElementId, number>): Record<ElementId, number> {
  const rounded = {} as Record<ElementId, number>;
  for (const id of ELEMENT_IDS) rounded[id] = round(rates[id]);
  return rounded;
}

function roundEffect(effect: ProjectileEffect): ProjectileEffect {
  const rounded: ProjectileEffect = {
    kind: effect.kind,
    form: effect.form,
    origin: { x: round(effect.origin.x), y: round(effect.origin.y) },
    velocity: { x: round(effect.velocity.x), y: round(effect.velocity.y) },
    speed: round(effect.speed),
    lifetimeMs: effect.lifetimeMs,
    mass: round(effect.mass),
    density: effect.density,
    temperatureK: round(effect.temperatureK),
    composition: roundRates(effect.composition),
  };
  if (effect.direction !== undefined) rounded.direction = effect.direction;
  return rounded;
}

export function runCast(ir: SpellIR, options: CastOptions): CastResult {
  const { content, biomeId, world } = options;
  const biome = content.biomes[biomeId];
  const dt = options.dt ?? TICK_SECONDS;
  const maxTicks = options.maxTicks ?? MAX_TICKS;
  const origin = options.origin ?? { x: 0, y: 0 };
  const mpStart = options.mp;
  const mtStart = options.mt;

  let mpSpent = 0;
  let mtSpent = 0;
  let ticks = 0;
  const effects: SpellEffect[] = [];
  let bodySnapshot: BodySnapshot | undefined;
  let error: RuntimeError | undefined;
  const trace: TraceEvent[] = [];

  const pushTrace = (
    kind: TraceKind,
    tick: number,
    timeSeconds: number,
    message: string,
    data?: Record<string, number | string>,
  ): void => {
    const event: TraceEvent = { tick, timeSeconds: round(timeSeconds), kind, message };
    if (data !== undefined) event.data = data;
    trace.push(event);
  };

  const finish = (): CastResult => {
    pushTrace(
      'cast-end',
      ticks,
      ticks * dt,
      error ? `Cast failed [${error.code}]` : 'Cast succeeded',
      { ok: error ? 'false' : 'true', ticks, mpSpent: round(mpSpent), mtSpent },
    );
    const result: CastResult = {
      ok: error === undefined,
      spell: ir.name,
      biome: biomeId,
      complexity: ir.complexity,
      castMtCost: ir.castMtCost,
      ticks,
      durationSeconds: round(ticks * dt),
      mpStart,
      mpSpent: round(mpSpent),
      mpRemaining: round(Math.max(0, mpStart - mpSpent)),
      mtStart,
      mtSpent,
      mtRemaining: mtStart - mtSpent,
      effects,
      trace,
    };
    if (bodySnapshot !== undefined) result.body = bodySnapshot;
    if (error !== undefined) result.error = error;
    return result;
  };

  if (!biome) {
    error = {
      code: 'UNKNOWN_BIOME',
      message: `Unknown biome "${biomeId}"`,
      tick: 0,
      timeSeconds: 0,
    };
    pushTrace('error', 0, 0, error.message, { code: error.code });
    return finish();
  }

  pushTrace('cast-start', 0, 0, `Casting ${ir.name} in ${biome.name}`, {
    complexity: ir.complexity,
    castMtCost: ir.castMtCost,
    mp: mpStart,
    mt: mtStart,
  });

  const stages = ir.stages;
  const bodyIdx = stages.findIndex((stage) => RUNE_REGISTRY[stage.rune].kind === 'body');
  const bodyStage = stages[bodyIdx];
  const releaseStage = stages[stages.length - 1];
  if (bodyIdx < 0 || !bodyStage || !releaseStage) {
    throw new Error(`SpellIR "${ir.name}" is not structurally valid`);
  }
  const preStages = stages.slice(0, bodyIdx);
  const modStages = stages.slice(bodyIdx + 1, stages.length - 1);
  const sourceStage = preStages[0];
  if (!sourceStage) throw new Error(`SpellIR "${ir.name}" has no source stage`);

  const drawRadius = sourceStage.rune === 'DRAW' ? numParam(sourceStage.params, 'r') : 0;

  const evaluateFlow = (): { flow: FlowState; mpPerSecond: number; resonanceMpPerSecond: number } => {
    let ambient: AmbientSample | null = null;
    if (sourceStage.rune === 'DRAW') {
      ambient = world.sampleAmbient(drawRadius);
    }
    const flowCtx: FlowContext = {
      biome,
      mix: ambient ? ambient.mix : zeroRates(),
      ambientDensity: ambient ? ambient.density : 0,
    };
    let flow = zeroFlow();
    let mpPerSecond = 0;
    let resonanceMpPerSecond = 0;
    for (const stage of preStages) {
      const def = RUNE_REGISTRY[stage.rune];
      if (!def.computeFlow) throw new Error(`Rune ${stage.rune} has no flow evaluator`);
      const result = def.computeFlow(stage.params, flowCtx, flow);
      flow = result.output;
      mpPerSecond += result.mpPerSecond;
      resonanceMpPerSecond += result.resonanceMpPerSecond;
    }
    return { flow, mpPerSecond, resonanceMpPerSecond };
  };

  if (mtStart + EPS < ir.castMtCost) {
    error = {
      code: 'MT_EXHAUSTED',
      message: `Cast requires ${ir.castMtCost} MT but only ${mtStart} MT is available`,
      tick: 0,
      timeSeconds: 0,
    };
    pushTrace('error', 0, 0, error.message, { code: error.code });
    return finish();
  }

  const preCast = evaluateFlow();
  if (mpStart + EPS < preCast.resonanceMpPerSecond) {
    const message = `Top-up needs ${round(preCast.resonanceMpPerSecond)} MP/s of resonance, but only ${mpStart} MP is available`;
    pushTrace('resonance', 0, 0, message, {
      requiredMpPerSecond: round(preCast.resonanceMpPerSecond),
      mp: mpStart,
    });
    error = { code: 'INSUFFICIENT_RESONANCE', message, tick: 0, timeSeconds: 0 };
    pushTrace('error', 0, 0, message, { code: error.code });
    return finish();
  }
  pushTrace(
    'resonance',
    0,
    0,
    `Resonance ok: top-up flow ${round(preCast.resonanceMpPerSecond)} MP/s, MP ${mpStart}`,
    { requiredMpPerSecond: round(preCast.resonanceMpPerSecond), mp: mpStart },
  );

  mtSpent = ir.castMtCost;

  const targetMass = numParam(bodyStage.params, 'mass');
  const density = numParam(bodyStage.params, 'density');
  let pendingMass = 0;
  const pendingComposition = zeroRates();

  for (let tick = 1; tick <= maxTicks; tick += 1) {
    const time = tick * dt;
    const evaluated = evaluateFlow();
    const tickMpCost = evaluated.mpPerSecond * dt;
    const mpLeft = mpStart - mpSpent;
    if (mpLeft + EPS < tickMpCost) {
      error = {
        code: 'MP_EXHAUSTED',
        message: `Tick ${tick} requires ${round(tickMpCost)} MP but only ${round(mpLeft)} MP remains`,
        tick,
        timeSeconds: round(time),
      };
      pushTrace('error', tick, time, error.message, { code: error.code });
      break;
    }
    mpSpent += tickMpCost;
    ticks = tick;

    pendingMass += evaluated.flow.total * dt;
    for (const id of ELEMENT_IDS) pendingComposition[id] += evaluated.flow.rates[id] * dt;

    pushTrace(
      'tick',
      tick,
      time,
      `Flow ${round(evaluated.flow.total)}/s, accumulated ${round(pendingMass)}/${targetMass} mass`,
      {
        rate: round(evaluated.flow.total),
        mass: round(pendingMass),
        targetMass,
        mpRemaining: round(Math.max(0, mpStart - mpSpent)),
      },
    );

    if (pendingMass + EPS < targetMass) continue;

    let weightedTemperature = 0;
    for (const id of ELEMENT_IDS) {
      weightedTemperature += pendingComposition[id] * content.elements[id].baseTemperatureK;
    }
    const temperatureK = pendingMass > 0 ? weightedTemperature / pendingMass : 0;
    const body: BodyState = {
      mass: pendingMass,
      density,
      temperatureK,
      composition: { ...pendingComposition },
      position: { x: origin.x, y: origin.y },
      velocity: { x: 0, y: 0 },
    };
    pushTrace(
      'body-formed',
      tick,
      time,
      `Body formed: mass ${round(pendingMass)}, density ${density}, ${round(temperatureK)} K`,
      { mass: round(pendingMass), density, temperatureK: round(temperatureK) },
    );

    const bodyCtx: BodyContext = { contentBiome: biome, origin };
    for (const stage of modStages) {
      const def = RUNE_REGISTRY[stage.rune];
      if (!def.applyToBody) throw new Error(`Rune ${stage.rune} has no body modifier`);
      const data = def.applyToBody(stage.params, body, bodyCtx);
      const eventData: Record<string, number | string> = { rune: stage.rune };
      if (data !== undefined) {
        for (const [key, value] of Object.entries(data)) {
          eventData[key] = typeof value === 'number' ? round(value) : value;
        }
      }
      pushTrace('modifier', tick, time, `${stage.rune} applied`, eventData);
    }

    const releaseDef = RUNE_REGISTRY[releaseStage.rune];
    if (!releaseDef.makeEffect) throw new Error(`Rune ${releaseStage.rune} cannot release a body`);
    const effect = roundEffect(releaseDef.makeEffect(releaseStage.params, body, bodyCtx, origin));
    world.emitEffect(effect);
    effects.push(effect);
    pushTrace(
      'release',
      tick,
      time,
      `Released ${effect.kind}: mass ${effect.mass}, speed ${effect.speed}, ${effect.temperatureK} K`,
      {
        mass: effect.mass,
        speed: effect.speed,
        temperatureK: effect.temperatureK,
        lifetimeMs: effect.lifetimeMs,
      },
    );

    bodySnapshot = {
      mass: round(body.mass),
      density: body.density,
      temperatureK: round(body.temperatureK),
      composition: roundRates(body.composition),
      position: { x: round(body.position.x), y: round(body.position.y) },
      velocity: { x: round(body.velocity.x), y: round(body.velocity.y) },
    };
    if (body.direction !== undefined) bodySnapshot.direction = body.direction;
    break;
  }

  if (error === undefined && bodySnapshot === undefined) {
    const time = maxTicks * dt;
    error = {
      code: 'CAST_TIMEOUT',
      message: `Cast did not complete within ${maxTicks} ticks (${round(time)}s)`,
      tick: maxTicks,
      timeSeconds: round(time),
    };
    pushTrace('error', maxTicks, time, error.message, { code: error.code });
  }

  return finish();
}
