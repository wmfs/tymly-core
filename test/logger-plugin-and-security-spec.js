/* eslint-env mocha */

const expect = require('chai').expect
const path = require('path')
const tymly = require('../lib')
const {
  LoggerService,
  CoreLogger,
  LOG_LEVELS,
  assertLoggerContract,
  resolveSettings
} = require('../lib/plugin/components/services/logger')

class CapturingLogger extends LoggerService {
  createSink () {
    this.entries = []
    return { write: entry => this.entries.push(entry) }
  }
}

function bootCapturing (config = {}) {
  const logger = new CapturingLogger()
  logger.boot({ config: { logger: config } })
  logger.entries.length = 0 // drop 'Logger initialised'
  return logger
}

function captureStreams (fn) {
  const out = { stdout: [], stderr: [] }
  const original = { stdout: process.stdout.write, stderr: process.stderr.write }
  process.stdout.write = chunk => { out.stdout.push(String(chunk)); return true }
  process.stderr.write = chunk => { out.stderr.push(String(chunk)); return true }
  try {
    fn()
  } finally {
    process.stdout.write = original.stdout
    process.stderr.write = original.stderr
  }
  return out
}

describe('Logger plugin override and security', function () {
  this.timeout(process.env.TIMEOUT || 5000)

  const originalEnv = { ...process.env }
  beforeEach(() => {
    delete process.env.LOGGER
    delete process.env.LOGGER_STDOUT
    delete process.env.LOGGER_OUTPUT_DIR_PATH
  })
  after(() => {
    for (const key of ['LOGGER', 'LOGGER_STDOUT', 'LOGGER_OUTPUT_DIR_PATH']) {
      if (originalEnv[key] === undefined) delete process.env[key]
      else process.env[key] = originalEnv[key]
    }
  })

  describe('settings', () => {
    it('env LOGGER wins over config.logger.level', () => {
      process.env.LOGGER = 'warn'
      expect(resolveSettings({ config: { logger: { level: 'debug' } } }).level).to.eql('warn')
    })

    it('config.logger.level is used when LOGGER is not set', () => {
      expect(resolveSettings({ config: { logger: { level: 'debug' } } }).level).to.eql('debug')
    })

    it('LOGGER is case-insensitive and supports ON / *', () => {
      process.env.LOGGER = 'Debug'
      expect(resolveSettings().level).to.eql('debug')
      process.env.LOGGER = 'on'
      expect(resolveSettings().level).to.eql('info')
      process.env.LOGGER = '*'
      expect(resolveSettings().level).to.eql('trace')
    })

    it('an unknown level switches logging off with a warning', () => {
      process.env.LOGGER = 'loud'
      const settings = resolveSettings()
      expect(settings.enabled).to.eql(false)
      expect(settings.warnings.length).to.eql(1)
    })

    it('core warns that file output and transports need the pino plugin', () => {
      const service = new LoggerService()
      const settings = resolveSettings({ config: { logger: { level: 'info', outputDir: '/tmp', transports: [] } } })
      expect(service.settingsWarnings(settings).length).to.eql(2)
    })

    it('log levels list is not mutated', () => {
      expect(LOG_LEVELS).to.eql(['trace', 'debug', 'info', 'warn', 'error', 'fatal'])
      expect(Object.isFrozen(LOG_LEVELS)).to.eql(true)
    })
  })

  describe('default output (no external libraries)', () => {
    it('writes JSON lines to stdout, warn and above to stderr', () => {
      const logger = new LoggerService()
      const out = captureStreams(() => {
        logger.boot({ config: { logger: { level: 'info', stdout: 'json' } } })
        logger.child('t').info('hello', { a: 1 })
        logger.child('t').error('bad')
      })
      const stdout = out.stdout.map(l => JSON.parse(l))
      const stderr = out.stderr.map(l => JSON.parse(l))
      expect(stdout.map(l => l.msg)).to.eql(['Logger initialised', 'hello'])
      expect(stdout[1]).to.include({ level: 30, levelLabel: 'info', namespace: 't' })
      expect(stdout[1].data).to.eql({ a: 1 })
      expect(stdout[1].pid).to.eql(process.pid)
      expect(stderr.map(l => l.msg)).to.eql(['bad'])
    })

    it('writes readable text in pretty mode', () => {
      const logger = new LoggerService()
      const out = captureStreams(() => {
        logger.boot({ config: { logger: { level: 'info', stdout: 'pretty' } } })
        logger.child('svc').info('hello', { a: 1 })
      })
      expect(out.stdout[1]).to.match(/^\[\d\d:\d\d:\d\d\.\d{3}\] INFO {2}\(svc\): hello {"data":{"a":1}}\n$/)
    })

    it('stdout off writes nothing', () => {
      const logger = new LoggerService()
      const out = captureStreams(() => {
        logger.boot({ config: { logger: { level: 'info', stdout: 'off' } } })
        logger.error('nope')
      })
      expect(out.stdout.length + out.stderr.length).to.eql(0)
    })

    it('meets the logger contract', () => {
      const logger = bootCapturing({ level: 'info' })
      assertLoggerContract(logger)
    })
  })

  describe('message formatting', () => {
    let logger
    beforeEach(() => { logger = bootCapturing({ level: 'trace' }) })

    it('joins primitive arguments into the message', () => {
      logger.child('t').info('Saved', 3, 'rows')
      expect(logger.entries[0].msg).to.eql('Saved 3 rows')
      expect(logger.entries[0].namespace).to.eql('t')
    })

    it('service-level calls keep every argument', () => {
      logger.info('a', 'b', 'c')
      expect(logger.entries[0].msg).to.eql('a b c')
    })

    it('keeps objects as structured data instead of [object Object]', () => {
      logger.debug('persisting document', { id: 1 })
      expect(logger.entries[0].msg).to.eql('persisting document')
      expect(logger.entries[0].data).to.eql({ id: 1 })
    })

    it('serialises errors, including the cause', () => {
      logger.error('Lookup failed', new Error('boom', { cause: new Error('root') }))
      const { err, msg } = logger.entries[0]
      expect(msg).to.eql('Lookup failed')
      expect(err.type).to.eql('Error')
      expect(err.message).to.eql('boom')
      expect(err.stack).to.be.a('string')
      expect(err.cause.message).to.eql('root')
    })

    it('supports pino / Fastify style calls', () => {
      logger.child('server').info({ reqId: 'r1' }, 'incoming request')
      expect(logger.entries[0].msg).to.eql('incoming request')
      expect(logger.entries[0].reqId).to.eql('r1')
    })

    it('serialises requests without headers', () => {
      logger.info({ req: { method: 'GET', url: '/x?token=abc', ip: '1.2.3.4', headers: { authorization: 'Bearer abc' } } }, 'req')
      expect(logger.entries[0].req).to.eql({ method: 'GET', url: '/x?token=****', remoteAddress: '1.2.3.4' })
    })

    it('logged data cannot overwrite core fields', () => {
      logger.info({ level: 'nope', time: 'nope' }, 'x')
      expect(logger.entries[0].level).to.eql(30)
      expect(logger.entries[0].time).to.be.a('number')
    })

    it('handles circular references, BigInt, Dates and Buffers', () => {
      const doc = { n: 10n, when: new Date(0), buf: Buffer.from('abc') }
      doc.self = doc
      logger.info('doc', doc)
      expect(logger.entries[0].data).to.eql({ n: '10', when: '1970-01-01T00:00:00.000Z', buf: '[Buffer 3 bytes]', self: '[Circular]' })
    })

    it('child bindings and child levels work like pino', () => {
      const child = logger.child({ namespace: 'svc:x\n<script>', executionName: 'e1' })
      expect(child.bindings().executionName).to.eql('e1')
      child.child({ reqId: 'r1' }, { level: 'error' }).info('hidden')
      child.info('hi')
      expect(logger.entries.length).to.eql(1)
      expect(logger.entries[0]).to.include({ namespace: 'svc:xscript', executionName: 'e1', msg: 'hi' })
    })

    it('level can be changed on a logger', () => {
      const child = logger.child('t')
      child.level = 'warn'
      expect(child.isLevelEnabled('info')).to.eql(false)
      expect(() => { child.level = 'loud' }).to.throw(/Unknown log level/)
    })
  })

  describe('security', () => {
    let logger
    beforeEach(() => { logger = bootCapturing({ level: 'info', maxMessageLength: 50, redact: ['nhsNumber'] }) })

    it('redacts secret keys at any depth, any case', () => {
      logger.info('user', { name: 'Ann', Password: 'hunter2', auth: { deep: { accessToken: 'abc' } }, list: [{ apiKey: 'k' }] })
      const { data } = logger.entries[0]
      expect(data.name).to.eql('Ann')
      expect(data.Password).to.eql('[REDACTED]')
      expect(data.auth.deep.accessToken).to.eql('[REDACTED]')
      expect(data.list[0].apiKey).to.eql('[REDACTED]')
    })

    it('redacts extra keys from config', () => {
      logger.info('person', { nhsNumber: '123' })
      expect(logger.entries[0].data.nhsNumber).to.eql('[REDACTED]')
    })

    it('redacts secrets in child bindings', () => {
      logger.child({ namespace: 'x', token: 'abc' }).info('hi')
      expect(logger.entries[0].token).to.eql('[REDACTED]')
    })

    it('masks secrets inside string values', () => {
      logger.info('cfg', { url: 'postgres://u:pw@db/x' })
      expect(logger.entries[0].data.url).to.eql('postgres://u:****@db/x')
    })

    it('masks credentials in connection strings', () => {
      logger.info('db postgres://tymly:s3cret@db:5432/x')
      expect(logger.entries[0].msg).to.eql('db postgres://tymly:****@db:5432/x')
    })

    it('masks bearer tokens and key=value secrets', () => {
      logger.info('Bearer abc.def password=hunter2')
      expect(logger.entries[0].msg).to.eql('Bearer **** password=****')
    })

    it('masks secrets in error messages and stacks', () => {
      logger.error(new Error('connect failed postgres://u:pw@h/db'))
      expect(logger.entries[0].msg).to.eql('connect failed postgres://u:****@h/db')
      expect(logger.entries[0].err.message).to.eql('connect failed postgres://u:****@h/db')
      expect(logger.entries[0].err.stack).to.not.include(':pw@')
    })

    it('strips control characters and ANSI escapes', () => {
      logger.info('a\u001b[31mb\u0000c\rd')
      expect(logger.entries[0].msg).to.eql('abc\nd')
    })

    it('truncates very long messages', () => {
      logger.info('x'.repeat(100))
      expect(logger.entries[0].msg).to.eql('x'.repeat(50) + '... [truncated 50 chars]')
    })

    it('a failing sink never throws into the caller', () => {
      const core = new CoreLogger({ level: 'info', sink: { write () { throw new Error('disk full') } } })
      const out = captureStreams(() => core.info('x'))
      expect(out.stderr.join('')).to.include('disk full')
    })
  })

  describe('logging off', () => {
    it('gives a silent, pino-compatible logger', () => {
      const logger = new LoggerService()
      logger.boot({})
      expect(logger.shouldLog).to.eql(false)
      expect(logger.isLevelEnabled('fatal')).to.eql(false)
      const child = logger.child('x').child({ a: 1 })
      expect(() => child.error('nothing')).to.not.throw()
      assertLoggerContract(logger)
    })
  })

  describe('plugin replaces the core logger service', () => {
    let bootedServices

    it('boot tymly with a plugin that ships its own logger service', async () => {
      process.env.LOGGER = 'debug'
      bootedServices = await tymly.boot({
        pluginPaths: [path.resolve(__dirname, './fixtures/plugins/custom-logger-plugin-fixture')]
      })
    })

    it('the plugin logger is used', () => {
      expect(bootedServices.logger.constructor.name).to.eql('MemoryLoggerService')
      assertLoggerContract(bootedServices.logger)
    })

    it('core services log through it', () => {
      expect(bootedServices.logger.entries.map(e => e.msg)).to.include('Logger initialised')
      bootedServices.storage.logger.info('from storage')
      const entry = bootedServices.logger.entries.find(e => e.msg === 'from storage')
      expect(entry.namespace).to.eql('service:storage')
    })

    it('shutdown Tymly', async () => {
      await bootedServices.tymly.shutdown()
    })
  })
})
