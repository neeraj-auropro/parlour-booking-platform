// Go-live P1: write the parlour's details (scripts/launch-data.mjs) into a Firebase project ONCE.
//
//   node scripts/launch-seed.mjs --project <id> --dry-run    check the data, list what it would write (no sign-in)
//   node scripts/launch-seed.mjs --project <id>              the real project (docs/GO-LIVE.md, step 4)
//   node scripts/launch-seed.mjs --project demo-… --emulator the local emulators (the tests)
//
// It writes settings/parlour and the categories, services, packages and offers in launch-data.mjs, in one
// commit, and nothing else (no owner account, no bookings). Guards, all checked before any request:
//   - a real project only when launch-data.mjs says READY (no placeholders left);
//   - a demo- project only with --emulator, and --emulator only with a demo- project;
//   - the data passes the checks the owner's screens pass (firestore.rules), so the app can read and edit it;
//   - if the project already has any parlour data it writes nothing, unless --force. --force replaces only
//     the seed's own documents (same IDs) and the WHOLE settings/parlour; documents the owner added are kept.
//     Each write also carries "must not exist yet" without --force, so a race can't overwrite either.
//
// Access: the Firebase CLI's own login, at run time only (`firebase login`, done by the person). The token
// comes from the pinned CLI (scripts/launch-token.mjs), goes through a pipe and is never printed or saved.
// No key or token is ever in the repository. The emulator uses its own admin token instead.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const FIREBASE_TOOLS = 'firebase-tools@15.38.1' // the same CLI as scripts/emulators.mjs
const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const PROJECT_ID = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/
const DOC_ID = /^[A-Za-z0-9_-]{1,64}$/
const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const SLOT_STEPS = [5, 10, 15, 20, 30, 60]
const COLLECTIONS = ['categories', 'services', 'packages', 'offers']

/** The command line, or an error naming what is wrong. */
export function parseArgs(argv) {
  const out = {
    project: '',
    emulator: false,
    force: false,
    dryRun: false,
    tokenCheck: false,
    data: undefined,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--project' || a === '--data') {
      const v = argv[++i]
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value`)
      out[a.slice(2)] = v
    } else if (a === '--emulator') out.emulator = true
    else if (a === '--force') out.force = true
    else if (a === '--dry-run') out.dryRun = true
    else if (a === '--token-check') out.tokenCheck = true
    else throw new Error(`unknown argument ${a}`)
  }
  if (!out.project) throw new Error('--project <id> is required (the Firebase project ID)')
  return out
}

/** Why this target must not be written, or undefined. `ready`: the data holds no placeholders (or nothing is written). */
export function targetRefusal({ project, emulator, ready }) {
  if (!PROJECT_ID.test(project)) return `"${project}" is not a Firebase project ID (6–30 of a–z, 0–9 and -).`
  const demo = project.startsWith('demo-')
  if (demo && !emulator)
    return `"${project}" is a demo project: it only exists in the emulators. Add --emulator.`
  if (!demo && emulator) return `--emulator only runs against a demo- project (got "${project}").`
  if (!demo && !ready)
    return 'scripts/launch-data.mjs still holds placeholders (READY is false). Fill it in from the details form first.'
  return undefined
}

// ---- checks: the same limits as firestore.rules (validService, validPackage, validRules, …) ----

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi
const isText = (v, lo, hi) => typeof v === 'string' && v.trim().length >= lo && v.length <= hi
/** End of `date`'s day in parlour time (+05:30): its next midnight, as an instant (C-074, home/offers.ts). */
const lastDayEnd = (date) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + 1) - 330 * 60_000)
}
const isDate = (v) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const [y, m, d] = v.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
}

/** Every problem in the launch data, each starting with where it is; [] when all is well. */
export function checkLaunchData(data, now) {
  const problems = []
  const bad = (where, what) => problems.push(`${where}: ${what}`)
  const onlyKeys = (where, o, allowed, required = allowed) => {
    if (o === null || typeof o !== 'object' || Array.isArray(o))
      return bad(where, 'must be an object') ?? false
    for (const k of Object.keys(o)) if (!allowed.includes(k)) bad(where, `unknown field "${k}"`)
    for (const k of required) if (!(k in o)) bad(`${where}.${k}`, 'missing')
    return true
  }

  const s = data.settings
  const SETTINGS = ['name', 'tagline', 'area', 'whatsapp', 'timezone', 'hours', 'breaks', 'rules', 'capacity']
  if (onlyKeys('settings', s, SETTINGS)) {
    if (!isText(s.name, 1, 45)) bad('settings.name', '1–45 characters')
    if (!isText(s.tagline, 1, 40)) bad('settings.tagline', '1–40 characters')
    if (!isText(s.area, 1, 60)) bad('settings.area', '"Locality, City", 1–60 characters')
    if (typeof s.whatsapp !== 'string' || !/^\+91 ?\d{5} ?\d{5}$/.test(s.whatsapp))
      bad('settings.whatsapp', '+91 and the 10-digit number, like +91 90000 00000')
    if (s.timezone !== 'Asia/Kolkata') bad('settings.timezone', 'must be Asia/Kolkata (the app assumes it)')
    if (onlyKeys('settings.hours', s.hours, DAYS))
      for (const day of DAYS) {
        const h = s.hours[day]
        if (h === null || !(day in s.hours)) continue // a missing day is reported above
        const ok =
          typeof h === 'object' &&
          Object.keys(h).sort().join() === 'close,open' &&
          TIME.test(h.open) &&
          TIME.test(h.close) &&
          h.open < h.close
        if (!ok) bad(`settings.hours.${day}`, 'null (closed) or { open, close } as HH:MM, open before close')
      }
    const b = s.breaks
    const breakOk = (x) =>
      x &&
      typeof x === 'object' &&
      Object.keys(x).sort().join() === 'end,start' &&
      TIME.test(x.start) &&
      TIME.test(x.end) &&
      x.start < x.end
    if (!Array.isArray(b) || b.length > 1 || (b.length === 1 && !breakOk(b[0])))
      bad('settings.breaks', '[] or one { start, end } as HH:MM, start before end')
    const RULES = [
      'windowDays',
      'minNoticeHours',
      'slotStepMinutes',
      'requestExpiryHours',
      'cancelCutoffHours',
    ]
    if (onlyKeys('settings.rules', s.rules, RULES)) {
      const r = s.rules
      if (!isInt(r.windowDays, 1, 60)) bad('settings.rules.windowDays', 'a whole number 1–60')
      if (!isInt(r.minNoticeHours, 0, 72)) bad('settings.rules.minNoticeHours', 'a whole number 0–72')
      if (!SLOT_STEPS.includes(r.slotStepMinutes))
        bad('settings.rules.slotStepMinutes', `one of ${SLOT_STEPS.join(', ')}`)
      if (!isInt(r.requestExpiryHours, 1, 72)) bad('settings.rules.requestExpiryHours', 'a whole number 1–72')
      if (!isInt(r.cancelCutoffHours, 0, 72)) bad('settings.rules.cancelCutoffHours', 'a whole number 0–72')
    }
    if (!isInt(s.capacity, 1, 20)) bad('settings.capacity', 'a whole number 1–20 (C-001)')
  }
  const step = SLOT_STEPS.includes(s?.rules?.slotStepMinutes) ? s.rules.slotStepMinutes : 15

  const list = (name, required, optional, each) => {
    const items = data[name]
    if (!Array.isArray(items)) return bad(name, 'must be a list') ?? []
    const seen = new Set()
    items.forEach((item, i) => {
      const where = `${name}[${String(i)}]`
      if (!onlyKeys(where, item, ['id', ...required, ...optional], ['id', ...required])) return
      if (typeof item.id !== 'string' || !DOC_ID.test(item.id))
        bad(`${where}.id`, '1–64 of A–Z, a–z, 0–9, _ and -')
      else if (seen.has(item.id)) bad(`${where}.id`, `duplicate "${item.id}"`)
      seen.add(item.id)
      each(item, where)
    })
    return items
  }
  const order = (item, where) => {
    if (!isInt(item.order, 0, Number.MAX_SAFE_INTEGER)) bad(`${where}.order`, 'a whole number, 0 or more')
  }
  const categoryIds = new Set(
    list('categories', ['name', 'order'], [], (c, where) => {
      if (typeof c.name !== 'string' || c.name.length < 1 || c.name.length > 40)
        bad(`${where}.name`, '1–40 characters')
      order(c, where)
    }).map((c) => c?.id),
  )
  const serviceIds = new Set(
    list(
      'services',
      ['categoryId', 'name', 'minutes', 'price', 'order', 'visible'],
      ['description'],
      (v, where) => {
        if (!categoryIds.has(v.categoryId))
          bad(`${where}.categoryId`, `no category "${String(v.categoryId)}"`)
        if (typeof v.name !== 'string' || v.name.length < 1 || v.name.length > 60)
          bad(`${where}.name`, '1–60 characters')
        if (!isInt(v.minutes, 1, 720) || v.minutes % step !== 0)
          bad(`${where}.minutes`, `a whole number 1–720 and a multiple of the slot step (${String(step)})`)
        if (!isInt(v.price, 1, 100_000)) bad(`${where}.price`, 'whole rupees 1–100000')
        if ('description' in v && !isText(v.description, 1, 120))
          bad(`${where}.description`, '1–120 characters')
        if (typeof v.visible !== 'boolean') bad(`${where}.visible`, 'true or false')
        order(v, where)
      },
    ).map((v) => v?.id),
  )
  list('packages', ['name', 'price', 'serviceIds', 'order', 'visible'], [], (p, where) => {
    if (typeof p.name !== 'string' || p.name.length < 1 || p.name.length > 60)
      bad(`${where}.name`, '1–60 characters')
    if (!isInt(p.price, 1, 500_000)) bad(`${where}.price`, 'whole rupees 1–500000')
    const ids = p.serviceIds
    if (!Array.isArray(ids) || ids.length < 2 || ids.length > 10 || !ids.every((id) => serviceIds.has(id)))
      bad(`${where}.serviceIds`, '2–10 IDs of the services above')
    if (typeof p.visible !== 'boolean') bad(`${where}.visible`, 'true or false')
    order(p, where)
  })
  list('offers', ['title', 'lastDay'], [], (o, where) => {
    if (typeof o.title !== 'string' || o.title.length < 1 || o.title.length > 60)
      bad(`${where}.title`, '1–60 characters')
    if (!isDate(o.lastDay)) bad(`${where}.lastDay`, 'a date as YYYY-MM-DD')
    else if (lastDayEnd(o.lastDay).getTime() <= now.getTime())
      bad(`${where}.lastDay`, `${o.lastDay} is already over`)
  })
  return problems
}

// ---- writes, in the Firestore REST format ----

/** A JavaScript value as a Firestore REST value. */
export function toValue(v) {
  if (v === null) return { nullValue: null }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (typeof v === 'string') return { stringValue: v }
  if (v instanceof Date) return { timestampValue: v.toISOString() }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } }
  return { mapValue: { fields: toFields(v) } }
}
const toFields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toValue(v)]))

/** The commit's writes under `root` (projects/<id>/databases/(default)/documents). Without force, none may exist yet. */
export function toWrites(data, root, { force }) {
  const docs = [
    ['settings/parlour', data.settings],
    ...data.categories.map(({ id, ...c }) => [`categories/${id}`, c]),
    ...data.services.map(({ id, ...v }) => [`services/${id}`, v]),
    ...data.packages.map(({ id, ...p }) => [`packages/${id}`, p]),
    ...data.offers.map(({ id, title, lastDay }) => [`offers/${id}`, { title, endsAt: lastDayEnd(lastDay) }]),
  ]
  return docs.map(([p, fields]) => ({
    update: { name: `${root}/${p}`, fields: toFields(fields) },
    ...(force ? {} : { currentDocument: { exists: false } }),
  }))
}

// ---- running it ----

/** An access token from the Firebase CLI's own login (scripts/launch-token.mjs), or an error. Never printed. */
function cliAccessToken(project) {
  const helper = path.join(HERE, 'launch-token.mjs')
  // `project` passed PROJECT_ID above, and the helper's path is quoted: nothing else reaches the shell.
  const r = spawnSync(`npx -y -p ${FIREBASE_TOOLS} node "${helper}" ${project}`, {
    cwd: ROOT,
    shell: true,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const token = /^TOKEN (\S+)$/m.exec(r.stdout ?? '')?.[1]
  if (r.status !== 0 || !token)
    throw new Error(
      'No access token from the Firebase CLI. Sign in yourself first with `firebase login` ' +
        `(npx ${FIREBASE_TOOLS} login), with an account that owns the project.`,
    )
  return token
}

async function request(url, token, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  })
  const body = await res.json().catch(() => ({}))
  return { status: res.status, ok: res.ok, body }
}

/** What parlour data the project already has: settings/parlour and each collection with any document. */
async function existingData(api, root, token) {
  const found = []
  const settings = await request(`${api}/${root}/settings/parlour`, token)
  if (settings.ok) found.push('settings/parlour')
  else if (settings.status !== 404)
    throw new Error(`reading settings/parlour: ${JSON.stringify(settings.body)}`)
  for (const c of COLLECTIONS) {
    const r = await request(`${api}/${root}/${c}?pageSize=1`, token)
    if (!r.ok) throw new Error(`reading ${c}: ${JSON.stringify(r.body)}`)
    if (r.body.documents?.length) found.push(c)
  }
  return found
}

const counts = (d) =>
  `settings/parlour, ${String(d.categories.length)} categories, ${String(d.services.length)} services, ` +
  `${String(d.packages.length)} packages, ${String(d.offers.length)} offers`

async function main(argv) {
  const opts = parseArgs(argv)
  const data = await import(opts.data ? pathToFileURL(path.resolve(opts.data)).href : './launch-data.mjs')
  const refusal = targetRefusal({ ...opts, ready: data.READY === true || opts.dryRun || opts.tokenCheck })
  if (refusal) throw new Error(refusal)

  if (opts.tokenCheck) {
    cliAccessToken(opts.project)
    console.log('Got an access token from the Firebase CLI login (not shown). Nothing was read or written.')
    return
  }
  const problems = checkLaunchData(data, new Date())
  if (problems.length) throw new Error(`launch data:\n  ${problems.join('\n  ')}`)
  if (opts.dryRun) {
    console.log(`Dry run for ${opts.project}: the data passes every check. It would write ${counts(data)}:`)
    for (const w of toWrites(data, '', opts)) console.log(`  ${w.update.name.slice(1)}`)
    return
  }

  let api, token
  if (opts.emulator) {
    const host = process.env.FIRESTORE_EMULATOR_HOST
    if (!host) throw new Error('FIRESTORE_EMULATOR_HOST is not set: start the emulators (npm run emulators).')
    api = `http://${host}/v1`
    token = 'owner' // the emulator's admin token
  } else {
    api = 'https://firestore.googleapis.com/v1'
    token = cliAccessToken(opts.project)
  }
  const root = `projects/${opts.project}/databases/(default)/documents`
  const existing = await existingData(api, root, token)
  if (existing.length && !opts.force)
    throw new Error(
      `${opts.project} already has data (${existing.join(', ')}). Nothing was written. ` +
        "Run again with --force to replace the seed's own documents and the WHOLE settings/parlour document " +
        "(fields typed there by hand are lost); the owner's other documents are kept.",
    )
  const r = await request(`${api}/${root}:commit`, token, {
    method: 'POST',
    body: JSON.stringify({ writes: toWrites(data, root, opts) }),
  })
  if (!r.ok) throw new Error(`nothing was written: ${JSON.stringify(r.body)}`)
  console.log(`Wrote ${opts.project}: ${counts(data)}${opts.force ? ' (--force)' : ''}.`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`launch-seed: ${e instanceof Error ? e.message : String(e)}`)
    process.exit(1)
  })
}
