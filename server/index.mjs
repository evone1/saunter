// Entry point: `npm run server` (development) / `npm start` (production).
import http from 'node:http'
import { loadConfig } from './config.mjs'
import { createApp } from './app.mjs'

const config = loadConfig()
const app = createApp(config)
const log = (...args) => console.log(new Date().toISOString(), ...args)

const server = http.createServer(app.handler)
server.requestTimeout = 120_000
server.headersTimeout = 30_000
server.keepAliveTimeout = 65_000 // longer than common proxy idle timeouts

server.listen(config.port, config.host, () => {
  log(`[saunter] ${config.env} server on http://${config.host}:${config.port}`)
  log(`[saunter] database ${config.dbPath}; storage ${config.storageDir}${config.serveStatic ? `; static ${config.staticDir}` : ''}`)
  if (app.migrationsApplied.length) log(`[saunter] migrations applied: ${app.migrationsApplied.join(', ')}`)
  if (!config.production && !process.env.SAUNTER_SESSION_SECRET) log('[saunter] using the development session secret')
  void app.startMaintenance()
})

function shutdown(signal) {
  log(`[saunter] ${signal}, shutting down`)
  server.close(() => { app.close(); process.exit(0) })
  setTimeout(() => process.exit(1), 10_000).unref()
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
