<!-- nav: Chat-Oberfläche -->

# Chat-Oberfläche

KI-Chat mit Antworten in Echtzeit. Sie senden Nachrichten an Agenten und erhalten sofort Antworten. Jede Agentenumgebung unterstützt mehrere für Benutzer sichtbare Chat-Sitzungen.

## Übersicht

Die Chat-Oberfläche ermöglicht bidirektionale Kommunikation mit KI-Agenten in Echtzeit. Nachrichten werden über WebSocket gesendet, Antworten treffen sofort ein. Der Chatverlauf wird pro Chat-Sitzung gespeichert und lässt sich bei der Anmeldung oder beim Wechsel der Sitzung wiederherstellen.

## Chat-Sitzungen

Jeder Agent (jede Umgebung) hat:

- **Primäre Sitzung**: wird mit dem Agenten angelegt; `kind: primary`. Standardziel, wenn `chatId` fehlt.
- **Benutzersitzungen**: zusätzliche Threads (`kind: user`), die Betreiber anlegen, umbenennen und löschen.

Antworten zum Agentenprofil enthalten:

- `chats`: Zusammenfassungen der für Benutzer sichtbaren Sitzungen
- `primaryChatId`: ID der primären Sitzung

### Verborgene Sitzungen

Hintergrund- und Hilfsabläufe verwenden reservierte Werte für `resumeSessionSuffix`. Diese Sitzungen stehen **nicht** in `chats` und erscheinen nicht in der Sitzungsauswahl der Konsole:

- `-prompt-enhance`
- `-ticket-body`
- `-ticket-auto-*` (z. B. `-ticket-auto-pre`, `-ticket-auto-loop`, `-ticket-auto-commit-msg`)
- `-plan-{planId}` (Erkunden/Verfeinern im Plan Mode im Chat; nur Berechtigungen zum Erkunden)

Die Regeln für Suffixe finden Sie unter [Agent-Runtime](../ai-agents/agent-runtime.md), den Produktablauf des Plan Mode unter [Plan Mode im Chat](./chat-plan-mode.md).

**Laufkarten** der Ticket-Automatisierung in der Chat-Zeitleiste sind Agentenarbeit im Bereich der Umgebung. Die Konsole bettet sie aber **nur in der primären Chat-Sitzung** ein. Nebensitzungen (`user`) zeigen die Nachrichten der jeweiligen Sitzung ohne Automatisierungskarten.

**Chat-Plan-Karten** gehören zu dem **sichtbaren Chat**, in dem sie erstellt wurden (`plan.chatId`): Sie erscheinen entsprechend in der primären Sitzung oder in Benutzersitzungen und bleiben über Hydrate auch nach einem harten Neuladen erhalten.
Badges für Ungelesenes im Dropdown der Chat-Sitzungen folgen derselben Regel: Jede sichtbare Sitzung hat ihre eigene Ungelesen-Markierung (auch dann sichtbar, wenn die Sitzung ausgewählt ist); Automatisierungsaktivität markiert nur die primäre Sitzung als ungelesen. Wählen Sie eine Sitzung aus, wird sie als gelesen markiert. Der Dropdown-Schalter zeigt ein Badge, sobald irgendeine sichtbare Sitzung der Umgebung Ungelesenes enthält.

### REST-API

Konsole und API-Clients verwalten Sitzungen über den Agent Controller (per Proxy an den Manager weitergeleitet):

- Basispfad: `/clients/{id}/agents/{agentId}/chats`
- Auflisten, anlegen, abrufen, ändern (Titel), löschen
- `GET .../chats/count`
- `GET .../chats/{chatId}/messages`: paginierter Nachrichtenverlauf einer Sitzung

Im Manager liegen dieselben Operationen unter `/api/agents/:agentId/chats`.

### Sitzung wiederherstellen

- Die **Anmeldung** kann optional `chatId` enthalten; fehlt sie, gilt die primäre Sitzung.
- **`restoreChat`** mit `{ chatId }` (optional `beforeMessageId`, `limit`) leert auf der ersten Seite den lokalen Thread und sendet ein **`chatMessageBatch`** für das neueste Fenster (standardmäßig 20 Nachrichten), danach `restoreChatSuccess` mit `hasMoreOlder` / `oldestMessageId`.
- Scrollen Sie im Chat nach oben, wird der nächstältere Batch geladen (`beforeMessageId`). Die Konsole stellt ihn voran, ohne erzwungen nach unten zu scrollen.
- Das automatische Scrollen bleibt am unteren Ende, bis der Benutzer nach oben scrollt. Ein Steuerelement zum Springen ans Ende aktiviert es wieder.
- Der Sitzungswechsel in der Konsole nutzt denselben Wiederherstellungsweg, sodass der Verlauf auf die gewählte `chatId` beschränkt bleibt.

## Funktionen

### Kommunikation in Echtzeit

- Nachrichten an Agenten senden (optional auf eine `chatId` bezogen)
- Sofort Antworten erhalten
- Zwischen mehreren Sitzungen pro Umgebung wechseln
- Chatverlauf pro Sitzung ansehen
- Markdown-Darstellung
- Syntaxhervorhebung in Codeblöcken
- **Chat-Pläne** aus dem Prompt des Eingabebereichs erstellen, ihre Karten in der Zeitleiste prüfen, sie in einem Detaildialog verfeinern und den freigegebenen Plan zurück im sichtbaren Chat ausführen

### Nachrichtentypen

#### Benutzernachrichten

Nachrichten, die der Benutzer an den Agenten sendet:

```typescript
{
  from: 'user',
  text: 'Hello, agent!',
  timestamp: '2024-01-01T00:00:00Z',
  chatId: 'chat-session-uuid' // present when tied to a persisted session
}
```

#### Agentennachrichten

Antworten des Agenten:

```typescript
{
  from: 'agent',
  response: {
    type: 'text',
    result: 'Hello, user!'
  },
  timestamp: '2024-01-01T00:00:00Z',
  chatId: 'chat-session-uuid'
}
```

#### Eingebettete Tool-Aufrufe

Bekannte OpenCode-Tools (`bash`, `read`, `glob`, `grep`, `edit`, `write`, `apply_patch`, `todowrite`, `webfetch`, `websearch`, `task`, `skill`, `invalid` sowie Aliase) erscheinen in der Chat-Zeitleiste als strukturierte, eingebettete Elemente (Listen, Codeauszüge, Unified Diffs, Status-Badges). Statuszeilen von OpenCode `todo.updated` (Titel `Todos`) verwenden dieselbe eingebettete Checkliste, die aus dem strukturierten Payload `todos` oder aus Checklistentext geparst wird. Tool-Zeilen verwenden ein bündiges, eigenes Aufklappelement (mit derselben linken Ausrichtung wie einfache Ereignis-Badges). Aufruf- und Ergebnis-JSON bleiben als Rückfalloption für unbekannte oder nicht geparste Tools über die Detail-Popover für Terminal und Zwischenablage verfügbar. Interaktive `question`- und Berechtigungsabfragen behalten ihre eigene Antwortoberfläche.

### Chatverlauf

- Der Verlauf wird pro Chat-Sitzung gespeichert
- Der Verlauf wird bei der Anmeldung (für die ausgewählte oder primäre `chatId`) und beim Sitzungswechsel über `restoreChat` wiederhergestellt
- Beim Wechsel des Agenten oder der Sitzung wird der Verlauf lokal geleert (vor der Wiederherstellung), um Duplikate zu vermeiden
- Alte Ereignisse werden entfernt, um Duplikate zu vermeiden

## Verwendung

### Nachricht senden

1. Geben Sie Ihre Nachricht in das Eingabefeld ein
2. Optional: Fügen Sie über **Kontext auswählen** Verweise hinzu (Workspace, Umgebungen, Tickets, Wissen, Pläne dieser Umgebung) oder verwenden Sie **Prompt mit KI verbessern**
3. Optional: Öffnen Sie mit **Plan mit KI erstellen** den Plan-Workflow zum Erkunden und Verfeinern für den aktuellen Prompt und den ausgewählten Kontext
4. Drücken Sie die Eingabetaste oder klicken Sie auf die Senden-Schaltfläche (Papierflieger-Symbol)
5. Die Nachricht wird über WebSocket an den Agenten gesendet (`forward` → `chat`, ggf. mit der aktiven `chatId`)
6. Die Antwort trifft ein und wird angezeigt

### Verlauf ansehen

- Scrollen Sie durch den Chatverlauf der aktiven Sitzung
- Öffnen Sie über die Sitzungsauswahl einen anderen Thread und stellen Sie dessen Verlauf wieder her
- Sehen Sie frühere Nachrichten und Zeitstempel an
- Sehen Sie formatierte Antworten an (Markdown, Codeblöcke)

## Nachrichtenfluss

```mermaid
sequenceDiagram
    participant U as Benutzer
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant A as Agent-Container

    U->>F: Nachricht senden
    F->>AC: forward (chat, message, chatId)
    AC->>AM: forward (chat, message, chatId)
    AM->>A: Nachricht senden (stdin)
    A-->>AM: Antwort des Agenten
    AM->>AM: Nachrichten speichern (Sitzung)
    AM-->>AC: chatMessage (user, chatId)
    AM-->>AC: chatMessage (agent, chatId)
    AC-->>F: chatMessage (user, chatId)
    AC-->>F: chatMessage (agent, chatId)
    F->>F: Nachrichten anzeigen
    U->>U: Antwort ansehen
```

## Weiterführende Dokumentation

- **[WebSocket-Kommunikation](./websocket-communication.md)** Details zur Kommunikation in Echtzeit
- **[Nachrichtenfilter](./message-filters.md)** Regex-Richtlinien, die den Chat betreffen
- **[Agentenverwaltung](./agent-management.md)** Authentifizierung von Agenten
- **[Agent-Runtime](../ai-agents/agent-runtime.md)** Sitzungssuffixe von OpenCode
- **[OpenAI-kompatible API](./openai-compatible-api.md)** Chat-Runden aus OpenAI-SDKs und -Tools

---

_Ausführliche Informationen zur Chat-Funktion finden Sie in der unten verlinkten Dokumentation zu Anwendungen und Funktionen._
