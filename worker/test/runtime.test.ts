// FND-008 AC-2 on the real Workers runtime (workerd via `wrangler dev`), locally (C-010: deploying
// needs the person's Cloudflare account). Starts the Worker with a VERSION and calls /health.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const WORKER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
let proc: ChildProcess | undefined

function stop() {
  if (!proc?.pid) return
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'])
  else proc.kill('SIGTERM')
  proc = undefined
}

afterAll(stop)

async function waitForHealth(url: string, ms: number) {
  const until = Date.now() + ms
  for (;;) {
    try {
      const res = await fetch(url)
      if (res.ok) return res
    } catch {
      // not listening yet
    }
    if (Date.now() > until) throw new Error(`${url} did not answer within ${String(ms)} ms`)
    await new Promise((r) => setTimeout(r, 500))
  }
}

// A port nothing is listening on, so the test can never talk to a stale Worker from an earlier run.
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      srv.close(() => {
        resolve(port)
      })
    })
  })
}

describe('worker runtime', () => {
  it('AC-2: the Workers runtime serves /health with the version', async () => {
    const PORT = await freePort()
    const wrangler = path.join(WORKER, 'node_modules', 'wrangler', 'bin', 'wrangler.js')
    proc = spawn(
      process.execPath,
      [
        wrangler,
        'dev',
        '--port',
        String(PORT),
        '--ip',
        '127.0.0.1',
        '--var',
        'VERSION:runtime-check',
        '--log-level',
        'error',
      ],
      { cwd: WORKER, stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: 'true' } },
    )
    const res = await waitForHealth(`http://127.0.0.1:${String(PORT)}/health`, 90_000)
    expect(await res.json()).toEqual({ ok: true, version: 'runtime-check' })
    const denied = await fetch(`http://127.0.0.1:${String(PORT)}/api/whoami`)
    expect(denied.status).toBe(401)
  }, 120_000)
})
