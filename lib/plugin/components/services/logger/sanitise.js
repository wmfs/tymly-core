'use strict'

const MASK = '****'

// Patterns for secrets that commonly end up inside free-text log messages.
const SECRET_PATTERNS = [
  // Credentials in URLs, e.g. postgres://user:password@host/db
  { pattern: /([a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s@/]+@/gi, replacement: `$1${MASK}@` },
  // Authorization headers / bearer tokens
  { pattern: /\b(bearer|basic)\s+[A-Za-z0-9\-._~+/]+=*/gi, replacement: `$1 ${MASK}` },
  // JSON Web Tokens
  { pattern: /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, replacement: MASK },
  // key=value / key: value pairs for secret-looking keys
  {
    pattern: /\b(password|passwd|pwd|secret|client_?secret|token|access_?token|refresh_?token|api_?key)(["']?\s*[:=]\s*["']?)[^\s"',&;]+/gi,
    replacement: `$1$2${MASK}`
  }
]

// ANSI escape sequences and non-printable control characters (tabs and newlines are kept).
// eslint-disable-next-line no-control-regex
const ANSI_ESCAPES = /\u001b\[[0-9;?]*[ -/]*[@-~]/g
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g

function maskSecrets (text, extraPatterns = []) {
  if (typeof text !== 'string' || text.length === 0) return text
  let result = text
  for (const { pattern, replacement } of [...SECRET_PATTERNS, ...extraPatterns]) {
    pattern.lastIndex = 0
    result = result.replace(pattern, replacement)
  }
  return result
}

function stripControlChars (text) {
  return text
    .replace(ANSI_ESCAPES, '')
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_CHARS, '')
}

function truncate (text, maxLength) {
  if (!maxLength || text.length <= maxLength) return text
  return `${text.slice(0, maxLength)}... [truncated ${text.length - maxLength} chars]`
}

function sanitiseMessage (text, { maxMessageLength, secretPatterns } = {}) {
  if (typeof text !== 'string') return text
  return truncate(maskSecrets(stripControlChars(text), secretPatterns), maxMessageLength)
}

// Namespaces end up as a log field, so keep them short and boring.
function sanitiseNamespace (namespace) {
  if (typeof namespace !== 'string') return undefined
  const clean = namespace.replace(/[^A-Za-z0-9_.:/-]/g, '').slice(0, 100)
  return clean || undefined
}

module.exports = {
  MASK,
  maskSecrets,
  sanitiseMessage,
  sanitiseNamespace
}
