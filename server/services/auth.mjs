// Accounts and sessions. Passwords: scrypt (N=2^15, r=8, p=1, 32-byte salt).
// Session tokens: 32 random bytes in an HttpOnly cookie; the database keeps
// only HMAC-SHA256(secret, token), so a leaked database cannot be replayed.
import { createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { AppError } from '../http/errors.mjs'

const scryptAsync = promisify(scrypt)
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 96 * 1024 * 1024 }
const KEYLEN = 32
const USERNAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{2,23}$/

export async function hashPassword(password) {
  const salt = randomBytes(32)
  const hash = await scryptAsync(password.normalize('NFC'), salt, KEYLEN, SCRYPT)
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64url'), hash.toString('base64url')].join('$')
}
export async function verifyPassword(password, stored) {
  const [scheme, N, r, p, salt, hash] = String(stored).split('$')
  if (scheme !== 'scrypt') return false
  const expected = Buffer.from(hash, 'base64url')
  const actual = await scryptAsync(password.normalize('NFC'), Buffer.from(salt, 'base64url'), expected.length,
    { N: Number(N), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem })
  return timingSafeEqual(actual, expected)
}
// Verified against when the username does not exist, so both paths cost the same.
const dummyHash = await hashPassword(randomBytes(16).toString('hex'))

export function cleanDisplayName(value) {
  return String(value ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, '').trim().slice(0, 24)
}

export function createAuthService({ users, sessions, limiter, config }) {
  const { session: sessionConfig, auth: limits } = config
  const tokenHash = token => createHmac('sha256', sessionConfig.secret).update(token).digest('base64url')
  const publicUser = row => ({ id: row.id ?? row.user_id, username: row.username, displayName: row.display_name })

  function newSession(userId) {
    const token = randomBytes(32).toString('base64url')
    const now = new Date()
    const expiresAt = new Date(now.getTime() + sessionConfig.ttlSeconds * 1000)
    sessions.create({ tokenHash: tokenHash(token), userId, now: now.toISOString(), expiresAt: expiresAt.toISOString() })
    return { token, maxAge: sessionConfig.ttlSeconds }
  }

  function validateCredentials(body) {
    const username = typeof body.username === 'string' ? body.username.trim() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    if (!USERNAME.test(username)) throw new AppError(400, 'invalid_username', '帳號名稱需為 3–24 個英文字母、數字或 . _ -，並以英文或數字開頭。')
    if (password.length < 8 || password.length > 128) throw new AppError(400, 'invalid_password', '密碼需為 8–128 個字元。')
    return { username, password }
  }

  return {
    async register(body, ip) {
      const wait = limiter.retryAfter(`register:${ip}`, limits.registerPerIpPerHour, 3600e3)
      if (wait) throw new AppError(429, 'too_many_requests', '註冊太頻繁，請稍後再試。', { retryAfter: wait })
      const { username, password } = validateCredentials(body)
      const displayName = cleanDisplayName(body.displayName) || username
      if (users.findByUsername(username)) throw new AppError(409, 'username_taken', '這個帳號名稱已經有人使用。')
      const id = randomUUID()
      const passwordHash = await hashPassword(password)
      try {
        users.create({ id, username, displayName, passwordHash, now: new Date().toISOString() })
      } catch (error) {
        if (/UNIQUE/i.test(String(error?.message))) throw new AppError(409, 'username_taken', '這個帳號名稱已經有人使用。')
        throw error
      }
      limiter.hit(`register:${ip}`)
      return { user: publicUser(users.findById(id)), session: newSession(id) }
    },

    async login(body, ip) {
      const username = typeof body.username === 'string' ? body.username.trim() : ''
      const password = typeof body.password === 'string' ? body.password : ''
      const accountKey = `login:user:${username.toLowerCase()}`, ipKey = `login:ip:${ip}`
      const windowMs = limits.loginWindowSeconds * 1000
      const wait = Math.max(limiter.retryAfter(accountKey, limits.loginMaxFailuresPerAccount, windowMs),
        limiter.retryAfter(ipKey, limits.loginMaxFailuresPerIp, windowMs))
      if (wait) throw new AppError(429, 'too_many_attempts', '登入嘗試次數過多，請稍後再試。', { retryAfter: wait })
      const user = username && password.length <= 128 ? users.findByUsername(username) : undefined
      const ok = await verifyPassword(password.slice(0, 128), user?.password_hash ?? dummyHash)
      if (!user || !ok) {
        limiter.hit(accountKey); limiter.hit(ipKey)
        throw new AppError(401, 'invalid_credentials', '帳號名稱或密碼不正確。')
      }
      limiter.reset(accountKey)
      return { user: publicUser(user), session: newSession(user.id) }
    },

    logout(token) { if (token) sessions.delete(tokenHash(token)) },

    /** The signed-in user for a session token, or null. */
    authenticate(token) {
      if (!token || token.length > 128) return null
      const row = sessions.findActive(tokenHash(token), new Date().toISOString())
      return row ? publicUser(row) : null
    },

    purgeExpired: () => sessions.deleteExpired(new Date().toISOString()),
  }
}
