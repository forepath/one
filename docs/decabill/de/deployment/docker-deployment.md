<!-- nav: Docker-Bereitstellung -->

# Docker-Bereitstellung

Anleitung für die Bereitstellung von Decabill in Containern mit Docker und Docker Compose.

## Übersicht

Die Bereitstellung mit Docker bietet:

- Isolierte Umgebungen für Abrechnungs-API, Worker und Frontends
- Einheitliche Abhängigkeiten (Postgres, Valkey, Mailhog)
- Reproduzierbare, produktionsnahe Stacks auf Entwicklerrechnern

## Voraussetzungen

- Docker 20.10 oder höher
- Docker Compose 2.0 oder höher

## Einrichtung mit Docker Compose

### Backend Billing Manager

```bash
cd apps/decabill/backend-billing-manager
docker compose up -d
```

Die `docker-compose.yaml` enthält:

- **postgres** PostgreSQL 16
- **valkey** Valkey 9 (Redis-kompatibel) mit Persistenz; Host-Port **6380** ist auf Container-Port **6379** abgebildet **backend-billing-manager** API (`QUEUE_ROLE=api`, Port **3200** einschließlich Socket.IO)
- **backend-billing-manager-scheduler** Registrierung der Koordinatoren (`QUEUE_ROLE=scheduler`)
- **backend-billing-manager-worker** Verarbeitung der Jobs (`QUEUE_ROLE=worker`)
- **mailhog** Lokales Abfangen von SMTP-Nachrichten für Rechnungs- und Erinnerungs-E-Mails

Volumes:

- `postgres_data` - Datenbankdateien
- `valkey_data` - AOF-Daten von Valkey
- `billing_file_data` - Gemeinsamer Dateispeicher unter `/data` (Struktur `customer/`, `supplier/`, `export/datev/`)
- `./provider-plugins` - Optionaler Mount für dynamische Provider-Plugins

Image: `ghcr.io/forepath/decabill-billing-api:latest`

### Frontend Billing Console

```bash
cd apps/decabill/frontend-billing-console
docker compose up -d
```

Image: `ghcr.io/forepath/decabill-billing-console-server:latest`

Standardport **4202**. Compose setzt `CSP_CONNECT_SRC_EXTRA=http://host.docker.internal:3200`, damit der Browser die Abrechnungs-API aus der Console im Container erreicht.

### Frontend Docs

```bash
cd apps/decabill/frontend-docs
docker compose up -d
```

Image: `ghcr.io/forepath/decabill-docs-server:latest`

Standardport **4201**.

## Container-Konfiguration

### Umgebungsvariablen

Konfigurieren Sie die Container des Billing Managers über `.env` oder `docker-compose.yaml`. Der gemeinsame Anker `x-backend-billing-manager-environment` führt alle unterstützten Variablen auf. Siehe **[Umgebungskonfiguration](./environment-configuration.md)**.

Beispielausschnitt für den API-Dienst:

```yaml
services:
  backend-billing-manager:
    environment:
      - DB_HOST=postgres
      - VALKEY_HOST=valkey
      - STATIC_API_KEY=your-api-key
      - CORS_ORIGIN=https://billing.example.com
      - QUEUE_ROLE=api
      - QUEUE_BULL_BOARD_ENABLED=true
      - QUEUE_BULL_BOARD_PASSWORD=strong-password
```

### Konfiguration der Frontend-Container

Die Server-Images der Frontends unterstützen eine Laufzeitkonfiguration über die Umgebungsvariable `CONFIG`:

```yaml
services:
  frontend-billing-console-server:
    environment:
      - CONFIG=https://config.example.com/decabill/billing.json
      - CONFIG_ALLOWED_HOSTS=config.example.com
      - CSP_ENFORCE=true
      - CSP_CONNECT_SRC_EXTRA=https://api.billing.example.com
      - PORT=4202
```

Ist `CONFIG` gesetzt, unterstützt der Frontend-Server zusätzlich die Härtungsvariablen, die unter **[Umgebungskonfiguration](./environment-configuration.md)** dokumentiert sind (`CONFIG_ALLOWED_HOSTS`, `CONFIG_FETCH_TIMEOUT_MS` und zugehörige Einstellungen).

Die Express-Server von Billing Console und Dokumentation unterstützen folgende CSP-Variablen:

- `CSP_ENFORCE` - Die CSP wird standardmäßig erzwungen; `false` sendet sie nur im Report-only-Modus
- `CSP_ALLOW_UNSAFE_EVAL` - `true` ergänzt `script-src` um `'unsafe-eval'` (standardmäßig aus)
- `CSP_CONNECT_SRC_EXTRA` - Zusätzliche Origins für `connect-src`; erforderlich für API-Origins, die nicht in der Laufzeit-`CONFIG` stehen (eine pauschale Freigabe für `https:` gibt es nicht mehr)
- `CSP_SCRIPT_SRC_EXTRA`, `CSP_STYLE_SRC_EXTRA`, `CSP_IMG_SRC_EXTRA`, `CSP_FONT_SRC_EXTRA`, `CSP_WORKER_SRC_EXTRA`, `CSP_FRAME_SRC_EXTRA`
- `CSP_FRAME_ANCESTORS` - Optionale vollständige Überschreibung von `frame-ancestors`

## Container bauen

```bash
# Billing API image
nx docker:api decabill-backend-billing-manager

# Billing console server image
nx docker:server decabill-frontend-billing-console

# Docs server image
nx docker:server decabill-frontend-docs
```

## Container-Sicherheit (Images)

Die eigenen Decabill-Images folgen einer gemeinsamen Härtungsgrundlage:

- **Nicht-Root**: Die Abrechnungs-API läuft als `decabill` (standardmäßig UID/GID **10001**), nachdem der Entrypoint die Rechte abgegeben hat. Die Server-Images der Frontends laufen als `node` (**1000**).
- **Secrets zur Laufzeit**: Datenbank, Stripe, Verschlüsselungsschlüssel und API-Schlüssel werden bei der Bereitstellung übergeben und nicht in die Images eingebaut.
- **Kein Docker-Socket**: Der Billing Manager hängt `/var/run/docker.sock` nicht ein (anders als Stacks zur Orchestrierung von Agenten).

Siehe **[Sicherheit der Container-Images](../security/container-images.md)**.

## Container ausführen

### Mit Docker Compose

```bash
docker compose up -d
docker compose logs -f
docker compose down
docker compose down -v   # removes volumes
```

### Startreihenfolge (Billing Manager)

1. Postgres und Valkey werden healthy
2. Der API-Container (`QUEUE_ROLE=api`) startet und führt die Migrationen aus
3. Worker und Scheduler starten, nachdem der Health-Check der API erfolgreich war

Worker und Scheduler setzen voraus, dass die Schemamigrationen bereits angewendet wurden.

## Health-Checks

Der Health-Check des Abrechnungs-API-Images ruft `http://localhost:3200/api/health` auf. In Compose erzwingt `depends_on` mit `service_healthy` die Startreihenfolge für die Worker- und Scheduler-Dienste.

## Bull Board

Im API-Container mit `QUEUE_BULL_BOARD_ENABLED=true`:

- URL: `http://localhost:3200/admin/queues` (nicht unter `/api`)
- HTTP-Basic-Authentifizierung: `QUEUE_BULL_BOARD_USERNAME` / `QUEUE_BULL_BOARD_PASSWORD`

Siehe **[Hintergrund-Jobs](./background-jobs.md)**.

## Logging

```bash
docker compose logs -f backend-billing-manager
docker compose logs --tail=100 backend-billing-manager-worker
```

## Weiterführende Dokumentation

- **[Systemanforderungen](./system-requirements.md)** CPU, Arbeitsspeicher und Speicherplatz je Rolle
- **[Lokale Entwicklung](./local-development.md)** Lokale Einrichtung
- **[Produktions-Checkliste](./production-checklist.md)** Produktive Bereitstellung
- **[Umgebungskonfiguration](./environment-configuration.md)** Umgebungsvariablen
- **[Hintergrund-Jobs](./background-jobs.md)** Queue-Rollen und Valkey

---

_Für die produktive Bereitstellung lesen Sie die [Produktions-Checkliste](./production-checklist.md)._
