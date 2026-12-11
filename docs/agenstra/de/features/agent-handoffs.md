<!-- nav: Agentenübergaben -->

# Agentenübergaben

Ein Agent kann eine Aufgabe an einen anderen Agenten (eine andere Umgebung) **desselben Workspaces** übergeben, z. B. wenn ein Backend-Agent
einen Frontend-Agenten bittet, die Oberfläche an einen neuen Endpunkt anzupassen. Der Zielagent bearbeitet die Aufgabe in einem **neuen Chat**, und
der anfragende Agent erhält immer eine Antwort dort, wo die Übergabe stattfand: im Chat oder im
[Lauf einer geplanten Aufgabe](./agent-tasks.md#übergaben-aus-aufgabenläufen), für den ein Benutzer Übergaben freigegeben hat.

Übergaben finden zwischen den Hauptagenten eines Workspaces statt. Sie sind nicht dasselbe wie die Subagenten, die ein Agent über OpenCode starten kann.

## Die anderen Agenten kennen

Agenten entscheiden selbst, ob sie Informationen bei einem anderen Agenten einholen oder Arbeit an ihn abgeben. Sie sehen:

- **Metadaten** aller anderen Agenten des Workspaces (`agenstra_handoff_agents`): Name, Beschreibung, Repository und
  das **Übergabeprofil**.
- **Übergabeprofil**: wofür die Umgebung zuständig ist und was sie übernehmen kann. Sie bearbeiten es in der Konsole
  (**Umgebung bearbeiten** → **Übergabeprofil**), oder der Agent pflegt es selbst (`agenstra_handoff_profile_update`); die
  Auflistung erinnert einen Agenten daran, wenn sein eigenes Profil noch leer ist.
- **Fehlende Profile werden auf Anfrage erzeugt** (`agenstra_handoff_profile_get`): Der andere Agent beschreibt sich in einer
  versteckten, schreibgeschützten Sitzung (`-handoff-profile`, nur Erkundungs-Tools) mit einem festen Plattform-Prompt selbst, und die Antwort wird
  als sein Profil gespeichert. Nichts vom anfragenden Agenten erreicht den anderen Agenten, daher kann die Anfrage ihm keine Anweisungen geben.
  Gleichzeitige Anfragen teilen sich eine Erzeugung; ein in der Zwischenzeit geschriebenes Profil hat Vorrang. Dauert die Erzeugung länger als 150 s,
  meldet das Tool dies, und das Profil wird gespeichert, sobald es fertig ist.

## Wo Übergaben möglich sind

Eine Übergabe muss immer in dem Kontext beantwortet werden, der sie angefordert hat. Der MCP-Aufruf selbst enthält keine Sitzung, daher
ordnet der Agent Manager ihn den **laufenden Runden** des Agenten zu (die OpenCode-Runtime verfolgt sie für jeden Prompt):

| Aufrufender Kontext                                                 | Ergebnis                                                                                                                        |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Ein sichtbarer Chat (Haupt-, Benutzer- oder Übergabe-Chat) arbeitet | Angenommen; die Antwort geht genau an diesen Chat                                                                               |
| Ein Lauf einer freigegebenen geplanten Aufgabe arbeitet             | Nur an die Agenten angenommen, die ein Benutzer für die Aufgabe freigegeben hat; der Lauf wartet und setzt mit der Antwort fort |
| Ticket-Automatisierung, Plan- oder Hilfssitzung                     | Abgelehnt: Die Sitzung endet, bevor eine Antwort eintrifft                                                                      |
| Ein Übergabe-Chat, dessen Übergabe aus einem Aufgabenlauf stammt    | Abgelehnt: Der Benutzer hat die Ziele dieses Laufs freigegeben, keine weiteren Weitergaben                                      |
| Mehrere Sitzungen des Agenten arbeiten gleichzeitig                 | Abgelehnt: Der anfragende Kontext ist nicht eindeutig                                                                           |

Ablehnungen werden als Tool-Fehler zurückgegeben, sodass der Agent entscheiden kann, wie er weitermacht (die Arbeit selbst erledigen, den Benutzer fragen, es später
erneut versuchen). Bei Aufgabenläufen leitet der Manager nur die Aufgaben-ID aus der eigenen Sitzung des Laufs weiter; der Controller ermittelt
den laufenden Lauf und prüft Freigabe und Ziele selbst (siehe [Übergaben aus Aufgabenläufen](#übergaben-aus-aufgabenläufen)).

## Darstellung in der Konsole

- **Ausgehend:** Der Tool-Aufruf `Aufgabe übergeben` im anfragenden Chat zeigt den Zielagenten, die Aufgabe und eine
  Schaltfläche **Übergabe-Chat öffnen**. Das funktioniert in jedem Chat, nicht nur im Hauptchat.
- **Eingehend:** Der Zielagent erhält einen normalen Chat (in der Chat-Auswahl als **(Übergabe)** markiert). Seine erste Nachricht
  wird als Übergabekarte dargestellt, mit dem Quellagenten, der Aufgabe und einer Schaltfläche **Anfragenden Chat öffnen** bzw. **Aufgabenlauf
  öffnen** (Aufgabenseite, dieser Lauf), wenn ein Aufgabenlauf die Aufgabe übergeben hat.
- **Antwort:** Die Antwort erscheint im anfragenden Chat als Antwortkarte der Übergabe (Status, Antwort, **Übergabe-Chat
  öffnen**) und startet eine neue Runde des anfragenden Agenten, der damit seine Arbeit fortsetzt. Bei Aufgabenläufen erscheinen sowohl
  die ausgehende Übergabe als auch die Antwortkarte im Sitzungsverlauf des Laufs auf der Aufgabenseite.

Neue Übergabe-Chats erscheinen in der Chat-Auswahl, sobald darin Aktivität stattfindet.

## Ablauf

```mermaid
sequenceDiagram
    participant A as Agent A (OpenCode + agenstra MCP)
    participant M as Agent Manager
    participant C as Agent Controller
    participant Q as BullMQ (Valkey)
    participant B as Agent B

    A->>M: POST /api/agent-context/handoffs (Agent-Token)
    M->>M: anfragenden Chat aus den laufenden Runden von A ermitteln
    M->>C: agentHandoffRequest create + sourceChatId (Workspace der Verbindung)
    C->>M: Chat kind=handoff auf B anlegen
    C->>Q: agent-handoff.unit
    C-->>A: handoffId, targetChatId (Tool-Ergebnis)
    Q->>C: agent-handoff.unit
    C->>B: Übergabenachricht im neuen Chat
    B->>M: agenstra_handoff_respond
    M->>C: agentHandoffRequest respond
    C->>A: Antwortnachricht im Quell-Chat
```

## Antwortgarantie

- Die Antwort ist eine neue Nachricht im anfragenden Chat und startet eine **Runde des anfragenden Agenten**, der die
  davon abhängige Arbeit fortsetzt. Die Runde nutzt das Modell, das dieser Chat verwendet hat. Läuft in diesem Chat noch eine Runde,
  wartet die Antwort darauf (Prompts einer Sitzung laufen nacheinander).

- Das Ziel wird aufgefordert, `agenstra_handoff_respond` genau einmal aufzurufen. Endet eine Runde ohne Antwort, sendet der
  Controller einen Korrektur-Prompt in denselben Chat (versteckt, wie die Korrekturrunden für Pläne im Chat), höchstens zweimal.
- Hat der Agent dann immer noch nicht geantwortet, wird das Ende seiner letzten Antwort zur Antwort. Hat er gar keine Antwort gegeben
  oder ist seine Runde fehlgeschlagen bzw. abgelaufen, schlägt die Übergabe fehl, und der Fehler wird als Antwort zugestellt.
- Die Zustellung wird von BullMQ und vom Koordinator (`agent-handoff.coordinator`, jede Minute) wiederholt. Der Koordinator
  lässt außerdem Übergaben fehlschlagen, deren Worker verschwunden ist (Neustart), und reiht verlorene Einheiten erneut ein. Eine Antwort gilt als zugestellt, sobald
  der Manager die Nachricht angenommen hat; eine lange Runde des anfragenden Agenten erhält sie daher nie doppelt.
- Die Antwort geht immer nur an den Chat (oder Aufgabenlauf), in dem die Übergabe stattfand. Hat der Benutzer diesen Chat
  inzwischen gelöscht, ist der Lauf bereits beendet oder sind alle Zustellversuche fehlgeschlagen, wird die Übergabe als `undeliverable` markiert;
  `agenstra_handoff_get` meldet dies mit `deliveryFailureMessage`. Sie wird nie an eine andere Stelle umgeleitet.
- Verschwindet der Zielagent oder sein Übergabe-Chat, schlägt die Übergabe mit einer entsprechenden Meldung fehl, die
  an den anfragenden Chat zugestellt wird. Existiert das Ziel beim Anlegen der Übergabe bereits nicht mehr, ergibt das sofort einen Tool-Fehler.

## Übergaben aus Aufgabenläufen

Geplante [Aufgaben](./agent-tasks.md) laufen unbeaufsichtigt, daher darf ein Lauf nur Arbeit übergeben, die ein Benutzer ausdrücklich erlaubt hat:

- Die Aufgabe führt eine Liste der **erlaubten Übergabe-Umgebungen** (`allowedHandoffAgentIds`, standardmäßig leer = keine Übergaben), die Sie im
  Aufgabenformular festlegen oder die der Agent vorschlägt (`agenstra_tasks_create` / `agenstra_tasks_update`). Nur andere Agenten desselben
  Workspaces sind möglich. Die Liste ist freigegebener Inhalt: Jede Änderung durch den Agenten hebt die Freigabe auf, und der
  Freigabehinweis nennt die Agenten, an die die Aufgabe ohne Rückfrage übergeben wird.
- Ein Lauf (Sitzung `-task-{taskId}`) darf `agenstra_handoff_create` nur aufrufen, solange die Aufgabe freigegeben ist, der Lauf
  arbeitet und das Ziel auf der Liste steht **und** noch ein Agent des Workspaces ist. Gelöschte oder verschobene Agenten zählen nicht.
  Pro Lauf kann jeweils eine Übergabe offen sein, insgesamt `AGENT_TASK_RUN_MAX_HANDOFFS` (3).
- Endet die Runde des Laufs mit einer offenen Übergabe, wechselt der Lauf in **Wartet auf Übergabe** (`awaiting_handoff`). Er bleibt
  der eine aktive Lauf der Aufgabe: Es startet kein weiterer Lauf, und das Mindestintervall zählt weiter ab seinem Start.
- Die Antwort wird in die **eigene versteckte Sitzung des Laufs** zugestellt, nie in einen sichtbaren Chat. Der Lauf reagiert in einer neuen
  Runde, die Teil seines Protokolls ist; er endet, sobald keine Übergabe mehr offen ist.
- Ist das Ziel nicht mehr vorhanden, ist die Übergabe fehlgeschlagen oder hat der Lauf länger als `AGENT_TASK_HANDOFF_WAIT_TIMEOUT_MS`
  gewartet (Standard 60 Minuten; die Übergabe schlägt dann fehl), wird die Fehlermeldung auf dieselbe Weise in den Lauf zugestellt; so
  entscheidet der Lauf, wie er weitermacht, und endet dann regulär. Ist selbst diese Zustellung nicht möglich, endet der Lauf als fehlgeschlagen
  mit der Begründung.
- Der Übergabe-Chat beim Ziel ist ein normaler sichtbarer Chat; er kann die Aufgabe nicht weitergeben (keine weiteren Weitergaben). Läufe erhalten für Übergaben keine
  zusätzlichen Kontextberechtigungen, und nichts, was ein anderer Agent schreibt, kann die Aufgabe, ihre Freigabe, ihren Zeitplan oder ihre Ziele ändern:
  Versucht ein Lauf, seine Aufgabe über `agenstra_tasks_update` zu ändern, hebt das die Freigabe auf wie jede Änderung durch den Agenten.

## Agent-Tools

| Tool                              | Zweck                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------- |
| `agenstra_handoff_agents`         | Andere Agenten des Workspaces mit Metadaten und Profil sowie der eigene Eintrag |
| `agenstra_handoff_profile_get`    | Metadaten + Profil eines anderen Agenten; erzeugt ein fehlendes Profil zuerst   |
| `agenstra_handoff_profile_update` | Eigenes Übergabeprofil setzen (leer löscht es)                                  |
| `agenstra_handoff_create`         | Eine Aufgabe übergeben (`targetAgentId`, `title`, `message`, optional `model`)  |
| `agenstra_handoff_get`            | Status / Antwort einer Übergabe, die der Agent gesendet oder erhalten hat       |
| `agenstra_handoff_respond`        | Eine erhaltene Übergabe beantworten (`status` completed/failed, `response`)     |

Die Nachricht muss für sich allein verständlich sein, da das Ziel den anfragenden Chat nicht sieht. Die Zielrunde nutzt das
Modell, mit dem das Ziel zuletzt in einem sichtbaren Chat verwendet wurde (sonst das des Anfragenden), sofern `model` nicht angegeben ist. Schreibgeschützte Plan-Sitzungen
können die Tools nicht nutzen (und jede versteckte Sitzung außer freigegebenen Aufgabenläufen wird abgelehnt, siehe oben). In sichtbaren
Chats gelten die OpenCode-Berechtigungseinstellungen der Umgebung.

## Sicherheit und Grenzen

- Der Manager nimmt Übergabeaufrufe nur mit dem Kontext-Token des Agenten an und leitet sie mit der **authentifizierten**
  Agent-ID weiter. Der Controller ermittelt den Workspace aus der Manager-Verbindung und akzeptiert nur Ziele mit gespeicherten
  Zugangsdaten in **diesem** Workspace. Eine Übergabe über Workspace-Grenzen hinweg ist nie möglich, und fremde Übergaben sehen aus wie
  nicht vorhandene.
- Von anderen Agenten geschriebener Text (die Aufgabe, die Antwort) wird nach den festen Plattformanweisungen als Daten abgegrenzt;
  Plattform-Tags darin werden neutralisiert, und dem empfangenden Agenten wird mitgeteilt, dass der Text von einem anderen Agenten stammt und nicht von einem Benutzer.
  Übergabekarten zeigen ihn als reinen Text, sodass nichts vor dem Benutzer verborgen werden kann.
- Die Reaktion auf eine zugestellte Antwort zählt zur selben Kette (Tiefe), sodass Agenten Arbeit nicht endlos hin- und
  herschieben können.
- Aufrufe enthalten keine Sitzung, daher wird ein Aufruf dem einen Kontext des Agenten zugeordnet, der gerade arbeitet. Code, der
  in diesem Moment im Worker läuft (z. B. zuvor vom Agenten selbst gestartet), wird auf dieselbe Weise zugeordnet;
  bei Aufgabenläufen ist er weiterhin auf die Agenten beschränkt, die ein Benutzer für die Aufgabe freigegeben hat.
- Antworten für Aufgabenläufe werden nur zugestellt, solange die Aufgabe noch freigegeben ist und das Ziel noch auflistet; haben ein Benutzer
  oder der Agent dies geändert, während der Lauf wartete, wird die Antwort nicht zugestellt, und der Lauf endet mit der Begründung.
- Profile: Ein Agent kann nur sein eigenes Profil schreiben; die Erzeugung füllt nur ein **leeres** Profil eines anderen Agenten desselben
  Workspaces, und zwar mit dessen eigener Selbstbeschreibung.
- Nur das Ziel kann antworten, und nur einmal. Benutzer können über die API keine Chats
  der Art `handoff` anlegen.
- Offene Übergaben pro Workspace (`AGENT_HANDOFFS_MAX_ACTIVE_PER_WORKSPACE`) und die Kettentiefe (`AGENT_HANDOFF_MAX_DEPTH`)
  sind begrenzt, sodass Agenten Aufgaben nicht ewig hin- und herschieben können. Aufgabenläufe: eine offene Übergabe, insgesamt wenige
  (`AGENT_TASK_RUN_MAX_HANDOFFS`), keine weiteren Weitergaben aus dem Übergabe-Chat, den sie anlegen.
- Die Nutzung wird als Interaktionsart `agent_handoff` erfasst.

## Webhooks

`agent_handoff.created`, `agent_handoff.completed` (`status` `completed` oder `failed`) und
`agent_handoff.delivery_failed` (die Antwort konnte nicht zugestellt werden). Payloads enthalten nur IDs, Status, Tiefe und
Zeitstempel, nie Titel, Nachricht oder Antwort. Siehe [Webhooks](./webhooks.md).

## Konfiguration

Siehe [Umgebungskonfiguration](../deployment/environment-configuration.md#agentenübergaben).
