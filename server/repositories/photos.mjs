// Every query that can return a private photo takes the viewer's user id and
// filters on it in SQL, so a caller cannot forget the ownership check.
const columns = `p.id, p.poi_key, p.region_id, p.user_id, p.storage_key, p.thumb_storage_key, p.width, p.height,
  p.bytes, p.visibility, p.description, p.captured_on, p.created_at, p.updated_at, p.version, u.display_name AS owner_name`

function page(rows, limit) {
  const more = rows.length > limit
  const items = more ? rows.slice(0, limit) : rows
  const last = items.at(-1)
  return { items, nextCursor: more && last ? { createdAt: last.created_at, id: last.id } : null }
}
const after = cursor => cursor ? 'AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))' : ''
const afterParams = cursor => cursor ? [cursor.createdAt, cursor.createdAt, cursor.id] : []

export function createPhotoRepository(db) {
  return {
    transaction: fn => db.transaction(fn),
    insert(photo) {
      db.run(`INSERT INTO poi_photos (id, poi_key, region_id, user_id, storage_key, thumb_storage_key, width, height, bytes,
        visibility, description, captured_on, created_at, updated_at, version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      photo.id, photo.poiKey, photo.regionId, photo.userId, photo.storageKey, photo.thumbStorageKey, photo.width, photo.height,
      photo.bytes, photo.visibility, photo.description, photo.capturedOn, photo.now, photo.now)
    },
    /** A photo the viewer may see: public, or owned by viewerId. */
    findVisible: (id, viewerId) => db.get(`SELECT ${columns} FROM poi_photos p JOIN users u ON u.id = p.user_id
      WHERE p.id = ? AND (p.visibility = 'public' OR p.user_id = ?)`, id, viewerId ?? ''),
    findOwned: (id, userId) => db.get(`SELECT ${columns} FROM poi_photos p JOIN users u ON u.id = p.user_id
      WHERE p.id = ? AND p.user_id = ?`, id, userId),
    listPublicByPoi(poiKey, { cursor, limit }) {
      return page(db.all(`SELECT ${columns} FROM poi_photos p JOIN users u ON u.id = p.user_id
        WHERE p.poi_key = ? AND p.visibility = 'public' ${after(cursor)}
        ORDER BY p.created_at DESC, p.id DESC LIMIT ?`, poiKey, ...afterParams(cursor), limit + 1), limit)
    },
    listOwnedByPoi: (userId, poiKey) => db.all(`SELECT ${columns} FROM poi_photos p JOIN users u ON u.id = p.user_id
      WHERE p.user_id = ? AND p.poi_key = ? ORDER BY p.created_at DESC, p.id DESC`, userId, poiKey),
    listOwned(userId, { cursor, limit }) {
      return page(db.all(`SELECT ${columns} FROM poi_photos p JOIN users u ON u.id = p.user_id
        WHERE p.user_id = ? ${after(cursor)} ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
      userId, ...afterParams(cursor), limit + 1), limit)
    },
    /** Applies only the given fields; returns false when the photo is not owned by userId. */
    updateOwned(id, userId, fields, now) {
      const sets = [], params = []
      for (const [column, value] of Object.entries(fields)) { sets.push(`${column} = ?`); params.push(value) }
      if (!sets.length) return Boolean(this.findOwned(id, userId))
      return db.run(`UPDATE poi_photos SET ${sets.join(', ')}, updated_at = ?, version = version + 1 WHERE id = ? AND user_id = ?`,
        ...params, now, id, userId).changes === 1
    },
    deleteOwned: (id, userId) => db.run('DELETE FROM poi_photos WHERE id = ? AND user_id = ?', id, userId).changes === 1,
    usedBytes: userId => db.get('SELECT COALESCE(SUM(bytes), 0) AS total FROM poi_photos WHERE user_id = ?', userId).total,
    countOwned: userId => db.get('SELECT COUNT(*) AS n FROM poi_photos WHERE user_id = ?', userId).n,
    logUpload: (userId, now) => db.run('INSERT INTO photo_upload_log (user_id, created_at) VALUES (?, ?)', userId, now),
    uploadsSince: (userId, since) => db.get('SELECT COUNT(*) AS n FROM photo_upload_log WHERE user_id = ? AND created_at > ?', userId, since).n,
    oldestUploadSince: (userId, since) => db.get('SELECT MIN(created_at) AS t FROM photo_upload_log WHERE user_id = ? AND created_at > ?', userId, since).t,
    pruneUploadLog: before => db.run('DELETE FROM photo_upload_log WHERE created_at <= ?', before).changes,
    /** Every storage key referenced by a row (for the orphan sweeper). */
    allStorageKeys() {
      const keys = new Set()
      for (const row of db.all('SELECT storage_key, thumb_storage_key FROM poi_photos')) { keys.add(row.storage_key); keys.add(row.thumb_storage_key) }
      return keys
    },
    resolveAlias: key => db.get('SELECT new_key FROM poi_key_aliases WHERE old_key = ?', key)?.new_key,
    /** Records old -> new and moves existing photos in one transaction (server/scripts/poi-alias.mjs). */
    addAlias(oldKey, newKey, reason, now) {
      return db.transaction(() => {
        db.run(`INSERT INTO poi_key_aliases (old_key, new_key, reason, created_at) VALUES (?, ?, ?, ?)
          ON CONFLICT(old_key) DO UPDATE SET new_key = excluded.new_key, reason = excluded.reason`, oldKey, newKey, reason, now)
        // Chains collapse: anything that pointed at oldKey now points at newKey.
        db.run('UPDATE poi_key_aliases SET new_key = ? WHERE new_key = ?', newKey, oldKey)
        return db.run('UPDATE poi_photos SET poi_key = ? WHERE poi_key = ?', newKey, oldKey).changes
      })
    },
  }
}

export function createOrphanRepository(db) {
  return {
    add: (key, reason, now) => db.run(`INSERT INTO storage_orphans (storage_key, reason, created_at) VALUES (?, ?, ?)
      ON CONFLICT(storage_key) DO UPDATE SET attempts = attempts + 1`, key, reason, now),
    list: () => db.all('SELECT * FROM storage_orphans ORDER BY created_at'),
    remove: key => db.run('DELETE FROM storage_orphans WHERE storage_key = ?', key),
    bump: key => db.run('UPDATE storage_orphans SET attempts = attempts + 1 WHERE storage_key = ?', key),
  }
}
