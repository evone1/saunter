export function createUserRepository(db) {
  return {
    create({ id, username, displayName, passwordHash, now }) {
      db.run(`INSERT INTO users (id, username, display_name, password_hash, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)`, id, username, displayName, passwordHash, now, now)
    },
    findByUsername: username => db.get('SELECT * FROM users WHERE username = ?', username),
    findById: id => db.get('SELECT * FROM users WHERE id = ?', id),
  }
}

export function createSessionRepository(db) {
  return {
    create({ tokenHash, userId, now, expiresAt }) {
      db.run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', tokenHash, userId, now, expiresAt)
    },
    /** Returns the session joined with its user, or undefined if missing or expired. */
    findActive: (tokenHash, now) => db.get(`SELECT s.token_hash, s.expires_at, u.id AS user_id, u.username, u.display_name
      FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`, tokenHash, now),
    delete: tokenHash => db.run('DELETE FROM sessions WHERE token_hash = ?', tokenHash),
    deleteExpired: now => db.run('DELETE FROM sessions WHERE expires_at <= ?', now).changes,
  }
}
