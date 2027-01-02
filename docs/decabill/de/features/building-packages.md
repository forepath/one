<!-- nav: Pakete entwickeln -->

# Pakete entwickeln (Decabill)

Ein Paket ergänzt Decabill, ohne dass Decabill selbst geändert werden muss. Diese Seite richtet sich an Entwickler. Wie ein Paket installiert wird, steht unter [Pakete](./packages.md).

## Eine Datei sagt alles

Das Paket gibt als Default-Export eine Beschreibung zurück. Decabill liest sie, prüft sie und verbindet alles.

```ts
import { defineDecabillContributor, domainRegistrar } from '@forepath/decabill/backend/util-contributor-host';

export default defineDecabillContributor({
  key: 'acme',
  family: 'provider',
  displayName: 'Acme',
  apiVersion: 1,
  contributes: [domainRegistrar({ api: new AcmeClient(), credentials: ACME_CREDENTIALS, currency: 'EUR' })],
});
```

| Teil                        | Bedeutung                                                                                                                                                         |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`                       | Kennzeichnet den Contributor in gespeicherten Daten. Kleinbuchstaben, Ziffern und Bindestriche. Ändert sich nie                                                   |
| `family`                    | `provider`, `addon`, `integrated` oder `script`. Teil der Adressen und der Namen im Job-Protokoll                                                                 |
| `apiVersion`                | Version der Schnittstellen, für die der Contributor geschrieben ist                                                                                               |
| `settings`                  | Einstellungen für die Administration. Die Werte werden über dasselbe Objekt gelesen                                                                               |
| `scopes`, `events`          | Berechtigungen für Zugriffstokens sowie Events für Webhooks, Meldungen und E-Mails                                                                                |
| `entities`, `migrations`    | Eigene Tabellen. Ihre Namen beginnen mit `billing_<key>_`                                                                                                         |
| `controllers`, `providers`  | Eigene Adressen und Klassen, wie in NestJS                                                                                                                        |
| `src/spec/openapi.yaml`     | Beschreibt die Adressen für den MCP-Server und die API-Dokumentation. Die Datei wird an ihrem Ort gefunden, die Registrierung nennt sie nicht                     |
| `jobs`, `queues`, `workers` | Arbeit im Hintergrund                                                                                                                                             |
| `requires`, `optional`      | Andere Contributors. Fehlt ein benötigter, wird der Contributor ausgelassen. Mit `onSameService('dns-manager')` braucht der Kunde beide Add-ons am selben Service |
| `listens`                   | Events von Decabill oder anderen, auf die er reagiert, zum Beispiel `listens('invoice.issued', InvoiceIssuedListener)`                                            |
| `contributes`               | Was er zu Decabill beiträgt                                                                                                                                       |

## Was ein Paket beitragen kann

| Beitrag                                           | Ergänzt                                                                      |
| ------------------------------------------------- | ---------------------------------------------------------------------------- |
| `cloudProvider`                                   | Server einer Cloud, auch in Agenstra                                         |
| `domainRegistrar`, `dnsProvider`                  | Domains und DNS-Zonen                                                        |
| `addon`                                           | Ein Add-on, das Kunden zu einem Service haben können                         |
| `serviceTab`, `navigationEntry`, `serviceSummary` | Wo das Add-on erscheint                                                      |
| `charts`, `meters`                                | Werte für das Monitoring und Nutzung, die abgerechnet werden kann            |
| `alertRules`, `alertDatasets`                     | Was das Add-on Alerts überwachen kann                                        |
| `serviceConditions`, `customerTasks`              | Probleme, die in der Aufgabenzentrale und als Aufgaben von Kunden erscheinen |
| `quickSearch`                                     | Datensätze, die die Schnellsuche findet                                      |

## Seiten in der Konsole

Ein Paket kann Tabs, Seiten, Texte und Meldungen für die Konsole mitbringen. Sie sind eine eigene Bibliothek mit einer Beschreibung als Default-Export:

```ts
import { defineDecabillContributorUi, serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';

export default defineDecabillContributorUi({
  key: 'acme',
  displayName: () => $localize`:@@acme-name:Acme`,
  contributes: [serviceTabUi({ id: 'acme', load: () => import('./acme-tab.component').then((m) => m.AcmeTab) })],
});
```

- Die Konsole gibt dem Paket ihre eigenen Kopien von Angular, NgRx, RxJS, der Komponentenbibliothek und der Schnittstellen. So gibt es sie nur einmal. Alles andere ist Teil des Pakets.
- Bauen Sie es mit derselben Haupt- und Nebenversion von Angular wie die Konsole. Sonst werden seine Seiten ausgelassen, und die Seite Pakete weist darauf hin.
- Texte stehen im Code auf Englisch. Übersetzungen liegen in `src/i18n/messages.<Sprache>.xlf`. Fehlt die Sprache der Konsole, wird Englisch verwendet.

## Regeln

- Importieren Sie nur aus den Schnittstellen: aus den Bibliotheken `util-contributor-host` und `util-contributors` sowie den anderen `util`- und `api`-Bibliotheken dieses Repositorys. Sie dürfen unter einer Lizenz Ihrer Wahl verwendet werden.
- Daten von Decabill kommen über Tokens, zum Beispiel `@Inject(SERVICES) private readonly services: ServicesApi`.
- Jede Adresse sagt, wer sie aufrufen darf: `@UsersRoles` für Administratoren, `@SignedIn` für alle angemeldeten Personen oder `@Public` mit einer Begründung. Sonst lehnt Decabill das Paket ab. Öffentliche Adressen müssen auch in der Beschreibung des Pakets stehen.
- Namen, die es schon gibt (Berechtigungen, Events, Einstellungen, Tabellen, Adressen), werden beim Start abgelehnt.
- Geheimnisse gehören nie in Events, Meldungen oder Protokolle.

## Paket erstellen

Bauen Sie die Bibliothek und legen Sie sie in ein Paket mit einer Liste seiner Dateien und, wenn Sie einen Schlüssel haben, einer Signatur. Die Befehle stehen in `tools/release-integrity/README.md` im Abschnitt "Contributor packages".

- Das Paket enthält seine eigenen Abhängigkeiten. NestJS, TypeORM, RxJS, BullMQ, `class-validator`, `class-transformer` und die Schnittstellen kommen von Decabill.
- Teile, die bei der Installation kompiliert werden müssten, muss das Paket fertig mitbringen, weil Installationsskripte nicht ausgeführt werden.
