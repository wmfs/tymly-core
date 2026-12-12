const { LoggerService } = require('../../../../../../../lib/plugin/components/services/logger')

// Shows the simplest way for a plugin to replace the logging backend: keep everything
// from core and just decide where the finished entries go (here, an in-memory array).
class MemoryLoggerService extends LoggerService {
  createSink () {
    this.entries = []
    return { write: entry => this.entries.push(entry) }
  }
}

module.exports = {
  serviceClass: MemoryLoggerService,
  bootBefore: ['tymly']
}
