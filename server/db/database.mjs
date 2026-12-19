// SQLite access through Node's built-in node:sqlite. Only this file and the
// repositories know SQL exists; services receive repositories. Moving to
// PostgreSQL means replacing this file, the migrations and the repositories.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// node:sqlite still prints an ExperimentalWarning on Node 24; silence only that one.
const originalEmit = process.emitWarning
process.emitWarning = function (warning, ...args) {
  const text = typeof warning === 'string' ? warning : warning?.message
  if (text && text.includes('SQLite is an experimental feature')) return
  return originalEmit.call(this, warning, ...args)
}
const { DatabaseSync } = await import('node:sqlite')

const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations')

export function openDatabase(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;')
  const statements = new Map()
  const prepare = sql => {
    let statement = statements.get(sql)
    if (!statement) { statement = db.prepare(sql); statements.set(sql, statement) }
    return statement
  }
  let depth = 0
  const api = {
    get: (sql, ...params) => prepare(sql).get(...params),
    all: (sql, ...params) => prepare(sql).all(...params),
    run: (sql, ...params) => prepare(sql).run(...params),
    exec: sql => db.exec(sql),
    /** Runs fn inside a transaction (nested calls use savepoints). */
    transaction(fn) {
      const name = `sp${depth}`
      db.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${name}`)
      depth++
      try {
        const result = fn()
        depth--
        db.exec(depth === 0 ? 'COMMIT' : `RELEASE ${name}`)
        return result
      } catch (error) {
        depth--
        db.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${name}; RELEASE ${name}`)
        throw error
      }
    },
    /** Consistent copy of the live database (used by the backup script). */
    backupTo(target) {
      fs.mkdirSync(path.dirname(target), { recursive: true })
      if (fs.existsSync(target)) throw new Error(`backup target exists: ${target}`)
      db.prepare('VACUUM INTO ?').run(target)
    },
    close: () => db.close(),
  }
  return api
}

/** Applies every migrations/NNN_name.sql not yet recorded in schema_migrations, in order. */
export function migrate(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)`)
  const applied = new Set(db.all('SELECT version FROM schema_migrations').map(row => row.version))
  const files = fs.readdirSync(migrationsDir).filter(name => /^\d{3}_[a-z0-9_]+\.sql$/.test(name)).sort()
  const done = []
  for (const file of files) {
    const version = Number(file.slice(0, 3))
    if (applied.has(version)) continue
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8')
    db.transaction(() => {
      db.exec(sql)
      db.run('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)', version, file, new Date().toISOString())
    })
    done.push(file)
  }
  return done
}
