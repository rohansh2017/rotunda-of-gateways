// Shared by the tools/*.mjs scripts: launches the system browser with the GPU on, on macOS (Chrome, Metal) and Windows (Edge, D3D11).
import { chromium } from 'playwright-core';

export function launchBrowser(extraArgs = []) {
  const mac = process.platform === 'darwin', win = process.platform === 'win32';
  return chromium.launch({
    channel: win ? 'msedge' : 'chrome',
    args: ['--enable-gpu', '--ignore-gpu-blocklist', mac ? '--use-angle=metal' : win ? '--use-angle=d3d11' : '--use-angle=gl', ...extraArgs],
  });
}
