// Usage: node server/scripts/poi-alias.mjs <oldKey> <newKey> "<reason>"
// For an OSM element that was deleted and re-created under a new id, or a
// region id rename. Records the alias (old requests keep working) and moves
// existing photos to the new key in one transaction. Safe to run while the
// server is up.
import { loadConfig } from '../config.mjs'
import { migrate, openDatabase } from '../db/database.mjs'
import { createPhotoRepository } from '../repositories/photos.mjs'
import { parsePoiKey } from '../services/photos.mjs'

const [oldKey, newKey, reason] = process.argv.slice(2)
if (!oldKey || !newKey || !reason) { console.error('Usage: node server/scripts/poi-alias.mjs <oldKey> <newKey> "<reason>"'); process.exit(2) }
parsePoiKey(oldKey); parsePoiKey(newKey)
if (oldKey === newKey) throw new Error('old and new keys are the same')
const db = openDatabase(loadConfig().dbPath)
try {
  migrate(db)
  const moved = createPhotoRepository(db).addAlias(oldKey, newKey, reason, new Date().toISOString())
  console.log(`alias ${oldKey} -> ${newKey}; ${moved} photo(s) moved`)
} finally { db.close() }
