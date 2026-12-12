'use strict'

const { maskSecrets } = require('./sanitise')

const MAX_CAUSE_DEPTH = 3

// All serializers are idempotent: running one on its own output gives the same result.
// That lets plugins (e.g. the pino plugin) apply them more than once safely.

function serializeError (err, depth = 0) {
  if (!(err instanceof Error)) return err
  const out = {
    type: (err.constructor && err.constructor.name) || 'Error',
    message: maskSecrets(String(err.message)),
    stack: maskSecrets(err.stack)
  }
  for (const key of ['code', 'statusCode', 'status']) {
    if (err[key] !== undefined) out[key] = err[key]
  }
  if (err.cause instanceof Error && depth < MAX_CAUSE_DEPTH) out.cause = serializeError(err.cause, depth + 1)
  return out
}

// Works with Fastify requests, raw Node requests and already-serialised requests.
// Headers and bodies are deliberately left out.
function serializeRequest (req) {
  if (!req || typeof req !== 'object') return req
  const raw = req.raw || req
  const socket = raw.socket || {}
  return withoutUndefined({
    id: req.id,
    method: req.method || raw.method,
    url: maskSecrets(req.url || raw.url),
    hostname: req.hostname,
    remoteAddress: req.remoteAddress || req.ip || socket.remoteAddress,
    remotePort: req.remotePort || socket.remotePort
  })
}

function serializeResponse (res) {
  if (!res || typeof res !== 'object') return res
  return withoutUndefined({ statusCode: res.statusCode })
}

function withoutUndefined (obj) {
  for (const key of Object.keys(obj)) if (obj[key] === undefined) delete obj[key]
  return obj
}

const defaultSerializers = Object.freeze({
  err: serializeError,
  req: serializeRequest,
  res: serializeResponse
})

function applySerializers (obj, serializers = defaultSerializers) {
  const out = {}
  for (const [key, value] of Object.entries(obj)) {
    out[key] = typeof serializers[key] === 'function' ? serializers[key](value) : value
  }
  return out
}

module.exports = {
  serializeError,
  serializeRequest,
  serializeResponse,
  defaultSerializers,
  applySerializers
}
