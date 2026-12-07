module.exports = {
  description: 'Tymly Logger Service. Default logger with no external dependencies - writes JSON lines (or readable text in development) to stdout/stderr, redacts secrets and sanitises messages. Plugins can replace it with any other logging backend by providing their own `logger` service, as tymly-pg-plugin does for storage. tymly-pino-logger-plugin adds pino, log files and transports. See README.md.'
}
