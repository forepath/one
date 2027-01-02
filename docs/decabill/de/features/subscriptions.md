<!-- nav: Abonnements -->

# Abonnements

Bestellen Sie Tarife, verwalten Sie den Lebenszyklus von Abonnements und stellen Sie Cloud-Infrastruktur bereit, wenn der Tarif einen Bereitstellungs-Provider enthält.

## Übersicht

Abonnements verknüpfen einen Benutzer mit einem Tarif. Tarife verweisen in der Regel auf einen Servicetyp, der eine Bereitstellung bei einem Cloud-Provider enthalten kann. Tarife können auch `serviceTypeId: null` verwenden (nur Abrechnung, keine Bereitstellung). Jedes Abonnement kann eine oder mehrere Abonnementpositionen haben, die bereitgestellte, ausstehende oder sofort aktive (nicht bereitgestellte) Instanzen darstellen.

Der Bestellablauf setzt ein vollständiges [Kundenprofil](./customer-profiles.md) voraus, bevor `POST /subscriptions` angenommen wird.

## Lebenszyklus eines Abonnements

```mermaid
n
```

### Aktiv

Das Abonnement ist in Ordnung. Wiederkehrende Gebühren erzeugen offene Positionen entsprechend dem Abrechnungsintervall des Tarifs und dem Flag `billInAdvance` (nachträglich am Periodenende oder im Voraus zu Periodenbeginn). Siehe [Vorauszahlung und jährliches Intervall](./advance-billing-and-yearly-interval.md).

### Kündigung ausstehend

Der Benutzer hat die Kündigung beantragt. Das Abonnement bleibt bis `effective_at` aktiv. Bis zu diesem Datum kann der Benutzer es fortsetzen.

### Sofortkündigung ausstehend

Eine erzwungene Entfernung durch einen Admin läuft (`instantRemoval=true`). Nicht fortsetzbar. Siehe [Sofortkündigung durch Admins](#sofortkündigung-durch-admins).

### Konfigurationsänderung ausstehend

Der Kunde hat während der Laufzeit eine Konfigurationsänderung beantragt (Servertyp und/oder Add-ons). Siehe [Konfigurationsänderung eines Abonnements](./subscription-config-change.md). Das Abonnement kehrt zu `active` zurück, wenn der asynchrone Worker fertig ist (bei Erfolg wie bei Fehlschlag).

### Gekündigt

Das Abonnement ist beendet. Es fallen keine weiteren wiederkehrenden Gebühren an. Bereitgestellte Positionen können gemäß den Richtlinien des Betreibers außer Betrieb genommen werden.

### Nachbestellung ausstehend

Zum Bestellzeitpunkt war keine Kapazität verfügbar, oder die Bereitstellung ist mit `autoBackorder` fehlgeschlagen. Siehe [Nachbestellungen](./backorders.md).

### Bestätigung ausstehend

Der Tarif hat `orderHandling = confirmation`: Nichts wird bereitgestellt, abgerechnet oder abgebucht, bis ein Admin die Bestellung bestätigt (`POST /admin/billing/subscriptions/{id}/confirm`; der Abrechnungsplan beginnt dann). Eine Ablehnung (`…/decline`) oder eine Kündigung durch den Kunden beendet sie sofort. Siehe [Shop und Bestellungen](./shop-and-orders.md#tarife-mit-bestätigung).

## Ein Abonnement bestellen

In der Console werden Tarife im Bestellassistenten konfiguriert und in den [Warenkorb](./cart-and-checkout.md) gelegt; der Checkout legt pro Tarifzeile ein Abonnement mit der Logik von `POST /subscriptions` an (feste Nachbestellungsregel, Aktionscode der Zeile, Lieferadresse des Warenkorbs). API-Clients können weiterhin direkt mit `POST /subscriptions` bestellen.

### Voraussetzungen

1. Angemeldeter Benutzer im aktuellen Mandanten
2. Vollständiges Rechnungsprofil des Kunden (Name, E-Mail, Adresse, Ort, Land)
3. Tarife, die Waren versenden (`requiresDeliveryAddress`): eine Standard-Lieferadresse (oder `deliveryAddressId`), und jeder Tarifartikel ist über seinem Mindestbestand vorrätig (andernfalls 409; Tarife mit Servicetyp und `autoBackorder` sowie Artikel, die Nachbestellungen erlauben, werden zu einer Nachbestellung)
4. Ein aktiver Tarif ist ausgewählt
5. Keine Bestellsperre aus dem Mahnwesen: Ist `DUNNING_ORDER_BLOCK_THRESHOLD` gesetzt, erhalten Kunden mit einer Rechnung auf dieser oder einer höheren Mahnstufe (oder im Inkasso) bei `POST /subscriptions`, Konfigurationsänderungen und der Annahme von Angeboten 403, bis die Rechnung beglichen ist; Admin-Abläufe sind nicht betroffen (siehe [Mahnwesen und Inkasso](./dunning.md#bestellsperre-und-service-sperre))

### Bestellablauf

```mermaid
sequenceDiagram
    participant User as Benutzer
    participant API as Billing Manager
    participant Avail as AvailabilityService
    participant Prov as ProvisioningService
    participant DB as PostgreSQL

    User->>API: POST /subscriptions (planId, requestedConfig)
    API->>API: Vollständigkeit des Kundenprofils prüfen
    API->>Avail: checkAvailability(provider, config)
    alt Verfügbar und Bereitstellung aktiviert
        API->>DB: Abonnement + Position anlegen
        API->>Prov: Server bereitstellen (cloud-init)
        Prov-->>API: serverId
        API->>DB: Positionsstatus auf active setzen
    else Nicht verfügbar mit autoBackorder
        API->>DB: Nachbestellung anlegen
    end
    API-->>User: Abonnement-Response
```

### Währung des Abonnements

Ein Abonnement rechnet in der **Rechnungswährung** ab, die der Kunde zum Bestellzeitpunkt hat (`CustomerCurrencyService`: die Währung des Rechnungsprofils, sonst `BILLING_DEFAULT_CURRENCY`, sonst EUR), gespeichert als `currency` am Abonnement. EUR-Abonnements werden genau wie bisher bepreist (EUR-Preise für Tarif, Add-ons und Zähler; sonst wird nichts gespeichert).

Bei anderen Währungen wird die Bestellung wie die Preisvorschau für Kunden bepreist, und die Preisgrundlage wird an der Abonnementposition eingefroren (`billingCurrencyPricing` in der Positionskonfiguration, zusammen mit dem EUR-Basispreis des Servertyps `billingBasePrice`):

- **Tarif**: der explizite Preis des Tarifs in der Währung, wenn der Tarif keinen eigenen Servertyp-Preis hat, andernfalls der EUR-Periodenpreis (Basis + Margen; Providerkosten in USD werden zuerst in EUR umgerechnet) × EZB-Kurs des Bestelltags. Spätere Rechnungen verwenden den eingefrorenen Kurs, sodass tägliche Wechselkursschwankungen den Preis nie ändern.
- **Add-ons**: der explizite Add-on-Preis oder der EUR-Preis zum Kurs des Bestelltags, je Add-on eingefroren in `unit_price_snapshot` mit `currency`. Später hinzugefügte Add-ons (Konfigurationsänderung) verwenden die eingefrorene Grundlage des Abonnements: den expliziten Add-on-Preis, sonst den EUR-Preis × eingefrorenen Kurs des Abonnements. Ein Abonnement, das nur über explizite Preise bepreist ist (kein eingefrorener Kurs), erhält beim Absenden den Tageskurs für die Änderung eingefroren (`requestedPayload.addonCurrencyRate`), sodass Vorschau und Provisioning immer übereinstimmen.
- **Zähler**: Stückpreise in der Währung zum Abrechnungszeitpunkt (expliziter Preis des Zählers oder seiner Überschreibungszeile, sonst der EUR-Stückpreis zum Tageskurs), gerundet auf die kleinste Einheit der Währung plus zwei Stellen.

Ohne Wechselkurs (und ohne expliziten Preis) wird die Bestellung mit 400 abgelehnt, statt EUR-Beträge als andere Währung abzurechnen. Offene Positionen, Anpassungen, Rechnungen, Widerrufserstattungen und Preisänderungsmitteilungen des Abonnements verwenden dessen Währung; ändern Kunden später ihre Rechnungswährung, behalten bestehende Abonnements ihre Währung.

### Request-Body

- **`planId`** (erforderlich) – UUID des Tarifs
- **`requestedConfig`** (optional) – Provider-spezifische Konfiguration, validiert gegen das Schema des Servicetyps
- **`autoBackorder`** (optional) – Bei true wird eine Nachbestellung angelegt, wenn keine Kapazität verfügbar ist

Zu den Konfigurationsschlüsseln des Providers gehören `serverType`, `location` oder `region` sowie optionale verschachtelte Provisioning-Tokens. Siehe [Servicetypen und Tarife](./service-types-and-plans.md) und [Server-Bereitstellung](./server-provisioning.md).

### Standortwahl durch Kunden

Ist `allowCustomerLocationSelection` am Tarif true und definiert das Provider-Schema `region` oder `location` mit einem Enum, können Kunden den Standort in `requestedConfig` überschreiben. Andernfalls werden Standortschlüssel vor dem Zusammenführen entfernt.

### Servertyp-Wahl durch Kunden

Ist `allowCustomerServerTypeSelection` am Tarif true, können Kunden `serverType` in `requestedConfig` übergeben, sofern der Wert in `allowedServerTypes` aufgeführt ist (leer = jeder Servertyp des Providers). Ohne das Flag wird `serverType` vor dem Zusammenführen entfernt. Der Infrastrukturpreis des gewählten Typs wird für die Abrechnung in `configSnapshot.billingBasePrice` gespeichert.

### Betriebssystemwahl durch Kunden

Bereitgestellte Server erhalten ein Betriebssystem-Image, das bei der Bestellung ermittelt wird. Ist `allowCustomerOsImageSelection` am Tarif true, können Kunden `osImage` (kanonische ID wie `ubuntu-24.04`) in `requestedConfig` übergeben; andernfalls wird es entfernt und das Standard-Image des Tarifs (oder `ubuntu-26.04`) vorausgewählt. Das Image muss vom Provider für den gewählten Servertyp und die Region angeboten werden, vom Tarif erlaubt sein und zur Bereitstellungsoption und zu jedem gewählten Add-on passen; andernfalls wird die Bestellung mit 400 abgelehnt (zum Beispiel `No operating system image is compatible with the selected add-ons: <names>`). Das Image wird im `configSnapshot` der Position gespeichert und lässt sich später nicht ändern. Siehe [Betriebssystemwahl durch Kunden](./customer-os-image-selection.md).

### Benutzerdefinierte Tarife

Setzt der Tarif `providerConfigDefaults.service` auf `custom`, übergeben Kunden Umgebungsvariablen in `requestedConfig.env` als String-Map. Die Billing Console lädt die Bestellfelder über `GET /service-plans/{planId}/scripts/{configId}/order-fields` (nur für Konfigurationen, die im gewählten Tarif angeboten werden) und zeigt nur Variablen mit `showInOrderForm` an.

Das Backend führt die Kundenwerte mit den entschlüsselten Admin-Standardwerten zusammen. Variablen ohne Standardwert und ohne Kundenwert führen bei der Bestellung zu einem Validierungsfehler. Die Authentifizierungsfelder von Agenstra Controller und Agenstra Manager werden bei benutzerdefinierten Tarifen nicht verwendet.

Siehe **[Skripte](./scripts.md)**.

## Kündigen und fortsetzen

- `POST /subscriptions/{subscriptionId}/cancel` – Plant die Kündigung zum Periodenende oder sofort gemäß den Tarifregeln. Im Voraus abgerechnete Tarife (`billInAdvance`) kündigen immer zum Periodenende. Sendet `subscription.cancel_scheduled` (nicht das endgültige `subscription.canceled`).
- `POST /subscriptions/{subscriptionId}/resume` – Nimmt eine ausstehende Kündigung vor `effective_at` zurück

Solange ein Dienst des Abonnements [gesperrt](./service-details.md#sperrung) ist, können Kunden eine geplante Kündigung nicht zurücknehmen und die Konfiguration nicht ändern (403); Admins können das. Kündigen und Widerrufen bleiben möglich (vertragliche Rechte).

### Sofortkündigung durch Admins

Admins können den Zugang über `POST /admin/billing/subscriptions/{subscriptionId}/instant-cancel` (`adminInstantCancelSubscription`) sofort und erzwungen entziehen. Dabei werden `CancellationPolicyService` und `WithdrawalPolicyService` umgangen.

Ablauf (entspricht der Job-Verdrahtung des gesetzlichen Widerrufs):

1. Erlaubte Status: `active`, `pending_cancel`, `pending_backorder`
2. Setzt `status=pending_instant_cancel`, `instantRemoval=true`, `instantCanceledAt=now`
3. Sendet den Webhook `subscription.updated`
4. Koordinator/Einzel-Job `subscription-instant-cancel` führt `processInstantCancel` aus
5. Der abschließende Rückbau sendet `subscription.canceled` (E-Mail „gekündigt“, nicht „widerrufen“)

Verrechnung:

| Tarifmodus                                   | Verhalten                                                                                                                          |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Nachträglich                                 | Offene Rückbau-Position mit `billUntil = instantCanceledAt` (genutzte Zeit wird abgerechnet; keine Gutschrift für ungenutzte Zeit) |
| Im Voraus (Periodengebühr nicht abgerechnet) | Nicht abgerechnete offene Position wird auf `instantCanceledAt` gekürzt                                                            |
| Im Voraus (Periode bereits abgerechnet)      | Gleiche Erstattung der ungenutzten Periode wie beim gesetzlichen Widerruf (`WithdrawalRefundService`)                              |

Für Kunden nicht verfügbar. Nicht fortsetzbar.

## Gesetzlicher Widerruf

Der gesetzliche Widerruf ist von der kaufmännischen Kündigung getrennt. Kunden nutzen die Aktion **Widerrufen**, wenn sie dazu berechtigt sind; **Kündigen** bleibt für die Beendigung zum Periodenende oder nach Mindestlaufzeit.

Nicht angemeldete Kunden können den öffentlichen Ablauf **[Öffentlicher gesetzlicher Widerruf](./public-withdrawal.md)** unter `/withdrawal` nutzen. Er verwendet nach der E-Mail-Verifizierung dieselbe Logik `executeWithdrawal` wie `POST /subscriptions/{subscriptionId}/withdraw`.

### Berechtigung

| Phase                | Bedingung                                                                                                                                                                                                                                | Widerruf erlaubt                              |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Nicht bereitgestellt | Keine Abonnementposition ist `active`                                                                                                                                                                                                    | Immer                                         |
| Widerrufsfrist       | Innerhalb von `BILLING_STATUTORY_WITHDRAWAL_PERIOD_DAYS` (Standard 14) ab dem frühesten `provisionedAt` bzw. ab `statutoryWithdrawalRestartedAt`, falls gesetzt (z. B. nach automatischer Preismigration), und der Servicetyp erlaubt es | Ja                                            |
| Abgelaufen           | Gesetzliche Frist ist verstrichen                                                                                                                                                                                                        | Nein (Kündigung gemäß Tarifregeln)            |
| Ausgeschlossener Typ | Servicetyp hat `disallowStatutoryWithdrawal` und die Position ist bereitgestellt                                                                                                                                                         | Nein (nicht bereitgestellt weiterhin erlaubt) |

Migriert eine [automatische Preisneuberechnung](./automatic-price-recalculation.md) ein Abonnement auf einen neuen Preis, startet `statutoryWithdrawalRestartedAt` die gesetzliche Frist ab diesem Zeitpunkt neu (sofern der Servicetyp einen Widerruf nach der Bereitstellung nicht ausschließt).

`GET /subscriptions` und `GET /subscriptions/{id}` enthalten `withdrawalEligibility` mit `canWithdraw`, `phase`, optional `deadline` und `estimatedRefundGross` für Widerrufe nach der Bereitstellung.

### Widerruf oder Kündigung

- **Widerrufen** (`POST /subscriptions/{subscriptionId}/withdraw`): sofortiger Rückbau, umgeht `CancellationPolicyService` (funktioniert z. B. auch während `minCommitmentDays`).
- **Kündigen**: kaufmännische Kündigung unter Beachtung von Kündigungsfrist und Mindestlaufzeit.

### Erstattungen beim Widerruf nach der Bereitstellung

Erfolgt der Widerruf nach der Bereitstellung und innerhalb der gesetzlichen Frist:

1. Erstattet wird der ungenutzte Anteil dessen, was der aktuelle Zeitraum kostet: `withdrawnAt` bis `currentPeriodEnd` im Verhältnis zum ganzen Zeitraum (ein [erster Zeitraum](./advance-billing-and-yearly-interval.md#erster-zeitraum) kostet nur seine Tage), einschließlich Add-ons und abzüglich der Rabattaktionen dieser Rechnung. Bei nachträglicher Abrechnung gibt es keine Erstattung: Für die ungenutzte Zeit wurde nichts bezahlt.
2. Eine **Teilgutschrift** wird als PDF erzeugt und per E-Mail versendet.
3. **Bezahlte** Rechnungen: Erstattung über Stripe (oder den konfigurierten Zahlungsanbieter) in Höhe des gutgeschriebenen Bruttobetrags, begrenzt auf den gezahlten Betrag.
4. **Unbezahlte** ausgestellte/überfällige Rechnungen: `balance_due` wird reduziert; der Zahlungsanbieter wird nicht aufgerufen.
5. Widerruf **vor der Bereitstellung**: Es wird nichts berechnet. Ein im Voraus in Rechnung gestellter Preis wird vollständig erstattet, auch bei einmaligen Tarifen. Einmalige Tarife werden auch nach der Bereitstellung (innerhalb der gesetzlichen Frist) vollständig erstattet: Sie haben keine ungenutzte Zeit.
6. Widerruf **nach der Bereitstellung**: Die offene Position rechnet nur von `provisionedAt` bis `withdrawnAt` ab; die ungenutzte Periode wird gegebenenfalls erstattet.

Die Widerrufsrichtlinie wird beim Lesen von Tarifen als `withdrawalPolicy` (`periodDays`, `allowedAfterProvisioning`, `provisionedRefundPolicy`) für die Offenlegung im Checkout bereitgestellt.

## Abonnementpositionen

Jede Position erfasst:

- Bereitstellungsstatus (`pending`, `active`, `failed` usw.)
- Provider-Referenz (ID des Cloud-Servers)
- Hostname und FQDN in der Hostnamen-Zone des Mandanten (bisher: `DNS_BASE_DOMAIN`) sowie Zone und DNS-Eintrag des Hostnamens
- Serviceart (z. B. agenstra-controller-Stack)

### Serverinformationen

`GET /subscriptions/{subscriptionId}/items/{itemId}/server-info` liefert den Live-Status aus der Cloud: Server-ID, Name, öffentliche und private IP, Hostname, FQDN und Provider-Metadaten.

### Serversteuerung

Für bereitgestellte Positionen stehen die Aktionen Starten, Stoppen und Neustarten zur Verfügung. Siehe [Dashboard und Serversteuerung](./dashboard-and-server-control.md).

### Sperrung

Admins können eine bereitgestellte Position sperren (`POST /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/actions/suspend` / `unsuspend`, `subscriptions:admin`), und das Mahnwesen sperrt die Positionen von Kunden, deren Rechnungen `DUNNING_SUSPENSION_THRESHOLD` erreichen. Die Server werden ausgeschaltet, und jede Kundenaktion wird abgelehnt; die Positionen tragen `suspended`, `suspendedAt` und `suspensionCause` (`payment` oder `administrative`). Siehe [Servicedetails](./service-details.md#sperrung).

### Automatische Stack-Updates

Der Scheduler **subscription-item-update** aktualisiert die gebündelten Docker-Stacks von agenstra-controller und agenstra-manager nach Zeitplan. **Abonnementpositionen mit benutzerdefinierter Skript sind** von diesem Job **ausgenommen**; siehe [Skripte](./scripts.md#automatische-image-updates).

## Nutzungsdatensätze

Verwenden Sie bevorzugt vollwertige [Nutzungszähler](./usage-meters.md), die an Tarife und Add-ons gebunden sind. Zählerbasierte Datensätze erfordern `meterId`, `value` und den Bindungsbereich (`plan` oder `addon` + `addonId`). Rechnungszeilen werden pro Bindung erzeugt; die abrechenbare Nutzung beträgt `max(0, aggregatedValue - effectiveIncludedUsage)`.

Die ältere, rein Payload-basierte Erfassung (`usagePayload` mit `totalCost` / `usageCost` / `units`×`unitPrice`) bleibt bestehen, wenn das Abonnement **keine** Zählerbindungen an Tarif oder abrechenbare Add-ons hat. Die Nutzung wird über `POST /admin/usage/record` übermittelt (nur Billing-Admin oder `STATIC_API_KEY`; keine Selbstbedienung für Kunden). Kunden können Zusammenfassungen über `GET /usage/summary/{subscriptionId}` und `GET /subscriptions/{id}/meters` abrufen.

**Im Voraus abgerechnete Tarife:** Die Nutzungserfassung wird abgelehnt. Vorausbezahlte Perioden haben vor der Gebühr kein Nutzungsfenster.

## Preisvorschau

`POST /pricing/preview` liefert vor der Bestellung den geschätzten Gesamtpreis für den Kunden zu einem Tarif und einer optionalen Konfiguration.

## Konfigurationsänderung (Up-/Downgrade)

Aktive Abonnements können Servertyp und Add-ons ändern, ohne den Tarif zu wechseln. Siehe **[Konfigurationsänderung eines Abonnements](./subscription-config-change.md)**.

## Verfügbarkeit

- `POST /availability/check` – Prüft, ob die angeforderte Konfiguration beim Provider verfügbar ist
- `POST /availability/alternatives` – Schlägt alternative Regionen oder Servertypen vor

## Kundenreferenzen

Abonnements behalten die Referenzen des Kunden aus ihrer Bestellung (Checkout, angenommenes Angebot oder `customerReferences` auf `POST /subscriptions`) und drucken sie auf jeder Rechnung. `PUT /subscriptions/:id/references` (Kunde, `subscriptions:write`) und `PUT /admin/billing/subscriptions/:subscriptionId/references` (`subscriptions:admin`) ersetzen sie für die ab dann ausgestellten Rechnungen, z. B. mit einer neuen Bestellung je Vertragsjahr; ausgestellte Rechnungen behalten ihre. Siehe [Kundenreferenzen](./customer-references.md).

## API-Endpunkte

| Methode | Pfad                                                             | Zweck                                                                    |
| ------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------ |
| GET     | `/subscriptions`                                                 | Abonnements des Benutzers auflisten                                      |
| POST    | `/subscriptions`                                                 | Abonnement anlegen                                                       |
| GET     | `/subscriptions/{subscriptionId}`                                | Abonnementdetails abrufen                                                |
| POST    | `/subscriptions/{subscriptionId}/cancel`                         | Abonnement kündigen                                                      |
| POST    | `/subscriptions/{subscriptionId}/withdraw`                       | Gesetzlicher Widerruf                                                    |
| POST    | `/subscriptions/{subscriptionId}/resume`                         | Ausstehende Kündigung zurücknehmen                                       |
| GET     | `/subscriptions/{subscriptionId}/config-change/eligibility`      | Optionen für Konfigurationsänderungen                                    |
| POST    | `/subscriptions/{subscriptionId}/config-change/preview`          | Unverbindliche Preisdifferenz                                            |
| POST    | `/subscriptions/{subscriptionId}/config-change`                  | Konfigurationsänderung absenden                                          |
| GET     | `/subscriptions/services`                                        | Eigene Dienste mit zuletzt bekanntem Zustand (Seitenleiste)              |
| GET     | `/subscriptions/{subscriptionId}/items`                          | Abonnementpositionen auflisten (inkl. `sshAccessGranted`, `displayName`) |
| GET     | `/subscriptions/{subscriptionId}/items/{itemId}`                 | Servicedetails (nur aktive Positionen; inkl. Serverinformationen)        |
| POST    | `/subscriptions/{subscriptionId}/items/{itemId}/display-name`    | Abweichenden Anzeigenamen des Dienstes setzen oder entfernen             |
| GET     | `/subscriptions/{subscriptionId}/items/{itemId}/server-info`     | Live-Serverinformationen                                                 |
| GET     | `/subscriptions/{subscriptionId}/items/{itemId}/ssh-access-key`  | SSH-Schlüssel anzeigen (einmalig)                                        |
| POST    | `/subscriptions/{subscriptionId}/items/{itemId}/actions/start`   | Server starten                                                           |
| POST    | `/subscriptions/{subscriptionId}/items/{itemId}/actions/stop`    | Server stoppen                                                           |
| POST    | `/subscriptions/{subscriptionId}/items/{itemId}/actions/restart` | Server neu starten                                                       |
| GET     | `/subscriptions/{subscriptionId}/meters/history`                 | Verlaufsreihen der Zählernutzung (`from`, `to`, `groupBy`)               |

`SubscriptionResponse` enthält `items[]` und `meters[]`. Ein optionaler `displayName` einer Position ersetzt die Standardbezeichnung des Dienstes, ohne `SUB-*` zu ändern.

Die Admin-Gegenstücke für Positionsdetails, Anzeigename, Serverinformationen, Energieaktionen, Sperren / Entsperren und Zählerverlauf liegen unter `/admin/billing/subscriptions/...` (`ADMIN` + `subscriptions:admin`; Zählerverlauf `usage:admin`). Siehe [Servicedetails](./service-details.md) und [Abrechnungsverwaltung](./billing-administration.md).

Schemas finden Sie in der [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml).

## Weiterführende Dokumentation

- **[Kundenprofile](./customer-profiles.md)** Vor der Bestellung erforderlich
- **[Servicetypen und Tarife](./service-types-and-plans.md)** Katalog und Provider-Schemas
- **[Servicedetails](./service-details.md)** Dienstseite, Umbenennen, Zählerdiagramme, Echtzeit
- **[Konfigurationsänderung eines Abonnements](./subscription-config-change.md)** Servertyp- und Add-on-Änderungen während der Laufzeit
- **[Rechnungen](./invoices.md)** Offene Positionen und Sammlung bis zum Abrechnungstag
- **[Mahnwesen und Inkasso](./dunning.md)** Bestellsperre und Dienstsperrung bei überfälligen Rechnungen
- **[Nachbestellungen](./backorders.md)** Warteschlange für erneute Kapazitätsversuche
- **[Server-Bereitstellung](./server-provisioning.md)** Cloud-Init und gebündelte Stacks
- **[Dashboard und Serversteuerung](./dashboard-and-server-control.md)** Übersicht und Energieaktionen
- **[Nutzungszähler](./usage-meters.md)** Zähler im Katalog und Verlaufs-API

---

_Den vollständigen Ablauf einer Abonnementbestellung zeigen die Diagramme der Feature-Module des Billing Managers._
