import { element, emptyState, formatPayload, jsonView } from './render.js'

export function describeRequest(record) {
  const url = new URL(record.url)
  return {
    baseUrl: `${url.origin}/v1`,
    endpoint: url.pathname.startsWith('/v1/') ? url.pathname.slice(3) : url.pathname,
    status: record.status === null ? 'No HTTP status' : `HTTP ${record.status}`,
    duration: record.durationMs === null ? 'Unavailable' : `${record.durationMs} ms`,
  }
}

export function renderInspector(container, exchanges) {
  container.replaceChildren()
  if (!exchanges.length) {
    container.append(emptyState('No API requests yet', 'Run a scan or open vulnerability details. Actual requests and responses will appear here.'))
    return
  }
  for (const exchange of [...exchanges].reverse()) {
    const { record, operation, page, pages } = exchange
    const view = describeRequest(record)
    const section = element('details', undefined, 'panel exchange')
    const summary = element('summary')
    summary.append(element('span', record.method, `method${record.method === 'GET' ? ' get' : ''}`),
      element('code', view.endpoint, 'exchange-path'), element('span', view.status), element('span', view.duration, 'field-help'))
    section.append(summary, element('p', `${operation} · Request ${page} of ${pages} in this operation`, 'field-help'))
    const metadata = element('dl', undefined, 'exchange-meta')
    for (const [label, value] of [
      ['Method', record.method], ['Base URL', view.baseUrl], ['Endpoint path', view.endpoint],
      ['Request URL', record.url], ['Started at (UTC)', record.startedAt],
      ['HTTP status', view.status], ['Status text', record.statusText || 'Not supplied'],
      ['Application duration', view.duration],
      ['Original batch indexes', record.queryIndexes.length ? record.queryIndexes.join(', ') : 'Not a batch request'],
    ]) metadata.append(element('dt', label), element('dd', value))
    section.append(metadata)
    section.append(element('p', 'Request headers are application-set only. Response headers are the subset available to Fetch; browser-managed or CORS-hidden headers are unavailable here.', 'field-help'))
    section.append(jsonView('Application-set request headers', record.requestHeaders))
    section.append(record.requestBody === null ? element('p', 'No request body.', 'field-help') : jsonView('Request body (JSON)', record.requestBody))
    section.append(jsonView('Browser-accessible response headers', record.responseHeaders))
    if (record.responseBody === null) section.append(element('p', 'No response body was available.', 'field-help'))
    else section.append(jsonView(formatPayload(record.responseBody).isJson ? 'Response body (JSON)' : 'Response body (not valid JSON)', record.responseBody))
    container.append(section)
  }
}
