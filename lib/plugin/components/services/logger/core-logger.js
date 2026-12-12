'use strict'

const os = require('os')
const LOG_LEVELS = require('./log-levels')
const LEVEL_VALUES = require('./level-values')
const formatArgs = require('./format-args')
const { createCleaner } = require('./redact')
const { defaultSerializers, applySerializers } = require('./serializers')

const DEFAULT_BASE = Object.freeze({ pid: process.pid, hostname: os.hostname() })

/**
 * Dependency-free logger with the same interface as pino (levels, child(bindings, options),
 * level, isLevelEnabled, bindings, flush), so it can be handed to anything that expects a
 * pino logger - e.g. Fastify's loggerInstance.
 *
 * Every entry is a plain, JSON-safe object passed to sink.write(entry).
 */
class CoreLogger {
  constructor ({ level = 'info', bindings = {}, serializers = defaultSerializers, settings = {}, sink, clean } = {}) {
    this._settings = settings
    this._sink = sink || { write () {} }
    this._clean = clean || createCleaner(settings.redactKeys)
    this._serializers = serializers
    this._bindings = bindings
    this._cleanBindings = this._clean(bindings)
    this._base = settings.base || DEFAULT_BASE
    this.level = level
  }

  get level () {
    return this._level
  }

  set level (level) {
    if (!Object.prototype.hasOwnProperty.call(LEVEL_VALUES, level)) {
      throw new Error(`Unknown log level '${level}'`)
    }
    this._level = level
    this._levelValue = LEVEL_VALUES[level]
  }

  isLevelEnabled (level) {
    return LOG_LEVELS.includes(level) && LEVEL_VALUES[level] >= this._levelValue
  }

  bindings () {
    return { ...this._bindings }
  }

  child (bindings = {}, options = {}) {
    return new CoreLogger({
      level: options.level || this._level,
      bindings: { ...this._bindings, ...bindings },
      serializers: options.serializers ? { ...this._serializers, ...options.serializers } : this._serializers,
      settings: this._settings,
      sink: this._sink,
      clean: this._clean
    })
  }

  flush (cb) {
    try {
      if (typeof this._sink.flush === 'function') this._sink.flush()
    } finally {
      if (typeof cb === 'function') cb()
    }
  }

  _write (level, args) {
    try {
      const [first, second] = formatArgs(args, this._settings)
      const hasObject = first !== null && typeof first === 'object'
      const obj = hasObject ? this._clean(applySerializers(first, this._serializers)) : {}
      const msg = hasObject ? second : first

      const core = { level: LEVEL_VALUES[level], levelLabel: level, time: Date.now() }
      // Core fields assigned twice: first for key order, last so logged data can't overwrite them
      const entry = Object.assign({}, core, this._base, this._cleanBindings, obj, core)
      if (msg !== undefined) entry.msg = msg

      this._sink.write(entry)
    } catch (err) {
      // Logging must never take the application down
      process.stderr.write(`Logger failed to write a ${level} entry: ${err.message}\n`)
    }
  }
}

for (const level of LOG_LEVELS) {
  CoreLogger.prototype[level] = function (...args) {
    if (this.isLevelEnabled(level)) this._write(level, args)
  }
}

module.exports = CoreLogger
