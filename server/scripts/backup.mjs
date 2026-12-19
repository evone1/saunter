// Usage: node server/scripts/backup.mjs [targetDir]
// Writes <targetDir>/saunter-backup-<timestamp>/{saunter.db, storage/, manifest.json}.
// Safe while the server runs: the database copy is a consistent VACUUM INTO
// snapshot taken first; files uploaded after it are harmless extras that the
// orphan sweeper removes after a restore.
import fs from 'node:fs'
import path from 'node:path'
import { loadConfig } from '../config.mjs'
import { openDatabase } from '../db/database.mjs'

const config = loadConfig()
const targetRoot = path.resolve(process.argv[2] || path.join(config.dataDir, 'backups'))
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const target = path.join(targetRoot, `saunter-backup-${stamp}`)
if (target.startsWith(config.storageDir + path.sep)) throw new Error('backup target must not be inside the storage directory')

const db = openDatabase(config.dbPath)
try { db.backupTo(path.join(target, 'saunter.db')) } finally { db.close() }
fs.cpSync(config.storageDir, path.join(target, 'storage'), {
  recursive: true, filter: source => !source.split(path.sep).includes('.tmp'),
})
let files = 0, bytes = 0
const count = dir => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const full = path.join(dir, entry.name); if (entry.isDirectory()) count(full); else { files++; bytes += fs.statSync(full).size } } }
count(path.join(target, 'storage'))
fs.writeFileSync(path.join(target, 'manifest.json'), JSON.stringify({ createdAt: new Date().toISOString(), database: 'saunter.db', storageFiles: files, storageBytes: bytes }, null, 2))
console.log(target)
