// Production server for the browser tests, on a database that is emptied on every run.
import { execSync } from 'node:child_process'
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
// Absolute, because the standalone server changes into its own directory
const db = path.join(root, 'data', 'e2e.db')

mkdirSync(path.dirname(db), { recursive: true })
for (const suffix of ['', '-journal', '-shm', '-wal']) rmSync(db + suffix, { force: true })

Object.assign(process.env, {
  DATABASE_URL: `file:${db.replaceAll('\\', '/')}`,
  AUTH_SECRET: '',
  PUBLIC_URL: '',
  PORT: process.argv[2] ?? '3200',
  HOSTNAME: 'localhost',
})

// CI has just built the app
if (!process.env.E2E_SKIP_BUILD) execSync('node node_modules/next/dist/bin/next build', { cwd: root, stdio: 'inherit' })

const standalone = path.join(root, '.next', 'standalone')
cpSync(path.join(root, 'public'), path.join(standalone, 'public'), { recursive: true })
cpSync(path.join(root, '.next', 'static'), path.join(standalone, '.next', 'static'), { recursive: true })

await import(new URL('../.next/standalone/server.js', import.meta.url).href)
