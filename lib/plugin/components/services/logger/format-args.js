'use strict'

const { sanitiseMessage } = require('./sanitise')

const isPrimitive = value => value === null || ['string', 'number', 'boolean', 'bigint', 'undefined'].includes(typeof value)

// Turns any Tymly-style call into a pino call of the form (mergingObject?, message).
//
//   logger.info('Saved', 3, 'rows')            -> msg: 'Saved 3 rows'
//   logger.debug('persisting document', doc)  -> msg: 'persisting document', data: doc
//   logger.warn('Lookup failed', err)          -> msg: 'Lookup failed', err: <serialised error>
//   logger.error(err)                          -> msg: err.message, err: <serialised error>
//   logger.info({ req }, 'incoming request')   -> unchanged (pino / Fastify style)
//
// Every message is sanitised: control characters removed, secrets masked, length capped.
function formatArgs (args, settings = {}) {
  if (args.length === 0) return ['']

  const [first, ...rest] = args

  // Pino-native call: (object, message?, ...interpolation)
  if (first instanceof Error) {
    const msg = rest.length ? joinParts(rest) : first.message
    return [{ err: first }, sanitiseMessage(msg, settings)]
  }

  if (first !== null && typeof first === 'object' && !Array.isArray(first)) {
    if (rest.length === 0) return [first]
    return [first, sanitiseMessage(joinParts(rest.filter(isPrimitive)), settings)]
  }

  // Tymly-style call: any mix of primitives, objects and errors
  const messageParts = []
  const data = []
  let err

  for (const arg of args) {
    if (arg instanceof Error && !err) {
      err = arg
    } else if (isPrimitive(arg)) {
      messageParts.push(arg)
    } else {
      data.push(arg)
    }
  }

  const mergingObject = {}
  if (err) mergingObject.err = err
  if (data.length === 1) mergingObject.data = data[0]
  if (data.length > 1) mergingObject.data = data

  const msg = sanitiseMessage(joinParts(messageParts), settings)
  return Object.keys(mergingObject).length ? [mergingObject, msg] : [msg]
}

function joinParts (parts) {
  return parts.map(p => String(p)).join(' ')
}

module.exports = formatArgs
