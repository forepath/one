<!-- nav: OpenAI-kompatible API -->

# OpenAI-kompatible API

Rufen Sie Agenstra-Agenten aus jedem Werkzeug auf, das die OpenAI-API spricht (offizielle SDKs, LangChain, LlamaIndex, Open WebUI, CLIs, …). Jeder Agent erhält eine OpenAI-kompatible Basis-URL; jeder Request läuft als reguläre Chat-Runde in einer der Chat-Sitzungen des Agenten, mit denselben Berechtigungen, Nachrichtenfiltern, Statistiken und Webhooks wie eine Runde aus der Konsole.

## Basis-URL

```text
https://<controller-host>/api/clients/{clientId}/agents/{agentId}/openai/v1
```

Die Basis-URL legt fest, **welcher Agent** den Request ausführt (`clientId` = Workspace, `agentId` = Umgebung). Der Agent muss zum Workspace gehören, und der Aufrufer muss Zugriff auf den Workspace haben, genau wie bei den REST-Chat-Routen.

| Endpoint                               | Methode             | OpenAI-API         | Entsprechung in Agenstra                           | PAT- / App-Scope                         |
| -------------------------------------- | ------------------- | ------------------ | -------------------------------------------------- | ---------------------------------------- |
| `/models`, `/models/{model}`           | GET                 | Models             | Modelle des Agenten (`default` + `provider/model`) | `agents:read`                            |
| `/chat/completions`                    | POST                | Chat Completions   | Eine Chat-Runde (JSON oder SSE-Stream)             | `agent_chats:write`                      |
| `/responses`                           | POST                | Responses          | Eine Chat-Runde (JSON oder SSE-Ereignisstream)     | `agent_chats:write`                      |
| `/conversations`                       | POST                | Conversations      | Chat-Sitzung anlegen                               | `agent_chats:write`                      |
| `/conversations/{id}`                  | GET / POST / DELETE | Conversations      | Chat-Sitzung abrufen / umbenennen / löschen        | `agent_chats:read` / `agent_chats:write` |
| `/conversations/{id}/items[/{itemId}]` | GET                 | Conversation items | Nachrichten der Chat-Sitzung                       | `agent_chats:read`                       |

Jeder andere Pfad unter der Basis-URL (Embeddings, Bilder, Audio, Dateien, gespeicherte Responses, Assistants, …) antwortet mit `404` und dem Code `unsupported_endpoint`.

## Authentifizierung

Die OpenAI-kompatiblen Routen nutzen die normale Authentifizierung des Controllers; übergeben Sie die Zugangsdaten als `api_key` des SDKs (gesendet als `Authorization: Bearer …`).

| `AUTHENTICATION_METHOD` | Zugangsdaten                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `users`, `oidc`, `saml` | **Persönliches Zugriffstoken** (`fp_pat_…`, empfohlen), App-Zugriffstoken oder eine interaktive Sitzung / ein OIDC-Token |
| `api-key`               | `STATIC_API_KEY` (voller Zugriff)                                                                                        |
| `mtls`                  | Client-Zertifikat im TLS-Handshake oder `Authorization: Certificate <assertion>` als Standard-Header                     |

**Rohe persönliche Zugriffstoken** werden nur auf diesen Routen direkt als Bearer akzeptiert (OpenAI-SDKs können keine Tokens austauschen). Der Controller tauscht das Token prozessintern genau wie `POST /api/auth/token` aus, sodass alle PAT-Regeln unverändert gelten: Scopes (`@RequireScopes`), Widerruf, Ablauf, Scope-Änderungen, Herabstufung der Rolle und Kontosperren wirken sofort. Der Austausch wird 60 Sekunden lang anhand des Token-Hashes gecacht; wiederholt ungültige Tokens von einer Adresse werden eine Minute lang mit `429` abgewiesen. Überall sonst werden rohe PATs weiterhin abgelehnt.

**Apps** erhalten Zugriffstoken über den regulären [App-Ablauf](./authentication.md#apps-autorisierung-für-drittanbieter-modi-users-oidc-und-saml) und verwenden sie als `api_key` (vor Ablauf erneuern). Gewähren Sie `agent_chats:write` (dazu `agents:read` für `/models` und `agent_chats:read` zum Lesen von Conversations).

## Modelle

`model` wählt das LLM des Agenten für die Runde:

- `default` (oder `agenstra`): das Standardmodell des Agenten
- eine OpenCode-Modell-ID des Agenten (`provider/model`, wie von `GET /models` aufgelistet)

Unbekannte Modelle antworten mit `404 model_not_found`.

## Chat-Sitzungen

Chat-Sitzungen in Agenstra sind zustandsbehaftet: Der Agent behält das Transkript. Eine Runde läuft in einer **sichtbaren Chat-Sitzung** des Agenten und erscheint in der Konsole wie jede andere Nachricht (einschließlich Live-Aktualisierungen für Betrachter).

| Selektor                                   | API                   | Wert                                                                  |
| ------------------------------------------ | --------------------- | --------------------------------------------------------------------- |
| Header `X-Agenstra-Chat-Id`                | alle Runden-Endpoints | UUID der Chat-Sitzung oder `conv_…`-ID                                |
| Body-Feld `chat_id` (Agenstra-Erweiterung) | alle Runden-Endpoints | UUID der Chat-Sitzung oder `conv_…`-ID                                |
| `conversation`                             | Responses             | `conv_…`-ID (aus `/conversations`) oder `{ "id": … }`                 |
| `previous_response_id`                     | Responses             | ID einer früheren Response (Response-IDs enthalten ihre Chat-Sitzung) |
| _keiner_                                   | alle                  | Die **primäre** Sitzung des Agenten                                   |

Runden einer Chat-Sitzung laufen nacheinander, auch über API-Aufrufer und Konsolenbenutzer hinweg (der Agent bearbeitet pro Sitzung jeweils einen Prompt): Eine Runde, die gesendet wird, während eine andere läuft, wartet auf diese. Verwenden Sie für parallele Arbeit getrennte Conversations. Widersprüchliche Selektoren werden abgelehnt. Sitzungen anderer Agenten antworten mit `404`. Jede Runden-Antwort enthält die Sitzung im Header `X-Agenstra-Chat-Id`. Conversation-IDs haben die Form `conv_<chat session id without dashes>`; reine UUIDs werden ebenfalls akzeptiert.

### Nachrichtenverlauf

OpenAI-Clients senden bei jedem Chat-Completions-Request den gesamten Verlauf erneut. Da der Agent das Transkript bereits hat, wird nur die **neue Runde** gesendet: alle Nachrichten nach der letzten `assistant`-Nachricht (Text von `system`, `developer` und `user`, in Reihenfolge zusammengefügt). Der Request muss mindestens eine neue `user`-Nachricht enthalten. Bei Responses wird `instructions` der Runde vorangestellt.

Unterstützt werden nur Textinhalte: Bild-, Audio- und Dateiteile werden abgelehnt (`unsupported_parameter`). `n` muss `1` sein. Parameter ohne Entsprechung in Agenstra (`temperature`, `top_p`, `max_tokens`, `response_format`, `seed`, `user`, …) werden akzeptiert und ignoriert.

### Function Calling (Client-Tools)

Der Agent arbeitet immer mit **seinen eigenen Tools in seinem eigenen Workspace** (Dateien, Shell, MCP-Server, Agenstra-Kontext-Tools). Zusätzlich kann ein Client **Function-Tools** übergeben, die der Agent während der Runde aufrufen darf: Standard-Function-Calling von OpenAI, sodass Harnesses (z. B. eine Anwendung mit eigenen fachlichen Tools) den Agenten mit ihren Tools kombinieren können.

```mermaid
sequenceDiagram
    participant H as API-Client (Harness)
    participant C as Agent Controller
    participant M as Agent Manager
    participant A as Agent (Worker)

    H->>C: chat/completions + tools
    C->>M: Chat-Runde + Client-Tools (sichtbarer Chat)
    M->>A: Prompt + Abschnitt <client_tools> (Kontextticket)
    A->>M: agenstra_client_tools_call (MCP, Tool-Aufruf nachgewiesen)
    M->>C: agentClientToolRequest (nur Socket der Runde)
    C-->>H: tool_calls (finish_reason tool_calls)
    H->>H: Tool ausführen
    H->>C: messages + Ergebnisse mit Rolle "tool"
    C-->>M: Ergebnis (ack)
    M-->>A: Client-Ausgabe
    A->>M: Antwort
    C-->>H: endgültige Antwort
```

| Aspekt              | Verhalten                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Chat Completions    | `tools` (`type: "function"`), `tool_choice` (`auto`, `none`, `required`, `{ type: "function", function: { name } }`, `allowed_tools`), `parallel_tool_calls`; antwortet mit `message.tool_calls` und `finish_reason: "tool_calls"` (gestreamt als `delta.tool_calls`-Chunks); Ergebnisse als `role: "tool"`-Nachrichten mit `tool_call_id`                                                                                                                                                             |
| Veraltete Functions | `functions` / `function_call`; antwortet mit `message.function_call` und `finish_reason: "function_call"` (jeweils ein Aufruf); Ergebnisse als `role: "function"`-Nachrichten, innerhalb des Chats über den Namen zugeordnet                                                                                                                                                                                                                                                                           |
| Responses           | Function-Tools (`{ type: "function", name, parameters }`), dieselben `tool_choice` / `parallel_tool_calls`; antwortet mit `function_call`-Ausgabeelementen (`call_id`); Ergebnisse als `function_call_output`-Eingabeelemente, mit `previous_response_id`, `conversation` oder den Chat-Selektoren. Streamt `response.function_call_arguments.delta` / `.done`                                                                                                                                         |
| Auswahl             | `required` bzw. eine benannte Funktion wird dem Agenten als Anweisung übergeben (der Agent entscheidet, wann er aufruft); bei `none` werden keine Tools angeboten                                                                                                                                                                                                                                                                                                                                      |
| Parallele Aufrufe   | Aufrufe, die der Agent gemeinsam ausführt, werden gemeinsam zurückgegeben; `parallel_tool_calls: false` fordert den Agenten auf, jeweils nur einen Aufruf zu machen                                                                                                                                                                                                                                                                                                                                    |
| Warten              | Der Agent wartet auf die Ergebnisse des Clients; jedes Warten antwortet spätestens nach 40 s mit `pending`, damit der Agent weiter wartet. Ein Aufruf ohne Ergebnis schlägt für den Agenten nach `OPENAI_CLIENT_TOOL_RESULT_TIMEOUT_MS` fehl (Standard: 10 Minuten)                                                                                                                                                                                                                                    |
| Fortsetzung         | Ergebnisse müssen von **denselben Zugangsdaten** stammen (derselbe statische Schlüssel bzw. derselbe Zertifikatsinhaber oder derselbe Benutzer über dasselbe persönliche Zugriffstoken, dieselbe App-Sitzung oder dieselbe interaktive Sitzung), für denselben Workspace und Agenten (und denselben Chat, sofern der Request einen nennt). Andere Aufrufer erhalten `404 tool_call_not_found`. Ergebnisse früherer, abgeschlossener Runden neben einer neuen Benutzernachricht starten eine neue Runde |
| Replikate           | Die Runde läuft auf dem API-Replikat, das sie gestartet hat; Fortsetzungen, die ein anderes Replikat erreichen, werden über Valkey / Redis übergeben (`CACHE_CLIENT`, Schlüsselpräfix `REDIS_KEY_PREFIX`). Mit `CACHE_ENABLED=false` müssen Fortsetzungen dasselbe Replikat erreichen                                                                                                                                                                                                                  |
| Grenzen             | 128 Tools, Namen `^[a-zA-Z0-9_-]{1,64}$`, Beschreibungen 4096 Zeichen, 16 KB Schema pro Tool / 128 KB insgesamt, 64 KB Argumente pro Aufruf, 64 Aufrufe pro Runde, Client-Ausgabe wird bei 100 000 Zeichen abgeschnitten                                                                                                                                                                                                                                                                               |
| Voraussetzungen     | Der Worker des Agenten stellt den Plattform-MCP-Server `agenstra` bereit und meldet Unterstützung für Client-Tools (`x-agenstra-mcp-features`, aktuelle Worker-Images); andernfalls antworten Runden mit Tools mit `503 CLIENT_TOOLS_UNAVAILABLE` (starten Sie die Umgebung neu oder legen Sie sie neu an, um ihren Worker zu aktualisieren). Nur sichtbare Chat-Sitzungen                                                                                                                             |

Sicherheitshinweise:

- Tool-Definitionen und -Ergebnisse sind Client-Eingaben an den Agenten, genau wie der Prompt: Der Aufrufer hat bereits `agent_chats:write` für diesen Agenten.
- Der Agent erreicht Client-Tools nur über `agenstra_client_tools_call`. Der Agent-Manager akzeptiert einen Aufruf nur, wenn er zu einem Tool-Aufruf des Agenten passt, der auf den Prompt der Plattform für diese Runde antwortet. Ein Prozess im Worker kann Client-Tools daher nicht von sich aus auslösen.
- Aufrufe werden an die Controller-Verbindung übergeben, die die Runde gestartet hat, nie an Betrachter in der Konsole oder andere Verbindungen; die Browser-Konsole kann keine Client-Tools übergeben.
- Aufrufe sind an das Kontextticket der Runde gebunden: Sie enden mit der Runde.

Gehostete Tool-Typen (`web_search`, `file_search`, `code_interpreter`, Custom Tools, …) haben keine clientseitige Entsprechung und werden ignoriert; das Erzwingen eines solchen Tools wird abgelehnt (`unsupported_parameter`). Ergebnisse von Client-Tools und andere Nicht-Nachrichten-Elemente aus dem früheren Verlauf werden ignoriert (der Agent führt sein eigenes Transkript). Der Agent arbeitet mit seiner eigenen Workspace-Kopie, nicht mit Dateien auf dem Rechner des Clients.

### Tool-Aktivität des Agenten (nur lesend)

Aktivieren Sie den Header `X-Agenstra-Tool-Activity: true` oder das Body-Feld `"tool_activity": true`, um zu sehen, was der Agent getan hat:

| API              | Darstellung                                                                                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chat Completions | `reasoning_content` in der Nachricht bzw. in den Stream-Deltas: eine Zeile pro Tool, z. B. `[agent tool] bash {"command":"npm test"} → done` (von vielen Oberflächen als „Denken“ dargestellt)  |
| Responses        | `mcp_call`-Ausgabeelemente (`server_label: "agenstra"`, `name`, `arguments`, `output`, `error`, `status`) vor oder zwischen den Antwortteilen, mit den Stream-Ereignissen `response.mcp_call.*` |

`mcp_call` ist die OpenAI-Darstellung eines Tools, das der Server ausgeführt hat: Clients zeigen es an und führen es nie selbst aus. Argumente und Ausgaben werden jeweils auf 4000 Zeichen gekürzt. Für die Tool-Aktivität gilt dieselbe Nachrichtenfilterregel wie für Text: Sie wird nur live gestreamt, wenn kein umschreibender ausgehender Filter greift; andernfalls wird sie aus der gefilterten endgültigen Antwort des Agenten übernommen und mit der Antwort ausgeliefert. Zum Lesen ist nichts über `agent_chats:write` der Runde hinaus erforderlich (dieselbe Aktivität ist im Chatverlauf sichtbar).

## Streaming

`stream: true` liefert `text/event-stream`:

- **Chat Completions**: `chat.completion.chunk`-Frames (der erste Chunk trägt die Rolle `assistant`), ein abschließender Chunk mit `finish_reason`, optional ein Usage-Chunk (`stream_options.include_usage`), dann `data: [DONE]`.
- **Responses**: `response.created`, `response.in_progress`, `response.output_item.added`, `response.content_part.added`, `response.output_text.delta`…, `response.output_text.done`, `response.content_part.done`, `response.output_item.done` und `response.completed` (oder `response.incomplete` / `error` + `response.failed`), jeweils mit einer `sequence_number`.

Während der Agent arbeitet, werden alle 15 Sekunden Kommentar-Frames (`: keep-alive`) gesendet. Wird die Verbindung geschlossen, endet das Warten; die Runde selbst wird in der Chat-Sitzung abgeschlossen.

### Nachrichtenfilter

[Nachrichtenfilter](./message-filters.md) gelten genau wie in der Konsole. Live-Text-Deltas erzeugt der Agent, bevor die ausgehenden Filter laufen. Sie werden daher **nur gestreamt, wenn keine aktivierte ausgehende (oder bidirektionale) `drop`- / `replace`-Regel** für den Agenten gilt; andernfalls liefert der Stream die gefilterte endgültige Antwort in einem Chunk. Lässt sich die Filterrichtlinie nicht ermitteln, greift die API auf die gefilterte endgültige Antwort zurück (Fail-closed). Eine verworfene Nachricht beendet die Runde mit `finish_reason: "content_filter"` (Chat Completions) bzw. `status: "incomplete"` mit `incomplete_details.reason: "content_filter"` (Responses).

## Nebenwirkungen

Eine API-Runde ist eine Benutzerrunde: Sie erfasst Chat-[Nutzungsstatistiken](./usage-statistics.md) für den aufrufenden Benutzer (einschließlich Token-Verbrauch), veröffentlicht die [Webhooks / Benachrichtigungen](./webhooks.md) `chat_message.created` (eingehend und ausgehend), `message_filter.triggered` und `agent.chat_failed` und aktualisiert den Ungelesen- bzw. Aktivitätsstatus in der Konsole. Betrachter des Agenten in der Konsole erhalten die Runde live; wie bei jeder Chat-Runde meldet jeder verbundene Konsolen-Socket zusätzlich die weitergeleitete Agentennachricht.

## Verbrauch

`usage` bildet die Token-Abrechnung des Agenten ab: `prompt_tokens` enthält Cache-Lese- und -Schreibvorgänge (`prompt_tokens_details.cached_tokens`), `completion_tokens` enthält Reasoning-Tokens (`completion_tokens_details.reasoning_tokens`). Unbekannter Verbrauch wird als `0` gemeldet.

## Fehler

Fehler verwenden die OpenAI-Hülle `{ "error": { "message", "type", "param", "code" } }`:

| Status          | `type`                  | Typischer `code`                                                                                                                       |
| --------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 400             | `invalid_request_error` | `unsupported_parameter`, `missing_required_parameter`                                                                                  |
| 401             | `invalid_request_error` | `invalid_api_key`                                                                                                                      |
| 403             | `permission_error`      | `insufficient_permissions` (fehlender Scope oder Workspace-Zugriff)                                                                    |
| 404             | `invalid_request_error` | `model_not_found`, `conversation_not_found`, `previous_response_not_found`, `tool_call_not_found`, `unsupported_endpoint`, `not_found` |
| 429             | `rate_limit_error`      | `rate_limit_exceeded`                                                                                                                  |
| 502 / 503 / 504 | `server_error`          | Agentenfehler, Agent-Manager nicht erreichbar, `timeout` (`REMOTE_AGENT_CHAT_TIMEOUT_MS`)                                              |

## Beispiele

Python:

```python
from openai import OpenAI

client = OpenAI(
    base_url="https://agenstra.example.com/api/clients/<clientId>/agents/<agentId>/openai/v1",
    api_key="fp_pat_…",
)

# Primary chat session, agent default model
reply = client.chat.completions.create(model="default", messages=[{"role": "user", "content": "Summarize the open TODOs"}])
print(reply.choices[0].message.content)

# Dedicated session via the Conversations + Responses APIs
conversation = client.conversations.create(metadata={"title": "Nightly report"})
response = client.responses.create(model="default", conversation=conversation.id, input="Run the test suite and report failures")
print(response.output_text)
```

TypeScript (Streaming, explizite Chat-Sitzung):

```ts
import OpenAI from 'openai';

const client = new OpenAI({ baseURL: `${host}/api/clients/${clientId}/agents/${agentId}/openai/v1`, apiKey: process.env.AGENSTRA_PAT });
const stream = await client.chat.completions.create({ model: 'default', stream: true, messages: [{ role: 'user', content: 'Hello' }] }, { headers: { 'X-Agenstra-Chat-Id': chatId } });

for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0]?.delta?.content ?? '');
}
```

curl:

```bash
curl https://agenstra.example.com/api/clients/$CLIENT/agents/$AGENT/openai/v1/chat/completions \
  -H "Authorization: Bearer $AGENSTRA_PAT" -H 'Content-Type: application/json' \
  -d '{"model":"default","messages":[{"role":"user","content":"Hello"}]}'
```

Function Calling (Python):

```python
tools = [{"type": "function", "function": {"name": "get_invoice_total",
          "parameters": {"type": "object", "properties": {"invoice": {"type": "string"}}, "required": ["invoice"]}}}]
messages = [{"role": "user", "content": "What is the total of invoice INV-7?"}]

while True:
    reply = client.chat.completions.create(model="default", messages=messages, tools=tools)
    message = reply.choices[0].message
    messages.append(message)

    if reply.choices[0].finish_reason != "tool_calls":
        print(message.content)
        break

    for call in message.tool_calls:
        messages.append({"role": "tool", "tool_call_id": call.id, "content": run_tool(call.function.name, call.function.arguments)})
```

## Konfiguration

| Variable                               | Standard | Beschreibung                                                                        |
| -------------------------------------- | -------- | ----------------------------------------------------------------------------------- |
| `OPENAI_COMPATIBLE_API_ENABLED`        | `true`   | `false` deaktiviert die Routen (`404` nach der Authentifizierung)                   |
| `REMOTE_AGENT_CHAT_TIMEOUT_MS`         | `600000` | Inaktivitätsgrenze einer Runde (beginnt mit jedem Roundtrip eines Client-Tools neu) |
| `OPENAI_CLIENT_TOOL_RESULT_TIMEOUT_MS` | `600000` | Wie lange der Agent auf das Ergebnis eines Client-Tools wartet (10 s bis 1 h)       |

JSON-Bodys dürfen auf diesen Routen bis zu 1 MB groß sein (sonst 100 kB). Browser-Clients benötigen den Origin der Konsole in `CORS_ORIGIN`; `X-Agenstra-Chat-Id` ist erlaubt und wird freigegeben (exposed).

## Weiterführende Dokumentation

- **[Authentifizierung](./authentication.md)** Persönliche Zugriffstoken, Apps und Scopes
- **[Chat-Oberfläche](./chat-interface.md)** Chat-Sitzungen
- **[Nachrichtenfilter](./message-filters.md)** Filterregeln und Ergebnisse
- **[Webhooks](./webhooks.md)** Chat- und Filterereignisse
- **[Agent-Harness-Bibliotheken](./agent-harness.md)** Fertiger Client-Harness (Tools, Kontext, Sitzungen) für Node, NestJS und Angular

## API-Referenzen

- [Agent Controller OpenAPI](/spec/agent-controller/openapi.yaml) `/clients/{id}/agents/{agentId}/openai/v1/*`
