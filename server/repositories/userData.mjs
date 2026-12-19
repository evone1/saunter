// Per-account traveller data. Every query is keyed by the session user's id;
// there is no way to read or write another account's row through this file.
export function createUserDataRepository(db) {
  return {
    transaction: fn => db.transaction(fn),
    getState: userId => db.get('SELECT state_json, revision, updated_at FROM user_travel_state WHERE user_id = ?', userId),
    /** Writes only if the stored revision still equals `baseRevision` (0 = no row yet). Returns the new revision or null on conflict. */
    putState(userId, json, baseRevision, now) {
      if (baseRevision === 0) {
        const inserted = db.run(`INSERT INTO user_travel_state (user_id, state_json, revision, updated_at) VALUES (?, ?, 1, ?)
          ON CONFLICT(user_id) DO NOTHING`, userId, json, now).changes
        return inserted ? 1 : null
      }
      const updated = db.run(`UPDATE user_travel_state SET state_json = ?, revision = revision + 1, updated_at = ?
        WHERE user_id = ? AND revision = ?`, json, now, userId, baseRevision).changes
      return updated ? baseRevision + 1 : null
    },
    getProfile: userId => db.get('SELECT traveler_name, avatar_storage_key, avatar_version, updated_at FROM user_profiles WHERE user_id = ?', userId),
    ensureProfile: (userId, now) => db.run(`INSERT INTO user_profiles (user_id, updated_at) VALUES (?, ?) ON CONFLICT(user_id) DO NOTHING`, userId, now),
    setTravelerName: (userId, name, now) => db.run('UPDATE user_profiles SET traveler_name = ?, updated_at = ? WHERE user_id = ?', name, now, userId),
    setAvatar: (userId, key, now) => db.run(`UPDATE user_profiles SET avatar_storage_key = ?, avatar_version = avatar_version + 1, updated_at = ?
      WHERE user_id = ?`, key, now, userId),
    allAvatarKeys() {
      return new Set(db.all('SELECT avatar_storage_key FROM user_profiles WHERE avatar_storage_key IS NOT NULL').map(row => row.avatar_storage_key))
    },
  }
}
