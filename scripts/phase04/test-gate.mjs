// Phase 04B asset-gate tests: every valid fixture must PASS, every invalid fixture must be BLOCKED
// with its expected issue code(s). Usage: node scripts/phase04/test-gate.mjs   (exit 1 on failure)
import fs from 'node:fs'
import path from 'node:path'
import { loadPath, validateBundle } from './validate.mjs'

const DIR = 'data-src/phase04/fixtures'
let failures = 0, count = 0
for (const kind of ['valid', 'invalid']) {
  for (const name of fs.readdirSync(path.join(DIR, kind)).filter(n => n.endsWith('.json')).sort()) {
    const file = path.join(DIR, kind, name)
    const spec = JSON.parse(fs.readFileSync(file, 'utf8'))
    const results = validateBundle(loadPath(path.resolve(file)))
    const issues = results.flatMap(r => r.issues.filter(i => i.level === 'block'))
    const codes = new Set(issues.map(i => i.code))
    const blocked = results.some(r => r.blocked)
    let ok = spec.expect === 'pass' ? !blocked : blocked && spec.expectCodes.every(c => codes.has(c))
    count++
    if (!ok) failures++
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${kind}/${name.padEnd(34)} expect ${spec.expect.padEnd(5)} got ${blocked ? 'block' : 'pass '} ${[...codes].join(', ')}`)
    if (!ok) for (const i of issues) console.log('      ', i.code, i.message)
  }
}
// The real data tree must pass as well.
const real = validateBundle(loadPath(path.resolve('data-src/phase04'), [], { skipFixtures: true }))
const realBlocked = real.filter(r => r.blocked)
count++
if (realBlocked.length) { failures++; console.log('FAIL data-src/phase04 tree:', realBlocked.map(r => `${r.source}: ${r.issues.map(i => i.code).join(',')}`).join('; ')) }
else console.log(`ok   data-src/phase04 tree (${real.length} records)`)
console.log(`\n${count - failures}/${count} gate tests passed`)
process.exitCode = failures ? 1 : 0
