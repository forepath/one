<!-- nav: Systemanforderungen -->

# Systemanforderungen

Hardware- und Softwareanforderungen für den Betrieb der Decabill-Komponenten in Entwicklung und Produktion. Die Werte sind **Ausgangspunkte** für die Kapazitätsplanung; passen Sie die Limits anhand der in Ihrer Umgebung beobachteten CPU-Last, des Arbeitsspeichers und der Queue-Tiefe an.

## Übersicht

Decabill verteilt die Backend-Arbeit auf **Queue-Rollen** (`api`, `worker`, `scheduler`), die alle aus einem Billing-Manager-Image stammen. Die Billing Console ist ein schlanker Express-SSR-Server. PostgreSQL, Valkey und **OpenSearch** sind für jede Backend-Bereitstellung erforderlich.

Typischer Aufbau in der Produktion:

```mermaid
graph TB
    subgraph "Frontend-Hosts"
        BC[Billing Console]
    end

    subgraph "API-Host"
        API[Billing Manager API<br/>QUEUE_ROLE=api]
    end

    subgraph "Worker-Hosts"
        WRK[Billing Manager Worker<br/>QUEUE_ROLE=worker]
    end

    subgraph "Scheduler-Host"
        SCH[Billing Manager Scheduler<br/>QUEUE_ROLE=scheduler]
    end

    subgraph "Datendienste"
        PG[(PostgreSQL 16)]
        RD[(Valkey)]
        OS[(OpenSearch 2)]
    end

    BC --> API
    API --> PG
    API --> RD
    API --> OS
    WRK --> PG
    WRK --> RD
    WRK --> OS
    SCH --> RD
```

Worker und API verwenden dasselbe Image, das **Playwright Chromium** für die Darstellung von Rechnungs-PDFs enthält. PDF- und Bereitstellungs-Jobs verursachen die größten Speicherspitzen auf den Worker-Replikaten.

## Plattformvoraussetzungen

| Anforderung                             | Minimum                                     | Empfohlen                                           |
| --------------------------------------- | ------------------------------------------- | --------------------------------------------------- |
| **Host-Betriebssystem**                 | Linux amd64 oder arm64 mit aktuellem Kernel | Ebenso; in der Produktion LTS-Distributionen nutzen |
| **Docker**                              | 20.10+                                      | 24+ mit Compose v2                                  |
| **Docker Compose**                      | 2.0+                                        | Aktuelle stabile Version                            |
| **Node.js** (nur lokale Nx-Entwicklung) | 26.13.1                                     | Entsprechend `NODE_VERSION` des Containers          |
| **Architektur**                         | 64 Bit                                      | 64 Bit                                              |

Die Container-Images basieren auf **Node.js 26.13.1** unter **debian:trixie-slim**. Die Images der Billing-API laufen als Nicht-Root-Benutzer `decabill` (UID **10001**). Die Server-Images der Frontends laufen als `node` (UID **1000**).

## Datendienste

### PostgreSQL 16

Primärer Datenspeicher für Mandanten, Abonnements, Rechnungen, Identitäten und Projektdaten.

| Profil              | vCPU | Arbeitsspeicher | Festplatte | Hinweise                                             |
| ------------------- | ---- | --------------- | ---------- | ---------------------------------------------------- |
| Lokal / Staging     | 1    | 1-2 GiB         | 10 GiB     | Ein Mandant, geringes Rechnungsvolumen               |
| Produktion (klein)  | 2    | 2-4 GiB         | 50 GiB     | Mehrere Mandanten, reguläre Abrechnungszyklen        |
| Produktion (mittel) | 4    | 8 GiB           | 100+ GiB   | Höheres Volumen an Rechnungs-PDFs und DATEV-Exporten |

Planen Sie Festplattenwachstum für Rechnungsmetadaten, Audit-Tabellen und die Migrationshistorie ein. Aktivieren Sie automatische Backups vor der Umstellung auf die Produktion.

### Valkey 9 (oder Redis 7.2+)

Speicher-Backend von BullMQ für die Queue **`billing`**. Die Standard-Compose-Datei liefert Valkey (den Open-Source-Ersatz für Redis) mit aktivierter AOF-Persistenz aus; ein Redis-Server ab 7.2 funktioniert ebenso.

| Profil          | vCPU | Arbeitsspeicher | Festplatte | Hinweise                                                                         |
| --------------- | ---- | --------------- | ---------- | -------------------------------------------------------------------------------- |
| Lokal / Staging | 0,5  | 512 MiB         | 1 GiB      | Standard-Compose-Stack                                                           |
| Produktion      | 1    | 1-2 GiB         | 5 GiB      | Jobs werden **nicht** automatisch entfernt; der Speicher wächst mit der Historie |

Überwachen Sie den Valkey-Speicher, wenn die Aufbewahrung im Bull Board lang ist oder die Fehlerrate der Worker hoch ist.

### OpenSearch 2

Volltext-Suchindizes für die Listen- und Suchansichten der Billing Console. Die Standard-Compose-Datei verwendet `opensearchproject/opensearch:2.19.1` im Single-Node-Modus mit deaktiviertem Security-Plugin für die lokale Entwicklung. In der Produktion muss OpenSearch in einem privaten Netzwerk bleiben (nicht öffentlich erreichbar), TLS sowie Zugangsdaten über Umgebungsvariablen bzw. Secrets verwenden und ausreichend Festplatte für das Indexwachstum haben.

| Profil          | vCPU | Arbeitsspeicher | Festplatte | Hinweise                                                                                      |
| --------------- | ---- | --------------- | ---------- | --------------------------------------------------------------------------------------------- |
| Lokal / Staging | 1    | 1 GiB           | 5 GiB      | JVM-Heap ~512 MiB (`OPENSEARCH_JAVA_OPTS`); Host-Port häufig **9201**                         |
| Produktion      | 2    | 2-4 GiB         | 20+ GiB    | Reindex-Jobs erhöhen die I/O-Last; der Speicher wächst mit der Menge durchsuchbarer Entitäten |

API- und Worker-Container lesen und schreiben beide Indizes. Regelmäßige BullMQ-Jobs vom Typ `search-reindex` halten die Indizes nach Upgrades aktuell.

## Backend Billing Manager (nach Queue-Rolle)

Alle Rollen verwenden das Image `ghcr.io/forepath/decabill-billing-api`. Setzen Sie Container-Limits pro Rolle; dimensionieren Sie die API nicht wie einen Worker.

### API (`QUEUE_ROLE=api`)

Stellt HTTP auf **3200** bereit (REST `/api/`, Socket.IO `/socket/billing` und `/socket/projects`, Engine.IO `/socket.io/`), führt die Migrationen aus und kann Bull Board bereitstellen. Hält Playwright Chromium im Arbeitsspeicher, auch wenn die PDF-Erzeugung auf den Workern läuft.

| Profil          | vCPU | Speicherlimit | Hinweise                                                    |
| --------------- | ---- | ------------- | ----------------------------------------------------------- |
| Lokal / Staging | 1    | 2 GiB         | Ein Replikat hinter Compose                                 |
| Produktion      | 1-2  | 2-4 GiB       | Replikate für HTTP- und WebSocket-Last horizontal skalieren |

Planen Sie Reserven für gleichzeitigen REST-Traffic und WebSocket-Verbindungen des Dashboards ein. Die PDF-Erzeugung über die API kann kurzzeitig **4 GiB** pro Replikat benötigen.

### Worker (`QUEUE_ROLE=worker`)

Verarbeitet einzelne BullMQ-Jobs: Abrechnungszyklen, Ablauf, Erinnerungen, Bereitstellung, Rechnungs-PDFs, SSH-Stack-Updates und DATEV-Exporteinheiten. Jede Queue hat ihre eigene Anzahl gleichzeitiger Jobs (siehe [Queues](./background-jobs.md#queues)).

| Profil              | vCPU | Speicherlimit | Hinweise                                              |
| ------------------- | ---- | ------------- | ----------------------------------------------------- |
| Lokal / Staging     | 1    | 2 GiB         |                                                       |
| Produktion (leicht) | 1-2  | 2-4 GiB       | Überwiegend E-Mails und Status-Polling                |
| Produktion (schwer) | 2-4  | 4-8 GiB       | Bereitstellung, PDF-Batches oder hohe Nebenläufigkeit |

Skalieren Sie **Worker-Replikate** horizontal. Stimmen Sie `QUEUE_WORKER_CONCURRENCY_<QUEUE>` auf die CPU-Anzahl und die Rate Limits externer APIs ab (Stripe, Cloud-Provider).

### Scheduler (`QUEUE_ROLE=scheduler`)

Registriert ausschließlich wiederkehrende Koordinator-Jobs. Schlank und pro Valkey-Schlüsselpräfix eine **einzige Instanz** (Singleton).

| Profil          | vCPU     | Speicherlimit  | Hinweise                                                       |
| --------------- | -------- | -------------- | -------------------------------------------------------------- |
| Alle Umgebungen | 0,25-0,5 | 512 MiB, 1 GiB | Betreiben Sie **einen** Scheduler-Container pro Bereitstellung |

## Frontend Billing Console

Angular-SSR-Server auf Express-Basis. Auf diesem Host laufen weder Datenbank noch Valkey.

| Anwendung       | Image                             | vCPU | Speicherlimit  | Festplatte | Standardport |
| --------------- | --------------------------------- | ---- | -------------- | ---------- | ------------ |
| Billing Console | `decabill-billing-console-server` | 0,5  | 512 MiB, 1 GiB | 2 GiB      | **4202**     |

Clients benötigen einen modernen, sich selbst aktualisierenden Browser. Das Budget für das initiale Bundle der Billing Console warnt ab **1 MB** (Fehler ab **5 MB**).

## Persistente Volumes

Binden Sie diese Pfade auf den Containern für API, Worker und Scheduler ein und dimensionieren Sie sie, sofern die jeweilige Funktion aktiviert ist:

| Volume           | Pfad                                   | Hinweise zur Dimensionierung                                                       |
| ---------------- | -------------------------------------- | ---------------------------------------------------------------------------------- |
| Billing-Dateien  | `FILE_STORAGE_ROOT` (Standard `/data`) | Enthält `customer/`, `supplier/`, `export/datev/`; Größe von PDFs + ZIPs einplanen |
| Provider-Plugins | `DYNAMIC_PROVIDER_PLUGIN_PATH`         | Klein; optionales Mount                                                            |

Der lokale Dateispeicher-Provider benötigt dasselbe `FILE_STORAGE_ROOT`-Volume auf api, worker und scheduler. Bei `FILE_STORAGE_PROVIDER=s3` sind gemeinsame Dateisystem-Mounts für Billing-Dateien nicht erforderlich.

## Gemischter Host und lokale Entwicklung

Wenn Sie den vollständigen Compose-Stack (Postgres, Valkey, API, Worker, Scheduler, Mailhog) zusammen mit der Billing Console auf einer Maschine betreiben oder **`QUEUE_ROLE=all`** mit Nx verwenden:

| Ressource       | Minimum     | Komfortabel |
| --------------- | ----------- | ----------- |
| vCPU            | 4           | 6-8         |
| Arbeitsspeicher | 8 GiB       | 16 GiB      |
| Festplatte      | 30 GiB frei | 50 GiB frei |

Schließen Sie andere speicherintensive Anwendungen, wenn Sie die Erzeugung von Rechnungs-PDFs oder Bereitstellungs-Jobs lokal testen.

## Beispiele zur Dimensionierung in der Produktion

### Kleiner Betreiber (ein Mandant, geringes Job-Volumen)

| Host / Dienst                                            | vCPU | Arbeitsspeicher |
| -------------------------------------------------------- | ---- | --------------- |
| Kombiniert: API + Scheduler + Worker + Postgres + Valkey | 4    | 8 GiB           |
| Billing Console                                          | 1    | 1 GiB           |

Geeignet für Staging oder ein Pilotprojekt mit einem Mandanten. Trennen Sie den Worker von der API, bevor produktiver Traffic eintrifft.

### Empfohlene Aufteilung in der Produktion

| Host / Dienst                  | vCPU   | Arbeitsspeicher |
| ------------------------------ | ------ | --------------- |
| API (1-2 Replikate)            | je 2   | je 2-4 GiB      |
| Worker (1+ Replikate)          | je 2   | je 4 GiB        |
| Scheduler (1 Replikat)         | 0,5    | 1 GiB           |
| PostgreSQL                     | 2      | 4 GiB           |
| Valkey                         | 1      | 1 GiB           |
| Billing Console (1+ Replikate) | je 0,5 | je 1 GiB        |

## Netzwerk und externe Abhängigkeiten

| Abhängigkeit            | Erforderlich | Hinweise                                                                  |
| ----------------------- | ------------ | ------------------------------------------------------------------------- |
| PostgreSQL              | Ja           | Erreichbar von API, Worker und Scheduler                                  |
| Valkey                  | Ja           | Gleiches Netzwerk; `VALKEY_KEY_PREFIX` über alle Rollen hinweg abgleichen |
| SMTP                    | Produktion   | Mailhog durch produktiven SMTP-Server ersetzen                            |
| Stripe API              | Optional     | Checkout und Webhooks, wenn Zahlungen aktiviert sind                      |
| APIs der Cloud-Provider | Optional     | Wenn Tarife Infrastruktur enthalten                                       |
| Ausgehendes HTTPS       | Ja           | Zahlungs-, Cloud- und E-Mail-Provider                                     |

Ingress: Stellen Sie die Console (**4202** oder hinter einem TLS-Terminator) und die API (**3200**) bereit; `/api/`, `/socket/` und `/socket.io/` werden an `PORT` weitergeleitet. Beschränken Sie Bull Board (`/admin/queues`) auf Betriebsnetze.

## Weiterführende Dokumentation

- **[Betriebshandbuch](./operator-runbook.md)** Checklisten zu Installationskapazität, Prüfung und Day-2-Betrieb
- **[Docker-Bereitstellung](./docker-deployment.md)** Compose-Dienste und Startreihenfolge
- **[Hintergrund-Jobs](./background-jobs.md)** Queue-Rollen und Nebenläufigkeit
- **[Produktions-Checkliste](./production-checklist.md)** Container-Limits vor dem Go-live festlegen
- **[Komponenten](../architecture/components.md)** Ports und Abhängigkeiten

---

_Umgebungsvariablen, die die Job-Last beeinflussen, finden Sie unter **[Umgebungskonfiguration](./environment-configuration.md)**._
