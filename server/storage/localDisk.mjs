// Object storage on the local filesystem. The rest of the server only sees
// storage keys ("photos/<uuid>/full.webp"); an S3-compatible implementation
// would offer the same five methods.
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const KEY = /^[a-z0-9]+(?:\/[a-z0-9][a-z0-9._-]*)+$/

export function createLocalDiskStorage(baseDir) {
  const base = path.resolve(baseDir)
  fs.mkdirSync(base, { recursive: true })
  const tmpDir = path.join(base, '.tmp')
  fs.mkdirSync(tmpDir, { recursive: true })

  function resolve(key) {
    if (typeof key !== 'string' || !KEY.test(key) || key.includes('..')) throw new Error(`invalid storage key: ${key}`)
    const file = path.resolve(base, ...key.split('/'))
    if (!file.startsWith(base + path.sep)) throw new Error(`storage key escapes base: ${key}`)
    return file
  }

  return {
    kind: 'local-disk',
    /** Writes atomically (temp file + rename) so readers never see half a file. */
    async put(key, data) {
      const file = resolve(key)
      await fsp.mkdir(path.dirname(file), { recursive: true })
      const tmp = path.join(tmpDir, randomUUID())
      try {
        await fsp.writeFile(tmp, data, { flag: 'wx' })
        await fsp.rename(tmp, file)
      } catch (error) {
        await fsp.rm(tmp, { force: true })
        throw error
      }
    },
    /** { size, stream() } or null when the object does not exist. */
    async open(key) {
      const file = resolve(key)
      try {
        const stat = await fsp.stat(file)
        if (!stat.isFile()) return null
        return { size: stat.size, stream: () => fs.createReadStream(file) }
      } catch (error) {
        if (error.code === 'ENOENT') return null
        throw error
      }
    },
    /** Idempotent: deleting a missing object succeeds. Removes now-empty parent folders. */
    async remove(key) {
      const file = resolve(key)
      await fsp.rm(file, { force: true })
      let dir = path.dirname(file)
      while (dir !== base && dir.startsWith(base)) {
        try { await fsp.rmdir(dir) } catch { break }
        dir = path.dirname(dir)
      }
    },
    /** Every object under prefix with its modification time. */
    async list(prefix) {
      const root = resolve(`${prefix}/x`).slice(0, -2)
      const out = []
      async function walk(dir) {
        let entries
        try { entries = await fsp.readdir(dir, { withFileTypes: true }) } catch (error) { if (error.code === 'ENOENT') return; throw error }
        for (const entry of entries) {
          const full = path.join(dir, entry.name)
          if (entry.isDirectory()) await walk(full)
          else if (entry.isFile()) {
            const stat = await fsp.stat(full)
            out.push({ key: path.relative(base, full).split(path.sep).join('/'), mtimeMs: stat.mtimeMs })
          }
        }
      }
      await walk(root)
      return out
    },
    /** Health check: the directory is writable. */
    async check() {
      const probe = path.join(tmpDir, `health-${randomUUID()}`)
      await fsp.writeFile(probe, 'ok')
      await fsp.rm(probe, { force: true })
      return true
    },
    /** Leftover temp files from crashed writes. */
    async cleanTemp(olderThanMs) {
      const now = Date.now()
      for (const name of await fsp.readdir(tmpDir)) {
        const file = path.join(tmpDir, name)
        const stat = await fsp.stat(file).catch(() => null)
        if (stat && now - stat.mtimeMs > olderThanMs) await fsp.rm(file, { force: true })
      }
    },
  }
}
