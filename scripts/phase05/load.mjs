// Bundles TypeScript from src/ for Node with the esbuild that ships with Vite, so tests run the same code as the app.
import { build } from 'esbuild'

export async function load(entry) {
  const r = await build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node', target: 'node24', logLevel: 'error' })
  return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].contents).toString('base64'))
}
export const loadNavigation = () => load(`
  export * from './src/navigation/index'
  export { NavNetwork } from './src/navigation/network'
  export { findPath, travelSeconds, turnSeconds } from './src/navigation/router'
  export { turnAngle, distance, bearing, nearestOnSegment } from './src/navigation/geometry'
  export { pois } from './src/data/places'
  export { twd97ToWgs84 } from './src/data/geography/liuqiu-projection'`)
/** Small repeatable random source. */
export const random = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
