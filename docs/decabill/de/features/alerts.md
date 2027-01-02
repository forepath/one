<!-- nav: Alarme -->

# Alarme

Mitgeliefertes Decabill-Add-on-Modul, das einen Service überwacht und dem Kunden meldet, wenn etwas nicht stimmt: für alles, was die Diagramme im **Monitoring** und die **Verbrauchszähler** zeigen, und für Zustände, die andere Add-ons melden. Nachrichten gehen an E-Mail, einen signierten Webhook, Slack, Discord oder Microsoft Teams. Das Add-on funktioniert bei jedem Provider gleich und installiert nichts auf dem Server.

Kunden öffnen **Alarmkanäle** und **Alarmvorlagen** im Tab **Module** des Dashboards; jeder Service mit dem Add-on zeigt auf der Seite [Servicedetails](./service-details.md) einen Tab **Alarme**. Admins finden die Kanäle, den Verlauf und die Vorlagen aller Kunden im Bereich **Erweiterungen** der Seitenleiste. Ohne das Add-on wird für einen Service nichts geprüft.

Das Add-on Alarme ist ein **in sich geschlossener mitgelieferter Contributor**:

- **Backend** (`libs/domains/decabill/contributors/alert-manager/backend`): eine eigene Bibliothek mit Controllern, Services, Entities, Repositories, Einstellungen, Jobs, E-Mails und einer Stammdatei (`alert-manager.contributor.ts`), die alles nennt, was sie beiträgt.
- **Konsole** (`libs/domains/decabill/contributors/alert-manager/console`): eine eigene Bibliothek mit der Stammdatei `alert-manager.contributor-ui.ts`, dem Service-Tab, den beiden Seiten, den Linien in den Diagrammen eines Service, NgRx-Store, Bezeichnungen der Einstellungen und Benachrichtigungen.

## Übersicht

| Aspekt           | Detail                                                                                             |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| Katalogschlüssel | `alert-manager`                                                                                    |
| Modulschlüssel   | `alert-manager`                                                                                    |
| Typ              | `module` (mitgelieferter Contributor), integriertes Add-on (immer im Katalog, nicht löschbar)      |
| Service-Tab      | `id: alert-manager`, Bezeichnung `Alerts` (`Alarme`), `order: 90`                                  |
| Navigation       | Kunde und Admin: `alert-channels` (Kanäle und Verlauf aller Services) und `alert-presets`          |
| Kompatibilität   | `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9` (die eingebauten Systeme) |
| Aktivierung      | Legt die vordefinierten Alarme an, eingeschaltet und mit dem Standardkanal als Empfänger           |
| Deaktivierung    | Beendet aktive Alarme; Alarme, Vorlagen und Verlauf bleiben für eine spätere Aktivierung           |
| Preis            | Mit Preis `0` registriert; vom Admin wie bei jedem anderen Add-on einstellbar                      |

Alarme ist ein **integriertes Add-on** (siehe [Add-ons: Integrierte Add-ons](./addons.md#integrierte-add-ons)). Admins ordnen es Plänen wie jedes andere Add-on zu.

## Was sich überwachen lässt

| Werte                                            | Quelle                                                                                                                                                                     |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CPU, Arbeitsspeicher, Festplatte, Last, Netzwerk | Die erste Quelle mit Werten: der [Node Agent](./node-agent.md), per SSH erhobene Werte des Add-ons, der Provider                                                           |
| Jedes einzelne Diagramm im Monitoring            | Der Provider, der Node Agent oder ein Add-on, genau wie im Diagramm gezeigt                                                                                                |
| Verbrauchszähler                                 | Der Wert des laufenden Abrechnungszeitraums oder sein Anteil am inkludierten Verbrauch                                                                                     |
| Zustände anderer Add-ons                         | Nur als vordefinierte Alarme, zum Beispiel "Neustart erforderlich" von [Updates](./update-manager.md) oder eine verlorene Verbindung von [Interconnect](./interconnect.md) |

Services ohne Node Agent erhalten ihre Serverwerte über dieselbe Verbindung, die Decabill für die Bereitstellung nutzt: ein kurzes, nur lesendes Skript alle fünf Minuten. Diese Werte erscheinen auch als Diagramme im Monitoring.

## Alarme

| Feld                    | Bedeutung                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| Schweregrad             | Hinweis, Warnung oder Kritisch; bestimmt Farbe und Art der Benachrichtigung                    |
| Überwachter Wert        | Einer der Werte oben                                                                           |
| Auswerten als           | Durchschnitt, höchster, niedrigster oder letzter Wert innerhalb von 5 Minuten bis 7 Tagen      |
| Alarm bei               | Über, ab, unter oder bis zu einem Schwellenwert                                                |
| Für mindestens          | Wie lange der Schwellenwert überschritten sein muss, bis der Alarm beginnt (bis zu 24 Stunden) |
| Endet bei               | Optionaler Abstand zum Schwellenwert, damit ein Alarm nicht ständig beginnt und endet          |
| Ohne Werte              | Zustand behalten (Standard) oder alarmieren                                                    |
| Senden an               | Der Standardkanal (folgt, wenn sich der Standard ändert), ausgewählte Kanäle oder niemand      |
| Erinnern, solange aktiv | Nie oder alle 30 Minuten bis 24 Stunden                                                        |

Alarme haben drei Quellen:

- **Vordefiniert**: vom Provider oder einem Add-on mitgebracht. Sie lassen sich nicht ändern oder löschen, sondern nur je Service ein- und ausschalten. Jeder Service beginnt mit CPU über 90 %, Arbeitsspeicher über 90 %, Festplatte über 85 % und Festplatte über 95 %.
- **Vorlage**: aus einer Alarmvorlage, wird dort geändert.
- **Eigene**: an diesem Service angelegt.

Jeder Alarm lässt sich für eine Stunde bis 30 Tage **stummschalten**. Er wird weiter geprüft und im Verlauf gelistet, sendet aber nichts. Endet die Stummschaltung, während der Alarm aktiv ist, wird er dann gemeldet.

Aktive Schwellenwerte erscheinen als gestrichelte Linien in den Diagrammen des Tabs Details. Verbrauchszähler, die ihre Tage aufsummieren, zeigen keine Linie, weil der Schwellenwert für den ganzen Abrechnungszeitraum gilt.

### So werden Alarme geprüft

Decabill prüft jede Minute. Werte, die Decabill selbst speichert (Node Agent, erhobene Werte, Add-ons), werden jedes Mal gelesen, Werte des Providers und Verbrauchszähler etwa alle fünf Minuten, weil Provider-APIs Anfragen begrenzen. Am längsten wartende Services kommen zuerst, und die Kunden wechseln sich ab, damit niemand die anderen aufhält. Eine Quelle, die nicht antwortet, wird immer seltener gefragt, mindestens aber einmal pro Stunde. Anfragen an ein [eigenes Cloud-Konto](./customer-cloud-accounts.md) des Kunden zählen nicht zum gemeinsamen Limit. Solange ein Service **gesperrt** ist, pausieren seine Alarme.

Nur die Rückkehr zum Normalzustand wird als Ende eines Alarms gemeldet. Endet ein Alarm aus einem anderen Grund, etwa weil er ausgeschaltet oder gelöscht wurde, nennt der Verlauf den Grund, und es wird keine Nachricht gesendet.

Aktive Alarme erscheinen auch unter den **Heutigen Aufgaben** auf dem Dashboard des Kunden, bis sie enden. Stummgeschaltete Alarme und Alarme auf einen Zustand, den ein anderes Add-on meldet, fehlen dort.

## Kanäle

Kanäle gehören einem Kunden und gelten für alle seine Services. Alarmmeldungen nutzen nur diese Kanäle, nicht das [Benachrichtigungs-Routing](./notifications.md) des Profils.

| Typ             | Adresse                            | Hinweise                                                                                                                   |
| --------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Login-E-Mail    | Die Login-E-Mail des Kontos        | Immer vorhanden und zunächst der Standard; folgt einer geänderten Login-E-Mail. Lässt sich ausschalten, aber nicht löschen |
| E-Mail          | Beliebige Adresse                  | Wird genutzt, sobald der dorthin gesendete Code (15 Minuten gültig) eingegeben wurde                                       |
| Webhook         | HTTPS-Adresse                      | Signierte JSON-Anfrage, siehe unten                                                                                        |
| Slack           | Adresse eines eingehenden Webhooks |                                                                                                                            |
| Discord         | Adresse eines Kanal-Webhooks       | Namen in einer Nachricht benachrichtigen nie jemanden (`@everyone`)                                                        |
| Microsoft Teams | Adresse eines Workflow-Webhooks    | Wird als Adaptive Card gesendet                                                                                            |

- Webhook-Adressen und Signaturschlüssel werden verschlüsselt gespeichert und nie wieder angezeigt; die Liste zeigt eine gekürzte Adresse.
- Adressen, die in ein privates Netz führen, werden abgelehnt, beim Speichern ebenso wie beim Senden. Weiterleitungen wird nicht gefolgt.
- **Testnachricht senden** zeigt das Ergebnis im Status des Kanals. Der Verlauf nennt, warum eine Nachricht nicht zugestellt wurde.
- Ein Kanal erhält höchstens 60 Nachrichten pro Stunde, ein Kunde über alle Kanäle höchstens 200 (Einstellungen). Weitere werden ausgelassen und als nicht gesendet gelistet.
- Empfänger haben fünf Sekunden Zeit zu antworten. Alarmmeldungen werden dreimal versucht, Testnachrichten einmal.
- Bleiben drei Nachrichten in Folge ohne Antwort oder enden mit einem Serverfehler (5xx), wird der Kanal für eine Stunde **pausiert**; die Liste zeigt, bis wann. Eine Testnachricht, die ankommt, beendet die Pause. Eine neue Adresse ebenfalls (bis zu fünfmal pro Stunde), der Kanal pausiert aber erneut, wenn deren erste Nachricht fehlschlägt.
- Codes sind begrenzt: einer alle 30 Sekunden, drei pro Stunde und zehn pro Tag je Adresse sowie 20 pro Tag je Kunde. Die Limits je Adresse gelten nicht für die eigene Login-E-Mail des Kunden.

### Webhook-Anfragen

```json
{
  "type": "alert.triggered",
  "createdAt": "2026-12-31T10:15:00.000Z",
  "alert": {
    "id": "0f6d…",
    "name": "High CPU usage",
    "severity": "warning",
    "value": 97.2,
    "threshold": 90,
    "unit": "percent",
    "startedAt": "2026-12-31T10:15:00.000Z",
    "resolvedAt": null
  },
  "service": { "subscriptionId": "…", "itemId": "…", "name": "web-1" }
}
```

`type` ist `alert.triggered`, `alert.reminder`, `alert.resolved` oder `alert.test` (`alert` und `service` sind bei einem Test `null`). Der Header `Forepath-Signature` wird mit dem Signaturschlüssel des Kanals auf dieselbe Weise gebildet wie bei [Webhooks](./webhooks.md). Der Schlüssel wird einmal angezeigt, wenn der Kanal angelegt wird oder einen neuen erhält.

## Vorlagen

Eine Vorlage ist eine Sammlung von Alarmen für mehrere Services. Sie lässt sich auf der Seite **Alarmvorlagen** oder im Tab eines Service zuweisen.

- Services bleiben mit der Vorlage **verknüpft**: Eine Änderung gilt sofort für alle.
- Services, an denen Alarme der Vorlage von Hand ein- oder ausgeschaltet wurden, zeigen stattdessen **Aktualisierung verfügbar**. Die Änderung wird nach einer Bestätigung übernommen, und die Schalter bleiben erhalten.
- An **gesperrten** Services ändert sich nichts. Sie zeigen danach **Aktualisierung verfügbar** und behalten die Alarme einer gelöschten Vorlage als eigene Alarme.
- Wird eine Vorlage gelöscht oder von einem Service entfernt, können ihre Alarme dort als eigene Alarme bleiben oder gelöscht werden.
- Admins können Vorlagen für einen Kunden oder für **alle Kunden** anlegen. Letztere können Kunden nutzen, aber nicht ändern.

## Einstellungen

| Einstellung                                 | Standard | Bedeutung                                                                  |
| ------------------------------------------- | -------- | -------------------------------------------------------------------------- |
| `BILLING_ALERTS_MAX_CHANNELS`               | `20`     | Kanäle je Kunde neben der Login-E-Mail                                     |
| `BILLING_ALERTS_MAX_PRESETS`                | `20`     | Vorlagen je Kunde                                                          |
| `BILLING_ALERTS_MAX_RULES`                  | `50`     | Eigene Alarme und Alarme aus Vorlagen je Service                           |
| `BILLING_ALERTS_MESSAGES_PER_HOUR`          | `60`     | Nachrichten je Kanal und Stunde                                            |
| `BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR` | `200`    | Nachrichten je Kunde und Stunde, über alle Kanäle                          |
| `BILLING_ALERTS_HISTORY_DAYS`               | `90`     | Ältere beendete Alarme und Nachrichten werden gelöscht                     |
| `BILLING_ALERTS_CONCURRENCY`                | `4`      | Gleichzeitig geprüfte Services                                             |
| `BILLING_ALERTS_PROVIDER_CALLS`             | `30`     | Anfragen an Provider innerhalb einer Minute; jeder gelesene Zeitraum zählt |

## REST-API

| Zielgruppe | Methode | Pfad                                                                                                       | Scope          |
| ---------- | ------- | ---------------------------------------------------------------------------------------------------------- | -------------- |
| Kunde      | GET     | `/subscriptions/{subscriptionId}/items/{itemId}/alert-manager` (Alarme, Vorlagen und Kanäle)               | `alerts:read`  |
| Kunde      | GET     | `…/alert-manager/datasets`, `…/alert-manager/thresholds`                                                   | `alerts:read`  |
| Kunde      | POST    | `…/alert-manager/rules`; PUT, DELETE `…/rules/{ruleId}`; PUT `…/rules/{ruleId}/enabled`, `…/{ruleId}/mute` | `alerts:write` |
| Kunde      | GET     | `/contributor/addon/alert-manager/services`, `…/incidents`, `…/channels`, `…/presets`, `…/presets/{id}`    | `alerts:read`  |
| Kunde      | POST    | `…/channels`; PUT, DELETE `…/channels/{id}`                                                                | `alerts:write` |
| Kunde      | POST    | `…/channels/{id}/default`, `…/code`, `…/confirm`, `…/secret`, `…/test`                                     | `alerts:write` |
| Kunde      | POST    | `…/presets`; PUT, DELETE `…/presets/{id}` (`keepRules`)                                                    | `alerts:write` |
| Kunde      | POST    | `…/presets/{id}/services`, `…/services/{itemId}/update`; DELETE `…/services/{itemId}` (`keepRules`)        | `alerts:write` |
| Admin      | alle    | Dieselben Pfade unter `/admin/billing`; Listen nehmen `userId` an                                          | `alerts:admin` |

## Ereignisse

`alert.triggered` und `alert.resolved` gehen an die [Webhooks](./webhooks.md) der Installation und an das Benachrichtigungszentrum der Konsole. Payload: `alertId`, `subscriptionId`, `itemId`, `serviceName`, `ruleId`, `ruleName`, `ruleNameDe`, `noticeCode` (nur bei Alarmen auf einen von einem Add-on gemeldeten Zustand), `severity`, `value`, `threshold`, `unit`, `startedAt` und bei `alert.resolved` zusätzlich `resolvedAt` und `reason`.

## Für Modulautoren

Provider- und Add-on-Module deklarieren vordefinierte Alarme mit `alertRules` in ihrer Moduldefinition: einen Schlüssel, einen Namen auf Englisch und Deutsch, einen Schweregrad und entweder eine Schwellenwertbedingung oder einen Meldungscode (`{ type: 'notice', code }`). Ein Alarm auf eine Meldung beginnt mit dem passenden `addon.notice` des Moduls und endet, wenn das Modul den Zustand als behoben meldet. Die erste Nachricht an E-Mail, Slack, Discord und Teams enthält die `defaultMessage` der Meldung als Grund. Die Alarme erscheinen an jedem Service, der den Provider oder das Add-on zusammen mit Alarme nutzt.
