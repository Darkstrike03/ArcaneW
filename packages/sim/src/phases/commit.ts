import type { SimCore } from '../state';

export function runCommit(core: SimCore): void {
  core.tick += 1;
  core.timeSeconds += core.dt;
}
