/* eslint-env mocha */

const expect = require('chai').expect
const tymly = require('../lib')
const path = require('path')

const LEVEL_MAP = { fatal: 60, error: 50, warn: 40, info: 30, debug: 20, trace: 10 }
const MESSAGES = {
  10: 'This is a trace message',
  20: 'This is a debug message',
  30: 'This is an info message',
  40: 'This is a warn message',
  50: 'This is an error message',
  60: 'This is a fatal message'
}

// The custom-logger fixture plugin replaces the core logger with one that keeps entries in memory.
// The logger-plugin fixture logs one message at every level during boot.
const pluginPaths = [
  path.resolve(__dirname, './fixtures/plugins/custom-logger-plugin-fixture'),
  path.resolve(__dirname, './fixtures/plugins/logger-plugin')
]

function testLogs (bootedServices) {
  // 'Logger initialised' is logged at info by the logger service itself
  return bootedServices.logger.entries.filter(l => l.msg !== 'Logger initialised')
}

function expectLevels (logs, expectedLevels) {
  const levels = logs.map(l => l.level)
  for (const [label, value] of Object.entries(LEVEL_MAP)) {
    expect(levels.includes(value), label).to.eql(expectedLevels.includes(label))
  }
  for (const log of logs) {
    expect(log.msg).to.eql(MESSAGES[log.level])
    expect(log.levelLabel).to.be.a('string')
    expect(log.namespace).to.be.a('string')
  }
}

describe('Logger tests', function () {
  this.timeout(process.env.TIMEOUT || 5000)

  let bootedServices
  const originalLogger = process.env.LOGGER

  after(() => { process.env.LOGGER = originalLogger })

  describe('check level is valid', () => {
    it('boot tymly', async () => {
      bootedServices = await tymly.boot({ pluginPaths })
    })

    const testLevels = {
      trace: true,
      debug: true,
      info: true,
      warn: true,
      error: true,
      fatal: true,
      nope: false,
      FATAL: false,
      1: false
    }

    for (const [level, expected] of Object.entries(testLevels)) {
      it(`${level} should ${expected ? '' : 'not '}be valid`, () => {
        expect(bootedServices.logger.isValidLevel(level)).to.eql(expected)
      })
    }

    it('shutdown Tymly', async () => {
      await bootedServices.tymly.shutdown()
    })
  })

  describe('no logger', () => {
    it('boot tymly', async () => {
      process.env.LOGGER = null
      bootedServices = await tymly.boot({ pluginPaths })
      expect(bootedServices.logger.shouldLog).to.eql(false)
      expect(bootedServices.logger.level).to.eql(null)
    })

    it('nothing is logged', () => {
      expect(bootedServices.logger.entries).to.eql(undefined)
      expect(bootedServices.logger.isLevelEnabled('fatal')).to.eql(false)
    })

    it('shutdown Tymly', async () => {
      await bootedServices.tymly.shutdown()
    })
  })

  const cases = [
    { env: '*', level: 'trace', expected: Object.keys(LEVEL_MAP) },
    { env: 'ON', level: 'info', expected: ['info', 'warn', 'error', 'fatal'] },
    { env: 'error', level: 'error', expected: ['error', 'fatal'] },
    { env: 'trace', level: 'trace', expected: Object.keys(LEVEL_MAP) }
  ]

  for (const { env, level, expected } of cases) {
    describe(`LOGGER=${env}`, () => {
      it('boot tymly', async () => {
        process.env.LOGGER = env
        bootedServices = await tymly.boot({ pluginPaths })
        expect(bootedServices.logger.shouldLog).to.eql(true)
        expect(bootedServices.logger.level).to.eql(level)
      })

      it(`logs ${expected.join(', ')}`, () => {
        expectLevels(testLogs(bootedServices), expected)
      })

      it('shutdown Tymly', async () => {
        await bootedServices.tymly.shutdown()
      })
    })
  }
})
