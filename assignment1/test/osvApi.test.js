import assert from 'node:assert/strict'
import test from 'node:test'
import { getVulnerability, queryBatch, queryPackage } from '../src/api/osvApi.js'

// All responses in this file are synthetic fixtures, not live OSV results.
const lodash = Object.freeze({ name: 'lodash', ecosystem: 'npm', version: '4.17.15' })
const queryLodash = () => queryPackage(lodash.name, lodash.ecosystem, lodash.version)

function mockResponses(t, bodies) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const index = calls.length
    calls.push({ url, ...options })
    assert.ok(index < bodies.length, 'Unexpected extra request')
    return new Response(JSON.stringify(bodies[index]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  return calls
}

test('single query serializes the package and preserves data and metadata', async (t) => {
  const fixture = { vulns: [{ id: 'SYNTHETIC-1' }] }
  const calls = mockResponses(t, [fixture])
  const result = await queryLodash()
  assert.deepEqual(result.data, fixture)
  assert.equal(result.status, 200)
  assert.equal(result.complete, true)
  assert.equal(calls[0].url, 'https://api.osv.dev/v1/query')
  assert.equal(calls[0].method, 'POST')
  assert.deepEqual(JSON.parse(calls[0].body), {
    package: { name: 'lodash', ecosystem: 'npm' }, version: '4.17.15',
  })
  const [record] = result.requests
  assert.deepEqual(record.requestHeaders, { 'Content-Type': 'application/json' })
  assert.equal(record.requestBody, calls[0].body)
  assert.equal(record.responseBody, JSON.stringify(fixture))
  assert.equal(record.responseHeaders['content-type'], 'application/json')
  assert.ok(Number.isFinite(Date.parse(record.startedAt)))
  assert.ok(record.durationMs >= 0)
})

test('detail query encodes the identifier as one path segment and uses GET', async (t) => {
  const id = 'SYNTHETIC/id ?#%'
  const calls = mockResponses(t, [{ id }])
  const result = await getVulnerability(id)
  assert.equal(calls[0].url, 'https://api.osv.dev/v1/vulns/SYNTHETIC%2Fid%20%3F%23%25')
  assert.equal(calls[0].method, 'GET')
  assert.equal(calls[0].body, undefined)
  assert.deepEqual(calls[0].headers, {})
  assert.deepEqual(result.data, { id })
  assert.equal(result.status, 200)
})

test('missing or null vulnerability arrays become empty arrays', async (t) => {
  mockResponses(t, [{}, { vulns: null }, { results: [{}, { vulns: null }] }])
  assert.deepEqual((await queryLodash()).data, { vulns: [] })
  assert.deepEqual((await queryLodash()).data, { vulns: [] })
  assert.deepEqual((await queryBatch([lodash, lodash])).data, {
    results: [{ vulns: [] }, { vulns: [] }],
  })
})

test('invalid inputs reject before any network request', async (t) => {
  const calls = mockResponses(t, [])
  const invalidCalls = [
    () => queryPackage('', 'npm', '1'),
    () => queryPackage('lodash', ' ', '1'),
    () => queryPackage('lodash', 'npm', 1),
    () => queryPackage('lodash', 'npm', undefined),
    () => getVulnerability(null),
    () => getVulnerability('..'),
    () => getVulnerability('\uD800'),
    () => queryBatch(null),
    () => queryBatch([]),
    () => queryBatch([lodash, {}]),
    () => queryBatch([lodash, null]),
    () => queryBatch(new Array(2)),
  ]
  for (const call of invalidCalls) {
    await assert.rejects(call, (error) => {
      assert.equal(error.kind, 'validation')
      assert.equal(error.status, null)
      assert.equal(error.complete, false)
      assert.deepEqual(error.requests, [])
      return true
    })
  }
  assert.equal(calls.length, 0)
})

test('HTTP errors retain their status and raw body even when the body is not JSON', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('Service unavailable', {
    status: 503, statusText: 'Service Unavailable',
  }))
  await assert.rejects(queryLodash, (error) => {
    assert.equal(error.kind, 'http')
    assert.equal(error.status, 503)
    assert.equal(error.complete, false)
    assert.equal(error.requests[0].responseBody, 'Service unavailable')
    assert.equal(error.requests[0].statusText, 'Service Unavailable')
    assert.ok(error.requests[0].durationMs >= 0)
    return true
  })
})

test('invalid JSON on an HTTP success has its own category and preserves HTTP 200', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('{broken', { status: 200 }))
  await assert.rejects(queryLodash, (error) => {
    assert.equal(error.kind, 'json')
    assert.equal(error.status, 200)
    assert.equal(error.requests[0].responseBody, '{broken')
    assert.ok(error.cause instanceof SyntaxError)
    return true
  })
})

test('network failure has no invented HTTP status', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Synthetic network failure') })
  await assert.rejects(queryLodash, (error) => {
    assert.equal(error.kind, 'network')
    assert.equal(error.status, null)
    assert.equal(error.requests[0].responseBody, null)
    assert.equal(error.complete, false)
    return true
  })
})

function accelerateTimeout(t) {
  const realSetTimeout = globalThis.setTimeout
  t.mock.method(globalThis, 'setTimeout', (callback, delay) => {
    assert.equal(delay, 30_000)
    return realSetTimeout(callback, 0)
  })
}

function rejectOnAbort(signal) {
  return new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
}

test('the timeout aborts a stalled fetch and is distinct from network failure', async (t) => {
  accelerateTimeout(t)
  t.mock.method(globalThis, 'fetch', (url, { signal }) => rejectOnAbort(signal))
  await assert.rejects(queryLodash, { kind: 'timeout', status: null, complete: false })
})

test('the timeout covers response body reading and retains the received status', async (t) => {
  accelerateTimeout(t)
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => ({
    status: 200, statusText: 'OK', ok: true, headers: new Headers(),
    text: () => rejectOnAbort(signal),
  }))
  await assert.rejects(queryLodash, { kind: 'timeout', status: 200, complete: false })
})

test('single pagination continues through a token-only page', async (t) => {
  const calls = mockResponses(t, [
    { vulns: [{ id: 'SYNTHETIC-A' }], next_page_token: 'page-2' },
    { next_page_token: 'page-3' },
    { vulns: [{ id: 'SYNTHETIC-B' }] },
  ])
  const result = await queryLodash()
  assert.deepEqual(result.data.vulns.map((vuln) => vuln.id), ['SYNTHETIC-A', 'SYNTHETIC-B'])
  assert.deepEqual(calls.map((call) => JSON.parse(call.body).page_token), [undefined, 'page-2', 'page-3'])
  assert.ok(calls.every((call) => JSON.parse(call.body).package.name === 'lodash'))
  assert.equal(result.requests.length, 3)
  assert.equal(result.complete, true)
})

test('batch pagination keeps original indexes as completed queries drop out', async (t) => {
  const inputs = Object.freeze([
    lodash,
    Object.freeze({ name: 'synthetic-b', ecosystem: 'npm', version: '1' }),
    Object.freeze({ name: 'synthetic-c', ecosystem: 'npm', version: '2' }),
  ])
  const calls = mockResponses(t, [
    { results: [
      { vulns: [{ id: 'SYNTHETIC-A1' }], next_page_token: 'shared-token' },
      {},
      { next_page_token: 'shared-token' },
    ] },
    { results: [
      { vulns: [{ id: 'SYNTHETIC-A2' }] },
      { vulns: [{ id: 'SYNTHETIC-C1' }], next_page_token: 'c-final' },
    ] },
    { results: [{ vulns: [{ id: 'SYNTHETIC-C2' }] }] },
  ])
  const result = await queryBatch(inputs)
  assert.deepEqual(result.data.results.map((item) => item.vulns.map((vuln) => vuln.id)), [
    ['SYNTHETIC-A1', 'SYNTHETIC-A2'], [], ['SYNTHETIC-C1', 'SYNTHETIC-C2'],
  ])
  assert.deepEqual(result.requests.map((record) => record.queryIndexes), [[0, 1, 2], [0, 2], [2]])
  const secondQueries = JSON.parse(calls[1].body).queries
  assert.deepEqual(secondQueries.map((query) => query.package.name), ['lodash', 'synthetic-c'])
  assert.deepEqual(secondQueries.map((query) => query.page_token), ['shared-token', 'shared-token'])
  assert.deepEqual(JSON.parse(calls[2].body).queries, [{
    package: { name: 'synthetic-c', ecosystem: 'npm' }, version: '2', page_token: 'c-final',
  }])
  assert.equal(result.complete, true)
})

test('a later-page HTTP failure rejects instead of returning partial success', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => ++calls === 1
    ? new Response(JSON.stringify({ vulns: [{ id: 'SYNTHETIC-1' }], next_page_token: 'next' }))
    : new Response('Busy', { status: 429 }))
  await assert.rejects(queryLodash, (error) => {
    assert.equal(error.kind, 'http')
    assert.equal(error.status, 429)
    assert.equal(error.complete, false)
    assert.deepEqual(error.requests.map((record) => record.status), [200, 429])
    assert.equal(JSON.parse(error.requests[0].responseBody).vulns[0].id, 'SYNTHETIC-1')
    return true
  })
})

test('single pagination rejects repeated tokens rather than looping or claiming completion', async (t) => {
  mockResponses(t, [{ next_page_token: 'repeat' }, { next_page_token: 'repeat' }])
  await assert.rejects(queryLodash, { kind: 'pagination', status: 200, complete: false })
})

test('batch pagination also rejects repeated tokens for the same original query', async (t) => {
  mockResponses(t, [
    { results: [{ next_page_token: 'repeat' }] },
    { results: [{ next_page_token: 'repeat' }] },
  ])
  await assert.rejects(() => queryBatch([lodash]), { kind: 'pagination', status: 200, complete: false })
})

test('malformed page data cannot be mistaken for an empty successful result', async (t) => {
  mockResponses(t, [null, [], { vulns: 'wrong' }, { next_page_token: 123 }])
  for (let index = 0; index < 4; index++) {
    await assert.rejects(queryLodash, { kind: 'response', status: 200, complete: false })
  }
})

test('missing, mismatched, or malformed batch results reject rather than lose package associations', async (t) => {
  mockResponses(t, [{}, { results: [] }, { results: [null] }])
  for (let index = 0; index < 3; index++) {
    await assert.rejects(() => queryBatch([lodash]), { kind: 'response', status: 200, complete: false })
  }
})

test('invalid detail data is distinct from a JSON syntax error', async (t) => {
  mockResponses(t, [{}])
  await assert.rejects(() => getVulnerability('SYNTHETIC-1'), { kind: 'response', status: 200, complete: false })
})

test('unique endless page tokens stop at the request limit with incomplete metadata', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ next_page_token: `synthetic-${++calls}` })))
  await assert.rejects(queryLodash, (error) => {
    assert.equal(error.kind, 'pagination')
    assert.equal(error.complete, false)
    assert.equal(error.requests.length, 100)
    assert.match(error.message, /100-request/)
    return true
  })
  assert.equal(calls, 100)
})

test('large synthetic pages do not exceed JavaScript argument limits', async (t) => {
  const vulns = Array.from({ length: 150_000 }, (_, index) => ({ id: `SYNTHETIC-${index}` }))
  mockResponses(t, [{ vulns }, { results: [{ vulns }] }])
  assert.equal((await queryLodash()).data.vulns.length, vulns.length)
  assert.equal((await queryBatch([lodash])).data.results[0].vulns.length, vulns.length)
})
