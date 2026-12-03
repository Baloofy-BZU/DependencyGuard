import test from 'node:test'
import assert from 'node:assert/strict'
import { describeRequest } from '../src/ui/inspector.js'
import { formatPayload } from '../src/ui/render.js'

// Synthetic metadata exercises formatting only; it is not a live exchange.
test('Inspector derives the base and endpoint from the captured URL', () => {
  assert.deepEqual(describeRequest({ url: 'https://api.osv.dev/v1/vulns/GHSA-example', status: 200, durationMs: 17 }), {
    baseUrl: 'https://api.osv.dev/v1', endpoint: '/vulns/GHSA-example', status: 'HTTP 200', duration: '17 ms',
  })
})

test('Inspector preserves real zero duration and unsuccessful HTTP status', () => {
  const result = describeRequest({ url: 'https://api.osv.dev/v1/query', status: 429, durationMs: 0 })
  assert.equal(result.status, 'HTTP 429')
  assert.equal(result.duration, '0 ms')
})

test('Inspector does not invent a status or duration when unavailable', () => {
  const result = describeRequest({ url: 'https://api.osv.dev/v1/querybatch', status: null, durationMs: null })
  assert.equal(result.status, 'No HTTP status')
  assert.equal(result.duration, 'Unavailable')
})

test('JSON views pretty-print valid JSON without changing the underlying values', () => {
  const raw = '{"vulns":[{"id":"SYNTHETIC","summary":"<script>text</script>"}]}'
  const formatted = formatPayload(raw)
  assert.equal(formatted.isJson, true)
  assert.deepEqual(JSON.parse(formatted.text), JSON.parse(raw))
  assert.deepEqual(JSON.parse(formatPayload({}).text), {})
})

test('invalid JSON response bodies remain visible as original text', () => {
  const raw = '<html>Service unavailable</html>'
  assert.deepEqual(formatPayload(raw), { text: raw, isJson: false })
  assert.deepEqual(formatPayload(''), { text: '', isJson: false })
})
