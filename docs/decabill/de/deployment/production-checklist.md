<!-- nav: Produktions-Checkliste -->

# Produktions-Checkliste für die Bereitstellung

Umfassende Checkliste für die Bereitstellung von Decabill in der Produktion.

## Checkliste vor der Bereitstellung

### Umgebungskonfiguration

- [ ] `NODE_ENV=production` in allen Anwendungen (auch ein nicht gesetztes `NODE_ENV` führt zum Produktionsverhalten; betreiben Sie die Produktion nie mit `development` oder `test`)
- [ ] `CORS_ORIGIN` mit den produktiven Origins von Billing Console und API konfiguriert
- [ ] `RATE_LIMIT_ENABLED=true` (oder nicht gesetzt; in der Produktion ist der Standardwert `true`)
- [ ] `RATE_LIMIT_LIMIT` passend zum erwarteten Traffic
- [ ] `STATIC_API_KEY` bzw. die Einstellungen für OIDC, SAML oder Benutzerkonten sicher konfiguriert
- [ ] `ENCRYPTION_KEY` auf einen starken Zufallswert gesetzt (erforderlich für verschlüsselte Abonnementdaten)
- [ ] Datenbank-Zugangsdaten sind keine Standardwerte
- [ ] `TENANTS` enthält nur die vorgesehenen Mandanten-IDs
- [ ] `TENANTS_ALLOW_DEFAULT=false`, wenn der Mandant `default` nicht erreichbar sein darf (reine Mehrmandanten-Bereitstellungen)
- [ ] `STATIC_API_KEY_TENANT_ID` gesetzt, wenn der API-Schlüssel nicht mandantenübergreifend gelten darf (siehe **[DR-002](../security/accepted-risks.md#dr-002-geltungsbereich-des-api-schlüssels-bei-mandantenfähiger-abrechnung-static_api_key_tenant_id-nicht-gesetzt)**)
- [ ] `BILLING_FRONTEND_URL` und `TENANT_FRONTEND_URLS` stimmen mit den Live-URLs der Console überein
- [ ] Stripe-Schlüssel und Webhook-Secret für den Live-Modus konfiguriert
- [ ] `STRIPE_CHECKOUT_SUCCESS_URL` und `STRIPE_CHECKOUT_CANCEL_URL` verwenden HTTPS-URLs der Console

### Valkey und Hintergrund-Jobs

- [ ] Valkey ist von API, Worker und Scheduler mit dem korrekten `VALKEY_KEY_PREFIX` erreichbar
- [ ] `QUEUE_ROLE=api` nur im API-Container; separate Worker- und Scheduler-Container
- [ ] API-Container ist fehlerfrei, bevor die Worker starten (Migrationen angewendet)
- [ ] `QUEUE_BULL_BOARD_USERNAME` und ein starkes `QUEUE_BULL_BOARD_PASSWORD` gesetzt, wenn Bull Board aktiviert ist (andernfalls schlägt der Start fehl; in der Produktion gibt es keinen Standardbenutzer)
- [ ] Bull Board in der Produktion deaktiviert oder netzwerkseitig beschränkt, wenn es nicht benötigt wird

### Frontend (Billing Console und Docs)

- [ ] CSP wird standardmäßig erzwungen: Prüfen Sie, ob Console und Docs funktionieren (kein von einer Fehlersuche übrig gebliebenes `CSP_ENFORCE=false`)
- [ ] Origins von Billing-API, WebSocket und Identity stehen in der Laufzeitkonfiguration `CONFIG` oder in `CSP_CONNECT_SRC_EXTRA`
- [ ] `CONFIG_ALLOWED_HOSTS` gesetzt, wenn Sie die Laufzeitkonfiguration `CONFIG` verwenden
- [ ] HTTPS-Terminierung am Load Balancer oder Ingress konfiguriert

### Sicherheit

- [ ] Alle Standardpasswörter geändert (Datenbank, Valkey bei Passwortschutz, Bull Board)
- [ ] API-Schlüssel sind stark und in einem Secrets-Manager abgelegt
- [ ] HTTPS/WSS für den gesamten Browser- und API-Traffic aktiviert
- [ ] CORS auf bestimmte Origins beschränkt
- [ ] Rate Limiting aktiviert
- [ ] Datenbankverbindungen verwenden SSL/TLS, sofern unterstützt
- [ ] Volume für Rechnungs-PDFs gesichert und zugriffsgeschützt
- [ ] DATEV-Export konfiguriert, sofern genutzt (`BILLING_DATEV_CONSULTANT_NUMBER`, `BILLING_DATEV_CLIENT_NUMBER`)
- [ ] Volume für `FILE_STORAGE_ROOT` auf api, worker und scheduler eingebunden (bei `FILE_STORAGE_PROVIDER=local`)
- [ ] Oder S3-kompatibler Speicher konfiguriert (`FILE_STORAGE_PROVIDER=s3` plus `FILE_STORAGE_S3_*`)
- [ ] `BILLING_DATEV_EXPORT_ENABLED=false` geprüft, wenn kein DATEV-Export benötigt wird (die Oberfläche wird über Capabilities ausgeblendet)
- [ ] Erlaubnisliste für globale Admin-Ansichten geprüft (`TENANTS_ALLOW_GLOBAL_VIEWS` — DATEV-Gesamtexport + Datei-Explorer)
- [ ] Beispielhafter DATEV-Export vor der Übergabe an die Steuerberatung mit dem DatevFormatPruefProgramm validiert
- [ ] SSH-Zugang für die Bereitstellung und Cloud-API-Token beschränkt (siehe **[DR-001](../security/accepted-risks.md#dr-001-bereitstellungs-ssh-skript-vorlagen)**)

### Datenbank

- [ ] PostgreSQL mit produktiven Zugangsdaten konfiguriert
- [ ] Automatische Backups eingerichtet und Wiederherstellung getestet
- [ ] Connection Pooling auf die Last abgestimmt
- [ ] Migrationen in Staging getestet

### Infrastruktur

- [ ] Container-Images mit Tags aus einer vertrauenswürdigen Registry (in der Produktion nicht `latest`, sofern die Richtlinie dies nicht erlaubt)
- [ ] Ressourcenlimits für API, Worker, Scheduler und Valkey gesetzt (siehe **[Systemanforderungen](./system-requirements.md)**)
- [ ] Zentrales Logging konfiguriert
- [ ] Health Checks und Uptime-Monitoring auf `/api/health`
- [ ] Mailhog durch produktiven SMTP-Server ersetzt

## Sicherheitsaspekte

### Authentifizierung

- Verwenden Sie in der Produktion für den interaktiven Mehrmandanten-Zugriff auf die Console den Modus oidc, saml oder users
- Setzen Sie **`AUTHENTICATION_METHOD`** explizit, wenn Ihre Richtlinie eine eindeutige Modusauswahl verlangt (siehe **[DR-004](../security/accepted-risks.md#dr-004-auflösung-der-authentifizierungsmethode-im-backend)**)
- Rotieren Sie `STATIC_API_KEY` nach einem festgelegten Zeitplan, wenn Sie ihn für Automatisierungen nutzen
- Legen Sie API-Schlüssel nie in Frontend-Bundles oder im öffentlichen `CONFIG`-JSON offen

### Mandantenfähigkeit

- Prüfen Sie vor dem Go-live die Behandlung von **`TENANTS`** und **`X-Tenant`**
- Setzen Sie **`TENANTS_ALLOW_DEFAULT=false`**, wenn der implizite Mandant `default` nicht erreichbar sein darf
- Verwenden Sie für Mandanten mit eigenem Branding bevorzugt eigene Console-URLs über `TENANT_FRONTEND_URLS`
- Machen Sie sich mit dem Geltungsbereich gemeinsam genutzter API-Schlüssel vertraut, der in **[DR-002](../security/accepted-risks.md#dr-002-geltungsbereich-des-api-schlüssels-bei-mandantenfähiger-abrechnung-static_api_key_tenant_id-nicht-gesetzt)** dokumentiert ist

### Netzwerksicherheit

- Beschränken Sie den Ingress auf die benötigten Ports (Console, API, WebSocket)
- Schirmen Sie den Bull-Board-Pfad (`/admin/queues`) per Firewall ab, sodass nur Betriebsnetze ihn erreichen
- Aktivieren Sie bei Bedarf eine WAF oder Rate Limiting am Edge

### Datenschutz

- Verschlüsseln Sie sensible Felder über `ENCRYPTION_KEY`
- Schützen Sie den Speicherpfad der Rechnungs-PDFs
- Beschränken Sie den Netzwerkzugriff auf Datenbank und Valkey auf die Anwendungssubnetze
- Beschränken Sie den Speicher der DATEV-Export-ZIPs auf den Admin-Downloadpfad (die API legt keine Rohpfade offen)

## Leistungsoptimierung

### Datenbank

- Indizieren Sie häufig abgefragte Billing-Tabellen (Abonnements, Rechnungen, Benutzer nach `tenant_id`)
- Überwachen Sie langsame Abfragen bei vom Scheduler gesteuerten Batch-Operationen
- Dimensionieren Sie Postgres für die Spitzenzeiten der Rechnungserstellung

### Anwendung

- Betreiben Sie Worker mit einem `QUEUE_WORKER_CONCURRENCY_<QUEUE>`, das auf CPU und die Rate Limits externer APIs abgestimmt ist
- Skalieren Sie Worker-Replikate horizontal (mehrere Worker-Container, dasselbe Valkey)
- Behalten Sie pro Bereitstellung genau einen logischen Koordinator als Scheduler bei (ein Scheduler-Container)

### Valkey

- Persistieren Sie Valkey je nach Wiederherstellungsanforderungen mit AOF oder RDB
- Überwachen Sie den Speicherverbrauch der BullMQ-Job-Historie (Jobs werden nicht automatisch entfernt)

## Monitoring einrichten

### Anwendungs-Monitoring

- Erfassen Sie die API-Latenz der Billing- und Admin-Endpunkte
- Überwachen Sie die Anzahl der WebSocket-Verbindungen im Namespace des Billing-Dashboards
- Richten Sie Alarme für Job-Fehlerraten im Bull Board oder in exportierten Queue-Metriken ein
- Erfassen Sie Fehler bei der Verarbeitung von Stripe-Webhooks

### Infrastruktur-Monitoring

- CPU und Arbeitsspeicher der Container für API, Worker und Scheduler
- Postgres-Verbindungen und Festplattenbelegung
- Valkey-Speicher und Zustand der Persistenz
- Festplattenbelegung des Volumes für Rechnungs-PDFs
- Festplattenbelegung des Volumes für Billing-Dateien (`FILE_STORAGE_ROOT`, einschließlich DATEV-Exporte)

### Logging

- Zentralisieren Sie die strukturierten Logs aller Queue-Rollen
- Korrelieren Sie Logs über `X-Correlation-Id` / `X-Request-Id`
- Protokollieren Sie keine Stripe-Secrets, API-Schlüssel oder vollständigen personenbezogenen Daten

## Backup-Strategien

### Datenbank-Backups

- Automatische Postgres-Backups, bei Bedarf mit Point-in-Time-Recovery
- Testen Sie die Wiederherstellung vor der Umstellung auf die Produktion
- Prüfen Sie nach einer Wiederherstellung auch die Daten pro Mandant

### Backups der Billing-Dateien

- Sichern Sie bei `local` das Volume `FILE_STORAGE_ROOT` (`customer/*`, `supplier/*`, `export/datev/`) bzw. bei `s3` den S3-kompatiblen Bucket
- Setzen Sie `BILLING_FILE_SIGNING_KEYS` (Schlüsselbund `kid:secret,...`, der erste Schlüssel signiert) oder das bisherige `BILLING_FILE_SIGNING_SECRET` für HMAC-Signaturen gespeicherter Dateien; behalten Sie alte Schlüssel im Bund, solange damit signierte Dateien prüfbar sein müssen
- Sichern Sie die Datenbank einschließlich `billing_signing_keys` (Signaturschlüssel für Dokumente, mit `ENCRYPTION_KEY` verschlüsselt): Die Prüfseite prüft eingebettete Signaturen gegen die dort gespeicherten Stammzertifikate, und die Schlüssel sind nur mit demselben `ENCRYPTION_KEY` verwendbar
- Richten Sie die Aufbewahrung von PDFs und DATEV-Exporten an den gesetzlichen und steuerlichen Vorgaben aus
- Dokumentieren Sie, ob in der Produktion DATEV-Exporte pro Mandant oder Gesamtexporte verwendet werden

### Konfigurations-Backups

- Versionieren Sie Bereitstellungsmanifeste und nicht geheime Konfiguration
- Legen Sie Secrets in einem Vault ab und dokumentieren Sie die Rotationsverfahren

## Ablauf der Bereitstellung

1. **Vor der Bereitstellung** Führen Sie die vollständige Testsuite und die Sicherheitsscans aus
   - Prüfen Sie die **[Akzeptierten Risiken](../security/accepted-risks.md)** auf Pflichten für Betreiber
   - Validieren Sie die Umgebung in Staging mit produktionsnahen `TENANTS` und dem Stripe-Testmodus

2. **Bereitstellung** Stellen Sie Postgres und Valkey bereit
   - Stellen Sie die API bereit und warten Sie, bis `/api/health` fehlerfrei antwortet
   - Stellen Sie Scheduler und Worker bereit
   - Stellen Sie die Frontends bereit
   - Registrieren Sie den Stripe-Webhook-Endpunkt für die produktive URL

3. **Nach der Bereitstellung** Prüfen Sie die Health-Endpunkte
   - Legen Sie in einem Staging-Mandanten ein Testabonnement und eine Testrechnung an
   - Prüfen Sie, ob Koordinator-Jobs im Bull Board erscheinen
   - Überwachen Sie die Logs auf Migrations- oder Valkey-Verbindungsfehler

## Rollback-Plan

- Halten Sie vorherige Image-Tags in der Registry bereit
- Dokumentieren Sie die Einschränkungen beim Zurückrollen von Datenbankmigrationen (Billing-Migrationen sind ggf. nur vorwärts möglich)
- Üben Sie Rollbacks in Staging mit Volume-Snapshots

## Weiterführende Dokumentation

- **[Betriebshandbuch](./operator-runbook.md)** Checklisten zu Kapazität, Installationsprüfung, Day-2-Betrieb und Offenlegung
- **[Systemanforderungen](./system-requirements.md)** Richtwerte für CPU, Arbeitsspeicher und Festplatte
- **[Docker-Bereitstellung](./docker-deployment.md)** Bereitstellung in Containern
- **[Umgebungskonfiguration](./environment-configuration.md)** Umgebungsvariablen
- **[Hintergrund-Jobs](./background-jobs.md)** Startreihenfolge der Queues
- **[Fehlerbehebung](../troubleshooting/README.md)** Anleitungen zur Problemlösung

---

_Die einzelnen Bereitstellungsschritte finden Sie unter [Docker-Bereitstellung](./docker-deployment.md)._
