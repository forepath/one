<!-- nav: Systemanforderungen -->

# Systemanforderungen

Hardware- und Softwareanforderungen für den Betrieb der Agenstra-Komponenten in Entwicklung und Produktion. Die Werte sind **Ausgangspunkte** für die Kapazitätsplanung; passen Sie die Limits anhand der beobachteten CPU-Last, des Arbeitsspeichers, der Docker-Statistiken und der Queue-Tiefe an.

## Übersicht

Agenstra besteht aus zwei Backend-Stacks und dem Frontend der Agentenkonsole:

1. **Agent Controller**: Steuerungsebene mit den BullMQ-Rollen (`api`, `worker`, `scheduler`), PostgreSQL mit **pgvector**, Valkey und **OpenSearch**.
2. **Agent Manager**: Runtime pro Workspace auf einem **Docker-Host**, die die Container für die Agent-Workloads (Worker) startet.

Die Konsole kommuniziert ausschließlich mit dem Controller. Der Controller leitet Agentenoperationen per Proxy an eine oder mehrere Manager-Instanzen weiter.

```mermaid
graph TB
    subgraph "Konsolen-Host"
        FE[Agentenkonsole SSR]
    end

    subgraph "Controller-Stack"
        C_API[Controller-API]
        C_WRK[Controller-Worker]
        C_SCH[Controller-Scheduler]
        C_PG[(PostgreSQL pgvector)]
        C_RD[(Valkey)]
        C_OS[(OpenSearch 2)]
    end

    subgraph "Manager-Host"
        M_API[Manager-API]
        M_PG[(PostgreSQL)]
        DOCKER[Docker-Daemon]
        AW[Agent-Worker]
    end

    FE --> C_API
    C_API --> C_PG
    C_API --> C_OS
    C_WRK --> C_RD
    C_WRK --> C_OS
    C_SCH --> C_RD
    C_API --> M_API
    M_API --> M_PG
    M_API --> DOCKER
    DOCKER --> AW
```

Die **Worker**-Container der Agenten bestimmen die Dimensionierung des Manager-Hosts. Die Manager-API selbst ist genügsam; planen Sie den Host für die Zahl gleichzeitig laufender Agenten.

## Plattformvoraussetzungen

| Anforderung                             | Minimum                                                                          | Empfohlen                                                                                             |
| --------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Host-Betriebssystem**                 | Linux amd64 oder arm64                                                           | Linux amd64 für Manager-Hosts mit vielen Agenten                                                      |
| **Docker**                              | 20.10+ auf Manager-Hosts                                                         | 24+ mit Compose v2                                                                                    |
| **Docker Compose**                      | 2.0+                                                                             | Aktuelle stabile Version                                                                              |
| **Node.js** (nur lokale Nx-Entwicklung) | 26.13.1                                                                          | Entsprechend `NODE_VERSION` des Containers                                                            |
| **Docker-Socket**                       | Auf dem Manager erforderlich (und auf dem Controller bei lokaler Bereitstellung) | Berechtigungen einschränken; siehe [Sicherheit der Container-Images](../security/container-images.md) |

Die Container-Images nutzen **Node.js 26.13.1** auf **debian:trixie-slim**. Die API-Images laufen als `agenstra` (UID **10001**). Die Frontend-Server laufen als `node` (UID **1000**).

Auf Manager-Hosts muss der Host-Pfad **`/opt/agents`** existieren und für UID **10001** beschreibbar sein (oder Sie verlassen sich auf `chown` im Entrypoint nach dem Bind-Mount).

### Optional: gVisor und KVM (Isolationsstufen sandboxed, sandboxed-kvm und microvm)

Manager-Hosts können zusätzlich die [Container-Isolationsstufen](../features/container-isolation.md) **sandboxed**, **sandboxed-kvm** und **microvm** anbieten. Alle sind optional; Hosts ohne diese Stufen betreiben jede Umgebung mit `runc` (Standard).

| Anforderung     | Wert                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Kernel**      | Linux **5.6** oder neuer                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Architektur** | x86_64 (amd64) oder arm64                                                                                                                                                                                                                                                                                                                                                                                                         |
| **cgroups**     | cgroup v2 empfohlen                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Docker**      | gVisor als zusätzliche Runtimes registriert (`runsc-systrap`, `--platform=systrap`; für sandboxed-kvm zusätzlich `runsc-kvm`, `--platform=kvm`); die Standard-Runtime bleibt `runc`                                                                                                                                                                                                                                               |
| **KVM**         | Für **sandboxed** nicht erforderlich (`systrap` funktioniert auf gewöhnlichen Cloud-VMs ohne verschachtelte Virtualisierung). Für **sandboxed-kvm** und **microvm** erforderlich: Hardwarevirtualisierung muss für den Host verfügbar sein (`/dev/kvm`; Intel VT-x / AMD-V auf Bare Metal oder verschachtelte Virtualisierung in einer VM). microvm benötigt keine Host-Pakete (libvirt / QEMU sind im Container-Image enthalten) |

Planen Sie pro Agent in einer Sandbox etwas zusätzliche CPU- und Speicherreserve ein: gVisor benötigt zusätzlichen Arbeitsspeicher für seine Sentry- und Gofer-Prozesse und verlangsamt Arbeiten mit vielen Dateisystem-Metadaten- oder Netzwerkzugriffen (z. B. `npm install`, große Builds). Die KVM-Plattform ist auf Bare Metal am schnellsten; bei verschachtelter Virtualisierung kann sie bei Arbeiten mit vielen Systemaufrufen oder Netzwerkzugriffen langsamer sein als systrap. Eine microVM-Umgebung benötigt etwa 384 MiB zusätzlich zum Arbeitsspeicher des Gasts sowie etwas Festplattenplatz für das microVM-Worker-Image (das Worker-Image plus den Launcher).

## Controller-Stack

### PostgreSQL (pgvector)

Speichert Clients, Tickets, Wissens-Embeddings, Statistiken und Egress-Ereignisse.

| Profil              | vCPU | Arbeitsspeicher | Festplatte | Hinweise                                          |
| ------------------- | ---- | --------------- | ---------- | ------------------------------------------------- |
| Lokal / Staging     | 1    | 2 GiB           | 15 GiB     | Standard-Compose (`pgvector/pgvector:pg16`)       |
| Produktion (klein)  | 2    | 4 GiB           | 50 GiB     | Wenige Workspaces, mittlerer Wissensbestand       |
| Produktion (mittel) | 4    | 8 GiB           | 100+ GiB   | Große Embedding-Indizes und lange Ticket-Historie |

Jobs zur Neuindizierung der Embeddings erhöhen während Wissensimporten die CPU- und I/O-Last auf Postgres.

### Valkey 9 (oder Redis 7.2+)

BullMQ für die Hintergrund-Jobs des Controllers. Die Standard-Compose-Datei liefert Valkey (den quelloffenen Ersatz für Redis) mit aktiviertem AOF aus; ein Redis-Server ab 7.2 funktioniert genauso gut.

| Profil          | vCPU | Arbeitsspeicher | Festplatte | Hinweise                                                         |
| --------------- | ---- | --------------- | ---------- | ---------------------------------------------------------------- |
| Lokal / Staging | 0,5  | 512 MiB         | 1 GiB      |                                                                  |
| Produktion      | 1    | 1-2 GiB         | 5 GiB      | Abgeschlossene Jobs bleiben für die Bull-Board-Historie erhalten |

### OpenSearch 2

Volltext-Suchindizes für die Listen- und Suchansichten der Agentenkonsole (Tickets, Clients, Wissen, Audit-Tabellen und zugehörige Entitäten). Das Standard-Compose nutzt `opensearchproject/opensearch:2.19.1` als Single Node mit deaktiviertem Security-Plugin für die lokale Entwicklung. In Produktion muss OpenSearch privat bleiben (nicht öffentlich erreichbar), TLS und Zugangsdaten aus Secrets nutzen; planen Sie außerdem Festplattenplatz für das Indexwachstum und die I/O-Last bei der Neuindizierung ein.

| Profil          | vCPU | Arbeitsspeicher | Festplatte | Hinweise                                                                              |
| --------------- | ---- | --------------- | ---------- | ------------------------------------------------------------------------------------- |
| Lokal / Staging | 1    | 1 GiB           | 5 GiB      | JVM-Heap ca. 512 MiB; Standard-Host-Port **9200**                                     |
| Produktion      | 2    | 2-4 GiB         | 20+ GiB    | Wissens- und Ticketbestand bestimmen die Größe; Neuindizierungs-Jobs erhöhen die Last |

Die Rollen API und Worker des Controllers lesen und aktualisieren beide die Indizes. Regelmäßige `search-reindex`-Jobs halten die Indizes nach Upgrades aktuell.

### Controller-API (`QUEUE_ROLE=api`)

HTTP **3100** (REST `/api/`, Socket.IO-Namespaces unter `/socket/`, VNC `/socket/vnc`, Engine.IO `/socket.io/`), Migrationen, optional Bull Board.

| Profil          | vCPU | Speicherlimit | Hinweise                                                              |
| --------------- | ---- | ------------- | --------------------------------------------------------------------- |
| Lokal / Staging | 1    | 2 GiB         |                                                                       |
| Produktion      | 1-2  | 2-4 GiB       | Nach Zahl gleichzeitiger Konsolenbenutzer und Proxy-Traffic skalieren |

### Controller-Worker (`QUEUE_ROLE=worker`)

Verarbeitet einzelne Jobs: Kontextimport, **Neuindizierung der Wissens-Embeddings**, Aufnahme von Egress-Ereignissen, Aktualisierung der Isolationsfähigkeiten, autonome Ticket-Automatisierung. Jede Queue hat ihre eigene Anzahl gleichzeitiger Jobs (siehe [Queues](./background-jobs.md#queues)).

| Profil          | vCPU | Speicherlimit | Hinweise                                                             |
| --------------- | ---- | ------------- | -------------------------------------------------------------------- |
| Lokal / Staging | 1    | 2 GiB         | Auf Laptops geringere Parallelität                                   |
| Produktion      | 2-4  | 4-8 GiB       | Embedding- und Import-Batches belasten CPU und Arbeitsspeicher stark |

Skalieren Sie Worker-Replikate horizontal. Stimmen Sie **`QUEUE_WORKER_CONCURRENCY_<QUEUE>`** auf die CPU und die Rate Limits des Embedding-Providers ab.

### Controller-Scheduler (`QUEUE_ROLE=scheduler`)

Registriert ausschließlich wiederkehrende Koordinatoren. **Ein** Scheduler pro Valkey-Schlüsselpräfix.

| Profil          | vCPU     | Speicherlimit  | Hinweise                            |
| --------------- | -------- | -------------- | ----------------------------------- |
| Alle Umgebungen | 0,25-0,5 | 512 MiB, 1 GiB | Eine einzige Instanz pro Deployment |

## Agent-Manager-Host

Die Manager-API orchestriert Docker-Container; sie ersetzt nicht die Kapazität des Docker-Hosts für die Agenten.

### Manager-PostgreSQL

Agenten-Metadaten, Chat-Verlauf, Deployment-Läufe und Ereignisse des Egress-Guards.

| Profil          | vCPU | Arbeitsspeicher | Festplatte | Hinweise                                                          |
| --------------- | ---- | --------------- | ---------- | ----------------------------------------------------------------- |
| Lokal / Staging | 1    | 1-2 GiB         | 15 GiB     |                                                                   |
| Produktion      | 2    | 2-4 GiB         | 50 GiB     | Wächst mit der Zahl der Agenten und den Logs der Deployment-Läufe |

### Manager-API

HTTP **3000** (REST `/api/`, Socket.IO `/socket/agents`, VNC `/socket/vnc`, Engine.IO `/socket.io/`), eingebundener Docker-Socket.

| Profil          | vCPU | Speicherlimit | Hinweise                                                                        |
| --------------- | ---- | ------------- | ------------------------------------------------------------------------------- |
| Lokal / Staging | 1    | 1-2 GiB       |                                                                                 |
| Produktion      | 1-2  | 2 GiB         | Für die Last durch Docker-API-Aufrufe dimensionieren, nicht für Agent-Workloads |

Gleichen Sie beim Build die **`DOCKER_GID`** des Images an die GID der Host-Gruppe `docker` an.

### Workload-Container pro Agent

Werden pro Agent dynamisch gestartet. Typische Agenten nutzen einen **Worker**-Container.

| Container-Image           | vCPU (pro Agent) | Speicherlimit (pro Agent) | Festplatte (pro Agent)                         | Hinweise                                                                    |
| ------------------------- | ---------------- | ------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------- |
| `agenstra-manager-worker` | 2                | 2-4 GiB                   | 10-50 GiB Workspace unter `/opt/agents/{uuid}` | Enthält OpenCode, Nx, Git; Builds und `npm install` verursachen Lastspitzen |

Auch inaktive Agent-Worker belegen einen Grundbedarf an Arbeitsspeicher; stoppen Sie Agenten, die Sie nicht nutzen.

### Gesamtbedarf des Manager-Hosts (Planung)

Rechnen Sie zum Bedarf pro Agent die Manager-API, das Manager-Postgres und den Docker-Overhead (ca. 1-2 GiB) hinzu.

| Agenten (je ein Worker) | Host-vCPU | Host-Arbeitsspeicher | Host-Festplatte |
| ----------------------- | --------- | -------------------- | --------------- |
| 1                       | 4-6       | 12-16 GiB            | 50 GiB          |
| 3                       | 8-12      | 24-32 GiB            | 120 GiB         |
| 5                       | 12-16     | 32-48 GiB            | 200 GiB         |

Für reine Manager-Hosts in Produktion reichen Cloud-Größen wie Hetzner **`cx21`** (2 vCPU, 4 GiB) **nur für API + Postgres**; betreiben Sie Agenten nur auf größeren Instanzen (z. B. **`cx31`** oder größer pro aktivem Agenten). Die Größenbezeichnungen der Provider finden Sie unter **[Server-Bereitstellung](../features/server-provisioning.md)**.

## Frontend der Agentenkonsole

| Anwendung      | Image                     | vCPU | Speicherlimit  | Standard-Port |
| -------------- | ------------------------- | ---- | -------------- | ------------- |
| Agentenkonsole | `agenstra-console-server` | 0,5  | 512 MiB, 1 GiB | **4100**      |

Die optionale gebrandete Abrechnungsoberfläche (`agenstra-billing-console-server`, **4103**) benötigt dieselbe Dimensionierung, wenn Sie sie neben der Konsole bereitstellen; für die zentralen Agenten-Workflows ist sie nicht erforderlich.

Monaco Editor und Chat laufen im **Browser**. Für eine komfortable Nutzung der IDE empfehlen wir **4 GiB+** Arbeitsspeicher auf dem Client. Das Budget für das initiale Bundle warnt ab **500 KB** (Fehler ab **5 MB**).

## Gemischter Host und lokaler Entwicklungs-Host

Vollständiger lokaler Stack: Controller-Compose (API, Worker, Scheduler, Postgres, Valkey), Manager-Compose (API, Postgres, Docker-Socket), Frontend-Konsole und **ein** Agent:

| Ressource       | Minimum     | Komfortabel  |
| --------------- | ----------- | ------------ |
| vCPU            | 8           | 12           |
| Arbeitsspeicher | 16 GiB      | 24 GiB       |
| Festplatte      | 80 GiB frei | 120 GiB frei |

Nutzen Sie **`QUEUE_ROLE=all`** auf dem Controller nur für leichte API-Tests; wenn Sie lokal Hintergrund-Jobs ausführen, sind getrennte Rollen vorzuziehen.

## Beispiele für die Dimensionierung in Produktion

### Deployment nur mit Controller (keine lokalen Agenten)

| Dienst                 | vCPU | Arbeitsspeicher |
| ---------------------- | ---- | --------------- |
| API (1-2 Replikate)    | je 2 | je 2-4 GiB      |
| Worker (1+ Replikate)  | je 2 | je 4 GiB        |
| Scheduler (1 Replikat) | 0,5  | 1 GiB           |
| PostgreSQL pgvector    | 2    | 4 GiB           |
| Valkey                 | 1    | 1 GiB           |
| Agentenkonsole         | 0,5  | 1 GiB           |

Die Manager laufen auf separat bereitgestellten Hosts pro Client bzw. Workspace.

### Ein Manager-Host mit zwei aktiven Agenten

| Dienst                 | vCPU      | Arbeitsspeicher |
| ---------------------- | --------- | --------------- |
| Manager-API + Postgres | 2         | 4 GiB           |
| Zwei Agenten-Stacks    | 8         | 12-16 GiB       |
| **Host gesamt**        | **10-12** | **16-20 GiB**   |

## Netzwerk und externe Abhängigkeiten

| Abhängigkeit                     | Controller | Manager  | Hinweise                                                                     |
| -------------------------------- | :--------: | :------: | ---------------------------------------------------------------------------- |
| PostgreSQL                       |     Ja     |    Ja    | Getrennte Datenbanken pro Stack                                              |
| Valkey                           |     Ja     |   Nein   | Nur für BullMQ des Controllers                                               |
| Docker-Socket                    |  Optional  |    Ja    | Für den Lebenszyklus der Agenten erforderlich                                |
| OIDC- / SAML-IdP / API-Schlüssel |  Optional  | Optional | Passend zu `AUTHENTICATION_METHOD`                                           |
| SMTP                             |  Optional  |    -     | Mailhog im lokalen Controller-Compose                                        |
| APIs der Cloud-Provider          |  Optional  |    -     | Server-Bereitstellung durch den Controller                                   |
| API-Schlüssel der Provider       |     -      | Optional | Zugangsdaten für Agent-Workloads, soweit OpenCode bzw. Plugins sie benötigen |
| Ausgehendes HTTPS                |     Ja     |    Ja    | Über Proxy geleiteter Agenten- und Provider-Traffic                          |

Ingress: Machen Sie die Konsole (**4100** oder TLS-Terminator), den Controller (**3100**) und den Manager (**3000**) erreichbar und leiten Sie `/api/`, `/socket/` und `/socket.io/` per Proxy an den `PORT` des jeweiligen Dienstes weiter. Beschränken Sie Bull Board (`/admin/queues` auf dem Controller **3100**) auf Betriebsnetze.

## Weiterführende Dokumentation

- **[Betriebshandbuch](./operator-runbook.md)** Checklisten für Installationskapazität, Prüfung und laufenden Betrieb
- **[Docker-Bereitstellung](./docker-deployment.md)** Compose-Aufbau und Socket-Mounts
- **[Hintergrund-Jobs](./background-jobs.md)** Queue-Rollen und Parallelität des Controllers
- **[Produktions-Checkliste](./production-checklist.md)** Container-Limits vor dem Go-live festlegen
- **[Agentenverwaltung](../features/agent-management.md)** Container pro Agent
- **[Server-Bereitstellung](../features/server-provisioning.md)** Größen der Cloud-Instanzen für Manager
- **[Komponenten](../architecture/components.md)** Ports und Beziehungen

---

_Variablen, die die Batch-Größen des Schedulers und die Worker-Last beeinflussen, finden Sie unter **[Umgebungskonfiguration](./environment-configuration.md)**._
