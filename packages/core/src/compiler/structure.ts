import type { Diagnostic, RuneName } from '@arcane/schema';
import { RUNE_REGISTRY } from '../runes';
import { errorDiagnostic } from './bind';

interface StageLike {
  rune: RuneName;
}

function kindOf(stage: StageLike): string {
  return RUNE_REGISTRY[stage.rune].kind;
}

export function validateStructure(stages: readonly StageLike[], spell?: string): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const diag = (code: Diagnostic['code'], message: string, stageIndex?: number): Diagnostic => {
    const extra: Partial<Diagnostic> = {};
    if (spell !== undefined) extra.spell = spell;
    if (stageIndex !== undefined) extra.stageIndex = stageIndex;
    return errorDiagnostic(code, message, extra);
  };

  const releaseIdx = stages.findIndex((stage) => kindOf(stage) === 'release');
  if (releaseIdx === -1) {
    diagnostics.push(diag('MISSING_RELEASE', 'Spell has no RELEASE stage'));
  } else {
    for (let i = releaseIdx + 1; i < stages.length; i += 1) {
      const stage = stages[i] as StageLike;
      diagnostics.push(
        diag('STAGE_AFTER_RELEASE', `${stage.rune} cannot appear after RELEASE`, i),
      );
    }
  }

  const condenseIndexes: number[] = [];
  for (let i = 0; i < stages.length; i += 1) {
    if (kindOf(stages[i] as StageLike) === 'body') condenseIndexes.push(i);
  }
  const condenseIdx = condenseIndexes[0];
  if (condenseIdx === undefined) {
    diagnostics.push(diag('MISSING_CONDENSE', 'Spell has no CONDENSE stage'));
    return diagnostics;
  }
  for (const extraIdx of condenseIndexes.slice(1)) {
    diagnostics.push(diag('TYPE_MISMATCH', 'Only one CONDENSE stage is allowed', extraIdx));
  }

  if (releaseIdx !== -1 && releaseIdx < condenseIdx) {
    return diagnostics;
  }

  if (condenseIdx === 0) {
    diagnostics.push(
      diag('MISSING_SOURCE', 'CONDENSE requires a mana source (DRAW or SELF) before it', 0),
    );
  } else {
    const first = stages[0] as StageLike;
    if (kindOf(first) !== 'source') {
      diagnostics.push(
        diag('MISSING_SOURCE', `Pipeline must start with a source rune (DRAW or SELF), found ${first.rune}`, 0),
      );
    }
    for (let i = 1; i < condenseIdx; i += 1) {
      const stage = stages[i] as StageLike;
      const kind = kindOf(stage);
      if (kind === 'source') {
        diagnostics.push(diag('TYPE_MISMATCH', 'Only one source stage is allowed', i));
      } else if (kind !== 'flow') {
        diagnostics.push(diag('TYPE_MISMATCH', `${stage.rune} cannot appear before CONDENSE`, i));
      }
    }
  }

  const postEnd = releaseIdx === -1 ? stages.length : releaseIdx;
  for (let i = condenseIdx + 1; i < postEnd; i += 1) {
    const stage = stages[i] as StageLike;
    const kind = kindOf(stage);
    if (kind === 'body') continue;
    if (kind !== 'modifier') {
      const message =
        kind === 'source' || kind === 'flow'
          ? `${stage.rune} must come before CONDENSE`
          : `${stage.rune} cannot appear after CONDENSE`;
      diagnostics.push(diag('TYPE_MISMATCH', message, i));
    }
  }

  return diagnostics;
}
