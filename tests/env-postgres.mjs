// The PostgreSQL tests drop every table, so the database has to be named on purpose:
// DATABASE_URL is never used.
const url = process.env.TEST_POSTGRES_URL
if (!url) throw new Error('Set TEST_POSTGRES_URL to a PostgreSQL database that may be emptied')
process.env.DATABASE_URL = url
