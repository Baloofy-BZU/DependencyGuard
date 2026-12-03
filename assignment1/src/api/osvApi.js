const BASE_URL = 'https://api.osv.dev/v1'
const REQUEST_TIMEOUT_MS = 30_000
const MAX_REQUESTS_PER_OPERATION = 100

function apiError(kind, message, requests = [], cause) {
  const error = new Error(message, { cause })
  error.kind = kind
  error.status = requests.at(-1)?.status ?? null
  error.requests = requests
  error.complete = false
  return error
}

function requiredString(value, label) {
  if (typeof value !== 'string' || !value.trim() || !value.isWellFormed()) {
    throw apiError('validation', `${label} must be a non-empty, well-formed string.`)
  }
  return value.trim()
}

function packageQuery(name, ecosystem, version) {
  return {
    package: {
      name: requiredString(name, 'name'),
      ecosystem: requiredString(ecosystem, 'ecosystem'),
    },
    version: requiredString(version, 'version'),
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

async function request(path, method, body, requests, queryIndexes = []) {
  if (requests.length >= MAX_REQUESTS_PER_OPERATION) {
    throw apiError('pagination', 'The 100-request pagination limit was reached; results are incomplete.', requests)
  }
  const controller = new AbortController()
  const started = performance.now()
  const record = {
    url: `${BASE_URL}${path}`,
    method,
    queryIndexes,
    requestHeaders: body === undefined ? {} : { 'Content-Type': 'application/json' },
    requestBody: body === undefined ? null : JSON.stringify(body),
    startedAt: new Date().toISOString(),
    durationMs: null,
    status: null,
    statusText: null,
    responseHeaders: {},
    responseBody: null,
  }
  requests.push(record)
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let response

  try {
    response = await fetch(record.url, {
      method,
      headers: record.requestHeaders,
      body: record.requestBody ?? undefined,
      signal: controller.signal,
    })
    record.status = response.status
    record.statusText = response.statusText
    record.responseHeaders = Object.fromEntries(response.headers)
    record.responseBody = await response.text()

    if (!response.ok) {
      throw apiError('http', `OSV returned HTTP ${response.status}.`, requests)
    }

    try {
      return JSON.parse(record.responseBody)
    } catch (cause) {
      throw apiError('json', 'OSV returned invalid JSON.', requests, cause)
    }
  } catch (cause) {
    if (cause.kind) throw cause
    // An HTTP error remains an HTTP error even if its body cannot be read.
    if (response && !response.ok) {
      throw apiError('http', `OSV returned HTTP ${response.status}.`, requests, cause)
    }
    if (controller.signal.aborted) {
      throw apiError('timeout', 'OSV request timed out after 30 seconds.', requests, cause)
    }
    throw apiError('network', 'OSV request failed. Check the network and browser CORS messages.', requests, cause)
  } finally {
    clearTimeout(timer)
    record.durationMs = Math.round(performance.now() - started)
  }
}

function readPage(data, seenTokens, requests) {
  if (!isObject(data) || (data.vulns != null && !Array.isArray(data.vulns))) {
    throw apiError('response', 'OSV returned an invalid vulnerability page.', requests)
  }
  const token = data.next_page_token ?? ''
  if (typeof token !== 'string') {
    throw apiError('response', 'OSV returned an invalid page token.', requests)
  }
  if (token && seenTokens.has(token)) {
    throw apiError('pagination', 'OSV repeated a page token; results are incomplete.', requests)
  }
  if (token) seenTokens.add(token)
  return { vulns: data.vulns ?? [], token }
}

function completed(data, requests) {
  return { data, status: requests.at(-1).status, requests, complete: true }
}

export async function queryPackage(name, ecosystem, version) {
  let query = packageQuery(name, ecosystem, version)
  const requests = []
  const vulns = []
  const seenTokens = new Set()

  while (true) {
    const data = await request('/query', 'POST', query, requests)
    const page = readPage(data, seenTokens, requests)
    for (const vulnerability of page.vulns) vulns.push(vulnerability)
    if (!page.token) return completed({ vulns }, requests)
    query = { ...query, page_token: page.token }
  }
}

export async function getVulnerability(id) {
  const identifier = requiredString(id, 'id')
  // URL parsers normalize these path segments even after encodeURIComponent.
  if (identifier === '.' || identifier === '..') {
    throw apiError('validation', 'id must not be a dot path segment.')
  }
  const requests = []
  const data = await request(`/vulns/${encodeURIComponent(identifier)}`, 'GET', undefined, requests)
  if (!isObject(data) || typeof data.id !== 'string' || !data.id.trim()) {
    throw apiError('response', 'OSV returned an invalid vulnerability record.', requests)
  }
  return completed(data, requests)
}

export async function queryBatch(packages) {
  if (!Array.isArray(packages) || packages.length === 0) {
    throw apiError('validation', 'packages must be a non-empty array.')
  }
  let pending = Array.from(packages, (item, index) => {
    if (!isObject(item)) {
      throw apiError('validation', `packages[${index}] must be an object.`)
    }
    return {
      query: packageQuery(item.name, item.ecosystem, item.version),
      index,
      seenTokens: new Set(),
    }
  })
  const requests = []
  const results = packages.map(() => ({ vulns: [] }))

  while (pending.length > 0) {
    const data = await request('/querybatch', 'POST', {
      queries: pending.map((item) => item.query),
    }, requests, pending.map((item) => item.index))

    if (!isObject(data) || !Array.isArray(data.results) || data.results.length !== pending.length) {
      throw apiError('response', 'OSV batch results do not match the requested queries.', requests)
    }

    const nextPending = []
    pending.forEach((item, position) => {
      const page = readPage(data.results[position], item.seenTokens, requests)
      for (const vulnerability of page.vulns) results[item.index].vulns.push(vulnerability)
      if (page.token) {
        nextPending.push({ ...item, query: { ...item.query, page_token: page.token } })
      }
    })
    pending = nextPending
  }

  return completed({ results }, requests)
}
