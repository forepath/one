<!-- nav: MCP-Server -->

# MCP-Server

Decabill hat einen eingebauten Remote-Server für das [Model Context Protocol](https://modelcontextprotocol.io). KI-Clients wie Claude Code, Cursor, Visual Studio Code oder OpenCode verbinden sich damit und können dann mit allem arbeiten, was die REST-API bietet, mit den Rechten eines persönlichen Zugriffstokens.

Er ist Teil der API: Es gibt nichts zu installieren und nichts zusätzlich zu betreiben. Der Server ist standardmäßig eingeschaltet. Nutzen kann ihn erst, wer ein Token mit dem Scope `mcp:write` erstellt.

## KI-Client verbinden

1. Öffnen Sie **Zugriffstoken** (`/settings/tokens`) in der Billing Console und erstellen Sie ein Token mit dem Scope **KI-Zugriff (MCP)** (`mcp:write`) und nur den weiteren Scopes, die der Client wirklich braucht. „Alle auswählen“ lässt den MCP-Scope absichtlich aus.
2. Wählen Sie **KI-Client verbinden** in der Kopfzeile derselben Seite. Dort stehen die Serveradresse und eine fertige Konfiguration für jeden Client.
3. Ersetzen Sie das Beispiel-Token durch Ihres.

Claude Code:

```bash
claude mcp add --transport http decabill https://billing.example.com/api/mcp/default \
  --header "Authorization: Bearer fp_pat_YOUR_TOKEN"
```

Cursor (`~/.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "decabill": {
      "url": "https://billing.example.com/api/mcp/default",
      "headers": { "Authorization": "Bearer fp_pat_YOUR_TOKEN" }
    }
  }
}
```

Jeder andere Client funktioniert ebenfalls, wenn er Streamable HTTP und einen eigenen Header `Authorization` unterstützt.

Der Mandant ist Teil der Adresse (`/api/mcp/{tenant}`), weil man sich bei MCP-Clients nicht auf den Header `X-Tenant` verlassen kann. `/api/mcp` nutzt den Standardmandanten oder den Mandanten des Headers, wenn ein Client ihn sendet. Ein Token funktioniert nur für den Mandanten, in dem es erstellt wurde.

## Tools

Die API hat viel zu viele Operationen für je ein eigenes Tool. Wenige Tools finden und führen sie alle aus:

| Tool                   | Zweck                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `guide`                | Wie man mit Decabill arbeitet: Bereiche, typische Abläufe, Regeln und Limits       |
| `search_operations`    | Findet Operationen nach Wörtern, Bereich oder Zugriffsart                          |
| `describe_operation`   | Parameter, Body, Antwort und erforderliche Scopes einer Operation                  |
| `run_read_operation`   | Führt eine Operation aus, die nur liest                                            |
| `run_write_operation`  | Führt eine Operation aus, die etwas anlegt oder ändert                             |
| `run_delete_operation` | Führt eine Operation aus, die etwas löscht oder sich nicht rückgängig machen lässt |
| `wait_for_events`      | Wartet bis zu zwei Minuten auf Live-Ereignisse (WebSocket)                         |

```mermaid
sequenceDiagram
    participant C as KI-Client
    participant M as MCP-Server
    participant A as API (derselbe Prozess)

    C->>M: search_operations "open invoices"
    M-->>C: passende Operationen, die dieses Token nutzen darf
    C->>M: run_read_operation listInvoices
    M->>M: Scope, Zugriffsregeln, Limits
    M->>A: Request mit den Rechten des Tokens
    A-->>M: Antwort
    M-->>C: Ergebnis, als Daten gekennzeichnet
```

Clients können pro Tool nach einer Bestätigung fragen, weil Lesen, Ändern und Löschen getrennte Tools sind. Eine Operation mit dem falschen Tool auszuführen wird abgelehnt. Operationen, die sich nicht rückgängig machen lassen, zählen als Löschen, auch wenn sie etwas anlegen: Eine [Domain](./domains.md) zu registrieren, zu übertragen oder zu verlängern braucht `run_delete_operation`.

Die Liste der Operationen entsteht beim Start aus den registrierten Routen und wird mit den OpenAPI- und AsyncAPI-Dokumenten beschrieben. Sie passt daher immer zur laufenden Version. Routen von Add-ons und [Plugins](./dynamic-provider-plugins.md#contributor-nest-module-nestmodule) gehören dazu, sobald sie registriert sind.

Dateien werden als kodierter Inhalt mit Name und Typ zurückgegeben; Uploads werden genauso gesendet.

## Sicherheit

- **Nur persönliche Zugriffstoken.** Konsolensitzungen, App-Token und `STATIC_API_KEY` werden abgelehnt. Mit `AUTHENTICATION_METHOD=api-key` oder `mtls` ist der Server nicht verfügbar, weil es in diesen Modi keine Token gibt.
- **Keine zusätzlichen Rechte.** Jede Operation durchläuft dieselben Prüfungen wie ein normaler API-Request: Scopes, Rolle, Mandant, Kontosperren und Rate Limits. Das Widerrufen eines Tokens, das Entfernen eines Scopes und das Herabstufen des Benutzers wirken sofort.
- **Ein eigener Scope.** `mcp:write` öffnet nur den MCP-Server. Bestehende Token erhalten ihn nicht, „Alle auswählen“ fügt ihn nicht hinzu, und Apps können ihn nicht anfordern.
- **Interaktive Funktionen bleiben interaktiv.** Token, Apps und die MCP-Einstellungen lassen sich nicht über den MCP-Server verwalten.
- **Ergebnisse sind Daten.** Texte von Kunden, aus Tickets oder Dateien sind als Daten gekennzeichnet, damit der KI-Client sie nicht als Anweisungen behandelt. Das senkt das Risiko von Prompt Injection, schließt es aber nicht aus: Geben Sie einem Client nur die nötigen Scopes und lassen Sie die Bestätigung für Änderungen eingeschaltet.

## Verwaltung

Administratoren (nicht Manager) finden die Seite **MCP-Server** (`/mcp`) in der Administration der Konsole. Änderungen gelten sofort.

- **Übersicht:** Zustand, Serveradresse, erforderlicher Scope und die Einrichtung für jeden Client. Der Ein-/Aus-Knopf schaltet den Server ein oder aus.
- **Zugriff:** alle Operationen mit ihrem Zustand. **Zugriffsregeln** erlaubt oder sperrt Lesen, Schreiben und Löschen sowie ganze Bereiche; das Zeilenmenü und die Sammelaktionen sperren einzelne Operationen. Diese Regeln schränken nur ein, was ein Token darf, sie erweitern es nie.
- **Aktivität:** wer welche Operation mit welchem Token ausgeführt hat, das Ergebnis und die Dauer. Parameter und Inhalte werden nie gespeichert. Einträge werden nach 30 Tagen entfernt.

Dieselben Funktionen gibt es in der API (`/mcp-settings`, nur interaktive Sitzungen von Administratoren). Jede Änderung sendet das Webhook-Ereignis `mcp.settings_updated`.

`MCP_ENABLED=false` schaltet den Server für die ganze Installation aus; die Konsole zeigt dann, dass der Betreiber dies getan hat.

## Limits

| Limit                                  | Wert                                      |
| -------------------------------------- | ----------------------------------------- |
| Requests pro Benutzer                  | 240 pro Minute                            |
| Gleichzeitige Operationen pro Benutzer | 5                                         |
| Größe eines Requests (mit Uploads)     | 10 MB                                     |
| Größe einer Antwort oder Datei         | 5 MB                                      |
| Text eines Ergebnisses                 | 200.000 Zeichen                           |
| Warten auf Ereignisse                  | bis zu 120 Sekunden, bis zu 50 Ereignisse |

Die Rate Limits der API gelten zusätzlich. Limits pro Benutzer umfassen alle Tokens dieses Benutzers. Jeder Request enthält eine Nachricht; Batches werden abgelehnt. Eine Operation zählt, bis sie wirklich beendet ist, auch wenn der Client die Verbindung trennt.

## Fehlerbehebung

| Antwort                             | Bedeutung                                                                                                                                                                                       |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `400`                               | Unbekannter Mandant, ein anderer Mandant im Header `X-Tenant` oder ein ungültiger Request                                                                                                       |
| `401`                               | Das Token fehlt oder ist falsch, abgelaufen oder widerrufen                                                                                                                                     |
| `403`                               | Nicht das persönliche Zugriffstoken selbst (auch Sitzungstokens von `/auth/token` werden abgelehnt), dem Token fehlt der Scope `mcp:write`, oder ein Administrator hat den Server ausgeschaltet |
| `404`                               | Falsche Adresse, oder der Server ist in dieser Installation nicht verfügbar                                                                                                                     |
| `413`                               | Der Request ist größer als 10 MB                                                                                                                                                                |
| `429`                               | Zu viele Requests; versuchen Sie es nach der Zeit in `Retry-After` erneut                                                                                                                       |
| „Nicht erlaubt“ bei einer Operation | Ein Scope fehlt oder ein Administrator hat sie gesperrt; die Meldung nennt den Grund                                                                                                            |

## Verwandte Dokumentation

- **[Authentifizierung](./authentication.md)** Persönliche Zugriffstoken und Scopes
- **[Webhooks](./webhooks.md)** Ereignis `mcp.settings_updated`
- **[Dynamische Provider-Plugins](./dynamic-provider-plugins.md)** Routen eines Plugins beschreiben
