'use strict'

const LOG_LEVELS = require('./log-levels')

const DEFAULT_MAX_MESSAGE_LENGTH = 8192
const STDOUT_MODES = ['pretty', 'json', 'off']

// Resolves logger settings. Environment variables win over `config.logger`, so operators
// can change logging on a deployed instance without touching app config.
//
//   LOGGER         trace|debug|info|warn|error|fatal, ON (= info), * (= trace), off
//   LOGGER_STDOUT  pretty|json|off
//
// File output and transports are only used by a logger plugin (e.g. tymly-pino-logger-plugin),
// so they're passed through untouched in `requested`.
function resolveSettings ({ env = process.env, config = {} } = {}) {
  const cfg = (config && config.logger) || {}
  const warnings = []

  const envLevel = parseLevel(env.LOGGER)
  const cfgLevel = parseLevel(cfg.level)
  if (envLevel === null && hasValue(env.LOGGER) && !isOff(env.LOGGER)) {
    warnings.push(`Unrecognised LOGGER value '${env.LOGGER}' - logging disabled`)
  }
  const level = envLevel !== undefined ? envLevel : (cfgLevel !== undefined ? cfgLevel : null)

  let stdout = firstValue(env.LOGGER_STDOUT, cfg.stdout)
  if (stdout && !STDOUT_MODES.includes(String(stdout).toLowerCase())) {
    warnings.push(`Unrecognised stdout mode '${stdout}' - using default`)
    stdout = undefined
  }
  const stdoutExplicit = Boolean(stdout)
  stdout = stdoutExplicit ? String(stdout).toLowerCase() : defaultStdout(env)

  return {
    enabled: level !== null,
    level,
    stdout,
    stdoutExplicit,
    redactKeys: Array.isArray(cfg.redact) ? cfg.redact.filter(k => typeof k === 'string') : [],
    maxMessageLength: Number.isInteger(cfg.maxMessageLength) && cfg.maxMessageLength > 0
      ? cfg.maxMessageLength
      : DEFAULT_MAX_MESSAGE_LENGTH,
    base: cfg.base && typeof cfg.base === 'object' ? cfg.base : undefined,
    requested: {
      outputDir: firstValue(env.LOGGER_OUTPUT_DIR_PATH, cfg.outputDir),
      transports: cfg.transports
    },
    warnings
  }
}

// undefined = not specified, null = explicitly off / not recognised, otherwise a level
function parseLevel (value) {
  if (!hasValue(value)) return undefined
  const v = String(value).trim().toLowerCase()
  if (v === 'on') return 'info'
  if (v === '*') return 'trace'
  if (LOG_LEVELS.includes(v)) return v
  return null
}

function isOff (value) {
  return ['off', 'false', 'none', 'silent', 'null', '0'].includes(String(value).trim().toLowerCase())
}

// process.env turns `process.env.X = null` into the string 'null', so treat that as unset too
function hasValue (value) {
  if (value === undefined || value === null) return false
  const v = String(value).trim()
  return v !== '' && v !== 'undefined'
}

function firstValue (...values) {
  return values.find(v => hasValue(v) && String(v) !== 'null')
}

function defaultStdout (env) {
  return (env.NODE_ENV === 'development' || process.stdout.isTTY) ? 'pretty' : 'json'
}

module.exports = {
  resolveSettings,
  parseLevel,
  hasValue,
  DEFAULT_MAX_MESSAGE_LENGTH
}
