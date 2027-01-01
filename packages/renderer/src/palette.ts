import { ELEMENT_IDS } from '@arcane/schema';
import type { Content, ElementId } from '@arcane/schema';

export type RGB = [number, number, number];

export interface RenderPalette {
  elements: Record<ElementId, RGB>;
  background: RGB;
  hot: RGB;
  cold: RGB;
}

function parseHexColor(hex: string): RGB | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      Number.parseInt(clean.slice(0, 2), 16),
      Number.parseInt(clean.slice(2, 4), 16),
      Number.parseInt(clean.slice(4, 6), 16),
    ];
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = clean.slice(0, 1);
    const g = clean.slice(1, 2);
    const b = clean.slice(2, 3);
    return [
      Number.parseInt(r + r, 16),
      Number.parseInt(g + g, 16),
      Number.parseInt(b + b, 16),
    ];
  }
  return null;
}

export function paletteFromContent(content: Pick<Content, 'elements'>): RenderPalette {
  const elements = {} as Record<ElementId, RGB>;
  for (const id of ELEMENT_IDS) {
    elements[id] = parseHexColor(content.elements[id].color) ?? [255, 255, 255];
  }
  return {
    elements,
    background: [7, 9, 16],
    hot: [255, 196, 110],
    cold: [110, 190, 255],
  };
}
