export const dynamic = 'force-static'

/**
 * This script runs on the CRM's own origin, so it could use the operator's session.
 * The hash makes the browser refuse anything but this exact file. New version:
 * curl -sL <url> | openssl dgst -sha384 -binary | openssl base64 -A
 */
const SCALAR_URL = 'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.75.0/dist/browser/standalone.js'
const SCALAR_HASH = 'sha384-xgelKlDcc+BYp0O+ZYzFesLnWCgGpEbXVVZWNQT6WyZYygN01tbEMygnjPXb5OPI'

const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  `script-src 'unsafe-inline' ${SCALAR_URL}`,
  "style-src 'unsafe-inline'",
  "font-src 'self' data: https://fonts.scalar.com",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src blob:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

/** Public API reference rendered by Scalar from /api/v1/openapi.json */
export async function GET() {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Freelancer CRM API</title>
  </head>
  <body>
    <script id="api-reference" data-url="/api/v1/openapi.json"></script>
    <script>
      document.getElementById('api-reference').dataset.configuration = JSON.stringify({
        theme: 'default',
        hideDownloadButton: false,
        defaultHttpClient: { targetKey: 'shell', clientKey: 'curl' },
        authentication: { preferredSecurityScheme: 'bearerAuth' },
      })
    </script>
    <script src="${SCALAR_URL}" integrity="${SCALAR_HASH}" crossorigin="anonymous"></script>
  </body>
</html>`
  return new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': CONTENT_SECURITY_POLICY },
  })
}
