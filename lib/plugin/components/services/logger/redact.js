'use strict'

const { maskSecrets } = require('./sanitise')
const { serializeError } = require('./serializers')

const CENSOR = '[REDACTED]'
const MAX_DEPTH = 8
const MAX_ARRAY_ITEMS = 100

// Values of these keys (any case, any depth) are never written to a log
const SECRET_KEYS = Object.freeze([
  'password',
  'passwd',
  'secret',
  'token',
  'accessToken',
  'access_token',
  'refreshToken',
  'refresh_token',
  'idToken',
  'id_token',
  'apiKey',
  'api_key',
  'x-api-key',
  'clientSecret',
  'client_secret',
  'privateKey',
  'private_key',
  'authorization',
  'cookie',
  'set-cookie',
  'connectionString',
  'pgConnectionString'
])

// Returns a function that makes a JSON-safe copy of a value with secrets removed:
//  - secret keys replaced with [REDACTED], secrets inside strings masked
//  - circular references, deep nesting and huge arrays cut short
//  - Errors, Dates, Buffers, Maps, Sets, BigInts handled
function createCleaner (extraKeys = []) {
  const secretKeys = new Set([...SECRET_KEYS, ...extraKeys].map(k => String(k).toLowerCase()))

  function walk (value, depth, ancestors) {
    if (typeof value === 'string') return maskSecrets(value)
    if (typeof value === 'bigint') return value.toString()
    if (typeof value === 'function' || typeof value === 'symbol') return undefined
    if (value === null || typeof value !== 'object') return value

    if (value instanceof Error) return serializeError(value)
    if (value instanceof Date) return isNaN(value.getTime()) ? null : value.toISOString()
    if (Buffer.isBuffer(value)) return `[Buffer ${value.length} bytes]`
    if (ancestors.has(value)) return '[Circular]'
    if (depth >= MAX_DEPTH) return Array.isArray(value) ? '[Array]' : '[Object]'

    ancestors.add(value)
    let out
    try {
      if (Array.isArray(value)) {
        out = value.slice(0, MAX_ARRAY_ITEMS).map(v => {
          const cleaned = walk(v, depth + 1, ancestors)
          return cleaned === undefined ? null : cleaned
        })
        if (value.length > MAX_ARRAY_ITEMS) out.push(`[${value.length - MAX_ARRAY_ITEMS} more items]`)
      } else if (value instanceof Map) {
        out = walkObject(Object.fromEntries(value), depth, ancestors)
      } else if (value instanceof Set) {
        out = walk([...value], depth, ancestors)
      } else if (typeof value.toJSON === 'function') {
        out = walk(value.toJSON(), depth, ancestors)
      } else {
        out = walkObject(value, depth, ancestors)
      }
    } catch (err) {
      out = '[Unserialisable]'
    }
    ancestors.delete(value)
    return out
  }

  function walkObject (obj, depth, ancestors) {
    const out = {}
    for (const [key, v] of Object.entries(obj)) {
      if (secretKeys.has(key.toLowerCase())) {
        out[key] = CENSOR
        continue
      }
      const cleaned = walk(v, depth + 1, ancestors)
      if (cleaned !== undefined) out[key] = cleaned
    }
    return out
  }

  return value => walk(value, 0, new WeakSet())
}

module.exports = {
  CENSOR,
  SECRET_KEYS,
  createCleaner
}
