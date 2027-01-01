export { paletteFromContent } from './palette';
export type { RGB, RenderPalette } from './palette';
export { renderSimToRGBA, tailFlickerOffset, thermalColorForTemperature, THERMAL_RAMP } from './style';
export type { RenderAmbient, RenderBody, RenderState, RenderTail, ThermalStop } from './style';
export { drawTowerLayer } from './tower';
export { createGatherPlan, drawGatherLayer } from './gather';
export type { GatherOptions, GatherParticle, GatherPlan } from './gather';
export { CanvasRenderer } from './canvas2d';
export type { ActiveGather, CanvasRendererOptions, RenderOverlay } from './canvas2d';
