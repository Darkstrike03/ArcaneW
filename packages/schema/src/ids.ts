import { z } from 'zod';

export const ELEMENT_IDS = ['Air', 'Water', 'Fire', 'Earth'] as const;
export type ElementId = (typeof ELEMENT_IDS)[number];
export const ElementIdSchema = z.enum(ELEMENT_IDS);

export const RUNE_NAMES = [
  'DRAW',
  'SELF',
  'FILTER',
  'ATTUNE',
  'TOPUP',
  'CONDENSE',
  'HEAT',
  'PROPEL',
  'RELEASE',
] as const;
export type RuneName = (typeof RUNE_NAMES)[number];
export const RuneNameSchema = z.enum(RUNE_NAMES);

export const RUNE_KINDS = ['source', 'flow', 'body', 'modifier', 'release'] as const;
export type RuneKind = (typeof RUNE_KINDS)[number];

export const DIRECTIONS = ['AIM', 'UP', 'DOWN', 'LEFT', 'RIGHT'] as const;
export type Direction = (typeof DIRECTIONS)[number];
export const DirectionSchema = z.enum(DIRECTIONS);

export const SPELL_FORMS = ['projectile'] as const;
export type SpellForm = (typeof SPELL_FORMS)[number];
export const SpellFormSchema = z.enum(SPELL_FORMS);

export function isElementId(value: string): value is ElementId {
  return (ELEMENT_IDS as readonly string[]).includes(value);
}

export function isRuneName(value: string): value is RuneName {
  return (RUNE_NAMES as readonly string[]).includes(value);
}

export function isDirection(value: string): value is Direction {
  return (DIRECTIONS as readonly string[]).includes(value);
}

export function isSpellForm(value: string): value is SpellForm {
  return (SPELL_FORMS as readonly string[]).includes(value);
}
