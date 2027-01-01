import type { SimCore } from './state';
import { runAmbient } from './phases/ambient';
import { runAttraction } from './phases/attraction';
import { runBinding } from './phases/binding';
import { runBodyMotion } from './phases/bodyMotion';
import { runCommit } from './phases/commit';
import { runDeposits } from './phases/deposits';
import { runDiffusion } from './phases/diffusion';
import { runStratification } from './phases/stratification';
import { runTailMotion } from './phases/tailMotion';

export const PHASE_SLOTS = [
  'ambient',
  'diffusion',
  'attraction',
  'stratification',
  'binding',
  'reaction',
  'channel',
  'bodyMotion',
  'tailMotion',
  'deposits',
  'commit',
] as const;

export type PhaseSlot = (typeof PHASE_SLOTS)[number];
export type PhaseSystem = (core: SimCore) => void;

export interface PhaseEntry {
  readonly slot: PhaseSlot;
  readonly run: PhaseSystem;
}

export function createPipeline(): readonly PhaseEntry[] {
  return [
    { slot: 'ambient', run: runAmbient },
    { slot: 'diffusion', run: runDiffusion },
    { slot: 'attraction', run: runAttraction },
    { slot: 'stratification', run: runStratification },
    { slot: 'binding', run: runBinding },
    { slot: 'bodyMotion', run: runBodyMotion },
    { slot: 'tailMotion', run: runTailMotion },
    { slot: 'deposits', run: runDeposits },
    { slot: 'commit', run: runCommit },
  ];
}

export function runPipeline(phases: readonly PhaseEntry[], core: SimCore): void {
  for (const phase of phases) {
    phase.run(core);
  }
}
