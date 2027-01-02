import { buildAgentControllerScriptFromRequest } from './agent-controller-config.utils';
import { buildAgentControllerNginxConfig } from './agent-controller-nginx.utils';

describe('agent-controller-nginx.utils', () => {
  it('serves console, API and settings with the given certificate', () => {
    const config = buildAgentControllerScriptFromRequest({}, 'host', 'example.com');
    const nginx = buildAgentControllerNginxConfig(config, { name: "it's" }, '/ssl/server.crt', '/ssl/server.key');

    expect(nginx).toContain('server_name host.example.com;');
    expect(nginx).toContain('ssl_certificate /ssl/server.crt;');
    expect(nginx).toContain('ssl_certificate_key /ssl/server.key;');
    expect(nginx).toContain('proxy_pass http://agent-console-server:4100;');
    expect(nginx).toContain('proxy_pass http://agent-controller-api:3100;');
    expect(nginx).toContain('location /config.json');
    expect(nginx).not.toContain("it's");
  });
});
