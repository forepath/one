<!-- nav: Betriebshandbuch -->

# Betriebshandbuch

Konkrete Checklisten für Installation und laufenden Betrieb (Day 2) für Betreiber, die Decabill bereitstellen. Lesen Sie vorher die **[Systemanforderungen](./system-requirements.md)** (Kapazitäts-Richtwerte) und nutzen Sie dieses Handbuch vor oder parallel zur **[Produktions-Checkliste](./production-checklist.md)** (vollständige Härtung für den Go-live). Pflichten zur Meldung von Sicherheitslücken und zu Artefakten finden Sie unter **[Schwachstellenmeldung und Artefakte](../security/vulnerability-reporting-and-artifacts.md)**.

## Wann Sie dieses Handbuch verwenden

| Situation                                       | Einstieg                                                                      |
| ----------------------------------------------- | ----------------------------------------------------------------------------- |
| Erstinstallation oder Kapazitätserweiterung     | [Checkliste Installationskapazität](#checkliste-installationskapazität)       |
| Inbetriebnahme einer neuen Umgebung             | [Checkliste Installationsprüfung](#checkliste-installationsprüfung)           |
| Laufender Betrieb                               | [Checkliste Day-2-Betrieb](#checkliste-day-2-betrieb)                         |
| Sicherheitsvorfall oder Meldung von Forschenden | [Checkliste Offenlegung und Artefakte](#checkliste-offenlegung-und-artefakte) |

## Checkliste Installationskapazität

Ordnen Sie Ihr geplantes Profil den **[Systemanforderungen](./system-requirements.md)** zu, bevor Sie Hosts bereitstellen. Betreiben Sie keine produktive PDF- oder Bereitstellungslast auf einem einzelnen, zu klein dimensionierten kombinierten Host.

### Plattform

- [ ] Host-Betriebssystem ist Linux **amd64** oder **arm64** mit aktuellem Kernel (für die Produktion bevorzugt LTS)
- [ ] Docker **20.10+** (empfohlen **24+**) und Compose **2.0+** [ ] Node.js **26.13.1** nur, wenn Sie Nx lokal ausführen (die Container legen diese Version bereits fest)
- [ ] Images sind als Nicht-Root-Benutzer geplant: `decabill` (UID **10001**) für die Billing-API und `node` (UID **1000**) für die Frontends

### Datendienste

- [ ] PostgreSQL 16 passend zum Profil dimensioniert (Produktion klein: ≥2-4 GiB RAM / 50 GiB Festplatte; mittel gemäß Systemanforderungen)
- [ ] Valkey 9 (oder Redis 7.2+) für die BullMQ-Historie dimensioniert (Produktion ≥1-2 GiB); Wiederherstellungsplan mit AOF oder RDB abgestimmt
- [ ] Festplattenwachstum für Rechnungsmetadaten, Audit-Tabellen, PDF-Volume und (sofern aktiviert) DATEV-Exporte eingeplant

### Rollen des Billing Managers

- [ ] Die Produktion verwendet getrennte **`QUEUE_ROLE`**-Werte: `api`, `worker` und **genau einen** `scheduler` pro Valkey-Schlüsselpräfix
- [ ] Speicherlimit der API ≥2-4 GiB (der PDF-Pfad kann kurzzeitig **4 GiB** benötigen)
- [ ] Speicherlimit des Workers ≥4 GiB für umfangreiche PDF- bzw. Bereitstellungs-Batches; Nebenläufigkeit auf CPU sowie Stripe- und Cloud-Rate-Limits abgestimmt
- [ ] Scheduler bleibt schlank (≤1 GiB); betreiben Sie nie mehrere Scheduler mit demselben Valkey-Präfix
- [ ] Volumes für Rechnungs-PDFs und DATEV-Exporte sind auf **api, worker und scheduler** eingebunden, sofern diese Funktionen aktiviert sind

### Frontend und Netzwerk

- [ ] Billing Console dimensioniert (≥0,5 vCPU, 512 MiB, 1 GiB)
- [ ] Ingress-Planung deckt Console (**4202**) und API (**3200**: `/api/`, `/socket/`, `/socket.io/`) ab
- [ ] Bull Board (`/admin/queues`) ist auf Betriebsnetze beschränkt
- [ ] Produktiver SMTP-Server ersetzt Mailhog; ausgehendes HTTPS für Stripe und Cloud-Provider ist verfügbar

## Checkliste Installationsprüfung

Führen Sie diese Prüfungen nach dem Start per Compose oder Orchestrierung aus. Testen Sie vor der Umstellung möglichst in einer Staging-Umgebung mit produktionsnahen `TENANTS`.

### Startreihenfolge

- [ ] PostgreSQL und Valkey sind fehlerfrei und von allen Queue-Rollen aus erreichbar
- [ ] API-Container ist fehlerfrei (`/api/health`), und die Migrationen sind angewendet, **bevor** die Worker starten
- [ ] Scheduler- und Worker-Container sind mit übereinstimmendem `VALKEY_KEY_PREFIX` gestartet
- [ ] Billing Console ist unter der vorgesehenen URL erreichbar (in der Produktion per HTTPS)
- [ ] Stripe-Webhook-Endpunkt ist für die produktive API-URL registriert, sofern Zahlungen aktiviert sind

### Smoke-Tests

- [ ] Legen Sie in einem Staging-Mandanten ein Testabonnement und eine Testrechnung an
- [ ] Prüfen Sie, ob Koordinator-Jobs im Bull Board erscheinen
- [ ] Prüfen Sie, ob die Erzeugung von Rechnungs-PDFs mit der geplanten Worker-Nebenläufigkeit gelingt
- [ ] Prüfen Sie, ob WebSocket-Verbindungen des Dashboards unter normaler Last stabil bleiben
- [ ] Prüfen Sie, ob Health-Endpunkte und zentrale Logs Traffic von api, worker und scheduler erhalten

### Sicherheitsgrundlage (Minimum)

- [ ] Keine Standard-Zugangsdaten für Datenbank, Valkey oder Bull Board in der Produktion
- [ ] `NODE_ENV=production`, CORS-Origins, Rate Limiting und `ENCRYPTION_KEY` sind gesetzt
- [ ] `TENANTS` / `TENANTS_ALLOW_DEFAULT` / `STATIC_API_KEY_TENANT_ID` sind für den Mehrmandanten-Umfang geprüft
- [ ] Stripe-Schlüssel und Webhook-Secret verwenden Werte des Live-Modus
- [ ] Alle Go-live-Punkte der **[Produktions-Checkliste](./production-checklist.md)** sind erledigt

## Checkliste Day-2-Betrieb

### Kapazität und Queues

- [ ] Überwachen Sie CPU und Arbeitsspeicher von API und Worker während PDF-Batches für Rechnungen und Bereitstellungsfenstern
- [ ] Beobachten Sie das Speicherwachstum von Valkey durch aufbewahrte BullMQ-Jobs (Jobs werden **nicht** automatisch entfernt)
- [ ] Skalieren Sie **Worker-Replikate** horizontal, bevor Sie die Nebenläufigkeit über CPU- bzw. Rate-Limit-Grenzen hinaus erhöhen
- [ ] Gleichen Sie die Größen von Postgres-Festplatte und PDF-/DATEV-Volumes regelmäßig mit der Aufbewahrungsrichtlinie ab
- [ ] Richten Sie Alarme für erhöhte Job-Fehlerraten und Fehler bei der Verarbeitung von Stripe-Webhooks ein

### Zuverlässigkeit

- [ ] Automatische Postgres-Backups sind eingerichtet und die Wiederherstellung ist getestet (einschließlich einer Prüfung pro Mandant)
- [ ] Volumes für Rechnungs-PDFs und DATEV-Exporte werden gemäß gesetzlicher bzw. steuerlicher Aufbewahrungspflicht gesichert
- [ ] Halten Sie vorherige Image-Tags bereit und üben Sie Rollbacks in Staging (Billing-Migrationen sind ggf. nur vorwärts möglich)
- [ ] Ersetzen oder rotieren Sie SMTP-, Stripe- und Cloud-Zugangsdaten nach einem festgelegten Zeitplan

### Konfigurationsänderung von Abonnements

- [ ] Prüfen Sie, ob `CONFIG_CHANGE_SCHEDULER_INTERVAL`, `CONFIG_CHANGE_SCHEDULER_BATCH_SIZE` und `CONFIG_CHANGE_PROCESSING_TIMEOUT_MS` zur erwarteten Last passen (Standardwerte: 30s / 100 / 15m), siehe [Umgebungskonfiguration](./environment-configuration.md) [ ] Für Cloud-init-Add-ons, die während der Laufzeit entfernt werden können: Setzen Sie entweder `deprovisionScriptTemplate` für ein echtes Rückgängigmachen auf dem Remote-Host, oder akzeptieren Sie, dass ein leerer bzw. nicht gesetzter Wert eine **reine Statusänderung** bedeutet (Zeile inaktiv, Snapshot geleert, kein Rückgängigmachen per SSH)
- [ ] Dynamische Billing-Provider-Plugins, die eine Größenänderung im laufenden Betrieb unterstützen, müssen in den Metadaten `supportsServerTypeUpgrade` / `supportsServerTypeDowngrade` setzen (fehlen sie, wird die Änderung abgelehnt), siehe [Konfigurationsänderung von Abonnements](../features/subscription-config-change.md) und [Dynamische Provider-Plugins](../features/dynamic-provider-plugins.md) [ ] Nach einer fehlgeschlagenen Konfigurationsänderung: Behandeln Sie bestätigte Snapshots als maßgeblich für die Abrechnung, rechnen Sie damit, dass Kunden die Änderung erneut einreichen, und gehen Sie nicht von einem Rollback der Infrastruktur aus

### Logging und Zugriff

- [ ] Zentralisieren Sie die strukturierten Logs aller Queue-Rollen und korrelieren Sie sie über `X-Correlation-Id` / `X-Request-Id`
- [ ] Beschränken Sie den Netzwerkzugriff auf Bull Board sowie Valkey und Postgres auf Anwendungs- und Betriebssubnetze
- [ ] Protokollieren Sie keine Stripe-Secrets, API-Schlüssel oder vollständigen personenbezogenen Daten

## Checkliste Offenlegung und Artefakte

Betreiber, die Decabill weiterverteilen oder betreiben, sollten Offenlegung und Lieferkettenhygiene an **[Schwachstellenmeldung und Artefakte](../security/vulnerability-reporting-and-artifacts.md)** und der **`SECURITY.md`** im Stammverzeichnis ausrichten.

### Unterstützte Versionen

- [ ] Stellen Sie für Sicherheitsupdates nur die **unterstützte 6.x.x**-Linie bereit
- [ ] Wenn Sie in der EU ein Produkt mit digitalen Elementen vertreiben, legen Sie **Ihr eigenes** Ende des Supportzeitraums (Monat/Jahr) fest und orientieren Sie sich dabei an der Upstream-Praxis für 2.x; bezeichnen Sie keine nicht unterstützten Linien als „unterstützt“

### Eingang von Meldungen (wenn Sie der verantwortliche Betreiber sind)

- [ ] Leiten Sie Sicherheitsmeldungen an **soc@forepath.io** weiter (oder an Ihr vertraglich vereinbartes Sicherheitspostfach, wenn Sie einen Fork oder ein eigenes Produkt-Branding pflegen)
- [ ] Bitten Sie Meldende **nicht**, Schwachstellen als öffentliche GitHub-Issues zu melden
- [ ] Bestätigen Sie den Eingang innerhalb von **48 Stunden**; verwenden Sie Zielzeiten nach Schweregrad (Critical 24h / High 48h / Medium 1 Woche / Low 2 Wochen nach der Bestätigung)
- [ ] Weisen Sie Meldungen von Massenscannern und ungeprüfte KI-generierte Meldungen zurück, ohne sie als gültige Befunde zu behandeln
- [ ] Stimmen Sie die Offenlegung ab, bevor Sie Details veröffentlichen; es gibt **kein offizielles Bug-Bounty-Programm**

### Artefakte und Integrität

- [ ] Halten Sie die bereitgestellte Release-Version fest und bewahren Sie die zugehörigen CycloneDX-SBOMs auf (`releases/<version>/sboms/`, `decabill-*.cdx.json`)
- [ ] Laden Sie bevorzugt von **[downloads.decabill.com](https://downloads.decabill.com/)** oder Ihrem signierten Vertriebskanal herunter
- [ ] Verfolgen Sie akzeptierte Restrisiken in **[Akzeptierte Risiken](../security/accepted-risks.md)** in Ihrem Review-Rhythmus
- [ ] Bevorzugen Sie Images und Pakete, die die Trivy-Prüfungen im Pull Request bestanden haben; dokumentieren Sie übernommene Ausnahmen aus `.trivyignore.yaml`

## Weiterführende Dokumentation

- **[Systemanforderungen](./system-requirements.md)** Kapazitäts-Richtwerte je Rolle
- **[Produktions-Checkliste](./production-checklist.md)** Vollständige Härtung für die Produktion
- **[Docker-Bereitstellung](./docker-deployment.md)** Compose-Aufbau und Volumes
- **[Hintergrund-Jobs](./background-jobs.md)** Queue-Rollen und Startreihenfolge
- **[Umgebungskonfiguration](./environment-configuration.md)** Variablen mit Einfluss auf Last und Sicherheit
- **[Schwachstellenmeldung und Artefakte](../security/vulnerability-reporting-and-artifacts.md)** Offenlegung und SBOM
- **[Betriebliche Härtung](../security/operational-hardening.md)** Umgesetzte Maßnahmen

---

_Passen Sie die Limits nach dem Go-live anhand der beobachteten CPU-Last, des Arbeitsspeichers und der Queue-Tiefe an._
