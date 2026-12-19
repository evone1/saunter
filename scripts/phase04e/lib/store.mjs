// Phase 04E private evidence store: image metadata, rights, poses, observations. Git-ignored (.data/), never published.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from './registry.mjs'

export const privateDir = () => path.resolve(process.env.SAUNTER_EVIDENCE_DIR || path.join(ROOT, '.data/phase04e'))
export function writeJson(rel, value, dir = privateDir()) {
  const file = path.join(dir, rel); fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`; fs.writeFileSync(tmp, JSON.stringify(value, null, 1) + '\n'); fs.renameSync(tmp, file); return file
}
