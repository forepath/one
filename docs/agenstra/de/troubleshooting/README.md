<!-- nav: Fehlerbehebung -->

# Dokumentation zur Fehlerbehebung

Dieser Abschnitt enthält Anleitungen, mit denen Sie häufige Probleme im Agenstra-System beheben und Fehler analysieren.

## Übersicht

Die Anleitungen zur Fehlerbehebung helfen Ihnen dabei:

- Häufige Probleme zu erkennen und zu beheben
- Fehler wirksam zu analysieren
- Fehlermeldungen zu verstehen
- Schnell Lösungen zu finden

## Anleitungen zur Fehlerbehebung

### [Häufige Probleme](./common-issues.md)

Häufige Probleme und ihre Lösungen:

- Verbindungsprobleme
- Probleme bei der Authentifizierung
- Probleme mit Containern
- WebSocket-Probleme
- Fehler bei Dateioperationen
- Datenbankprobleme

### [Debugging-Leitfaden](./debugging-guide.md)

Strategien und Werkzeuge für das Debugging:

- Logging und Log-Analyse
- Debugging-Werkzeuge
- Häufige Debugging-Szenarien
- Debugging der Performance
- Debugging im Netzwerk

## Schnelle Fehlerbehebung

### Verbindungsprobleme

- Prüfen Sie, ob die Dienste laufen
- Stellen Sie sicher, dass die Ports nicht belegt sind
- Prüfen Sie die Firewall-Regeln
- Prüfen Sie die Netzwerkverbindung

### Probleme bei der Authentifizierung

- Prüfen Sie die API-Schlüssel bzw. die OIDC- / SAML-Konfiguration
- Prüfen Sie, ob Token abgelaufen sind
- Sehen Sie sich die Authentifizierungs-Logs an
- Prüfen Sie die Zugangsdaten

### Probleme mit Containern

- Prüfen Sie, ob der Docker-Daemon läuft
- Prüfen Sie die Berechtigungen des Docker-Sockets
- Sehen Sie sich die Container-Logs an
- Prüfen Sie die Ressourcengrenzen der Container

## Hilfe erhalten

Wenn Probleme auftreten:

1. Lesen Sie den Leitfaden [Häufige Probleme](./common-issues.md)
2. Sehen Sie sich den [Debugging-Leitfaden](./debugging-guide.md) an
3. Prüfen Sie die Anwendungs-Logs
4. Werten Sie die Fehlermeldungen aus
5. Ziehen Sie die [Dokumentation](../README.md) zu Rate

## Weiterführende Dokumentation

- **[Erste Schritte](../getting-started.md)**: Anleitung zur Einrichtung
- **[Bereitstellung](../deployment/README.md)**: Anleitungen zur Bereitstellung
- **[Anwendungen](../applications/README.md)**: Dokumentation der Anwendungen

---

_Zu konkreten Problemen siehe den Leitfaden [Häufige Probleme](./common-issues.md)._
