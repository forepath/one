import { renderMcpOAuthPage } from './mcp-oauth-page.utils';

describe('renderMcpOAuthPage', () => {
  it('tells whether the sign-in worked', () => {
    expect(renderMcpOAuthPage(true, 'Done')).toContain(
      '<h1 class="ok">MCP authentication successful</h1>\n  <p>Done</p>',
    );
    expect(renderMcpOAuthPage(false, 'No')).toContain('<title>MCP authentication failed</title>');
  });

  it('shows messages of other providers as text', () => {
    expect(renderMcpOAuthPage(false, '<script>x</script>')).toContain('<p>&lt;script&gt;x&lt;/script&gt;</p>');
  });
});
