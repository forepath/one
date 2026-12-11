<!-- nav: Docker-Bereitstellung -->

# Docker-Bereitstellung

Anleitung zur containerisierten Bereitstellung von Agenstra mit Docker und Docker Compose.

## Übersicht

Eine Docker-Bereitstellung bietet:

- Isolierte Umgebungen
- Einfache Skalierung
- Einheitliche Bereitstellungen
- Vereinfachte Verwaltung von Abhängigkeiten

## Voraussetzungen

- Docker 20.10 oder höher
- Docker Compose 2.0 oder höher

## Einrichtung mit Docker Compose

### Backend Agent Controller

```bash
cd apps/agenstra/backend-agent-controller
docker compose up -d
```

Die Datei `docker-compose.yaml` enthält:

- Container für die PostgreSQL-Datenbank
- API-Container des Agent Controllers
- Konfiguration der Umgebungsvariablen
- Volume-Mounts für die dauerhafte Datenspeicherung
- Optionalen Mount `./provider-plugins` für [dynamische Provider-Plugins](../features/dynamic-provider-plugins.md) (`DYNAMIC_PROVIDER_PLUGIN_PATH`)

### Backend Agent Manager

```bash
cd apps/agenstra/backend-agent-manager
docker compose up -d
```

Die Datei `docker-compose.yaml` enthält:

- Container für die PostgreSQL-Datenbank
- API-Container des Agent Managers
- Mount des Docker-Sockets (für Agent-Container)
- Konfiguration der Umgebungsvariablen
- Optionalen Mount `./provider-plugins` für [dynamische Provider-Plugins](../features/dynamic-provider-plugins.md)

### Frontend Agent Console

```bash
cd apps/agenstra/frontend-agent-console
docker compose up -d
```

Die Datei `docker-compose.yaml` enthält:

- Nginx-Server-Container
- Gebaute Frontend-Anwendung
- Konfiguration der Umgebungsvariablen

## Container-Konfiguration

### Umgebungsvariablen

Konfigurieren Sie die Container über Umgebungsvariablen in `docker-compose.yaml`:

```yaml
services:
  api:
    environment:
      - DB_HOST=postgres
      - DB_PORT=5432
      - DB_USERNAME=postgres
      - DB_PASSWORD=postgres
      - DB_DATABASE=agent_controller
      - STATIC_API_KEY=your-api-key
      - CORS_ORIGIN=https://agenstra.com
      - RATE_LIMIT_ENABLED=true
```

### Verwaltung von Volumes

Dauerhafte Datenspeicherung:

```yaml
volumes:
  postgres_data:
    driver: local
```

### Netzwerkkonfiguration

Netzwerk der Container:

```yaml
networks:
  default:
    driver: bridge
```

## Container bauen

### API-Container bauen

```bash
# Agent Controller
nx docker:api agenstra-backend-agent-controller

# Agent Manager
nx docker:api agenstra-backend-agent-manager
```

### Frontend-Container bauen

```bash
nx docker:server agenstra-frontend-agent-console
```

### Konfiguration des Frontend-Containers

Frontend-Container unterstützen eine Laufzeitkonfiguration über die Umgebungsvariable `CONFIG`:

```yaml
services:
  frontend:
    environment:
      - CONFIG=https://config.example.com/agenstra/landingpage.json
      # Production hardening (recommended):
      # - CONFIG_ALLOWED_HOSTS=config.example.com
      # - CONFIG_FETCH_TIMEOUT_MS=10000
      # - CONFIG_FETCH_MAX_BYTES=262144
      - PORT=4100
```

Die Variable `CONFIG` gibt die URL einer JSON-Konfigurationsdatei an, die zur Laufzeit abgerufen und mit den Standardwerten aus dem Build zusammengeführt wird. So konfigurieren Sie Frontend-Anwendungen, ohne die Container neu zu bauen.

Ist `CONFIG` gesetzt, unterstützt der Frontend-Server außerdem folgende optionale Variablen zur Härtung:

- `CONFIG_ALLOWED_HOSTS` - Kommagetrennte Erlaubnisliste der Hostnamen für `CONFIG` (Produktion: Pflicht, wenn `CONFIG` gesetzt ist; außerhalb der Produktion bei nicht gesetztem/leerem Wert: alle erlaubt = bisheriges Verhalten; `*` erlaubt alle; nicht empfohlen)
- `CONFIG_ALLOW_INSECURE_HTTP` - Erlaubt bei `true` `http://`-URLs für `CONFIG` in der Produktion (Standard: `false`)
- `CONFIG_ALLOW_INTERNAL_HOST` - Erlaubt bei `true` `CONFIG`-Ziele, die private oder Loopback-Adressen verwenden bzw. darauf auflösen (Standard: `false`, nicht empfohlen)
- `CONFIG_FETCH_TIMEOUT_MS` - Timeout für den Abruf in Millisekunden (Standard: `10000`)
- `CONFIG_FETCH_MAX_BYTES` - Maximale Antwortgröße in Byte (Standard: `262144` = 256 KiB)
- `CONFIG_JSON_MAX_DEPTH` - Maximale Durchlauftiefe im JSON beim Zählen der Schlüssel (Standard: `12`)
- `CONFIG_JSON_MAX_KEYS` - Maximale Gesamtzahl an JSON-Schlüsseln (Standard: `512`)

Die Express-Server der Frontends (Agent Console, Portal, Docs) unterstützen außerdem:

- `CSP_ENFORCE` - Standardmäßig wird `Content-Security-Policy` erzwungen; setzen Sie während der Validierung `false`, um `Content-Security-Policy-Report-Only` zu senden.
- `CSP_ALLOW_UNSAFE_EVAL` - `true` ergänzt `'unsafe-eval'` in `script-src` (Standard: aus).
- `CSP_DEFAULT_SRC_EXTRA` - Zusätzliche Origins, die an `default-src` angehängt werden (gleiche Regeln für die URL-Liste wie bei `CSP_CONNECT_SRC_EXTRA`).
- `CSP_BASE_URI_EXTRA` - Zusätzliche Origins, die an `base-uri` angehängt werden (gleiche Regeln für die URL-Liste).
- **`script-src`** `'self'` plus eine Nonce pro Antwort, die in das ausgelieferte HTML eingefügt wird (kein `'unsafe-inline'` / `'unsafe-eval'`). Verwenden Sie `CSP_SCRIPT_SRC_EXTRA` für Skript-Hosts von Drittanbietern (z. B. `https://www.googletagmanager.com` für GTM in einer Konsole); Landingpages und Docs erlauben Google Tag Manager bereits (die Landingpages zusätzlich Cloudflare Turnstile).
- **`connect-src`** `'self'`, die Origins aller URLs in der Laufzeit-`CONFIG`, die Skript-Hosts und `CSP_CONNECT_SRC_EXTRA` (jeweils mit ihrem `ws(s)`- / `http(s)`-Gegenstück). Es gibt kein pauschales `https:` / `wss:`: API-Origins, die nicht in `CONFIG` stehen, müssen in `CSP_CONNECT_SRC_EXTRA` aufgeführt werden (z. B. `http://host.docker.internal:3100`).
- `CSP_CONNECT_SRC_EXTRA` - Komma- oder leerzeichengetrennte URLs; aus jeder wird ein Origin. Beispiel: `CSP_CONNECT_SRC_EXTRA=http://host.docker.internal:3100`
- `CSP_SCRIPT_SRC_EXTRA` - Zusätzliche Origins, die an `script-src` und `connect-src` angehängt werden (gleiche Regeln für die URL-Liste wie bei `CSP_CONNECT_SRC_EXTRA`).
- `CSP_WORKER_SRC_EXTRA`, `CSP_STYLE_SRC_EXTRA`, `CSP_IMG_SRC_EXTRA`, `CSP_FONT_SRC_EXTRA`, `CSP_FRAME_SRC_EXTRA` - Gleiches Muster für `worker-src`, `style-src`, `img-src`, `font-src` bzw. `frame-src`.
- `CSP_FRAME_ANCESTORS` - Optionale vollständige Überschreibung von CSP `frame-ancestors` (Standard `'none'`). Siehe [Umgebungskonfiguration](./environment-configuration.md).

## Container ausführen

### Mit Docker Compose (empfohlen)

```bash
# Start all services
docker compose up -d

# View logs
docker compose logs -f

# Stop services
docker compose down

# Stop and remove volumes
docker compose down -v
```

### Direkt mit Docker

```bash
# Run agent controller
docker run -d \
  --name agent-controller \
  -p 3100:3100 \
  -e DB_HOST=postgres \
  -e STATIC_API_KEY=your-api-key \
  backend-agent-controller:api

# Run agent manager (with Docker socket)
docker run -d \
  --name agent-manager \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -p 3000:3000 \
  -e DB_HOST=postgres \
  -e STATIC_API_KEY=your-api-key \
  backend-agent-manager:api

# Run frontend agent console (optional per-deployment CONFIG with nested console section)
docker run -d \
  --name frontend-agent-console \
  -p 4100:4100 \
  frontend-agent-console:server
```

## Mount des Docker-Sockets

**Wichtig**: Der Agent-Manager (und der Agent-Controller, wenn er Workloads startet) benötigt Zugriff auf den Docker-Socket, um Agent-Container zu verwalten:

```yaml
volumes:
  - /var/run/docker.sock:/var/run/docker.sock
```

Damit kann der Container mit dem Docker-Daemon des Hosts kommunizieren. Beschränken Sie, wer auf den Daemon des Hosts zugreifen darf; das Einbinden des Sockets verleiht weitreichende Rechte auf dem Host.

### Container-Sicherheit (Images)

Die eigenen Images folgen einer gemeinsamen Härtungsbasis:

- **Nicht-Root**: Die **Anwendungsprozesse** von API und Worker laufen als `agenstra` (standardmäßig UID/GID **10001**), nachdem der Entrypoint die Rechte abgegeben hat. Images der Frontend-Server laufen als `node` (**1000**). Die Billing-API von Decabill nutzt dasselbe Muster mit dem Benutzer `decabill`.
- **Secrets zur Laufzeit**: Verlassen Sie sich bei Datenbanken, OIDC / SAML oder API-Schlüsseln nicht auf Standardwerte aus `ENV` in den Images; setzen Sie die Variablen in Compose oder Ihrem Orchestrator.
- **Keine sudoers**: Entrypoints dürfen für den Bootstrap als root starten (`chown`, Abgleich der GID des Docker-Sockets) und wechseln dann per `runuser` / `sg` zu `agenstra`. Siehe **[Sicherheit der Container-Images](../security/container-images.md#rechtemodell-kein-sudo)**.
- **Agent-Volumes**: Daten pro Agent liegen auf dem Host unter `/opt/agents/{uuid}`; gemeinsamer schreibgeschützter Kontext unter `/opt/agents` → `/opt/workspace`. Legen Sie `/opt/agents` nach Möglichkeit mit einer Eigentümerschaft an, die zu UID **10001** passt.
- **GID des Docker-Sockets**: Die API-Images von Manager und Controller deklarieren `ARG DOCKER_GID=995` und gleichen die Gruppe `docker` im Container beim Start an die GID des eingebundenen Sockets an. Weicht die Gruppe `docker` Ihres Hosts ab, bauen Sie neu mit `--build-arg DOCKER_GID=$(stat -c '%g' /var/run/docker.sock)` oder stellen Sie sicher, dass der Standardwert zu Ihrem Host passt.
- **Koordinierte Upgrades**: Aktualisieren Sie die Images von Manager-API und Worker gemeinsam auf denselben Release-Tag, wenn sich Benutzer oder Mount-Pfade ändern.

Siehe **[Sicherheit der Container-Images](../security/container-images.md)** und **[Betriebliche Härtung (Container-Images)](../security/operational-hardening.md#container-images-docker)**.

## Health Checks

Die Container enthalten Health Checks:

```yaml
healthcheck:
  test: ['CMD', 'curl', '-f', 'http://localhost:3100/health']
  interval: 30s
  timeout: 10s
  retries: 3
```

## Logging

Container-Logs anzeigen:

```bash
# All services
docker compose logs -f

# Specific service
docker compose logs -f api

# Last 100 lines
docker compose logs --tail=100 api
```

## Weiterführende Dokumentation

- **[Systemanforderungen](./system-requirements.md)** CPU, Arbeitsspeicher und Festplatte je Rolle
- **[Lokale Entwicklung](./local-development.md)** Lokale Einrichtung
- **[Produktions-Checkliste](./production-checklist.md)** Produktivbereitstellung
- **[Umgebungskonfiguration](./environment-configuration.md)** Umgebungsvariablen

---

_Für die Produktivbereitstellung siehe die [Produktions-Checkliste](./production-checklist.md)._
