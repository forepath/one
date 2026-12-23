import { parseManifest, type TemplateManifest } from './manifest';
import type { ValueContext } from './values';

export const WEB_MANIFEST = `
apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: shop
version: 1.2.0
appVersion: "2.0"
env:
  - key: DB_PASSWORD
    secret: true
    generate: { length: 24, charset: alnum }
  - key: ADMIN_EMAIL
    type: email
    required: true
  - key: PUBLIC_URL
    value: "\${http.web.url}"
  - key: DB_HOST
    value: "\${dep.postgres.HOST}"
  - key: DB_PASS
    value: "\${dep.postgres.PASSWORD}"
  - key: MODE
    type: enum
    default: small
    options: [{ value: small }, { value: large }]
  - key: LARGE_ONLY
    when: { key: MODE, equals: large }
    required: true
ports:
  - { name: api, service: web, target: 8080, hostPort: 18080, default: private }
http:
  - { name: web, service: web, port: 8080 }
dependencies:
  - name: postgres
    app: postgres
    version: ">=1.0.0 <2.0.0"
    bundled: { services: [db], volumes: [db_data] }
    provides:
      HOST: { bundled: "\${host.db}", app: "\${app.outputs.HOST}" }
      PASSWORD: { bundled: "\${env.DB_PASSWORD}", app: "\${app.outputs.PASSWORD}" }
outputs:
  - { key: URL, value: "\${http.web.url}" }
`;

export const WEB_COMPOSE = `
services:
  web:
    image: ghcr.io/acme/shop:2.0
    environment:
      DB_HOST: \${DB_HOST}
      DB_PASSWORD: \${DB_PASS}
      PUBLIC_URL: \${PUBLIC_URL}
    depends_on: [db]
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_PASSWORD: \${DB_PASSWORD}
    volumes:
      - db_data:/var/lib/postgresql/data
volumes:
  db_data: {}
`;

export function webManifest(): TemplateManifest {
  return parseManifest(WEB_MANIFEST);
}

export function webContext(overrides: Partial<ValueContext> = {}): ValueContext {
  return {
    install: { id: 'inst-1', name: 'shop', project: 'as-shop' },
    service: { fqdn: 'abc.spirde.com', hostname: 'abc', ipv4: '203.0.113.5', ipv6: '' },
    http: { web: { fqdn: 'shop.abc.spirde.com' } },
    ports: { api: { mode: 'private', hostPort: 18080, address: '' } },
    dependencies: { postgres: { mode: 'bundled' } },
    platform: { acmeEmail: '' },
    ...overrides,
  };
}
