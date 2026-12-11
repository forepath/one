<!-- nav: Debugging-Leitfaden -->

# Debugging-Leitfaden

Strategien und Werkzeuge für das Debugging, mit denen Sie Probleme in Agenstra analysieren.

## Logging

### Anwendungs-Logs

So zeigen Sie die Anwendungs-Logs an:

```bash
# Backend Agent Controller
nx serve agenstra-backend-agent-controller

# Logs appear in console

# Backend Agent Manager
nx serve agenstra-backend-agent-manager

# Logs appear in console

# Docker containers
docker compose logs -f api
```

### Log-Level

Konfigurieren Sie die Log-Level über Umgebungsvariablen:

- `LOG_LEVEL=debug`: Detaillierte Debugging-Informationen
- `LOG_LEVEL=info`: Allgemeine Informationen
- `LOG_LEVEL=warn`: Warnungen
- `LOG_LEVEL=error`: Nur Fehler

### Log-Analyse

Häufige Muster in den Logs, auf die Sie achten sollten:

- **Verbindungsfehler**: Datenbank, WebSocket, HTTP
- **Authentifizierungsfehler**: ungültige Token, abgelaufene Zugangsdaten
- **Container-Fehler**: Docker-Operationen, Lebenszyklus von Containern
- **Rate Limiting**: 429-Fehler, überschrittene Grenzen

## Debugging-Werkzeuge

### Browser-DevTools

- **Tab „Network“**: HTTP-Requests und WebSocket-Verbindungen überwachen
- **Tab „Console“**: JavaScript-Fehler und Logs anzeigen
- **Tab „Application“**: Speicher, Cookies und Service Worker prüfen

### Debugging mit Docker

```bash
# View container logs
docker logs <container-name>

# Execute commands in container
docker exec -it <container-name> /bin/sh

# Inspect container
docker inspect <container-name>

# View container stats
docker stats <container-name>
```

### Debugging der Datenbank

```bash
# Connect to database
psql -h localhost -U postgres -d agent_controller

# View tables
\dt

# Query data
SELECT * FROM clients;

# View logs
tail -f /var/log/postgresql/postgresql.log
```

## Häufige Debugging-Szenarien

### Probleme mit der WebSocket-Verbindung

1. Prüfen Sie, ob die WebSocket-URL korrekt ist
2. Prüfen Sie, ob der WebSocket-Server läuft
3. Suchen Sie in der Browser-Konsole nach Fehlern
4. Sehen Sie sich die Logs der WebSocket-Verbindung an
5. Testen Sie die WebSocket-Verbindung manuell

### Probleme bei der Authentifizierung

1. Prüfen Sie, ob API-Schlüssel oder Token gültig sind
2. Prüfen Sie, ob das Token abgelaufen ist
3. Sehen Sie sich die Authentifizierungs-Logs an
4. Testen Sie die Authentifizierung manuell
5. Prüfen Sie die OIDC- / SAML-Konfiguration

### Probleme mit Containern

1. Prüfen Sie, ob der Docker-Daemon läuft
2. Prüfen Sie die Berechtigungen des Docker-Sockets
3. Sehen Sie sich die Container-Logs an
4. Prüfen Sie die Container-Konfiguration
5. Testen Sie das Erstellen von Containern manuell

## Debugging der Performance

### Performance der Anwendung

- Überwachen Sie die Antwortzeiten der API
- Prüfen Sie die Performance der Datenbankabfragen
- Überprüfen Sie die Latenz von WebSocket-Nachrichten
- Analysieren Sie den Ressourcenverbrauch der Container

### Performance der Datenbank

- Prüfen Sie das Log langsamer Abfragen
- Analysieren Sie die Ausführungspläne der Abfragen
- Überwachen Sie die Datenbankverbindungen
- Überprüfen Sie die Nutzung der Indizes

### Performance des Netzwerks

- Überwachen Sie die Netzwerklatenz
- Prüfen Sie den Durchsatz von WebSocket-Nachrichten
- Analysieren Sie die Request- und Antwortzeiten bei HTTP
- Überprüfen Sie das Connection Pooling

## Debugging im Netzwerk

### HTTP-Endpunkte testen

```bash
# Test API endpoint
curl http://localhost:3100/api/clients

# Test with authentication
curl -H "Authorization: Bearer <token>" http://localhost:3100/api/clients
```

### WebSocket-Verbindung testen

```bash
# Using wscat
wscat -c ws://localhost:3100/socket/clients

# Send event
{"event":"setClient","data":{"clientId":"client-uuid"}}
```

## Weiterführende Dokumentation

- **[Häufige Probleme](./common-issues.md)**: Häufige Probleme und Lösungen
- **[Bereitstellungsleitfaden](../deployment/README.md)**: Fehlerbehebung bei der Bereitstellung

---

_Zu konkreten Problemen siehe den Leitfaden [Häufige Probleme](./common-issues.md)._
