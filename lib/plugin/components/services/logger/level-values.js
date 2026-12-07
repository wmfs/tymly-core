'use strict'

// Same numbers as pino, so log lines look the same whichever logger produced them
module.exports = Object.freeze({
  trace: 10,
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
  fatal: 60,
  silent: Infinity
})
