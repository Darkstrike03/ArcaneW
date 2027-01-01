import { z } from 'zod';
import { DirectionSchema, ElementIdSchema, RuneNameSchema, SpellFormSchema } from './ids';
import type { ParamValue } from './language';

export const EDITOR_MODES = ['graph', 'text'] as const;
export type EditorMode = (typeof EDITOR_MODES)[number];
export const EditorModeSchema = z.enum(EDITOR_MODES);

export const ParamValueSchema: z.ZodType<ParamValue> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('number'), value: z.number() }),
  z.object({ kind: z.literal('duration'), ms: z.number() }),
  z.object({ kind: z.literal('element'), value: ElementIdSchema }),
  z.object({ kind: z.literal('direction'), value: DirectionSchema }),
  z.object({ kind: z.literal('form'), value: SpellFormSchema }),
]);

export const SavedSpellStageSchema = z.object({
  rune: RuneNameSchema,
  params: z.record(z.string(), ParamValueSchema),
});
export type SavedSpellStage = z.infer<typeof SavedSpellStageSchema>;

export const SavedSpellSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  mode: EditorModeSchema,
  source: z.string(),
  stages: z.array(SavedSpellStageSchema),
  createdAt: z.number().nonnegative(),
  updatedAt: z.number().nonnegative(),
});
export type SavedSpell = z.infer<typeof SavedSpellSchema>;

export const SpellbookSchema = z.object({
  version: z.literal(1),
  entries: z.array(SavedSpellSchema),
  activeId: z.string().min(1).nullable().default(null),
});
export type Spellbook = z.infer<typeof SpellbookSchema>;
