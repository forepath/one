<!-- nav: Servicedetails -->

# Servicedetails

Ansichten für Kunden und Admins zu einer bereitgestellten Abonnementposition (Cloud-Service-Instanz), mit Live-Status, anzeigbaren Server-Metadaten, optionaler Umbenennung, Sperrung, Verlaufsdiagrammen der Nutzungszähler und von Contributors registrierten Tabs aus Add-ons, integrierten Stacks und Skripte (zum Beispiel Container).

## Routen

| Zielgruppe | Pfad                                                                     |
| ---------- | ------------------------------------------------------------------------ |
| Kunde      | `/subscriptions/{subscriptionId}/services/{itemId}`                      |
| Kunde      | `/subscriptions/{subscriptionId}/services/{itemId}/{tab}`                |
| Admin      | `/administration/subscriptions/{subscriptionId}/services/{itemId}`       |
| Admin      | `/administration/subscriptions/{subscriptionId}/services/{itemId}/{tab}` |

Ein leerer Tab-Pfad leitet auf `details` um. Gültige Werte für `:tab` stammen aus `tabs[].id` der Elementdetails (das eingebaute `details` plus von Add-ons registrierte IDs wie `domain`, `container-manager`, `dns-manager`, `antivirus`, `update-manager`, `network-manager`, `interconnect`, `application-store`, `backups` oder `alert-manager`). Unbekannte Tabs fallen auf `details` zurück.

Deep Links für Kunden kommen auch aus der Spalte mit den Cloud-Instanzen im Dashboard. Admins gelangen über den Unterabschnitt mit den verschachtelten Services in der Abonnementliste (`/administration/subscriptions`) hierher; das Admin-Dashboard verlinkt keine einzelnen Services. Live bereitgestellte Elemente bleiben geöffnet, solange die Entfernung nur geplant ist (`pending_cancel`, `pending_withdrawal`, `pending_instant_cancel` und andere nicht endgültige Live-Status). Elemente **gekündigter** Abonnements, fehlgeschlagene Elemente und aktive Elemente ohne Live-Provider werden als **Entfernt** angezeigt (bzw. **Wird entfernt**, solange der Rückbau in der Queue steht, die Provider-Referenz aber noch existiert) und können diese Seite **nicht** mehr öffnen, sobald die Instanz weg ist (die Oberfläche blendet die Aktion aus; die API liefert 404). Das Kunden-Dashboard listet dieselben Live-Instanzen weiterhin auf, bis sie abgebaut sind.

## Anzeigename

Jeder Dienst kann einen eigenen Namen tragen (`displayName`, gespeichert in `billing_subscription_items.display_name`).

- Ohne eigenen Namen erscheint ein Dienst mit seinem Tarifnamen, Domain-Dienste mit ihrer Domain (`defaultName`).
- Mit eigenem Namen steht dieser zuerst, darunter kleiner der Tarifname (oder die Domain): in der Seitenleiste, im Dashboard, in den Abonnementlisten und auf der Dienstseite. Auch die Abonnementsuche findet eigene Namen.
- Höchstens 255 Zeichen. Zeilenumbrüche und Steuerzeichen werden abgelehnt.
- Dienste lassen sich benennen, sobald es sie gibt, auch während der Einrichtung oder nach einer fehlgeschlagenen Einrichtung. Beendete Dienste behalten ihren letzten Namen.
- Kunden benennen ihre eigenen Dienste (`subscriptions:write`), jedoch nicht, solange ein Dienst gesperrt ist. Admins und Manager können jeden Dienst des Mandanten benennen.
- Der eigene Name erscheint nie auf Rechnungen, Angeboten oder Verträgen und ändert die Abonnementreferenz (`SUB-*`) **nicht**.
- Jede Änderung löst den Webhook `subscription.service.renamed` aus und erzeugt einen Eintrag im Audit-Log.

### API

Kunde: `POST /subscriptions/{subscriptionId}/items/{itemId}/display-name`

Admin: `POST /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/display-name` (`subscriptions:admin`)

```json
{ "displayName": "Prod API" }
```

Senden Sie `null` oder eine leere bzw. nur aus Leerzeichen bestehende Zeichenkette, um den abweichenden Namen zu entfernen.

### Oberfläche

Auf der Dienstseite macht der Stift neben dem Titel (oder ein Klick auf den Titel) daraus ein Eingabefeld; beim Verlassen wird gespeichert. Der Papierkorb entfernt den Namen sofort, ein leer verlassenes Feld ebenso: Dann gilt wieder der Standardname. In den Listen öffnet **Umbenennen** im Zeilenmenü eines Dienstes einen Dialog (für Kunden und Admins).

## Dienste in der Seitenleiste

Unter den festen Seiten zeigt die Seitenleiste für Kunden ihre **Dienste** und darunter alle **Module** (die Add-on-Bereiche, die auch im Tab Module des Dashboards stehen). Leere Abschnitte sind ausgeblendet, und im Administrationsmodus erscheinen sie nicht.

- Es sind höchstens fünf Dienste gleichzeitig sichtbar, nach Namen sortiert. Ab sechs Diensten stehen darunter Schaltflächen für vorherige und nächste Dienste mit der Position (`2 / 4`). Die Liste beginnt auf der Seite des geöffneten Dienstes, sonst auf der zuletzt gezeigten.
- Jeder Eintrag zeigt den Namen, unter einem eigenen Namen den Tarif oder die Domain, und ein Symbol für den Zustand: läuft, gestoppt, wird eingerichtet, fehlgeschlagen oder gesperrt.
- Die Seitenleiste nutzt eine einzige kleine Anfrage, `GET /subscriptions/services` (`subscriptions:read`), mit den zuletzt bekannten Zuständen aus der Datenbank. Zustände, die älter als fünf Minuten sind, werden im Hintergrund aktualisiert, und nur für die sichtbaren Dienste.

## Detail-API

Kunde: `GET /subscriptions/{subscriptionId}/items/{itemId}` liefert das Element und zusätzlich:

- anzeigbare `serverInfo` (IP-Adressen, Hostname/FQDN, Status, Metadaten)
- `service`, `serviceLabel`, `serviceCapabilities`: der Bereitstellungsdienst der Position (Stack-Schlüssel, `custom` oder `none`), der Anzeigename ihres integrierten Stacks (Name des integrierten Skripts im Mandanten) und die Funktionen des Stacks auf der Serviceseite (`consoleLink`); Name und Funktionen fehlen bei eigenen Skripten, Servern ohne Bereitstellung und Stacks, die nicht mehr geladen werden
- `tabs` — enthält immer den eingebauten Tab „Details“ (`id: details`, `order: 0`, `moduleKey: null`, `source: details`); weitere Tabs stammen aus aktiven Modul-Add-ons, dem integrierten Stack des Elements und/oder der aktiven Skript
- `activeAddons` — Zusammenfassungen aktiver bzw. ausstehender Abonnement-Add-ons für die Oberfläche
- optional eine Zusammenfassung `containerManager` (`containerCount`, `healthyCount`, `lastCollectedAt`), wenn Container aktiv ist

Die Detailansicht steht nur zur Verfügung, wenn das übergeordnete Abonnement noch live ist (`active`, `pending_cancel`, `pending_config_change` oder `pending_backorder`), `provisioningStatus === active` gilt und eine Live-Provider-Referenz existiert (`hasProviderReference` in Listen-Payloads; der Wert der Referenz wird nie zurückgegeben). Endet ein Abonnement, entfernt der Abbau den Server und löscht die Referenz (`hasProviderReference: false`); `provisioningStatus` bleibt `active`, weil Abrechnung und Widerrufserstattung ihn als „wurde bereitgestellt“ nutzen.

Die Admin-Gegenstücke liegen unter `/admin/billing/subscriptions/{subscriptionId}/items/...` (`subscriptions:admin`) und setzen keinen Besitz des Abonnements voraus.

Element-Payloads (Liste und Details) enthalten `suspended`, `suspendedAt` und `suspensionCause` (siehe [Sperrung](#sperrung)); die Admin-Details ergänzen `suspension` mit `suspensionSource`, `suspensionReason` und `suspensionSupported`.

## Sperrung

Admins können einen bereitgestellten Service unabhängig vom Mahnwesen sperren (zum Beispiel bei Missbrauch), und das [Mahnwesen](./dunning.md#bestellsperre-und-service-sperre) sperrt die Services von Kunden, deren Rechnungen `DUNNING_SUSPENSION_THRESHOLD` erreichen. Ein gesperrter Service wird ausgeschaltet und ist für den Kunden nicht mehr zugänglich; Admins behalten den vollen Zugriff.

### API

| Endpoint                                                                              | Body                                               | Scope                 |
| ------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------- |
| `POST /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/actions/suspend`   | `{ "reason"?: string }` (max. 500 Zeichen, intern) | `subscriptions:admin` |
| `POST /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/actions/unsuspend` | keiner                                             | `subscriptions:admin` |

Beide liefern `{ itemId, suspended, providerApplied }`; `providerApplied` ist `false`, wenn sich beim Provider nichts geändert hat. Nur bereitgestellte Elemente (`provisioningStatus: active`) von Live-Abonnements lassen sich sperren; ein Element, das bereits von einem Admin gesperrt ist, kann nicht erneut gesperrt werden (400). Wird ein vom Mahnwesen gesperrter Service gesperrt, wird daraus eine Admin-Sperre (er bleibt ausgeschaltet und wird nicht mehr automatisch freigegeben). Das Aufheben hebt jede Sperre auf, auch bei Abonnements, die nicht mehr live sind (dann ohne Aufruf des Providers).

### Provider-Hooks

Die optionalen Hooks `suspendServer` / `unsuspendServer` des Providers erledigen die Arbeit beim Provider (siehe [Dynamische Provider-Plugins](./dynamic-provider-plugins.md)). Die eingebauten Provider schalten den Server beim Sperren aus und merken sich, ob er lief (`suspension_state`); beim Aufheben schalten sie ihn nur dann wieder ein, wenn er vorher lief, sodass ein vom Kunden gestoppter Server gestoppt bleibt. Schlägt der Provider-Aufruf fehl, wird die Sperrung (bzw. Aufhebung) mit dem Fehler des Providers abgelehnt, und es ändert sich nichts. Provider ohne diese Hooks erhalten eine reine Decabill-Sperre: Kundenaktionen werden blockiert, der Service läuft weiter (`suspensionSupported: false` in den Admin-Details).

### Was eine Sperrung blockiert

- Kunden sehen den Service als gesperrt mit seiner Ursache: `suspensionCause` ist `payment` (Mahnwesen) oder `administrative` (Admin); den Begründungstext des Admins sehen sie nie.
- Jede Serviceaktion des Kunden wird mit 403 abgelehnt („This service is suspended. Please contact support.“): Energieaktionen (Starten, Stoppen, Neustarten), Umbenennen, Anzeigen des SSH-Schlüssels, Container, DNS, Antivirus, Updates, Netzwerk, Interconnect, Application Store, Backups, Alarme und für das gesamte Abonnement das Zurücknehmen einer geplanten Kündigung sowie Konfigurationsänderungen. Kündigen und Widerrufen bleiben möglich: Das sind vertragliche Rechte (Kündigungsbutton, gesetzlicher Widerruf), keine Serviceaktionen.
- Admins behalten über die Admin-Routen vollen Zugriff (Energieaktionen, Umbenennen, Container, DNS, Antivirus, Updates, Netzwerk, Interconnect, Application Store, Backups, Alarme, Kündigen).
- Hintergrund-Jobs, die den Server per SSH erreichen (Updates integrierter Stacks, Datenerfassung von Container, Antivirus, Updates und Netzwerk), überspringen gesperrte Services. Interconnect lässt die Mesh-Verbindungen eines gesperrten Service bestehen und markiert seine Mitglieder als `unreachable`, bis die Sperrung aufgehoben ist.

### Quellen und Aufhebung

| Quelle    | Gesetzt durch                                                      | Aufgehoben                                                                                                                                      |
| --------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin`   | Einen Admin (`actions/suspend`)                                    | Nur durch einen Admin (`actions/unsuspend`)                                                                                                     |
| `dunning` | Den Mahnwesen-Job, sobald eine Rechnung die Sperrschwelle erreicht | Automatisch, sobald kein offener Mahnfall des Kunden die Schwelle mehr erreicht (bezahlt, abgeschrieben, zurückgezogen), oder durch einen Admin |

Gesperrte Services erscheinen in der Aufgabenzentrale (`decabill.subscriptions.services_suspended`). Webhook-Events `subscription.service.suspended` / `subscription.service.unsuspended`; Prozesse im Audit-Log `subscription.service.suspend` / `subscription.service.unsuspend`.

## Tabs und Erweiterungsregistry

Drei Arten von Contributors können Tabs für die Servicedetails registrieren:

| Quelle                 | Registrierung                                                                                                                                                       | Wann angewendet                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **Add-on**             | `BillingAddonModule.serviceTabs` (eingebaut / `DYNAMIC_ADDON_MODULES`)                                                                                              | Das Abonnement-Add-on ist `active` und `implementationType === module`     |
| **Integrierter Stack** | `IntegratedStackModule.serviceTabs` (eigene Contributor-Nest-Module / `DYNAMIC_INTEGRATED_STACK_MODULES`)                                                           | `configSnapshot.service` des Elements ist die ID eines integrierten Stacks |
| **Script**             | jsonb-Feld `serviceTabs` der Konfigurationsentität **und/oder** `ScriptModule.serviceTabs` (`DYNAMIC_SCRIPT_MODULES` mit dem `key` der Konfiguration als Schlüssel) | Der Service des Elements ist `custom`, und `scriptId` lässt sich auflösen  |

Jeder Tab enthält `id`, `label`, `order`, `moduleKey` (Contributor-Schlüssel) und `source` (`details` \| `addon` \| `integrated` \| `script`). Doppelte Tab-IDs werden übersprungen (der erste gewinnt). Optionale `isVisible`-Hooks gelten nur für Code-Module.

Zuordnung im Frontend:

- Der Routenparameter `:tab` wählt den aktiven Tab
- Der eingebaute Inhalt „Details“ ist immer verfügbar
- Erweiterungs-Tabs werden über `SERVICE_DETAIL_TAB_REGISTRY` aufgelöst, das aus den zur Kompilierzeit festgelegten `FIRST_PARTY_CONTRIBUTOR_UI_MODULES` (`tabComponents`) zusammengeführt wird; für registrierte Tabs ohne UI-Komponente erscheint ein Hinweis, dass sie nicht verfügbar sind
- Die Tab-Bezeichnungen der Contributors verwenden `tab.label` aus der API (nur der eingebaute Tab `details` ist im Host internationalisiert)
- Zusätzliche Angular-Routen `routes.customer` / `routes.admin` und `navItems` aus diesen Modulen werden in die Konsolen-Shell übernommen (Container und die eigenen Stacks liefern keine; `/:tab` der Servicedetails existiert bereits)
- Es gibt kein `DYNAMIC_FRONTEND_*` zur Laufzeit (dieses Repository verwendet keine Module Federation)

### Monitoring

Der Tab Details endet mit dem Abschnitt **Monitoring**: Standarddiagramme des Provisioning-Providers und aktiver Add-ons mit einer Zeitraumauswahl 1 Stunde / 24 Stunden / 7 Tage / 30 Tage. Siehe [Service-Metriken](./service-metrics.md).

### Tab „Container“

Ist das Modul-Add-on `container-manager` aktiv, zeigt die Detailseite den Tab `container-manager` (Reihenfolge `100`, `source: addon`). Dieser Tab lädt Docker-Container und -Netzwerke bei Bedarf über SSH-REST und den Statistikverlauf aus gespeicherten Worker-Messwerten (siehe [Container](./container-manager.md)).

### Tab „Domain“

Services von Domain-Tarifen haben keinen Server: Der Tab `domain` (Reihenfolge `10`, `source: addon`) steht anstelle der Serverdetails und zeigt Status, Ablauf, Registrar, Kontakte und Einstellungen der Domain. Serveraktionen, Metriken und die Serverkarte sind ausgeblendet. Siehe [Domains](./domains.md).

### Tab „DNS“

Ist das Modul-Add-on `dns-manager` aktiv, zeigt die Detailseite den Tab `dns-manager` (Bezeichnung `DNS`, Reihenfolge `110`, `source: addon`). Er listet die dem Service freigegebenen Zonen und Subdomains; Kunden beanspruchen dort Subdomains, fügen eigene Domains hinzu (sofern erlaubt) und verwalten Einträge. Admins geben zusätzlich Zonen frei, schalten den Zugriff um und entfernen Freigaben. Bei gesperrten Services ist der Tab für Kunden gesperrt (403); Admins behalten den Zugriff. Siehe [DNS](./dns-manager.md).

### Tab „Interconnect“

Ist das Modul-Add-on `interconnect` aktiv, zeigt die Detailseite den Tab `interconnect` (Bezeichnung `Interconnect`, Reihenfolge `150`, `source: addon`). Er zeigt die Interconnect-Werkzeuge, die Bereitschaft des benötigten Add-ons Netzwerk (**Wartet auf das Add-on Netzwerk**, solange es installiert wird), den öffentlichen Schlüssel des Servers, die Verfügbarkeit von WireGuard und FRR, die Netze, in denen der Service Mitglied ist, seine Verbindungen mit Zustand und den Synchronisationsstatus, mit Aktualisieren und erneut versuchen. Die Netze selbst werden im Bereich **Netzwerke** der Seitenleiste verwaltet. Kundenänderungen werden abgelehnt (403), solange der Service gesperrt ist; Admins behalten den Zugriff. Siehe [Interconnect](./interconnect.md).

## Contributor-Jobs

Dieselben Code-Module, die `serviceTabs` registrieren, können auch `jobs` registrieren (`ContributorJobDefinition`: Slug `key`, `intervalMs` begrenzt auf 15 s bis 24 h, optional `isEnabled`, `run(ctx)`). Das deklarative jsonb-Feld `serviceTabs` von script kann keine Funktionen enthalten — Jobs hängen nur an `BillingAddonModule`, `IntegratedStackModule` und `ScriptModule`.

`contributor-collect.coordinator` (standardmäßig alle 30 s) verteilt die Arbeit auf `contributor-collect.unit`-Jobs pro Mandant. Jede Einheit führt die fälligen Contributor-Jobs dieses Mandanten aus und isoliert dabei Fehler. Die Zeitstempel der Läufe liegen in `billing_contributor_job_runs`. Siehe [Dynamische Provider-Plugins](./dynamic-provider-plugins.md).

Die eigenen integrierten Stacks deklarieren derzeit keine zusätzlichen Tabs; produktspezifische Stack-Oberflächen werden als `ContributorUiModule`-Einträge zur Kompilierzeit ausgeliefert (derzeit leer) oder über `DYNAMIC_INTEGRATED_STACK_MODULES`. Deklarative script-Tabs werden an der Vorlage gespeichert und lassen sich über die script-Admin-API bearbeiten (siehe [Skripte](./scripts.md)).

## Zählerverlauf

| Zielgruppe | Pfad                                                                            | PAT-Scope                  |
| ---------- | ------------------------------------------------------------------------------- | -------------------------- |
| Kunde      | `GET /subscriptions/{subscriptionId}/meters/history?from&to&groupBy=day\|month` | Besitz + bestehende Scopes |
| Admin      | `GET /admin/billing/subscriptions/{subscriptionId}/meters/history?...`          | `usage:admin`              |

Liefert Zeitreihen pro Zähler, wobei der Katalog-Aggregator des jeweiligen Zählers innerhalb von Tages- bzw. Monatsintervallen von `periodEnd` angewendet wird. Der Tab „Details“ zeigt sie im Abschnitt **Nutzungszähler** unter dem Monitoring, mit einem Diagramm pro Zähler, für die letzten 7 Tage, 30 Tage (Standard) oder 12 Monate (Monatswerte). Services ohne Zähler haben diesen Abschnitt nicht. Summen, enthaltene Nutzung und geschätzte Kosten stehen beim Abonnement.

## Echtzeit

Billing-Namespace (`/billing`):

- `dashboardStatusUpdate` — Live-Status (einschließlich `displayName`); nur für Abonnements des Kunden
- `subscribeSubscriptionMeters` / `unsubscribeSubscriptionMeters` — Raum `subscription:{id}`
- `meterSummaryUpdate` — aktuelle Zählerzusammenfassungen nach Nutzungsänderungen (einschließlich aggregierter, abrechenbarer und geschätzter Kostenwerte)

Kunden müssen Inhaber des Abonnements sein, um dem Zählerraum beizutreten. **ADMIN**-Sockets können nach einer Existenzprüfung jedem Abonnement des Mandanten beitreten (ohne Besitzvoraussetzung).

Container verwendet derzeit REST-Polling; ein optionaler künftiger Push im Raum `subscription:{id}:container-manager` ist in der AsyncAPI beschrieben.

## Benachrichtigungen

| Event                                                    | Wann                              |
| -------------------------------------------------------- | --------------------------------- |
| `subscription.service.renamed`                           | Anzeigename gesetzt oder entfernt |
| `subscription.service.started` / `stopped` / `restarted` | Energieaktionen                   |
| `subscription.service.suspended` / `unsuspended`         | Sperrung gesetzt oder aufgehoben  |
| `subscription.service.removed`                           | Position beim Rückbau entfernt    |

## Weiterführende Themen

- [Abonnements](./subscriptions.md)
- [Mahnwesen und Inkasso](./dunning.md)
- [Add-ons](./addons.md)
- [Container](./container-manager.md)
- [DNS](./dns-manager.md)
- [Interconnect](./interconnect.md)
- [Nutzungszähler](./usage-meters.md)
- [Abrechnungsverwaltung](./billing-administration.md)
