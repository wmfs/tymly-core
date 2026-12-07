'use strict'

const LOG_LEVELS = require('./log-levels')
const LEVEL_VALUES = require('./level-values')
const CoreLogger = require('./core-logger')
const formatArgs = require('./format-args')
const formatPretty = require('./pretty')
const { resolveSettings, parseLevel, hasValue } = require('./settings')
const { sanitiseMessage, sanitiseNamespace, maskSecrets } = require('./sanitise')
const { createCleaner, SECRET_KEYS, CENSOR } = require('./redact')
const serializers = require('./serializers')
const { assertLoggerContract } = require('./contract')

/**
 * Default Tymly logger service. No external libraries: writes JSON lines (or readable
 * text in development) to stdout, with warn and above going to stderr.
 *
 * Like storage, this is the default that ships with core. For log files, transports and
 * pino's performance, add tymly-pino-logger-plugin - it replaces this service the same way
 * tymly-pg-plugin replaces in-memory storage. Any other backend can be plugged in the same way:
 *
 *  - simple: extend LoggerService and override createSink() - you get finished, redacted
 *    entries and decide where they go
 *  - complete: override createLogger() and return any pino-compatible logger
 *
 * The plugin service must be called `logger` and use `bootBefore: ['tymly']`.
 */
class LoggerService {
  boot (options = {}) {
    const messages = options.messages || { info () {} }

    this.settings = this.resolveSettings({ env: process.env, config: options.config })
    this.level = this.settings.level
    this.shouldLog = this.settings.enabled
    this.loggerOutputFilePath = this.settings.outputFilePath

    for (const warning of [...this.settings.warnings, ...this.settingsWarnings(this.settings)]) {
      messages.info(`WARNING: ${warning}`)
    }

    messages.info(`Logger: ${this.constructor.name}`)
    messages.info(`Logger level set to: ${this.level}`)
    if (this.shouldLog) {
      if (this.loggerOutputFilePath !== undefined || this.settings.transports) {
        messages.info(this.loggerOutputFilePath ? `Output logs to ${this.loggerOutputFilePath}` : 'No output file')
      }
    } else {
      messages.info('Logging is off (set LOGGER to enable)')
    }

    this.logger = this.createLogger(this.settings)

    for (const level of LOG_LEVELS) {
      this[level] = (...args) => this.logger[level](...args)
    }

    this.info('Logger initialised')
  }

  /**
   * Returns a pino-compatible child logger.
   *   child('service:storage')
   *   child({ namespace: 'service:storage', executionName: 'abc' })
   */
  child (arg, options) {
    const bindings = isPlainObject(arg) ? { ...arg } : {}
    const namespace = typeof arg === 'string' ? arg : bindings.namespace
    bindings.namespace = sanitiseNamespace(namespace) || 'logger'
    return this.logger.child(bindings, options)
  }

  isValidLevel (level) {
    return LOG_LEVELS.includes(level)
  }

  isLevelEnabled (level) {
    return this.isValidLevel(level) && this.logger.isLevelEnabled(level)
  }

  flush () {
    if (this.logger && typeof this.logger.flush === 'function') {
      try { this.logger.flush() } catch (err) { /* never let logging break shutdown */ }
    }
  }

  shutdown () {
    // Flushed rather than closed: other services may still log while shutting down
    this.flush()
  }

  // --- extension points for logger plugins ---

  resolveSettings (args) {
    return resolveSettings(args)
  }

  settingsWarnings (settings) {
    const warnings = []
    if (settings.requested.outputDir) warnings.push('Log file output needs tymly-pino-logger-plugin - LOGGER_OUTPUT_DIR_PATH / config.logger.outputDir ignored')
    if (settings.requested.transports) warnings.push('Log transports need tymly-pino-logger-plugin - config.logger.transports ignored')
    return warnings
  }

  createLogger (settings) {
    return new CoreLogger({
      level: settings.enabled ? settings.level : 'silent',
      settings,
      sink: settings.enabled ? this.createSink(settings) : undefined
    })
  }

  /**
   * Where entries go. Return an object with write(entry) and optionally flush().
   * `entry` is a plain object, already redacted and safe to JSON.stringify.
   */
  createSink (settings) {
    if (settings.stdout === 'off') return { write () {} }

    const pretty = settings.stdout === 'pretty'
    return {
      write (entry) {
        const stream = entry.level >= LEVEL_VALUES.warn ? process.stderr : process.stdout
        const line = pretty ? formatPretty(entry, { colour: Boolean(stream.isTTY) }) : JSON.stringify(entry)
        stream.write(line + '\n')
      }
    }
  }
}

function isPlainObject (value) {
  if (value === null || typeof value !== 'object') return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

module.exports = {
  schema: require('./schema.json'),
  serviceClass: LoggerService,
  bootBefore: ['tymly'],

  // For logger plugins and their tests
  LoggerService,
  CoreLogger,
  assertLoggerContract,
  LOG_LEVELS,
  LEVEL_VALUES,
  formatArgs,
  formatPretty,
  resolveSettings,
  parseLevel,
  hasValue,
  sanitiseMessage,
  sanitiseNamespace,
  maskSecrets,
  createCleaner,
  SECRET_KEYS,
  CENSOR,
  serializers
}
