'use strict'

// Human-readable one-line format for development, e.g.
//   [14:02:11.123] INFO  (service:storage): Using MemoryStorage... {"data":{"rows":3}}
const COLOURS = { trace: 90, debug: 36, info: 32, warn: 33, error: 31, fatal: 35 }
const STANDARD_KEYS = new Set(['level', 'levelLabel', 'time', 'pid', 'hostname', 'namespace', 'msg', 'err'])

function formatPretty (entry, { colour = false } = {}) {
  const time = new Date(entry.time).toISOString().slice(11, 23)
  let label = String(entry.levelLabel).toUpperCase().padEnd(5)
  if (colour && COLOURS[entry.levelLabel]) label = `\u001b[${COLOURS[entry.levelLabel]}m${label}\u001b[39m`

  const namespace = entry.namespace ? ` (${entry.namespace})` : ''
  let line = `[${time}] ${label}${namespace}: ${entry.msg === undefined ? '' : entry.msg}`

  const extraKeys = Object.keys(entry).filter(k => !STANDARD_KEYS.has(k))
  if (extraKeys.length) {
    line += ' ' + JSON.stringify(Object.fromEntries(extraKeys.map(k => [k, entry[k]])))
  }
  if (entry.err) line += `\n    ${entry.err.stack || entry.err.message || JSON.stringify(entry.err)}`
  return line
}

module.exports = formatPretty
