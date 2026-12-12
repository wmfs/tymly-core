# Logger service

Default logger that ships with Tymly core, with **no external libraries**. Like `storage`, core gives you a simple default and a plugin can swap in something else:

| | Core (default) | [tymly-pino-logger-plugin](../../../../../../../plugins/tymly-pino-logger-plugin) |
|---|---|---|
| Output | stdout/stderr: JSON lines, or readable text in development | pino: stdout, log files, any pino transport |
| Best for | Dev, tests, containers that collect stdout | Production, heavy logging, files, Loki/Elastic/Datadog… |

## Configure

Env vars win over `config.logger`.

| Env var | `config.logger` | What it does |
|---|---|---|
| `LOGGER` | `level` | `trace` `debug` `info` `warn` `error` `fatal`, `ON` (= info), `*` (= trace), `off`. Not set = logging off |
| `LOGGER_STDOUT` | `stdout` | `pretty` / `json` / `off`. Default: pretty in development or a terminal, otherwise JSON |
| – | `redact` | Extra keys to redact, on top of the built-in secret keys |
| – | `maxMessageLength` | Truncate longer messages (default 8192) |
| – | `base` | Fields on every line instead of pid/hostname, e.g. `{ "app": "tymly", "env": "prod" }` |

`LOGGER_OUTPUT_DIR_PATH` / `outputDir` and `transports` need tymly-pino-logger-plugin. Core warns at boot and ignores them.

Warn, error and fatal go to stderr; everything else to stdout.

## Use

```js
const logger = options.bootedServices.logger.child('service:myService')
logger.info('Saved', 3, 'rows')                 // msg: "Saved 3 rows"
logger.debug('persisting document', doc)        // msg + data: doc
logger.error('Lookup failed', err)              // msg + err (type, message, stack, cause)
logger.info({ executionName }, 'started')       // pino style also works
```

`child()` returns a pino-compatible logger (`child(bindings, { level, serializers })`, `level`, `isLevelEnabled`, `bindings`, `flush`), so it can be handed to Fastify as `loggerInstance`.

## Security built in

- Secret keys redacted at any depth, any case: `password`, `token`, `accessToken`, `apiKey`, `clientSecret`, `privateKey`, `authorization`, `cookie`, `connectionString`, …
- Secrets masked inside messages, string values and error messages/stacks: `postgres://user:****@host`, `Bearer ****`, JWTs, `password=****`
- Requests logged without headers or bodies
- ANSI escapes and control characters stripped (stops log forging)
- Long messages truncated. Circular references, BigInts and Buffers handled
- A failing log destination never throws into your code

## Write a logger plugin

Same pattern as `tymly-pg-plugin` replacing the in-memory `storage` service: ship a service called `logger` that boots before `tymly`.

**Simple:** extend `LoggerService` and override `createSink()`. You get finished entries (redacted, JSON-safe) and choose where they go:

```js
// my-logger-plugin/lib/components/services/logger/index.js
const { LoggerService } = require('@wmfs/tymly/lib/plugin/components/services/logger')

class MyLoggerService extends LoggerService {
  createSink (settings) {
    return {
      write (entry) { myClient.send(entry) },
      flush () { myClient.flush() } // optional
    }
  }
}

module.exports = { serviceClass: MyLoggerService, bootBefore: ['tymly'] }
```

**Complete:** override `createLogger(settings)` and return any pino-compatible logger (that's what tymly-pino-logger-plugin does). The helpers it reuses are exported here: `formatArgs`, `createCleaner`, `serializers`, `resolveSettings`, …

Check your service in your plugin's tests:

```js
const { assertLoggerContract } = require('@wmfs/tymly/lib/plugin/components/services/logger')
assertLoggerContract(bootedServices.logger)
```

See `test/fixtures/plugins/custom-logger-plugin-fixture` for a working example.
