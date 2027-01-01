import type { RenderPalette } from './palette';
import { renderSimToRGBA } from './style';
import type { RenderState } from './style';

export interface CanvasRendererOptions {
  palette: RenderPalette;
  scale?: number;
}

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

  render(state: RenderState): void {
    this.ensureSurface(state.width, state.height);
    const { imageData, surface, surfaceCtx } = this;
    if (!imageData || !surface || !surfaceCtx) throw new Error('Canvas surface is not initialized');
    renderSimToRGBA(state, this.palette, imageData.data);
    surfaceCtx.putImageData(imageData, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(surface, 0, 0, this.canvas.width, this.canvas.height);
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
