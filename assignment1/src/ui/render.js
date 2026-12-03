import { vulnerabilityView } from '../utils/vulnerabilityUtils.js'

export function element(tag, value, className) {
  const node = document.createElement(tag)
  if (value !== undefined) node.textContent = value
  if (className) node.className = className
  return node
}

export function emptyState(title, description) {
  const node = element('div', undefined, 'empty-state')
  node.append(element('h3', title), element('p', description))
  return node
}

export function formatPayload(value) {
  if (typeof value !== 'string') return { text: JSON.stringify(value, null, 2), isJson: true }
  try {
    return { text: JSON.stringify(JSON.parse(value), null, 2), isJson: true }
  } catch {
    return { text: value, isJson: false }
  }
}

export function jsonView(label, value) {
  const formatted = formatPayload(value)
  const section = element('details', undefined, 'json-view')
  section.append(element('summary', label))
  const copy = element('button', 'Copy', 'secondary copy-button')
  copy.type = 'button'
  copy.setAttribute('aria-label', `Copy ${label}`)
  const message = element('span', '', 'copy-status')
  message.setAttribute('role', 'status')
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(formatted.text)
      message.textContent = 'Copied.'
    } catch {
      message.textContent = 'Clipboard unavailable. Select and copy the text below.'
    }
  })
  const pre = element('pre', formatted.text)
  pre.tabIndex = 0
  section.append(copy, message, pre)
  return section
}

export function table(headings, label, className = '') {
  const wrap = element('div', undefined, 'table-wrap')
  wrap.tabIndex = 0
  wrap.setAttribute('role', 'region')
  wrap.setAttribute('aria-label', label)
  const node = element('table', undefined, className)
  const head = element('thead')
  const row = element('tr')
  headings.forEach((heading) => {
    const cell = element('th', heading)
    cell.scope = 'col'
    row.append(cell)
  })
  head.append(row)
  const body = element('tbody')
  node.append(head, body)
  wrap.append(node)
  return { wrap, body }
}

export function renderResults(container, groups, filter, mode, onDetails) {
  container.replaceChildren()
  if (!groups) {
    container.append(emptyState('No scan results yet', 'Run a scan to view actual OSV vulnerability records.'))
    return ''
  }
  let shown = 0
  const total = groups.reduce((count, group) => count + group.records.length, 0)
  const search = filter.search.trim().toLowerCase()
  for (const [groupIndex, group] of groups.entries()) {
    const { pkg, records } = group
    const rows = records.map((record, recordIndex) => ({ record, recordIndex, view: vulnerabilityView(record, pkg) })).filter(({ view }) => {
      const matchesSearch = [pkg.name, pkg.ecosystem, pkg.version, view.id, view.summary, ...view.aliases].join(' ').toLowerCase().includes(search)
      const matchesSeverity = filter.severity === 'all' || (filter.severity === 'unknown' ? view.severity === 'Unknown' : view.severity !== 'Unknown')
      return matchesSearch && matchesSeverity
    })
    if (!rows.length && (records.length || search || filter.severity !== 'all')) continue
    const section = element('section', undefined, 'package-result')
    const heading = element('div', undefined, 'package-heading')
    const info = element('div')
    info.append(element('h2', pkg.name), element('p', `${pkg.ecosystem} · Exact version ${pkg.version}`))
    heading.append(info, element('span', `${records.length} record(s)`, 'tag neutral'))
    section.append(heading)
    if (!records.length) {
      section.append(emptyState('No vulnerability records returned', 'OSV returned no records for this version. This does not guarantee security.'))
    } else {
      const grid = table(['Vulnerability ID', 'Summary', 'Severity / vector', 'Published', 'Action'], `Vulnerability records for ${pkg.name}`, 'records-table')
      for (const { record, recordIndex, view } of rows) {
        const row = element('tr')
        row.append(element('td', view.id, 'record-id'), element('td', view.summary, 'record-summary'),
          element('td', view.severity, `severity${view.severity === 'Unknown' ? ' unknown' : ''}`), element('td', view.published))
        const action = element('td')
        const button = element('button', 'Details', 'secondary detail-button')
        button.type = 'button'
        button.dataset.detailKey = `${mode}-${groupIndex}-${recordIndex}`
        button.setAttribute('aria-label', `View details for ${view.id} in ${pkg.name}`)
        button.addEventListener('click', () => onDetails({ record, pkg, mode, groupIndex, recordIndex, key: button.dataset.detailKey }))
        action.append(button)
        row.append(action)
        grid.body.append(row)
      }
      section.append(grid.wrap)
    }
    shown += rows.length
    container.append(section)
  }
  if (!container.childElementCount) container.append(emptyState('No matching records', 'Try another search or change the severity filter.'))
  return `Showing ${shown} of ${total} vulnerability records. Record counts are not unique vulnerability counts.`
}

function detailList(parent, title, items, emptyText) {
  parent.append(element('h3', title))
  if (!items.length) {
    parent.append(element('p', emptyText))
    return
  }
  const list = element('ul')
  items.forEach((item) => list.append(element('li', item)))
  parent.append(list)
}

export function renderDetails(record, pkg) {
  const view = vulnerabilityView(record, pkg)
  const content = element('div', undefined, 'record-details')
  content.append(element('h3', view.summary), element('p', `Reported severity / vector: ${view.severity}`), element('p', `Published: ${view.published}`))
  if (view.withdrawn) content.append(element('p', `Withdrawn record: ${view.withdrawn}`, 'notice'))
  content.append(element('p', view.details, 'description'))
  detailList(content, 'Aliases', view.aliases, 'No aliases supplied. This does not prove that this record describes a unique issue.')
  if (!view.hasAffectedPackage) content.append(element('p', 'No matching affected-package information was supplied for this package.'))
  detailList(content, 'Explicitly affected versions', view.versions, 'No explicit version list supplied; inspect the ranges below.')
  detailList(content, 'Affected ranges', view.ranges, 'No matching ranges supplied.')
  content.append(element('p', 'Introduced 0 means before any version; fixed is excluded, last_affected is included, and limit is an exclusive bound, not a fix.', 'field-help'))
  detailList(content, 'Reported fixes for this package and record', view.fixes, 'No fix supplied for this package and record.')
  content.append(element('p', 'Fixes may belong to different release branches. They are not a universal upgrade recommendation.', 'field-help'))
  content.append(element('h3', 'References'), element('p', 'Only approved HTTPS publishers are linked. Other references are shown as text. Linked content is not independently verified.', 'field-help'))
  const references = element('ul')
  for (const ref of view.references) {
    const item = element('li')
    if (ref.href) {
      const link = element('a', `${ref.type}: ${ref.url}`)
      link.href = ref.href
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.referrerPolicy = 'no-referrer'
      item.append(link)
    } else item.textContent = `${ref.type}: ${ref.url} (not an approved link)`
    references.append(item)
  }
  content.append(view.references.length ? references : element('p', 'No references supplied.'), jsonView('Full OSV record (JSON)', record))
  return content
}
