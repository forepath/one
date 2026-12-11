<!-- nav: Plan Mode im Chat -->

# Plan Mode im Chat

Betreiber können den aktuellen Prompt im Eingabebereich des Chats (plus ausgewählten Kontext) in einen Workflow **„erst erkunden, dann planen“** umwandeln. Eine verborgene OpenCode-Sitzung untersucht das Repository mit Berechtigungen **nur zum Erkunden**. Eine Karte in der Zeitleiste des Chats zeigt einen einzigen, gut lesbaren Status und den Plantitel, ein Detaildialog ermöglicht das Verfeinern, und **Plan ausführen** übergibt den Plan an denselben sichtbaren Chat.

Dies ist eine Produktivitätsfunktion von Agenstra, die auf OpenCode aufsetzt (keine native Produkt-API für einen „Plan Mode“ in OpenCode). Sie übernimmt die Muster der Ticket-Automatisierung für Dauerhaftigkeit und Hydrate, wird aber vom Benutzer ausgelöst und ist an eine Chat-Sitzung gebunden.

## Voraussetzungen

- Angemeldeter Konsolenbenutzer mit Zugriff auf den Client und dem Scope `agent_chats:read` (`agent_chats:write` zum Bearbeiten oder Abbrechen von Plänen)
- Ausgewählte Agentenumgebung mit funktionierendem OpenCode-Worker und aktueller Konfigurationssynchronisierung (Plattform-Plan-Agent und -Skill eingespielt)
- Nicht leerer Prompt im Eingabebereich und eine ausgewählte sichtbare Chat-Sitzung (`primary` oder `user`)

## Kontexteinbindung

Die Planerstellung verwendet **denselben Kontext des Eingabebereichs** wie das Senden (`ContextInjectionPayload`): Workspace, zugehörige Umgebungen, Ticket-SHAs, Wissens-SHAs und automatische Anreicherung. Der Controller speichert einen Snapshot in `chat_plan.context_injection` und verwendet ihn für Runden zum Erkunden, Verfeinern und Ausführen wieder. Beim Verfeinern kann optional ein neuer Snapshot gesendet werden, der den gespeicherten ersetzt. Dafür dient dasselbe Dialogmuster **Kontext auswählen** wie im Haupteingabebereich.

## Bedienung in der Konsole

- Chat-Karten zeigen vor dem Plantitel **ein zusammengefasstes Status-Badge** (z. B. `Exploring`, `Draft ready`, `Executed`) statt getrennter Badges für Status und Phase.
- Die Kartenaktionen **Plan anzeigen** und die reine Icon-Aktion **Plan ausführen** stehen gemeinsam in einer Zeile über die volle Breite.
- Der Detaildialog verwendet dasselbe Muster für die Titelzeile (Badge + Titel) und trennt den Markdown-Inhalt von den Aktionen mit demselben Abstand wie die Karten im Hauptchat.
- Das Verfeinern erfolgt über einen **eingebetteten Eingabebereich** im Dialog mit:
  - dem Textfeld für die Verfeinerung des Plans
  - **Kontext auswählen**
  - **Prompt mit KI verbessern**
  - der reinen Icon-Aktion **Plan verfeinern** zum Absenden
- Die Fußzeile enthält nur abschließende Aktionen (z. B. **Plan abbrechen**, reine Icon-Aktion **Plan ausführen**) sowie **Plandetails öffnen**, das den Plan auf der Seite „Pläne“ öffnet. Die Chat-Karte bietet denselben Link als Icon-Schaltfläche neben **Plan anzeigen**.

## Seite „Pläne“

Die Konsolenseite **Pläne** (`/plans/:clientId?agentId=&openPlanId=`, in der Seitenleiste zwischen **Wissen** und **Aufgaben**) listet alle Pläne einer Umgebung auf. Sie verwendet dieselbe Workspace-Auswahl wie Tickets, Wissen und Aufgaben. Pläne gehören zu einem Agenten, daher ist immer genau eine Umgebung ausgewählt (Filterbereich; standardmäßig die erste Umgebung des Workspace).

- **Suche** (serverseitig, verzögert) durchsucht Plantitel, ursprüngliche Anfrage und Planinhalt. Der Filter **Status** grenzt auf Pläne ein, die _nicht ausgeführt (bearbeitbar)_ oder _ausgeführt oder in Arbeit (schreibgeschützt)_ sind. Die Tabelle wird serverseitig paginiert (neueste zuerst).
- **Bearbeiten**: Pläne, die nie in die Ausführung gegangen sind und gerade nicht entworfen werden (`ready`, `failed` oder `cancelled`), bearbeiten Sie mit demselben Markdown-Editor wie Wissensseiten und Tickets (zusätzlich den Titel) und speichern sie ausdrücklich mit **Speichern** / **Änderungen verwerfen**. Das Speichern hängt von der Version ab, mit der der Benutzer begonnen hat: Hat der Agent den Plan zwischenzeitlich verfeinert, ein anderer Benutzer gespeichert oder hat die Ausführung begonnen, wird es abgelehnt (409), und die Seite bietet **Neueste Version laden** an. Live-Updates überschreiben nie ungespeicherte Änderungen; hat sich der Plan inzwischen geändert, erscheint eine Warnung.
- **Schreibgeschützt**: Sobald ein Plan zum ersten Mal in den Status `executing` wechselt (`chat_plan.execution_started_at`), bleibt er dauerhaft schreibgeschützt, auch bei Wiederholungen einer fehlgeschlagenen Ausführung. Die Seite zeigt die ausgeführte Version als gerendertes Markdown. Während der Agent erkundet oder verfeinert, ist der Inhalt ebenfalls gesperrt.
- **Mit dem Agenten überarbeiten**: Bereite Pläne lassen sich auf der Seite mit demselben Socket-Befehl `refineChatPlan` verfeinern wie im Chat-Dialog (der gespeicherte Kontext-Snapshot wird wiederverwendet). Ungespeicherte Änderungen müssen Sie vorher speichern oder verwerfen, weil der Agent den gespeicherten Plan verfeinert.
- **Aktivität**: Jeder Plan hat ein Aktivitätsprotokoll (`chat_plan_activity`): angelegt, Entwurf durch den Agenten, Verfeinerung angefordert (mit den Anweisungen), bearbeitet (Felder), Ausführung gestartet (markiert, wenn eine bearbeitete Version ausgeführt wurde), ausgeführt, fehlgeschlagen, abgebrochen, Wiederholung angefordert. Jede Zeile hält fest, wer gehandelt hat (E-Mail-Adresse des Benutzers, Agent oder System).
- **Chat öffnen** springt zur Chat-Sitzung des Plans auf der Chat-Seite des Agenten.

### Pläne als Kontext

Pläne lassen sich wie Tickets und Wissensseiten als Kontext verknüpfen (siehe [Agent Context MCP](../ai-agents/context-mcp.md#pläne-als-kontext)):

- **Benutzer**: Der Dialog **Kontext auswählen** im Chat-Eingabebereich und beim Verfeinern eines Plans enthält eine Auswahl _Plan-Kontext (diese Umgebung)_ (Titel oder SHA; beim Verfeinern verknüpft sich ein Plan nie mit sich selbst). Die Seite „Pläne“ zeigt die Referenz jedes Plans (`plan:<short sha>`, mit Kopierschaltfläche). Verknüpfte Pläne werden als `contextInjection.planShas` übertragen; der Controller löst sie (Workspace-Zugriff des Benutzers, nur Umgebung des Chats) in `planContexts` / `planContextRefs` auf.
- **Agenten**: `agenstra_context_search` / `_get` / `_request_access` akzeptieren `plan` / `plan:<sha>`, beschränkt auf die eigene Umgebung des Agenten. `agenstra_content_plan_update` ändert einen noch nicht ausgeführten Plan (in sichtbaren Chats mit Rückfrage, bei Aufgaben nur nach Freischaltung, bei der Ticket-Automatisierung nie).
- Antworten zu Plänen enthalten `shas: { short, long }` (`chat_plan.long_sha`).

### Bearbeitete Pläne und Ausführung

Änderungen durch Benutzer ersetzen `chat_plan.plan_markdown`, die einzige Quelle, die der Orchestrator liest. Ausführen und Verfeinern lesen den Plan **nach** ihrem bedingten Statuswechsel, und Änderungen werden nur in bearbeitbaren Status angenommen. Eine Ausführung verwendet daher immer genau die zuletzt gespeicherte Version: Eine Änderung, die kurz vor dem Start der Ausführung gespeichert wurde, ist enthalten, eine später eintreffende wird abgelehnt. Die Ausführung läuft im **sichtbaren Chat** des Plans (`chatId`, über `suppressUserMessage` nicht als Benutzernachricht gespeichert) mit den normalen interaktiven Berechtigungen des Chats. Die verborgene Sitzung `-plan-{id}` bleibt auf das Erkunden beschränkt und dient nur den Runden zum Erkunden und Verfeinern. Der Ausführungs-Prompt besagt, dass der folgende Plan die endgültige Version ist und alle früheren Entwürfe ersetzt. Hat ein Benutzer den Plan bearbeitet, stellen die Prompts zum Ausführen und Verfeinern zudem ausdrücklich klar, dass frühere Entwürfe weder wieder aufgegriffen noch umgesetzt werden dürfen.

## Phasen (Überblick)

1. **Anlegen** Die Konsole sendet `createChatPlan` mit `chatId`, Prompt, Modell und Kontext. Der Controller fügt eine Zeile in `chat_plan` ein (`exploring` / `explore`), sendet `chatPlanUpsert` und startet den Orchestrator.
2. **Erkunden** Verborgene OpenCode-Sitzung `-plan-{planId}` mit dem Plattform-Agenten `agenstra-plan` und einem Regelsatz für Sitzungsberechtigungen nur zum Erkunden (edit/write/patch/bash verweigert). Live-Updates von Markdown und Status über gedrosseltes `chatPlanUpsert`.
3. **Bereit** Der strukturierte Rundenstatus meldet `ready` mit `planMarkdown` / `summary` (oder bestmöglicher Textextraktion). Die Karte lässt sich ausführen.
4. **Verfeinern** (optional) `refineChatPlan` setzt dieselbe verborgene Sitzung fort; der Status wechselt zu `refining` und danach zurück zu `ready`.
5. **Ausführen** `executeChatPlan` sendet den Planinhalt und den gespeicherten Kontext als Prompt an den **sichtbaren** Chat (normale interaktive Berechtigungen). Der Planstatus wird `executed`.
6. **Abbrechen** `cancelChatPlan` oder der REST-Abbruch beendet aktives Erkunden oder Verfeinern.

Pro `(agentId, chatId)` ist höchstens ein **aktiver** Plan (`exploring` / `refining`) zulässig.

## Unbeaufsichtigte OpenCode-Sitzungen (nur Erkunden)

Reserviertes Resume-Suffix `-plan-{planId}`:

- Verborgen / flüchtig: keine Zeilen in `agent_messages`; nicht in der Sitzungsauswahl aufgeführt
- Sitzungsbezogene Überschreibung der Berechtigungen: read/glob/grep/(Erkunden im Web) erlaubt; Schreib- und Änderungstools (einschließlich bash) **verweigert**
- Die Runtime beantwortet verbleibende Berechtigungsabfragen automatisch: Erkunden erlauben, Schreiben/Unbekanntes **ablehnen**; weder „alles erlauben“ wie bei der Automatisierung noch `unattendedAutomation`
- Von der Plattform eingespielter Agent `agenstra-plan` und Skill `agenstra-chat-plan` (Anstoß der Konfigurationssynchronisierung über `AGENSTRA_OPENCODE_PLATFORM_WIRE_VERSION`)

Interaktiver Chat und Ausführung behalten die normalen Worker-Berechtigungen.

## Speicherung und Wiederherstellung

Maßgeblich ist die Tabelle `chat_plan` des Controllers (nicht der Nachrichtenverlauf des Chats). Nach der Anmeldung des Agenten sendet der Controller die letzten Pläne per Unicast über `chatPlanUpsert` mit `hydrate: true` (ähnlich begrenzt wie der Hydrate der Automatisierung). Live-Updates gehen per Broadcast an den Raum `client:{clientId}`. Das Frontend übernimmt Karten nur dann in die Zeitleiste, wenn `plan.chatId` zum ausgewählten Chat passt (anders als Automatisierungskarten, die nur in der primären Sitzung erscheinen).

## HTTP und Echtzeit

- **REST** `GET /clients/{id}/agents/{agentId}/chats/{chatId}/plans`, `GET .../plans/{planId}`, `POST .../plans/{planId}/cancel` (OpenAPI-operationIds `listChatPlans`, `getChatPlan`, `cancelChatPlan`)
- **REST (Seite „Pläne“)** `GET /clients/{id}/agents/{agentId}/plans?search=&state=editable|readonly&limit=&offset=` (`listAgentChatPlans`, liefert `{ items, total }`), `PATCH .../plans/{planId}` mit `{ planMarkdown?, summary?, expectedUpdatedAt }` (`updateChatPlan`; 409, wenn veraltet, im Entwurf oder ausgeführt), `GET .../plans/{planId}/activity` (`listChatPlanActivity`). Antworten zu Plänen enthalten `editable`, `executionStartedAt`, `lastEditedAt` und `lastEditedByUserId`.
- **WS (Namespace clients, vom Controller verarbeitet)** `createChatPlan`, `refineChatPlan`, `executeChatPlan`, `cancelChatPlan`, `chatPlanUpsert`
- Statistikarten: `chat_plan_turn`, `chat_plan_execute`

Siehe [WebSocket-Kommunikation](./websocket-communication.md), [Chat-Oberfläche](./chat-interface.md) sowie AsyncAPI / OpenAPI des Agent Controllers.

## Weiterführende Dokumentation

- [Chat-Oberfläche](./chat-interface.md) Verborgene Suffixe `-plan-*` und chatbezogene Karten
- [Ticket-Automatisierung](./ticket-automation.md) Paralleles Muster für Dauerhaftigkeit / Hydrate (Karten nur in der primären Sitzung; Sitzungen mit „alles erlauben“)
- [Agent-Konfiguration](./agent-configuration.md) Platform Wire / Synchronisierung der OpenCode-Konfiguration
- [Nutzungsstatistiken](./usage-statistics.md) Interaktionsarten
- [Backend Agent Controller](../applications/backend-agent-controller.md)
- [Frontend Agent Console](../applications/frontend-agent-console.md)
