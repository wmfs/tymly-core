'use strict'

const LOG_LEVELS = require('./log-levels')

// What every Tymly logger service must provide - the core one, or one shipped by a plugin.
// Plugins can call assertLoggerContract(bootedServices.logger) in their own tests.
const SERVICE_METHODS = [...LOG_LEVELS, 'child', 'isValidLevel', 'isLevelEnabled', 'flush']

// What child() must return. This is the pino logger interface, which Fastify also relies on.
const CHILD_METHODS = [...LOG_LEVELS, 'child', 'isLevelEnabled']

function assertLoggerContract (service) {
  const missing = SERVICE_METHODS.filter(m => typeof service[m] !== 'function')
  const child = typeof service.child === 'function' ? service.child('contract-check') : {}
  const missingOnChild = CHILD_METHODS.filter(m => typeof child[m] !== 'function')

  const problems = [
    ...missing.map(m => `logger service is missing ${m}()`),
    ...missingOnChild.map(m => `logger.child() result is missing ${m}()`)
  ]
  if (!('level' in service)) problems.push('logger service is missing a level property')
  if (typeof service.shouldLog !== 'boolean') problems.push('logger service is missing a boolean shouldLog property')

  if (problems.length) {
    throw new Error(`Logger service does not meet the Tymly logger contract:\n - ${problems.join('\n - ')}`)
  }
  return true
}

module.exports = {
  SERVICE_METHODS,
  CHILD_METHODS,
  assertLoggerContract
}
