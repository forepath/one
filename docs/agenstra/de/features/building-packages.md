<!-- nav: Pakete entwickeln -->

# Pakete entwickeln (Agenstra)

Ein Paket ergänzt Agenstra, ohne dass Agenstra selbst geändert werden muss. Diese Seite richtet sich an Entwickler. Wie ein Paket installiert wird, steht unter [Pakete](./packages.md).

## Eine Datei sagt alles

Das Paket gibt als Default-Export eine Beschreibung zurück. Agenstra liest sie, prüft sie und verbindet alles.

```ts
import { cloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { defineContributor } from '@forepath/shared/backend/util-contributors';

export default defineContributor({
  key: 'acme',
  family: 'provider',
  displayName: 'Acme',
  apiVersion: 1,
  contributes: [cloudProvider(ACME_CLOUD)],
});
```

| Teil                        | Bedeutung                                                                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`                       | Kennzeichnet den Contributor in gespeicherten Daten. Kleinbuchstaben, Ziffern und Bindestriche. Ändert sich nie                               |
| `family`                    | `provider`. Teil der Adressen und der Namen im Job-Protokoll                                                                                  |
| `apiVersion`                | Version der Schnittstellen, für die der Contributor geschrieben ist                                                                           |
| `settings`                  | Einstellungen für die Administration. Die Werte werden über dasselbe Objekt gelesen                                                           |
| `scopes`, `events`          | Berechtigungen für Zugriffstokens sowie Events für Webhooks, Meldungen und E-Mails                                                            |
| `entities`, `migrations`    | Eigene Tabellen. Ihre Namen beginnen mit dem Key                                                                                              |
| `controllers`, `providers`  | Eigene Adressen und Klassen, wie in NestJS                                                                                                    |
| `src/spec/openapi.yaml`     | Beschreibt die Adressen für den MCP-Server und die API-Dokumentation. Die Datei wird an ihrem Ort gefunden, die Registrierung nennt sie nicht |
| `jobs`, `queues`, `workers` | Arbeit im Hintergrund                                                                                                                         |
| `requires`, `optional`      | Andere Contributors. Fehlt ein benötigter, wird der Contributor ausgelassen                                                                   |
| `listens`                   | Events von Agenstra oder anderen, auf die er reagiert, zum Beispiel `listens('ticket.created', TicketCreatedListener)`                        |
| `contributes`               | Was er zu Agenstra beiträgt                                                                                                                   |

Das können Pakete ergänzen:

| Funktion                 | Ergänzt                                                                                                          | Anwendung        |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- | ---------------- |
| `cloudProvider`          | Eine Cloud für Workspaces. Dasselbe Paket funktioniert auch in Decabill                                          | Agent Controller |
| `aiAssistant`            | Einen KI-Assistenten, der in den Umgebungen arbeitet: Antworten, Modelle, Rückfragen, Terminals, Konfiguration   | Agent Manager    |
| `chatFilter`             | Einen Filter, den jede Chat-Nachricht durchläuft                                                                 | Agent Manager    |
| `assistantConfiguration` | Die Konfiguration eines Assistenten: was Umgebungen davon erhalten und was andere Bereiche darüber wissen wollen | Agent Controller |
| `searchRecords`          | Datensätze des Pakets, die die Suche findet                                                                      | Agent Controller |
| `browserPage`            | Eine Adresse außerhalb von `/api`, die mit einer Seite antwortet, zum Beispiel nach einer Anmeldung              | Agent Controller |

`aiAssistant` und `chatFilter` kommen aus `@forepath/agenstra/backend/util-contributor-host`. Der Typ eines Filters ist der Schlüssel der Erweiterung oder beginnt mit ihm. `defineAgenstraContributor` aus derselben Bibliothek prüft das schon beim Schreiben. Tragen Sie ein solches Paket in `AGENSTRA_CONTRIBUTORS` des Agent Managers ein.

## Seiten in der Konsole

Ein Paket kann Seiten, Texte und Meldungen für die Konsole mitbringen. Sie sind eine eigene Bibliothek mit einer Beschreibung als Default-Export:

```ts
import { defineAgenstraContributorUi, toolCallUi } from '@forepath/agenstra/frontend/util-contributor-host';

export default defineAgenstraContributorUi({
  key: 'acme',
  displayName: () => $localize`:@@acme-name:Acme`,
  contributes: [toolCallUi(ACME_TOOL_CALLS)],
});
```

`routes` nennt die Seiten mit ihrem Platz in der Navigation. Was ein Paket mit `contributes` hinzufügen kann:

| Funktion                   | Ergänzt                                                                                   |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| `assistantConfigurationUi` | Den Dialog mit der Konfiguration eines Assistenten für einen Workspace oder eine Umgebung |
| `slashCommandsUi`          | Befehle, die der Chat vorschlägt                                                          |
| `toolCallUi`               | Namen, Symbole und Ansichten für die Werkzeuge eines Assistenten im Chat                  |

- Die Konsole gibt dem Paket ihre eigenen Kopien von Angular, NgRx, RxJS, der Komponentenbibliothek und der Schnittstellen. So gibt es sie nur einmal. Alles andere ist Teil des Pakets.
- Bauen Sie es mit derselben Haupt- und Nebenversion von Angular wie die Konsole. Sonst werden seine Seiten ausgelassen, und die Seite Pakete weist darauf hin.
- Texte stehen im Code auf Englisch. Übersetzungen liegen in `src/i18n/messages.<Sprache>.xlf`. Fehlt die Sprache der Konsole, wird Englisch verwendet.

## Regeln

- Importieren Sie nur aus den Schnittstellen: aus den Bibliotheken `util-contributor-host` und `util-contributors` sowie den anderen `util`- und `api`-Bibliotheken dieses Repositorys. Sie dürfen unter einer Lizenz Ihrer Wahl verwendet werden.
- Daten von Agenstra kommen über Tokens, zum Beispiel `@Inject(TICKETS) private readonly tickets: TicketsApi`.
- Jede Adresse sagt, wer sie aufrufen darf: `@UsersRoles` für Administratoren, `@SignedIn` für alle angemeldeten Personen oder `@Public` mit einer Begründung. Sonst lehnt Agenstra das Paket ab. Öffentliche Adressen müssen auch in der Beschreibung des Pakets stehen.
- Namen, die es schon gibt (Berechtigungen, Events, Einstellungen, Tabellen, Adressen), werden beim Start abgelehnt.
- Geheimnisse gehören nie in Events, Meldungen oder Protokolle.

## Paket erstellen

Bauen Sie die Bibliothek und legen Sie sie in ein Paket mit einer Liste seiner Dateien und, wenn Sie einen Schlüssel haben, einer Signatur. Die Befehle stehen in `tools/release-integrity/README.md` im Abschnitt "Contributor packages".

- Das Paket enthält seine eigenen Abhängigkeiten. NestJS, TypeORM, RxJS, BullMQ, `class-validator`, `class-transformer` und die Schnittstellen kommen von Agenstra.
- Teile, die bei der Installation kompiliert werden müssten, muss das Paket fertig mitbringen, weil Installationsskripte nicht ausgeführt werden.
