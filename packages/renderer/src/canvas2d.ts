import type { Vec2 } from '@arcane/schema';
import type { RenderPalette } from './palette';
import { renderSimToRGBA } from './style';
import type { RenderState } from './style';
import type { GatherPlan } from './gather';
import { drawGatherLayer } from './gather';
import { drawTowerLayer } from './tower';

export interface CanvasRendererOptions {
  palette: RenderPalette;
  scale?: number;
}

export interface ActiveGather {
  plan: GatherPlan;
  startTimeSeconds: number;
}

export interface RenderOverlay {
  caster?: Vec2;
  domainRadius?: number;
  gathers?: readonly ActiveGather[];
  timeSeconds?: number;
}

const TAU = Math.PI * 2;

export class CanvasRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly scale: number;
  private palette: RenderPalette;
  private surface: HTMLCanvasElement | null = null;
  private surfaceCtx: CanvasRenderingContext2D | null = null;
  private imageData: ImageData | null = null;
  private stateWidth = 0;
  private stateHeight = 0;

  constructor(canvas: HTMLCanvasElement, options: CanvasRendererOptions) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not acquire a 2D canvas context');
    const scale = options.scale ?? 6;
    if (!(scale > 0)) throw new RangeError('CanvasRenderer scale must be > 0');
    this.canvas = canvas;
    this.ctx = ctx;
    this.palette = options.palette;
    this.scale = scale;
  }

  setPalette(palette: RenderPalette): void {
    this.palette = palette;
  }

  render(state: RenderState, overlay?: RenderOverlay): void {
    this.ensureSurface(state.width, state.height);
    const { imageData, surface, surfaceCtx } = this;
    if (!imageData || !surface || !surfaceCtx) throw new Error('Canvas surface is not initialized');
    renderSimToRGBA(state, this.palette, imageData.data);
    if (overlay?.caster) {
      drawTowerLayer(imageData.data, state.width, state.height, overlay.caster);
    }
    if (overlay?.gathers && overlay.timeSeconds !== undefined) {
      for (const gather of overlay.gathers) {
        drawGatherLayer(
          imageData.data,
          state.width,
          state.height,
          gather.plan,
          overlay.timeSeconds - gather.startTimeSeconds,
        );
      }
    }
    surfaceCtx.putImageData(imageData, 0, 0);
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(surface, 0, 0, this.canvas.width, this.canvas.height);
    if (overlay?.caster && overlay.domainRadius !== undefined && overlay.domainRadius > 0) {
      this.drawDomainRing(overlay.caster, overlay.domainRadius);
    }
  }

  private drawDomainRing(caster: Vec2, radiusCells: number): void {
    const ctx = this.ctx;
    const scaleX = this.canvas.width / Math.max(1, this.stateWidth);
    const scaleY = this.canvas.height / Math.max(1, this.stateHeight);
    const cx = (caster.x + 0.5) * scaleX;
    const cy = (caster.y + 0.5) * scaleY;
    const radius = radiusCells * Math.min(scaleX, scaleY);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(150, 205, 255, 0.42)';
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(0, radius - 4), 0, TAU);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(150, 205, 255, 0.14)';
    ctx.stroke();
    ctx.restore();
  }

  private ensureSurface(width: number, height: number): void {
    if (
      this.surface &&
      this.surfaceCtx &&
      this.imageData &&
      width === this.stateWidth &&
      height === this.stateHeight
    ) {
      return;
    }
    const surface = document.createElement('canvas');
    surface.width = width;
    surface.height = height;
    const surfaceCtx = surface.getContext('2d');
    if (!surfaceCtx) throw new Error('Could not acquire an offscreen 2D canvas context');
    this.surface = surface;
    this.surfaceCtx = surfaceCtx;
    this.imageData = surfaceCtx.createImageData(width, height);
    this.canvas.width = Math.max(1, Math.round(width * this.scale));
    this.canvas.height = Math.max(1, Math.round(height * this.scale));
    this.stateWidth = width;
    this.stateHeight = height;
  }
}
