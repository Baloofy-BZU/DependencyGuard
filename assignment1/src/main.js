import './style.css'
import { queryPackage, queryBatch, getVulnerability } from './api/osvApi.js'
import { ECOSYSTEMS, MAX_FILE_BYTES, MAX_BATCH_SIZE, validatePackage, deduplicatePackages, parseDependencyFile } from './utils/dependencyParser.js'
import { normalizeRecords } from './utils/vulnerabilityUtils.js'
import { loadSession, saveSession, clearSession } from './utils/session.js'
import { element, emptyState, table, renderResults, renderDetails } from './ui/render.js'
import { renderInspector } from './ui/inspector.js'

const state = {
  session: null, packages: [], busy: false, generation: 0,
  results: { single: null, batch: null }, exchanges: [], history: [], completed: 0, latest: null,
}
const pages = {
  overview: ['Overview', 'A clear view of your dependency analysis.'],
  single: ['Single Package Scan', 'Inspect the known vulnerabilities in one exact package release.'],
  batch: ['Batch Dependency Scan', 'Review multiple packages with one coordinated scan.'],
  inspector: ['API Inspector', 'Explore the actual HTTP exchanges behind your results.'],
  about: ['About DependencyGuard', 'The project, the data, and the boundaries of this demonstration.'],
}
const byId = (id) => document.getElementById(id)
const mobile = window.matchMedia('(max-width: 880px)')
let detailRequest = 0
let detailReturnKey = ''

function status(mode, value, kind) {
  const node = byId(`${mode}-status`)
  node.textContent = value
  node.dataset.state = kind
}

function setBusy(busy) {
  state.busy = busy
  byId('application').querySelectorAll('fieldset').forEach((fieldset) => { fieldset.disabled = busy })
}

function errorMessage(error) {
  const statuses = error.requests?.map((request) => request.status === null ? 'No HTTP status' : `HTTP ${request.status}`).join(', ')
  return `${statuses ? `${statuses} — ` : ''}${error.kind ? `${error.kind}: ` : ''}${error.message}`
}

function packageLabel(pkg) {
  return `${pkg.name} ${pkg.version} (${pkg.ecosystem})`
}

function formPackage(form) {
  const data = new FormData(form)
  return validatePackage({ name: data.get('name'), ecosystem: data.get('ecosystem'), version: data.get('version') })
}

function updateMenu(open = false) {
  byId('primary-navigation').hidden = mobile.matches && !open
  byId('menu-toggle').setAttribute('aria-expanded', String(mobile.matches && open))
}

function showPage(focus = true) {
  if (!state.session) return
  const hash = location.hash.slice(1)
  const route = Object.hasOwn(pages, hash) ? hash : 'overview'
  if (hash !== route) history.replaceState(null, '', `#${route}`)
  document.querySelectorAll('[data-page]').forEach((page) => { page.hidden = page.dataset.page !== route })
  document.querySelectorAll('[data-route]').forEach((link) => {
    if (link.dataset.route === route) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  })
  byId('page-title').textContent = pages[route][0]
  byId('page-description').textContent = pages[route][1]
  byId('breadcrumb').textContent = pages[route][0]
  document.title = `${pages[route][0]} · DependencyGuard`
  updateMenu()
  if (focus) byId('page-title').focus()
}

function showSession(session, persisted = true) {
  state.session = session
  byId('welcome-screen').hidden = Boolean(session)
  byId('application').hidden = !session
  document.querySelector('.skip-link').href = session ? '#page-title' : '#display-name'
  if (!session) {
    document.title = 'Welcome · DependencyGuard'
    return
  }
  byId('session-name').textContent = session.displayName
  byId('session-avatar').textContent = Array.from(session.displayName)[0].toUpperCase()
  byId('session-notice').hidden = persisted
  byId('session-notice').textContent = persisted ? '' : 'Browser storage is unavailable. This demo works for now, but the display name will not be restored after reload.'
  showPage()
}

function refreshResults(mode) {
  byId(`${mode}-filter-status`).textContent = renderResults(byId(`${mode}-results`), state.results[mode], {
    search: byId(`${mode}-search`).value, severity: byId(`${mode}-severity`).value,
  }, mode, openDetails)
}

function refreshOverview() {
  byId('metric-scans').textContent = state.completed
  byId('metric-packages').textContent = state.latest?.packageCount ?? '—'
  byId('metric-records').textContent = state.latest?.recordCount ?? '—'
  byId('metric-requests').textContent = state.exchanges.length
  byId('nav-request-count').textContent = state.exchanges.length
  byId('inspector-count').textContent = `${state.exchanges.length} exchanges`
  const recent = byId('recent-scans')
  recent.replaceChildren()
  if (!state.history.length) {
    recent.append(emptyState('Your first scan starts here', 'Scan a package or import a dependency file. Only your actual scan attempts will appear here.'))
    return
  }
  const grid = table(['Scan', 'Packages', 'Records', 'Status', 'Started'], 'Recent scan attempts', 'recent-table')
  for (const scan of state.history) {
    const row = element('tr')
    const outcome = element('td')
    outcome.append(element('span', scan.success ? 'Complete' : 'Incomplete', `badge${scan.success ? '' : ' error'}`))
    row.append(element('td', scan.mode === 'single' ? 'Single package' : 'Batch scan'),
      element('td', scan.packages.map(packageLabel).join(', ')), element('td', scan.recordCount ?? '—'), outcome,
      element('td', new Date(scan.startedAt).toLocaleString()))
    grid.body.append(row)
  }
  recent.append(grid.wrap)
}

function captureRequests(requests, operation) {
  if (!requests?.length) return
  requests.forEach((record, index) => state.exchanges.push({ record, operation, page: index + 1, pages: requests.length }))
  state.exchanges.sort((a, b) => Date.parse(a.record.startedAt) - Date.parse(b.record.startedAt))
  renderInspector(byId('request-history'), state.exchanges)
  refreshOverview()
}

async function trackedRequest(operation, action, generation) {
  try {
    const result = await action()
    if (generation === state.generation) captureRequests(result.requests, operation)
    return result
  } catch (error) {
    if (generation === state.generation) captureRequests(error.requests, operation)
    throw error
  }
}

function rememberScan(mode, packages, startedAt, recordCount = null) {
  const success = recordCount !== null
  state.history.unshift({ mode, packages, startedAt, recordCount, success })
  state.history = state.history.slice(0, 10)
  if (success) {
    state.completed++
    state.latest = { packageCount: packages.length, recordCount }
  }
  refreshOverview()
}

async function scan(mode, packages) {
  if (state.busy || !state.session) return
  const generation = state.generation
  const startedAt = new Date().toISOString()
  state.results[mode] = null
  byId(`${mode}-results`).replaceChildren()
  byId(`${mode}-filter-status`).textContent = ''
  status(mode, `Scanning ${packages.length} package(s)… Waiting for all result pages.`, 'loading')
  setBusy(true)
  try {
    const result = await trackedRequest(mode === 'single' ? 'Single package scan' : 'Batch dependency scan', () => mode === 'single'
      ? queryPackage(packages[0].name, packages[0].ecosystem, packages[0].version)
      : queryBatch(packages), generation)
    if (generation !== state.generation) return
    if (!result.complete) throw new Error('OSV results are incomplete.')
    const rows = mode === 'single' ? [result.data] : result.data.results
    if (!Array.isArray(rows) || rows.length !== packages.length) throw new Error('OSV results do not match the submitted packages.')
    state.results[mode] = rows.map((row, index) => ({ pkg: packages[index], records: normalizeRecords(row?.vulns) }))
    refreshResults(mode)
    const count = state.results[mode].reduce((total, group) => total + group.records.length, 0)
    const statuses = result.requests.map((request) => `HTTP ${request.status}`).join(', ')
    status(mode, `${statuses} — Scan complete for ${packages.length} package(s): ${count} vulnerability record(s).${mode === 'batch' ? ' Load details for full summaries and severity.' : ''}`, count ? 'success' : 'empty')
    rememberScan(mode, packages, startedAt, count)
    console.log('OSV scan response:', result)
    console.log('Vulnerability records:', count)
  } catch (error) {
    if (generation !== state.generation) return
    state.results[mode] = null
    byId(`${mode}-results`).replaceChildren()
    status(mode, `Scan incomplete; no complete results are displayed. ${errorMessage(error)}`, 'error')
    rememberScan(mode, packages, startedAt)
    console.error('OSV scan failed:', error)
  } finally {
    if (generation === state.generation) setBusy(false)
  }
}

async function openDetails({ record, pkg, mode, groupIndex, recordIndex, key }) {
  const generation = state.generation
  const requestId = ++detailRequest
  detailReturnKey = key
  const dialog = byId('detail-dialog')
  byId('detail-title').textContent = record.id
  byId('detail-package').textContent = packageLabel(pkg)
  byId('detail-status').textContent = 'Loading full vulnerability details…'
  byId('detail-body').replaceChildren()
  if (!dialog.open) dialog.showModal()
  try {
    const result = await trackedRequest(`Vulnerability details: ${record.id}`, () => getVulnerability(record.id), generation)
    if (generation !== state.generation || requestId !== detailRequest || !dialog.open) return
    if (!result.complete || result.data.id !== record.id) throw new Error('OSV returned incomplete or mismatched details.')
    byId('detail-body').replaceChildren(renderDetails(result.data, pkg))
    byId('detail-status').textContent = `HTTP ${result.status} — Details loaded.`
    const group = state.results[mode]?.[groupIndex]
    if (group && packageLabel(group.pkg) === packageLabel(pkg) && group.records[recordIndex]?.id === record.id) {
      group.records[recordIndex] = result.data
      refreshResults(mode)
    }
  } catch (error) {
    if (generation === state.generation && requestId === detailRequest && dialog.open) {
      byId('detail-status').textContent = `Details unavailable. Close and select Details to retry. ${errorMessage(error)}`
    }
  }
}

function updateQueue(packages) {
  state.packages = packages
  const list = byId('package-queue')
  list.replaceChildren()
  packages.forEach((pkg, index) => {
    const item = element('li')
    item.append(element('span', packageLabel(pkg)))
    const remove = element('button', 'Remove', 'quiet')
    remove.type = 'button'
    remove.setAttribute('aria-label', `Remove ${packageLabel(pkg)}`)
    remove.addEventListener('click', () => {
      if (!state.busy) updateQueue(state.packages.filter((item, position) => position !== index))
    })
    item.append(remove)
    list.append(item)
  })
  if (!packages.length) list.append(element('li', 'No packages queued. Add a package or import a file.', 'field-help'))
  byId('queue-count').textContent = `${packages.length} / ${MAX_BATCH_SIZE} unique packages queued.`
  state.results.batch = null
  refreshResults('batch')
  status('batch', 'Review the package queue, then start a scan.', 'idle')
}

function mergeQueue(packages) {
  const merged = deduplicatePackages([...state.packages, ...packages])
  if (merged.length > MAX_BATCH_SIZE) throw new Error(`The queue limit is ${MAX_BATCH_SIZE} unique packages. Nothing was added.`)
  const added = merged.length - state.packages.length
  updateQueue(merged)
  return added
}

function resetWorkspace() {
  state.generation++ // Ignore late results from work started before logout.
  detailRequest++
  detailReturnKey = ''
  byId('detail-dialog').close()
  state.results = { single: null, batch: null }
  state.exchanges = []
  state.history = []
  state.completed = 0
  state.latest = null
  setBusy(false)
  byId('single-form').reset()
  byId('batch-add-form').reset()
  byId('dependency-file').value = ''
  byId('import-report').replaceChildren()
  byId('detail-body').replaceChildren()
  for (const id of ['detail-title', 'detail-package', 'detail-status']) byId(id).textContent = ''
  for (const mode of ['single', 'batch']) {
    byId(`${mode}-search`).value = ''
    byId(`${mode}-severity`).value = 'all'
    refreshResults(mode)
  }
  updateQueue([])
  status('single', 'Ready to scan. Results will appear below.', 'idle')
  renderInspector(byId('request-history'), [])
  refreshOverview()
}

for (const prefix of ['single', 'batch']) {
  ECOSYSTEMS.forEach((ecosystem) => {
    const option = element('option', ecosystem)
    option.value = ecosystem
    byId(`${prefix}-ecosystem`).append(option)
  })
  byId(`${prefix}-search`).addEventListener('input', () => refreshResults(prefix))
  byId(`${prefix}-severity`).addEventListener('change', () => refreshResults(prefix))
}

byId('login-form').addEventListener('submit', (event) => {
  event.preventDefault()
  try {
    const { session, persisted } = saveSession(byId('display-name').value)
    byId('login-status').textContent = ''
    showSession(session, persisted)
  } catch (error) {
    byId('login-status').textContent = error.message
    byId('display-name').focus()
  }
})
byId('guest-login').addEventListener('click', () => {
  const { session, persisted } = saveSession('Guest', true)
  byId('login-status').textContent = ''
  showSession(session, persisted)
})
byId('logout').addEventListener('click', () => {
  const cleared = clearSession()
  state.session = null
  resetWorkspace()
  showSession(null)
  byId('session-name').textContent = ''
  byId('session-avatar').textContent = ''
  byId('login-form').reset()
  byId('login-status').textContent = cleared ? 'Demo session ended. Workspace data has been cleared.' : 'Workspace cleared, but browser storage could not be cleared. Clear this site’s storage to remove the saved display name.'
  history.replaceState(null, '', '#overview')
  byId('display-name').focus()
})

document.querySelectorAll('[data-route]').forEach((link) => link.addEventListener('click', (event) => {
  event.preventDefault()
  if (location.hash === `#${link.dataset.route}`) showPage()
  else location.hash = link.dataset.route
}))
window.addEventListener('hashchange', () => showPage())
mobile.addEventListener('change', () => updateMenu())
byId('menu-toggle').addEventListener('click', () => updateMenu(byId('menu-toggle').getAttribute('aria-expanded') !== 'true'))
byId('close-details').addEventListener('click', () => byId('detail-dialog').close())
byId('detail-dialog').addEventListener('close', () => {
  detailRequest++
  if (state.session && detailReturnKey) {
    const button = document.querySelector(`[data-detail-key="${detailReturnKey}"]`)
    if (button) button.focus()
    else byId('page-title').focus()
  }
})

byId('single-form').addEventListener('submit', (event) => {
  event.preventDefault()
  if (state.busy || !state.session) return
  try { void scan('single', [formPackage(event.currentTarget)]) }
  catch (error) {
    state.results.single = null
    byId('single-results').replaceChildren()
    byId('single-filter-status').textContent = ''
    status('single', error.message, 'error')
  }
})
byId('batch-add-form').addEventListener('submit', (event) => {
  event.preventDefault()
  if (state.busy || !state.session) return
  try {
    const added = mergeQueue([formPackage(event.currentTarget)])
    status('batch', added ? 'Package added. Review the queue before scanning.' : 'That exact package is already queued; duplicate skipped.', 'idle')
  } catch (error) { status('batch', error.message, 'error') }
})
byId('scan-batch').addEventListener('click', () => {
  if (!state.packages.length) {
    status('batch', 'Add at least one package before scanning.', 'error')
    return
  }
  void scan('batch', state.packages.map((pkg) => ({ ...pkg })))
})
byId('clear-batch').addEventListener('click', () => {
  if (!state.busy) {
    updateQueue([])
    byId('import-report').replaceChildren()
  }
})
byId('dependency-file').addEventListener('change', async (event) => {
  const input = event.currentTarget
  const file = input.files[0]
  if (!file || state.busy || !state.session) return
  const generation = state.generation
  const report = byId('import-report')
  report.replaceChildren(element('p', 'Reading dependency file locally…'))
  setBusy(true)
  try {
    if (file.size > MAX_FILE_BYTES) throw new Error('Dependency files must be no larger than 2 MiB. Nothing was imported.')
    const text = await file.text()
    if (generation !== state.generation) return
    const parsed = parseDependencyFile(text, file.name)
    const added = mergeQueue(parsed.packages)
    report.replaceChildren(element('p', `${added} package(s) added; ${parsed.duplicates + parsed.packages.length - added} duplicate(s) skipped; ${parsed.skipped.length} unsupported or overridden entry/entries skipped.`), element('p', parsed.note, 'field-help'))
    if (parsed.skipped.length) {
      const details = element('details')
      details.append(element('summary', 'Review skipped dependencies'))
      const list = element('ul')
      parsed.skipped.forEach((item) => list.append(element('li', `${item.entry}: ${item.reason}`)))
      details.append(list)
      report.append(details)
    }
    if (!parsed.packages.length) report.append(element('p', 'No supported exact dependency versions were found in this file.'))
  } catch (error) {
    if (generation === state.generation) report.replaceChildren(element('p', `Import failed: ${error.message} The existing queue is unchanged.`))
  } finally {
    if (generation === state.generation) {
      input.value = ''
      setBusy(false)
    }
  }
})

resetWorkspace()
updateMenu()
showSession(loadSession())
