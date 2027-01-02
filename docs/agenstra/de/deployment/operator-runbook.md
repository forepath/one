<!-- nav: Betriebshandbuch -->

# Betriebshandbuch

Praxisnahe Checklisten für die Installation und den laufenden Betrieb, gedacht für Betreiber, die Agenstra bereitstellen. Lesen Sie zuvor die **[Systemanforderungen](./system-requirements.md)** (Kapazitätsrichtwerte) und nutzen Sie dieses Handbuch vor oder parallel zur **[Produktions-Checkliste](./production-checklist.md)** (vollständige Härtung für den Go-live). Pflichten zur Offenlegung von Sicherheitslücken und zu Artefakten finden Sie unter **[Schwachstellenmeldung und Artefakte](../security/vulnerability-reporting-and-artifacts.md)**.

## Wann Sie dieses Handbuch nutzen

| Situation                                       | Einstieg                                                                      |
| ----------------------------------------------- | ----------------------------------------------------------------------------- |
| Erstinstallation oder Kapazitätserweiterung     | [Checkliste Installationskapazität](#checkliste-installationskapazität)       |
| Inbetriebnahme einer neuen Umgebung             | [Checkliste Installationsprüfung](#checkliste-installationsprüfung)           |
| Laufender Betrieb                               | [Checkliste laufender Betrieb](#checkliste-laufender-betrieb)                 |
| Sicherheitsvorfall oder Meldung von Forschenden | [Checkliste Offenlegung und Artefakte](#checkliste-offenlegung-und-artefakte) |

## Checkliste Installationskapazität

Ordnen Sie Ihr geplantes Profil den **[Systemanforderungen](./system-requirements.md)** zu, bevor Sie Hosts bereitstellen. Starten Sie keine produktiven Agenten auf unterdimensionierten Manager-Hosts.

### Plattform

- [ ] Das Host-Betriebssystem ist Linux **amd64** oder **arm64** (für stark ausgelastete Manager-Hosts bevorzugt amd64)
- [ ] Docker **20.10+** (empfohlen **24+**) und Compose **2.0+** auf den Manager-Hosts
- [ ] Node.js **26.13.1** nur, wenn Sie Nx lokal ausführen (die Container legen diese Version bereits fest)
- [ ] Der Manager-Host hat Zugriff auf den Docker-Socket; die Berechtigungen sind gemäß [Sicherheit der Container-Images](../security/container-images.md) eingeschränkt [ ] Der Host-Pfad **`/opt/agents`** existiert und ist für UID **10001** beschreibbar (oder der Entrypoint führt nach dem Bind-Mount `chown` aus)

### Controller-Stack

- [ ] PostgreSQL (pgvector) ist für das Profil dimensioniert (lokal ≥2 GiB / Produktion klein ≥4 GiB RAM; Festplatte gemäß [Systemanforderungen](./system-requirements.md#postgresql-pgvector))
- [ ] Valkey 9 (oder Redis 7.2+) ist für die BullMQ-Historie dimensioniert (Produktion ≥1-2 GiB)
- [ ] Die Rollen API, Worker und Scheduler sind für die Produktion getrennt (`QUEUE_ROLE`); **ein** Scheduler pro Valkey-Schlüsselpräfix
- [ ] Die Worker-Parallelität (`QUEUE_WORKER_CONCURRENCY_<QUEUE>`) ist auf CPU und die Rate Limits des Embedding-Providers abgestimmt
- [ ] Speicherlimits für Container sind gesetzt: API (2-4 GiB), Worker (4-8 GiB in Produktion), Scheduler (≤1 GiB)

### Manager-Host und Agenten

- [ ] Kapazität für Manager-API und Postgres ist getrennt von den Agent-Workloads reserviert
- [ ] Pro gleichzeitig laufendem Agenten (Worker): ca. 2-4 vCPU und 2-4 GiB einplanen, zuzüglich Festplattenplatz unter `/opt/agents/{uuid}`
- [ ] Die Host-Summen passen zur erwarteten Zahl gleichzeitiger Agenten (siehe Tabelle der Manager-Host-Summen in den Systemanforderungen)
- [ ] **`DOCKER_GID`** des Images entspricht beim Build der GID der Host-Gruppe `docker`
- [ ] **API- und Worker-Images** des Managers sind mit **demselben Release-Tag** geplant

### Frontend und Netzwerk

- [ ] Der Konsolen-Host ist dimensioniert (≥0,5 vCPU, 512 MiB, 1 GiB)
- [ ] Die Ingress-Planung umfasst Konsole (**4100**), Controller (**3100**: `/api/`, `/socket/`, `/socket.io/`) und Manager (**3000**: gleiche Pfadstruktur)
- [ ] Bull Board (`/admin/queues` auf dem Controller **3100**) ist auf Betriebsnetze beschränkt
- [ ] Ausgehendes HTTPS ist für Provider-Traffic und über Proxy geleiteten Agenten-Traffic verfügbar

## Checkliste Installationsprüfung

Führen Sie diese Prüfung nach der Inbetriebnahme per Compose oder Orchestrierung aus. Prüfen Sie bevorzugt zuerst in Staging, dann in Produktion.

### Startreihenfolge

- [ ] Postgres und Valkey des Controllers sind betriebsbereit
- [ ] Die Controller-API ist betriebsbereit (Migrationen angewendet); danach Worker und Scheduler
- [ ] Postgres und API des Managers sind betriebsbereit; der Docker-Socket ist vom Manager aus nutzbar
- [ ] Die Agentenkonsole ist unter der vorgesehenen URL erreichbar (in Produktion über HTTPS)
- [ ] Der Controller erreicht die Manager-API für mindestens einen Workspace

### Smoke-Tests

- [ ] Legen Sie einen Client bzw. Workspace an oder öffnen Sie einen und starten Sie einen Agent-Worker
- [ ] Prüfen Sie, dass der Workspace-Pfad des Agenten unter `/opt/agents` beschreibbar ist
- [ ] Prüfen Sie, dass die von der Konsole genutzten WebSocket-Namespaces unter normaler Last verbunden bleiben
- [ ] Prüfen Sie, dass BullMQ-Jobs für Hintergrundarbeit des Controllers erscheinen, sobald sie ausgelöst werden
- [ ] Prüfen Sie, dass Health-Endpunkte und zentrale Logs Traffic von allen Rollen erhalten

### Sicherheitsgrundlage (Minimum)

- [ ] In Produktion sind keine Standard-Zugangsdaten für Datenbank oder API mehr vorhanden
- [ ] `NODE_ENV=production`, CORS-Origins und Rate Limiting sind gesetzt
- [ ] `ENCRYPTION_KEY` und `CLIENT_ENDPOINT_ALLOWED_HOSTS` sind für den Agent Controller in Produktion gesetzt
- [ ] HTTPS/WSS wird für Browser- und API-Traffic terminiert
- [ ] Alle Go-live-Punkte sind gemäß **[Produktions-Checkliste](./production-checklist.md)** erledigt

## Checkliste laufender Betrieb

### Kapazität und Queues

- [ ] Überwachen Sie CPU und Arbeitsspeicher der Controller-Worker während der Embedding-Neuindizierung und bei Import-Batches
- [ ] Beobachten Sie das Speicherwachstum von Valkey durch die aufbewahrte BullMQ-Historie; kürzen oder erweitern Sie bei Bedarf
- [ ] Überwachen Sie die Docker-Statistiken der Manager-Hosts; stoppen Sie inaktive Agenten, um Arbeitsspeicher freizugeben
- [ ] Prüfen Sie die Host-Dimensionierung erneut, wenn die Zahl gleichzeitiger Agenten oder der Wissensbestand wächst
- [ ] Halten Sie `QUEUE_WORKER_CONCURRENCY_<QUEUE>` innerhalb der Rate Limits von Embedding und Providern

### Zuverlässigkeit

- [ ] Automatische Postgres-Backups sind eingerichtet und die Wiederherstellung ist für die Controller- und Manager-Datenbanken getestet
- [ ] Alarme bei fehlerhaften Health-Checks von API und Manager, erhöhten Fehlerraten in den Queues und knappem Festplattenplatz unter `/opt/agents`
- [ ] Aktualisieren Sie die Manager-Image-Familie gemeinsam auf denselben Release-Tag
- [ ] Dokumentieren und üben Sie das Rollback auf vorherige Image-Tags

### Logging und Zugriff

- [ ] Zentralisieren Sie strukturierte Logs; behalten Sie Korrelations-IDs über Controller und Manager hinweg bei
- [ ] Beschränken Sie den Zugriff auf Bull Board und den Docker-Socket auf Betreiber
- [ ] Protokollieren Sie keine API-Schlüssel, Token oder unnötigen personenbezogenen Daten

## Checkliste Offenlegung und Artefakte

Betreiber, die Agenstra weitergeben oder betreiben, sollten ihre Offenlegungsprozesse und die Sorgfalt in der Lieferkette an **[Schwachstellenmeldung und Artefakte](../security/vulnerability-reporting-and-artifacts.md)** und an der **`SECURITY.md`** im Stammverzeichnis ausrichten.

### Unterstützte Versionen

- [ ] Stellen Sie für Sicherheitsupdates nur die **unterstützte Linie 6.x.x** bereit
- [ ] Wenn Sie in der EU ein Produkt mit digitalen Elementen vertreiben, legen Sie **Ihr** Ende des Unterstützungszeitraums (Monat/Jahr) fest und orientieren Sie sich dabei an der Praxis für 2.x im Upstream; erklären Sie keine nicht unterstützten Linien eigenmächtig zu „unterstützt“

### Meldungen entgegennehmen (wenn Sie der verantwortliche Betreiber sind)

- [ ] Leiten Sie Sicherheitsmeldungen an **soc@forepath.io** weiter (oder an Ihr vertraglich vereinbartes Sicherheitspostfach, wenn Sie einen Fork oder eine eigene Produktvariante pflegen)
- [ ] Bitten Sie Meldende **nicht**, für Sicherheitslücken öffentliche GitHub-Issues anzulegen
- [ ] Bestätigen Sie den Eingang innerhalb von **48 Stunden**; nutzen Sie Zielzeiten nach Schweregrad (Kritisch 24h / Hoch 48h / Mittel 1 Woche / Niedrig 2 Wochen nach Eingangsbestätigung)
- [ ] Weisen Sie Meldungen von Massenscannern und ungeprüfte KI-generierte Meldungen zurück, ohne sie als gültige Befunde zu behandeln
- [ ] Stimmen Sie die Offenlegung ab, bevor Sie Details veröffentlichen; es gibt **kein offizielles Bug-Bounty-Programm**

### Artefakte und Integrität

- [ ] Halten Sie die bereitgestellte Release-Version fest und bewahren Sie die passenden CycloneDX-SBOMs auf (`releases/<version>/sboms/`)
- [ ] Prüfen Sie bei Artefakten der Desktop-Konsole vor der Weitergabe **`SHA256SUMS`** / `integrity-manifest.json` (`sha256sum -c SHA256SUMS`)
- [ ] Verfolgen Sie akzeptierte Restrisiken in Ihrem Prüfrhythmus unter **[Akzeptierte Risiken](../security/accepted-risks.md)**
- [ ] Bevorzugen Sie Images und Pakete, die die Trivy-Prüfungen im PR bestanden haben; dokumentieren Sie übernommene Ausnahmen in `.trivyignore.yaml`

## Weiterführende Dokumentation

- **[Systemanforderungen](./system-requirements.md)** Kapazitätsrichtwerte je Rolle
- **[Produktions-Checkliste](./production-checklist.md)** Vollständige Härtung für die Produktion
- **[Docker-Bereitstellung](./docker-deployment.md)** Compose-Aufbau und Socket-Mounts
- **[Umgebungskonfiguration](./environment-configuration.md)** Variablen mit Einfluss auf Last und Sicherheit
- **[Schwachstellenmeldung und Artefakte](../security/vulnerability-reporting-and-artifacts.md)** Offenlegung, SBOM, Integrität der Desktop-Anwendung
- **[Betriebliche Härtung](../security/operational-hardening.md)** Umgesetzte Maßnahmen

---

_Passen Sie die Limits nach dem Go-live anhand der beobachteten CPU-Last, des Arbeitsspeichers, der Docker-Statistiken und der Queue-Tiefe an._
