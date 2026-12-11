<!-- nav: Fehlerbehebung -->

# Dokumentation zur Fehlerbehebung

Dieser Abschnitt enthält Anleitungen, mit denen Sie häufige Probleme in Decabill beheben und Fehler gezielt untersuchen.

## Übersicht

Die Anleitungen zur Fehlerbehebung helfen Ihnen dabei:

- häufige Probleme bei Abrechnung und Bereitstellung zu erkennen und zu beheben
- Probleme mit API, WebSocket, Queues und Zahlungen effektiv zu debuggen
- Fehlermeldungen und Log-Muster zu verstehen
- schnell Lösungen zu finden

## Anleitungen zur Fehlerbehebung

### [Häufige Probleme](./common-issues.md)

Häufige Probleme und ihre Lösungen:

- Verbindungs- und CORS-Probleme
- Probleme mit Authentifizierung und Mandantenfähigkeit
- Fehler bei Stripe-Zahlungen und -Webhooks
- Ausfälle von Hintergrund-Jobs und Valkey
- Probleme mit Datenbank und Migrationen

### [Debugging-Leitfaden](./debugging-guide.md)

Strategien und Werkzeuge für das Debugging:

- Logging und Log-Analyse
- Bull Board und Queue-Inspektion
- Tests von API und WebSocket
- Debugging der Performance

## Schnelle Fehlerbehebung

### Verbindungsprobleme

- Prüfen Sie, ob die Billing API auf Port **3200** läuft. Prüfen Sie `API_URL` und `CSP_CONNECT_SRC_EXTRA` der Billing Console
- Stellen Sie sicher, dass `CORS_ORIGIN` den Origin der Console enthält

### Authentifizierungsprobleme

- Prüfen Sie API-Schlüssel, OIDC-Access-Token oder SAML-Sitzung
- Prüfen Sie, ob der Header **`X-Tenant`** einem zulässigen Mandanten entspricht
- Prüfen Sie **`STATIC_API_KEY_TENANT_ID`**, wenn die Authentifizierung per API-Schlüssel für einige Mandanten fehlschlägt

### Hintergrund-Jobs

- Stellen Sie sicher, dass Valkey auf Port **6380** (Compose-Standard) erreichbar ist
- Achten Sie darauf, dass der API-Container fehlerfrei läuft, bevor der Worker startet
- Öffnen Sie Bull Board unter `http://localhost:3200/admin/queues`

## Hilfe erhalten

Wenn Probleme auftreten:

1. Lesen Sie **[Häufige Probleme](./common-issues.md)**
2. Arbeiten Sie den **[Debugging-Leitfaden](./debugging-guide.md)** durch
3. Prüfen Sie die Logs der Anwendung und der Worker
4. Ziehen Sie **[Bereitstellung](../deployment/README.md)** und **[Umgebungskonfiguration](../deployment/environment-configuration.md)** hinzu

## Weiterführende Dokumentation

- **[Akzeptierte Sicherheitsrisiken](../security/accepted-risks.md)**: Bekannte, dokumentierte Verhaltensweisen (DR-001 bis DR-005)
- **[Hintergrund-Jobs](../deployment/background-jobs.md)**: Queue-Rollen und Bull Board

---

_Zu konkreten Problemen siehe [Häufige Probleme](./common-issues.md)._
