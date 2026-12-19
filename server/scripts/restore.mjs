// Usage: node server/scripts/restore.mjs <backupDir> --yes
// Stop the server first. The current database and storage are moved aside to
// <dataDir>/before-restore-<timestamp>/ (never deleted), then the backup is copied in.
import fs from 'node:fs'
import path from 'node:path'
import { loadConfig } from '../config.mjs'

const [source, confirm] = process.argv.slice(2)
if (!source || confirm !== '--yes') {
  console.error('Usage: node server/scripts/restore.mjs <backupDir> --yes   (stop the server first)')
  process.exit(2)
}
const config = loadConfig()
const backup = path.resolve(source)
for (const required of ['saunter.db', 'storage', 'manifest.json']) {
  if (!fs.existsSync(path.join(backup, required))) throw new Error(`not a Saunter backup (missing ${required}): ${backup}`)
}
const aside = path.join(path.dirname(config.dbPath), `before-restore-${new Date().toISOString().replace(/[:.]/g, '-')}`)
fs.mkdirSync(aside, { recursive: true })
for (const suffix of ['', '-wal', '-shm']) {
  const file = config.dbPath + suffix
  if (fs.existsSync(file)) fs.renameSync(file, path.join(aside, path.basename(file)))
}
if (fs.existsSync(config.storageDir)) fs.renameSync(config.storageDir, path.join(aside, 'storage'))
fs.mkdirSync(path.dirname(config.dbPath), { recursive: true })
fs.copyFileSync(path.join(backup, 'saunter.db'), config.dbPath)
fs.cpSync(path.join(backup, 'storage'), config.storageDir, { recursive: true })
console.log(`restored from ${backup}; previous data kept in ${aside}`)
