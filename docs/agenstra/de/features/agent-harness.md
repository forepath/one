<!-- nav: Agent-Harness -->

# Agent-Harness-Bibliotheken

Gemeinsame Bibliotheken, mit denen Sie einen Agenstra-Agenten auf Basis der [OpenAI-kompatiblen API](./openai-compatible-api.md) in andere Produkte einbetten (Assistenten, Helfer und Automatisierungen). Das Produkt registriert **seine eigenen Function-Tools** und den **Kontext der Runde**; der Agent kombiniert sie mit seinen Workspace-Tools und antwortet in einer normalen Agenstra-Chat-Sitzung.

| Bibliothek                                            | Einsatzbereich   | Zweck                                                                                                                      |
| ----------------------------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `@forepath/shared/shared/util-agent-harness`          | Node und Browser | Typisierter API-Client, SSE-Leser, Tool-Registry, Kontext-Provider, Sitzungen und die Tool-Schleife des Clients            |
| `@forepath/shared/backend/feature-agent-harness`      | NestJS           | `AgentHarnessModule`, Erkennung von `@AgentTool()` / `@AgentContext()`, `AgentHarnessService`, Hilfsfunktion für SSE-Relay |
| `@forepath/shared/frontend/data-access-agent-harness` | Angular          | Chat-Zustand in NgRx (Feature `agentHarness`), Facade, Relay- oder Direkt-Transport, Browser-Tools                         |

Ein OpenAI-SDK ist nicht erforderlich; Requests nutzen `fetch` (Node 18+ / Browser).

## Ablauf einer Runde

```mermaid
sequenceDiagram
    participant P as Produkt (Harness)
    participant C as Agent Controller
    participant A as Agent

    P->>P: Kontext-Provider → Anweisungen, aktivierte Tools → Angebot
    P->>C: POST /responses (stream, conversation, tools)
    C->>A: Chat-Runde
    A-->>C: Tool-Aufruf(e) des Clients
    C-->>P: function_call-Einträge (response.completed)
    P->>P: Argumente prüfen, Freigabe, Handler mit Laufkontext ausführen
    P->>C: POST /responses (function_call_output, gleiche conversation)
    C-->>A: Tool-Ergebnisse
    A-->>C: Antwort
    C-->>P: Text-Deltas, response.completed
```

Der Harness nutzt die Responses API mit Streaming. Eine Benutzernachricht ist eine **Runde**; die Hin- und Rückwege für Client-Tools innerhalb einer Runde sind **Durchgänge** (Standardlimit 32, der Controller erlaubt 64 Aufrufe pro Runde). Aufrufe über das Budget hinaus werden mit einem Fehler `tool_budget_exhausted` beantwortet, statt ausgeführt zu werden.

## Grundlegende Nutzung

```ts
import { AgentHarness, AgentToolError } from '@forepath/shared/shared/util-agent-harness';

interface BillingContext {
  tenantId: string;
  userId: string;
  canBook: boolean;
}

const harness = new AgentHarness<BillingContext>({
  connection: { apiUrl: 'https://agenstra.example.com/api', clientId, agentId, credential: process.env.AGENT_PAT },
  instructions: 'You are the billing assistant of Decabill. Use the tools for every change.',
});

harness.registerTool({
  name: 'book_invoice',
  description: 'Books a draft invoice',
  parameters: { type: 'object', properties: { number: { type: 'string' } }, required: ['number'], additionalProperties: false },
  enabled: (ctx) => ctx.canBook, // not offered to users without the permission
  requiresApproval: true, // asks the user before running
  handler: async ({ number }, { context, signal }) => {
    const invoice = await invoices.findForTenant(context.tenantId, number, { signal });

    if (!invoice) {
      throw new AgentToolError(`Invoice ${number} not found`, 'not_found'); // message is shown to the agent
    }

    return invoices.book(context.userId, invoice.id);
  },
});

harness.registerContextProvider({ name: 'tenant', provide: (ctx) => ({ tenantId: ctx.tenantId }) });

const session = await harness.createSession({ title: 'Billing assistant', context: { tenantId, userId, canBook: true } });

for await (const event of session.stream('Book INV-7', { approve: (request) => askUser(request) })) {
  // turn.started, text.delta, agent.activity, tool.call, tool.result, text.done, turn.completed | turn.failed
}
```

| Konzept            | API                                                                                                                                                                                                         |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Konversationen     | `createConversation`, `getConversation`, `renameConversation`, `deleteConversation`, `history`; `session(conversationId)`, `createSession()`                                                                |
| Runden             | `run()` (Ergebnis, wirft Fehler), `stream()` (Ereignisse, endet mit `turn.failed`, statt einen Fehler zu werfen), `turn()` (Ereignisse, wirft Fehler)                                                       |
| Optionen der Runde | `context`, `conversationId` (`primary` = Hauptsitzung des Agenten), `model`, `instructions`, `contextSections`, `tools` (`{ names, tags }` oder `false`), `toolChoice`, `toolActivity`, `approve`, `signal` |
| Tools              | `name`, `description`, `parameters` (JSON-Schema), `parse` (z. B. zod), `enabled(ctx)`, `requiresApproval`, `timeoutMs`, `tags`                                                                             |
| Kontext            | Provider `(ctx) => text \| value`, dargestellt als Abschnitte `<context name="…">` in den `instructions` der Runde                                                                                          |
| Low-Level-Client   | `AgentHarnessClient`: Modelle, Chat Completions, Responses (JSON / Stream), Konversationen und Einträge                                                                                                     |

Runden einer Konversation werden innerhalb einer Harness-Instanz nacheinander ausgeführt; über verschiedene Aufrufer hinweg (andere Harness-Instanzen, Replikate, Konsolenbenutzer) führt der Agent Manager die Runden einer Chat-Sitzung nacheinander aus. Geben Sie parallelen Arbeiten jeweils eine eigene Konversation.

## NestJS

```ts
@Module({
  imports: [
    AgentHarnessModule.forRootAsync({
      useFactory: () => agentHarnessOptionsFromEnv('BILLING_AGENT') ?? { connection: { … } },
    }),
  ],
  providers: [InvoiceTools],
})
export class AppModule {}

@Injectable()
export class InvoiceTools {
  @AgentTool({ name: 'get_invoice_total', parameters: { type: 'object', properties: { number: { type: 'string' } }, required: ['number'] } })
  total(args: { number: string }, ctx: AgentToolContext<BillingContext>) {
    return this.invoices.totalFor(ctx.context.tenantId, args.number);
  }

  @AgentContext('billing_rules')
  rules(ctx: BillingContext) {
    return this.settings.rulesFor(ctx.tenantId);
  }
}
```

`agentHarnessOptionsFromEnv(prefix)` liest `<prefix>_API_URL`, `_CLIENT_ID`, `_AGENT_ID`, `_API_KEY`, `_MODEL`, `_INSTRUCTIONS`, `_TOOL_ACTIVITY`, `_MAX_TOOL_ROUNDS` und `_ALLOW_INSECURE_HTTP` (liefert ohne `_API_URL` den Wert `undefined`). Es werden nur Singleton-Provider erkannt; Fehler in Tool-Handlern protokolliert `AgentHarnessService`.

### Runden an das Produkt-Frontend weiterleiten

```ts
@Post('assistant/turns')
async turn(@Body() body: AgentHarnessTurnRequestDto, @Req() req: AuthenticatedRequest, @Res() res: Response) {
  const conversationId = await this.assistantConversations.assertOwnedBy(req.user, body.conversationId);

  await relayAgentHarnessTurn(res, (signal) =>
    this.harness.stream(body.message, { conversationId, context: toBillingContext(req.user), signal }),
  );
}
```

Das Relay schreibt Harness-Ereignisse als SSE (`event: <type>`, JSON-`data`), sendet Keep-alives, bricht bei einem Verbindungsabbruch ab und **entfernt Tool-Argumente und -Ausgaben**, sofern nicht `includeToolPayloads: true` gesetzt ist. Interne Fehler werden als generisches `turn.failed` gemeldet.

## Angular

```ts
providers: [provideAgentHarness({ mode: 'relay', relayUrl: `${environment.apiUrl}/assistant` })];
```

`AgentHarnessFacade` stellt `messages$`, `sending$`, `toolCalls$`, `activity$`, `lastTurn$`, `error$` sowie `createConversation()`, `openConversation()`, `send()`, `cancel()`, `reset()` bereit.

| Modus    | Agenstra-Zugangsdaten                                                            | Tools                                                                     | Requests                                                                                                                                         |
| -------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `relay`  | Bleiben im Produkt-Backend                                                       | Backend-Tools (serverseitig autorisiert)                                  | `POST {relayUrl}/turns`, `POST {relayUrl}/conversations`, `GET {relayUrl}/conversations/:id/items` über `HttpClient` (Auth-Interceptors greifen) |
| `direct` | Benutzergebundenes Token aus `AGENT_HARNESS_CREDENTIAL` (z. B. App-Access-Token) | Browser-Tools aus `AgentHarnessToolsService` (Aktionen in der Oberfläche) | OpenAI-kompatible API von Agenstra über `fetch`; der Origin des Produkts muss in `CORS_ORIGIN` stehen                                            |

## Sicherheitsmodell

- **Die Autorisierung gehört in die Tools.** Das Modell wählt, welches Tool es mit welchen Argumenten aufruft; es entscheidet nie, wer was darf. Jeder Handler erhält den Laufkontext (`ctx.context`) und muss die Berechtigungen und den Mandanten des handelnden Benutzers prüfen wie bei jedem anderen Request. `enabled(ctx)` blendet Tools zusätzlich für Benutzer aus, die sie nicht nutzen dürfen; Aufrufe von Tools, die in der Runde nicht angeboten wurden, werden abgelehnt.
- **Argumente sind nicht vertrauenswürdige Eingaben.** Sie werden vor der Ausführung des Handlers gegen das JSON-Schema des Tools (Typ, Pflichtfelder, Enum, Grenzen, `additionalProperties: false`) und den optionalen Hook `parse` geprüft.
- **Menschliche Freigabe** für Tools, die den Zustand ändern: `requiresApproval` fragt den Handler `approve` der Runde; fehlt dieser, wird der Aufruf abgelehnt (Fail-closed).
- **Keine internen Details im Protokoll.** Nur Meldungen von `AgentToolError` werden dem Agenten gezeigt; andere Fehler werden zu `internal_error` und gehen an `onToolError` bzw. den Nest-Logger. Chat-Protokolle (einschließlich Kontextabschnitten und Tool-Ausgaben) sind in der Agenstra-Konsole für alle sichtbar, die Zugriff auf den Workspace haben; legen Sie daher nie Secrets in Kontext oder Tool-Ausgaben ab.
- **Zugangsdaten.** Nutzen Sie ein eigenes PAT mit minimalen Scopes (`agent_chats:write`, `agent_chats:read`, `agents:read`) eines Dienstbenutzers, der nur Zugriff auf den Workspace des Produkts hat, oder benutzergebundene App-Token. `http://` wird außer für Loopback-Hosts abgelehnt, sofern `allowInsecureHttp` nicht gesetzt ist; Weiterleitungen werden nicht verfolgt; IDs werden geprüft, bevor sie in eine URL gelangen.
- **Kontext ist Prompt-Text.** Abschnittsbegrenzer innerhalb von Kontextwerten werden neutralisiert, aber vom Benutzer stammende Daten im Kontext bleiben für den Agenten nicht vertrauenswürdiger Text.
- **Relays** schwärzen Tool-Payloads standardmäßig; das Produkt muss prüfen, ob eine angeforderte Konversation dem Aufrufer gehört, bevor es eine Runde weiterleitet.
- Ergebnisse von Client-Tools werden nur von denselben Zugangsdaten angenommen, mit denen die Runde gestartet wurde (Regel des Controllers); andere Benutzer können Tool-Aufrufe daher nicht beantworten.

## Grenzen

128 Tools pro Runde, Tool-Namen `^[A-Za-z0-9_-]{1,64}$`, Beschreibungen mit 4096 Zeichen, 16 KB Schema pro Tool und 128 KB insgesamt, 64 KB Argumente pro Aufruf, Tool-Ausgaben werden nach 100 000 Zeichen abgeschnitten, Kontext nach 32 000 Zeichen, 1 MB Request-Body. Tool-Handler laufen standardmäßig nach 120 s in einen Timeout (`timeoutMs`); der Controller wartet bis zu `OPENAI_CLIENT_TOOL_RESULT_TIMEOUT_MS` auf ein Ergebnis.

Der Abbruch einer Runde (Signal, Verbindungsabbruch des Relays, `cancel()`) stoppt den Harness sofort. Client-Tool-Aufrufe, auf die der Agent wartet, werden im Hintergrund beantwortet (bereits berechnete Ausgaben, sonst ein Fehler `cancelled`), und weitere Aufrufe dieser Runde erhalten denselben Fehler (höchstens 8 Durchgänge / 5 Minuten); die Chat-Sitzung ist also wieder frei, sobald der Agent geantwortet hat.

## Weiterführende Dokumentation

- **[OpenAI-kompatible API](./openai-compatible-api.md)** Endpunkte, Function Calling und Grenzen
- **[Authentifizierung](./authentication.md)** Persönliche Zugriffstoken, Apps und Scopes
