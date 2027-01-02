import { buildDecabillBillingScriptFromRequest } from './decabill-billing-config.utils';
import { buildDecabillBillingNginxConfig } from './decabill-billing-nginx.utils';

describe('decabill-billing-nginx.utils', () => {
  it('serves console, API and settings with the given certificate', () => {
    const config = buildDecabillBillingScriptFromRequest({}, 'host', 'example.com');
    const nginx = buildDecabillBillingNginxConfig(config, { name: "it's" }, '/ssl/server.crt', '/ssl/server.key');

    expect(nginx).toContain('server_name host.example.com;');
    expect(nginx).toContain('ssl_certificate /ssl/server.crt;');
    expect(nginx).toContain('ssl_certificate_key /ssl/server.key;');
    expect(nginx).toContain('proxy_pass http://decabill-billing-console-server:4202;');
    expect(nginx).toContain('proxy_pass http://decabill-billing-api:3200;');
    expect(nginx).toContain('location /config.json');
    expect(nginx).not.toContain("it's");
  });
});
