// Phase 04E gate.  node scripts/phase04e/validate.mjs [dir-or-file ...] [--json]
// Default: data-src/phase04e/records (public, usually empty), the private evidence store and public/assets/phase04e.
// Exit code 1 when anything is blocked.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { validateRecords } from './lib/gate.mjs'
import { ROOT, loadRegistry } from './lib/registry.mjs'
import { privateDir } from './lib/store.mjs'

export function loadRecords(target) {
  if (!fs.existsSync(target)) return []
  if (fs.statSync(target).isDirectory()) return fs.readdirSync(target).filter(n => n !== 'fixtures' && n !== 'raw').sort().flatMap(n => loadRecords(path.join(target, n)))
  if (!target.endsWith('.json')) return []
  const j = JSON.parse(fs.readFileSync(target, 'utf8')); return Array.isArray(j) ? j : j.records ?? [j]
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2).filter(a => !a.startsWith('--'))
  const targets = args.length ? args.map(a => path.resolve(a)) : [path.join(ROOT, 'data-src/phase04e/records'), path.join(privateDir(), 'records'), path.join(ROOT, 'public/assets/phase04e')]
  const records = targets.flatMap(loadRecords), issues = validateRecords(records, { registry: loadRegistry() }), blocked = issues.filter(i => i.level === 'block')
  if (process.argv.includes('--json')) console.log(JSON.stringify({ records: records.length, issues }, null, 1))
  else { for (const i of issues) console.log(`${i.level.toUpperCase()} ${i.code}  ${i.id}: ${i.message}`); console.log(`${records.length} record(s), ${blocked.length} blocking issue(s)`) }
  process.exitCode = blocked.length ? 1 : 0
}
