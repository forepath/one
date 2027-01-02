/** Page that the browser shows after the sign-in. `message` can come from another provider. */
export function renderMcpOAuthPage(success: boolean, message: string): string {
  const title = success ? 'MCP authentication successful' : 'MCP authentication failed';
  const safeMessage = message.replace(/</g, '&lt;').replace(/>/g, '&gt;');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 2rem; color: #1a1a1a; }
    .ok { color: #0f5132; }
    .err { color: #842029; }
  </style>
</head>
<body>
  <h1 class="${success ? 'ok' : 'err'}">${title}</h1>
  <p>${safeMessage}</p>
</body>
</html>`;
}
