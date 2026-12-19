// HTTP client for the Saunter backend. The base URL is relative by default
// ("/api/..." on the same origin: Vite proxies it in development, the Node
// server serves both in production). VITE_API_BASE is only for a frontend
// hosted on another origin. Nothing here hard-codes localhost.

const BASE = String(import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '')
const CREDENTIALS: RequestCredentials = BASE ? 'include' : 'same-origin'
/** Must match CSRF_HEADER in server/app.mjs. */
const CSRF_HEADER = 'X-Saunter-Request'

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public retryAfter?: number) { super(message) }
}

export const apiUrl = (path: string) => BASE + path

// The account this tab shows (set by the auth store). Sent with every request so the server can refuse
// a stale tab after another tab switched account; the handler lets the auth store re-check the session.
const ACCOUNT_HEADER = 'X-Saunter-Account'
let accountHint = ''
let accountChanged: (() => void) | null = null
export function setAccountHint(id: string) { accountHint = id }
export function onAccountChanged(fn: () => void) { accountChanged = fn }

const networkError = () => new ApiError(0, 'network', '連不上 Saunter 伺服器，請確認網路，或稍後再試。')

async function toError(res: Response): Promise<ApiError> {
  let code = 'http_' + res.status, message = '發生錯誤，請稍後再試。'
  try {
    const body = await res.json()
    if (body?.error?.message) { code = body.error.code; message = body.error.message }
  } catch { if (res.status >= 500) message = '伺服器暫時無法使用，請稍後再試。' }
  if (code === 'account_changed') accountChanged?.()
  const retry = Number(res.headers.get('Retry-After'))
  return new ApiError(res.status, code, message, Number.isFinite(retry) && retry > 0 ? retry : undefined)
}

export async function api<T>(path: string, options: { method?: string; json?: unknown; signal?: AbortSignal; keepalive?: boolean } = {}): Promise<T> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (method !== 'GET') headers[CSRF_HEADER] = '1'
  if (accountHint) headers[ACCOUNT_HEADER] = accountHint
  if (options.json !== undefined) headers['Content-Type'] = 'application/json'
  let res: Response
  try {
    res = await fetch(apiUrl(path), {
      method, headers, credentials: CREDENTIALS, signal: options.signal, keepalive: options.keepalive,
      body: options.json === undefined ? undefined : JSON.stringify(options.json),
    })
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw error
    throw networkError()
  }
  if (!res.ok) throw await toError(res)
  if (res.status === 204) return undefined as T
  return await res.json() as T
}

/** multipart upload with progress (fetch cannot report upload progress). */
export function uploadForm<T>(path: string, form: FormData, { onProgress, signal, method = 'POST' }: { onProgress?: (ratio: number) => void; signal?: AbortSignal; method?: 'POST' | 'PUT' } = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open(method, apiUrl(path))
    xhr.withCredentials = CREDENTIALS === 'include'
    xhr.setRequestHeader(CSRF_HEADER, '1')
    if (accountHint) xhr.setRequestHeader(ACCOUNT_HEADER, accountHint)
    xhr.setRequestHeader('Accept', 'application/json')
    xhr.responseType = 'text'
    xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress?.(event.loaded / event.total) }
    xhr.onerror = () => reject(networkError())
    xhr.onabort = () => reject(new DOMException('aborted', 'AbortError'))
    xhr.onload = async () => {
      if (xhr.status >= 200 && xhr.status < 300) { try { resolve(JSON.parse(xhr.responseText) as T) } catch { reject(networkError()) } return }
      if (xhr.status < 200 || xhr.status > 599) { reject(networkError()); return }
      reject(await toError(new Response(xhr.responseText || null, {
        status: xhr.status, headers: { 'Content-Type': 'application/json', 'Retry-After': xhr.getResponseHeader('Retry-After') ?? '' },
      })))
    }
    signal?.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(form)
  })
}
