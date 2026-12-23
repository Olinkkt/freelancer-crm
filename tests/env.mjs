// Tests wipe tables, so `pnpm test` always runs on its own database,
// whatever DATABASE_URL is set to in the shell.
process.env.DATABASE_URL = 'file:./data/test.db'
