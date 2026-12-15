/** Server-rendered pages for /oauth/authorize. Plain HTML: no client JS, nothing to hydrate. */

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

const STYLES = `
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;
    background:#f7f8fa;color:#1c1d1f;font:14px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,sans-serif}
  .card{width:100%;max-width:420px;background:#fff;border:1px solid #e4e7ec;border-radius:12px;padding:28px;
    box-shadow:rgba(28,40,64,.04) 0 2px 4px -1px}
  h1{margin:0 0 6px;font-size:20px;font-weight:600;letter-spacing:-.025em;line-height:1.25}
  p{margin:0;color:#505967}
  .muted{color:#6f7988;font-size:12.5px}
  ul{margin:18px 0;padding:0;list-style:none;border-top:1px solid #f0f1f3}
  li{padding:10px 0;border-bottom:1px solid #f0f1f3;display:flex;gap:10px;align-items:flex-start}
  li b{font-weight:600;color:#1c1d1f}
  .dot{width:6px;height:6px;border-radius:50%;background:#266df0;margin-top:8px;flex:none}
  label{display:flex;gap:10px;align-items:flex-start;cursor:pointer}
  input[type=checkbox]{margin-top:3px;accent-color:#266df0}
  .row{display:flex;gap:8px;margin-top:22px}
  button{flex:1;font:inherit;font-weight:600;font-size:13px;padding:10px 14px;border-radius:8px;cursor:pointer;border:1px solid #e4e7ec}
  .allow{background:#266df0;border-color:#266df0;color:#fff}
  .allow:hover{background:#407ff2}
  .deny{background:#fff;color:#1c1d1f}
  .deny:hover{background:#fafbfc}
  .host{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;color:#1c1d1f}
  .error{color:#d92d20}
`

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>${STYLES}</style></head>
<body><main class="card">${body}</main></body></html>`
}

export function consentPage(params: {
  clientName: string
  redirectHost: string
  operatorName: string
  requestedWrite: boolean
  /** Every authorization request parameter, echoed back as hidden fields */
  hidden: Record<string, string>
  csrf: string
}): string {
  const hidden = Object.entries({ ...params.hidden, csrf: params.csrf })
    .map(([k, v]) => `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(v)}">`)
    .join('')
  const name = escapeHtml(params.clientName)
  return layout(
    `Allow ${params.clientName} to access your CRM?`,
    `<h1>Allow ${name} to access your CRM?</h1>
<p>Signed in as ${escapeHtml(params.operatorName)}. ${name} will act for you through the CRM's MCP tools.</p>
<form method="post" action="/oauth/authorize">
${hidden}
<ul>
  <li><span class="dot"></span><span><b>Read</b> clients, deals, projects, notes and today's list</span></li>
  ${
    params.requestedWrite
      ? `<li><label><input type="checkbox" name="allow_write" value="1" checked>
         <span><b>Make changes</b>: create and update deals, clients, tasks, notes and invoices. Untick for read-only.</span></label></li>`
      : ''
  }
</ul>
<p class="muted">After you choose, you go back to <span class="host">${escapeHtml(params.redirectHost)}</span>.
You can disconnect it any time in Settings → API.</p>
<div class="row">
  <button class="deny" type="submit" name="decision" value="deny">Cancel</button>
  <button class="allow" type="submit" name="decision" value="allow" autofocus>Allow</button>
</div>
</form>`
  )
}

export function errorPage(message: string): string {
  return layout(
    'Cannot connect',
    `<h1>Cannot connect</h1><p class="error">${escapeHtml(message)}</p>
<p class="muted" style="margin-top:14px">Close this window and try adding the connector again.</p>`
  )
}
