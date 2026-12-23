import { expect, test } from './helpers'

test('pages are sent with a policy that keeps scripts and data in the app', async ({ request }) => {
  const app = (await request.get('/')).headers()['content-security-policy']
  expect(app).toContain("connect-src 'self'")
  expect(app).toContain("frame-ancestors 'none'")
  expect(app).not.toContain('unsafe-eval')

  const docs = await request.get('/api/docs')
  expect(docs.headers()['content-security-policy']).toContain("default-src 'none'")
  expect(await docs.text()).toContain('integrity="sha384-')
})
