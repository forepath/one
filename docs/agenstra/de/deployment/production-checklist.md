<!-- nav: Produktions-Checkliste -->

# Checkliste für die Bereitstellung in Produktion

Umfassende Checkliste für die Bereitstellung von Agenstra in Produktion.

## Checkliste vor der Bereitstellung

### Umgebungskonfiguration

- `NODE_ENV=production` ist für alle Anwendungen gesetzt (auch ohne gesetztes `NODE_ENV` gilt das Produktionsverhalten; betreiben Sie Produktion nie mit `development` oder `test`)
- `CORS_ORIGIN` ist mit Ihren Produktionsdomains konfiguriert
- `RATE_LIMIT_ENABLED=true` (oder nicht gesetzt; in Produktion ist der Standardwert `true`)
- `RATE_LIMIT_LIMIT` hat einen für Ihren Anwendungsfall passenden Wert
- `STATIC_API_KEY` oder die OIDC- bzw. SAML-Einstellungen sind konfiguriert
- Die Datenbank-Zugangsdaten sind sicher und keine Standardwerte
- `ENCRYPTION_KEY` ist für die Verschlüsselung sensibler Daten gesetzt (Agent Controller und Agent Manager; ohne diesen Wert schlägt der Start fehl)
- `QUEUE_BULL_BOARD_USERNAME` und `QUEUE_BULL_BOARD_PASSWORD` sind beide gesetzt, wenn Bull Board aktiviert ist (andernfalls schlägt der Start fehl)
- **Backend Agent Controller**: `CLIENT_ENDPOINT_ALLOWED_HOSTS` ist gesetzt (kommagetrennte Hostnamen oder `*`); fehlt der Wert, beendet sich der Prozess in Produktion beim Start (siehe [Umgebungskonfiguration](./environment-configuration.md))

### Sicherheit

- Alle Standardpasswörter sind geändert
- Die API-Schlüssel sind stark und eindeutig
- Der OIDC- bzw. SAML-Identity-Provider ist korrekt konfiguriert (falls verwendet); bevorzugen Sie `OIDC_AUDIENCE` / `OIDC_AUTHORIZED_PARTIES` und `SAML_IDP_ISSUER`
- HTTPS/WSS ist für alle Verbindungen aktiviert
- CORS ist auf bestimmte Origins beschränkt
- Rate Limiting ist aktiviert
- Datenbankverbindungen nutzen SSL/TLS
- Die Berechtigungen des Docker-Sockets sind eingeschränkt (falls zutreffend); die API-Images laufen als Nicht-Root-Benutzer `agenstra` und gleichen die Socket-GID beim Start ab
- Die Images enthalten **kein** `sudo` bzw. keine sudoers-Konfiguration; privilegierte Initialisierung beschränkt sich auf den Root-Entrypoint vor dem Rechteabbau (siehe [Sicherheit der Container-Images](../security/container-images.md#rechtemodell-kein-sudo))
- Der Host-Pfad `/opt/agents` existiert und ist für die Container-UID **10001** beschreibbar (oder Sie verlassen sich auf `chown` im Entrypoint nach dem Bind-Mount)
- **API- und Worker-Images** des Managers werden gemeinsam auf denselben Release-Tag aktualisiert
- `DOCKER_GID` des Images entspricht beim Build der API-Images von Manager und Controller der GID der Host-Gruppe `docker` (siehe [Docker-Bereitstellung](./docker-deployment.md#container-sicherheit-images))

### Datenbank

- PostgreSQL ist mit passenden Zugangsdaten konfiguriert
- Datenbank-Backups sind eingerichtet
- Das Connection-Pooling der Datenbank ist optimiert
- Die Datenbankmigrationen sind getestet
- Die Datenbankindizes sind optimiert

### Infrastruktur

- Docker ist korrekt konfiguriert
- Der Docker-Socket ist sicher eingebunden (Agent Manager); Sie kennen die Folgen für die Rechte auf Host-Ebene
- Container-Images nutzen Nicht-Root-Benutzer; Secrets werden beim Deployment übergeben und nicht in Images eingebaut
- Ressourcenlimits für Container sind gesetzt (siehe **[Systemanforderungen](./system-requirements.md)**)
- Logging ist konfiguriert
- Monitoring ist eingerichtet
- Health-Checks sind konfiguriert

## Sicherheitsaspekte

### Authentifizierung

- Nutzen Sie starke API-Schlüssel oder einen korrekt konfigurierten OIDC- bzw. SAML-Identity-Provider
- Setzen Sie **`AUTHENTICATION_METHOD`** in Produktion ggf. explizit, wenn Ihre Richtlinien eine völlig eindeutige Wahl des Modus verlangen (siehe **[Akzeptierte Risiken - AR-003](../security/accepted-risks.md)**)
- Aktivieren Sie Ablauf und Erneuerung von Token
- Setzen Sie ein sauberes Sitzungsmanagement um
- Nutzen Sie HTTPS für die gesamte API-Kommunikation

### Netzwerksicherheit

- Beschränken Sie CORS auf bestimmte Origins
- Beschränken Sie den Zugriff mit Firewall-Regeln
- Aktivieren Sie Rate Limiting
- Überwachen Sie verdächtige Aktivitäten

### Datenschutz

- Verschlüsseln Sie sensible Daten im Ruhezustand
- Nutzen Sie sichere Datenbankverbindungen
- Schützen Sie Zugangsdaten und API-Schlüssel
- Setzen Sie angemessene Zugriffskontrollen um

## Leistungsoptimierung

### Datenbank

- Konfigurieren Sie Connection-Pooling
- Optimieren Sie Datenbankabfragen
- Legen Sie passende Indizes an
- Überwachen Sie die Abfrageleistung

### Anwendung

- Aktivieren Sie die Optimierungen des Produktionsmodus
- Konfigurieren Sie Caching, wo es sinnvoll ist
- Optimieren Sie die Ressourcenzuteilung der Container
- Überwachen Sie die Anwendungsleistung

### Netzwerk

- Nutzen Sie ein CDN für die Frontend-Assets
- Aktivieren Sie HTTP/2
- Konfigurieren Sie passende Timeouts
- Überwachen Sie die Netzwerklatenz

## Monitoring einrichten

### Anwendungsmonitoring

- Richten Sie Application Performance Monitoring (APM) ein
- Konfigurieren Sie eine Fehlerverfolgung
- Überwachen Sie die Antwortzeiten der API
- Verfolgen Sie den Zustand der WebSocket-Verbindungen

### Infrastrukturmonitoring

- Überwachen Sie die Ressourcennutzung der Container
- Verfolgen Sie die Datenbankleistung
- Überwachen Sie den Netzwerkverkehr
- Richten Sie Alarme ein

### Logging

- Zentralisieren Sie die Logs
- Konfigurieren Sie die Log-Rotation
- Richten Sie eine Log-Aggregation ein
- Überwachen Sie Fehler

## Backup-Strategien

### Datenbank-Backups

- Richten Sie automatische Datenbank-Backups ein
- Testen Sie die Wiederherstellung aus Backups
- Bewahren Sie Backups sicher auf
- Legen Sie Aufbewahrungsrichtlinien für Backups fest

### Konfigurations-Backups

- Sichern Sie die Umgebungskonfigurationen
- Versionieren Sie die Konfigurationsdateien
- Dokumentieren Sie Konfigurationsänderungen
- Testen Sie die Wiederherstellung der Konfiguration

## Ablauf der Bereitstellung

1. **Vor der Bereitstellung** Prüfen und testen Sie alle Änderungen
   - Führen Sie die vollständige Testsuite aus
   - Prüfen Sie auf Sicherheitslücken
   - Prüfen Sie die Konfiguration

2. **Bereitstellung** Stellen Sie zuerst in Staging bereit
   - Testen Sie die Bereitstellung in Staging
   - Stellen Sie in Produktion bereit
   - Überwachen Sie die Bereitstellung

3. **Nach der Bereitstellung** Prüfen Sie, ob alle Dienste laufen
   - Prüfen Sie die Health-Endpunkte
   - Durchsuchen Sie die Logs nach Fehlern
   - Testen Sie die kritischen Funktionen

## Rollback-Plan

- Dokumentieren Sie die Rollback-Verfahren
- Testen Sie den Rollback-Ablauf
- Halten Sie frühere Versionen verfügbar
- Halten Sie Rollback-Skripte bereit

## Weiterführende Dokumentation

- **[Betriebshandbuch](./operator-runbook.md)** Checklisten für Kapazität, Installationsprüfung, laufenden Betrieb und Offenlegung
- **[Systemanforderungen](./system-requirements.md)** Richtwerte für CPU, Arbeitsspeicher und Festplatte
- **[Docker-Bereitstellung](./docker-deployment.md)** Bereitstellung in Containern
- **[Umgebungskonfiguration](./environment-configuration.md)** Umgebungsvariablen
- **[Fehlerbehebung](../troubleshooting/README.md)** Anleitungen zur Problemlösung

---

_Ausführliche Informationen zur Bereitstellung finden Sie in der Anleitung [Docker-Bereitstellung](./docker-deployment.md)._
