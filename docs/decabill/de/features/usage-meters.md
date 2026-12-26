<!-- nav: Nutzungszähler -->

# Nutzungszähler

mandantenbezogene Nutzungszähler steuern die nachträgliche nutzungsbasierte Abrechnung von Tarifen und Add-ons.

## Katalog

`billing_meters` speichert wiederverwendbare Zähler pro Mandant:

- `key` (eindeutig pro Mandant), `name`, optional `description` / `unit_label`
- `aggregator`: `max` | `min` | `avg` | `first` | `last` | `sum` | `sum_positive_deltas`
  - **Messwertartig (Gauge):** `max` / `min` / `avg` / `first` / `last` über die Messwerte im Zeitfenster
  - **`sum`:** Summe der Messwerte (Volumen- / Stapelsummen)
  - **`sum_positive_deltas`:** Summe der Zuwächse zwischen aufeinanderfolgenden Messwerten (zeitlich sortiert);
    bei einem Zähler-Reset (der Wert sinkt) wird der neue Wert als neue Reihe behandelt und addiert
    (wie bei Prometheus). Nützlich für kumulative Zähler des Providers.
    Eine Abrechnungsperiode zählt ab dem letzten Messwert davor weiter; nur der allererste Messwert zählt voll.
- `default_unit_price_net`
- `default_included_usage` (Standard `0`) – Freikontingent pro Abrechnungsperiode, bevor die zählerbasierte Abrechnung greift
- `is_active`

Admin-API: `GET/POST /meters`, `GET/POST/DELETE /meters/{id}` (`catalog:admin`).

Endgültiges Löschen ist gesperrt, solange Tarif-, Add-on-, Servicetyp- oder Nutzungszeilen auf den Zähler verweisen. Verwenden Sie bevorzugt `isActive=false`.

## Bindungen

Zähler werden über Verknüpfungstabellen an Tarife, Add-ons und Servicetypen gebunden, optional mit Überschreibungen für Stückpreis und Inklusivnutzung:

- `billing_service_plan_meters` – eindeutig `(service_plan_id, meter_id)`
- `billing_addon_meters` – eindeutig `(addon_id, meter_id)`
- `billing_service_type_meters` – eindeutig `(service_type_id, meter_id)`

Jede Verknüpfung speichert `source` (`manual` | `module` | `provider`) und `required` (boolesch). Erforderliche Verknüpfungen lassen sich nicht lösen; Überschreibungen von Preis und Inklusivnutzung bleiben erlaubt.

**Effektiver Preis:** `coalesce(link.unit_price_net, meter.default_unit_price_net)`.

**Effektive Inklusivnutzung:** `coalesce(link.included_usage, meter.default_included_usage)`, je Abrechnungsperiode: Eine Rechnung über mehrere Perioden gewährt es in jeder davon – dieselbe Vererbung wie beim Stückpreis; ist die Überschreibung an der Verknüpfung null, gilt der Standardwert aus dem Katalog. Eine Periode, die in zwei Teilen abgerechnet wird (etwa vor und nach einer Kündigung), gewährt es einmal: Der zweite Teil berechnet die Nutzung der ganzen Periode abzüglich dessen, was der erste Teil berechnet hat.

**Andere Währungen:** Stückpreise lauten auf EUR. Ein Zähler (`POST /meters`, `POST /meters/{id}`) und eine Überschreibung mit eigenem Stückpreis (`POST .../meters` und `POST .../meters/{meterId}` bei Tarifen, Servicetypen und Add-ons) nehmen explizite Stückpreise je Währung an (`prices: [{ currency, amount }]`, bis zu zwei Nachkommastellen mehr als die kleinste Einheit der Währung, höchstens 4). Andere Währungen werden aus dem EUR-Stückpreis zum EZB-Tageskurs abgeleitet. Die Preise einer Überschreibung setzen deren eigenen `unitPriceNet` voraus (sonst 400) und werden entfernt, wenn die Überschreibung zurückgesetzt oder die Verknüpfung gelöst wird; ohne Überschreibung gelten die Preise des Zählers. Responses: Zähler enthalten `prices` und `currencyPrices`, gebundene Zähler `attachmentId` und `prices`.

Derselbe Katalog-Zähler kann an einen Tarif und an ein oder mehrere Add-ons gebunden sein. Jede Bindung behält ihren eigenen effektiven Preis und ihr eigenes Freikontingent. Nutzung und Rechnungszeilen beziehen sich **auf die jeweilige Bindung** und werden nicht nach `meterId` zusammengeführt.

### Deklarierte / erforderliche Zähler

- **Add-on-Module** (`implementationType=module`) können `meters` am registrierten Modul deklarieren. Beim Anlegen/Aktualisieren eines Add-ons stellt Decabill über `key` sicher, dass eine Katalogzeile existiert (wird bei Bedarf angelegt; vorhandene Katalog-Standardwerte werden nie überschrieben), und legt die Verknüpfungen automatisch als `source=module`, `required=true` an.
- **Provider / Produkte** deklarieren Zähler in den Provider-Metadaten (`GET /service-types/providers`). Beim Anlegen/Aktualisieren eines Servicetyps (und beim Auflisten der Zähler) legt Decabill sie automatisch in `billing_service_type_meters` als `source=provider`, `required=true` an. Admins können am Servicetyp zusätzliche manuelle Zähler binden.
- **Effektive Tarifzähler** = explizite Tarifbindungen ∪ Zähler am `serviceTypeId` des Tarifs. Vom Servicetyp geerbte Zähler erscheinen in der Tarifliste/-einbettung mit `inherited=true` (in der Tarif-Oberfläche nicht lösbar). Die Erfassung mit `attachmentType=plan` akzeptiert explizite wie geerbte Zähler.
- **Erfassungsintervall:** optional `collectionIntervalMs` an jedem deklarierten Zähler. Ist es gesetzt (> 0), ruft der Meter-Collect-Job in diesem Intervall Messwerte ab. Zähler ohne Intervall bleiben reine Push-Zähler (Admin / API-Schlüssel).

Verschachtelte APIs:

- `GET/POST /service-plans/{id}/meters`, `POST/DELETE /service-plans/{id}/meters/{meterId}`
- `GET/POST /addons/{id}/meters`, `POST/DELETE /addons/{id}/meters/{meterId}`
- `GET/POST /service-types/{id}/meters`, `POST/DELETE /service-types/{id}/meters/{meterId}`
- `GET /addons/modules` – registrierte Module einschließlich deklarierter Zähler (Vorschau für Admins)

`ServicePlanResponse` und `AddonResponse` enthalten die gebundenen Zähler (Tarife einschließlich der vom Servicetyp geerbten Zähler).

## Nutzung erfassen

`POST /admin/usage/record` (Admin oder API-Schlüssel, `usage:admin`):

```json
{
  "subscriptionId": "...",
  "periodStart": "...",
  "periodEnd": "...",
  "meterId": "...",
  "value": 12.5,
  "attachmentType": "plan",
  "addonId": null,
  "usagePayload": {}
}
```

Regeln:

- Vorausbezahlte Tarife (`billInAdvance`) lehnen die zählerbasierte Erfassung ab.
- Hat das Abonnement **keine** Tarifzähler (einschließlich vom Servicetyp geerbter Zähler) und **keine** Zählerbindungen an abrechenbare Add-ons, bleiben ältere, rein Payload-basierte Bodies erlaubt (`totalCost` / `usageCost` / `units×unitPrice` auf der Rechnung).
- Andernfalls sind `meterId` und `value` erforderlich; `attachmentType` ist standardmäßig `plan`.
- `attachmentType=plan`: Der Zähler muss am Tarif des Abonnements oder an dessen Servicetyp hängen.
- `attachmentType=addon`: `addonId` ist erforderlich; das Abonnement muss dieses Add-on abrechenbar enthalten; der Zähler muss an diesem Add-on hängen.

CRUD für Admin-Einträge: `/admin/billing/subscriptions/{id}/meter-entries` (`usage:admin` für Auflisten/Anlegen/Aktualisieren/Löschen; früher war das Anlegen getrennt).

## Collector-Job (Pull)

BullMQ `meter-collect.coordinator` läuft jede Minute (`BILLING_METER_COLLECT_INTERVAL`, Standard `60000`; deaktivierbar mit `BILLING_METER_COLLECT_ENABLED=false`). Er verteilt die Arbeit auf `meter-collect.unit`-Jobs pro Mandant.

Für jedes aktive, nachträglich abgerechnete Abonnement (vorausbezahlte werden übersprungen):

1. **Tarif-/Provider-Pfad:** bereitgestellte Abonnementposition → deklarierte Zähler mit `collectionIntervalMs` aus dem Runtime-Modul des Providers (Überschreibung) oder den Metadaten ermitteln → fällig, wenn es noch keine Zeile mit `usageSource=collector` gibt oder `now - last.periodEnd >= interval` → `BillingProviderModule.collectMeters` **einmal pro fälligem Zähler** mit dessen `periodStart`/`periodEnd` aufrufen → über `UsageService.createUsage` mit `usageSource: collector` und `attachmentType: plan` schreiben.
2. **Add-on-/Modul-Pfad:** abrechenbare Modul-Add-ons → dieselbe Fälligkeitslogik aus `BillingAddonModule.meters` → optional `collectMeters` (ebenfalls pro fälligem Zähler) → `attachmentType: addon`.

Der Einzel-Job pro Mandant blättert seitenweise durch die infrage kommenden Abonnements (`BILLING_METER_COLLECT_BATCH_SIZE`, Standard 500), bis keine mehr übrig sind.

Die Idempotenz ist weich: Die Fälligkeit wird gegen das letzte `periodEnd` des Collectors für `(subscriptionId, meterId, attachmentType, addonId)` geprüft. Fail closed: Zähler mit Intervall, aber ohne `collectMeters`-Implementierung werden übersprungen (Warnung im Log; es werden keine Nullwerte erfunden). Fehler pro Abonnement und pro Add-on sind isoliert, sodass ein einzelner Fehler nicht den ganzen Mandanten-Job abbricht.

Push (`POST /admin/usage/record`) und Pull bestehen nebeneinander; Module verwalten ihre Erfassungsfenster selbst.

Die eingebauten Provider registrieren Platzhalter-Collectors (leere Messwerte), bis echte Metrik-APIs angebunden sind.

## Ansichten im Abonnement

- `GET /subscriptions/{id}/meters` und das Admin-Gegenstück unter `/admin/billing/subscriptions/{id}/meters` (`usage:admin`)
- `SubscriptionResponse.meters` enthält dieselben Zusammenfassungen (effektiver Preis, effektive Inklusivnutzung, aggregierter Wert, abrechenbarer Wert, geschätzte Gebühr)
- `GET /subscriptions/{id}/meters/history?from&to&groupBy=day|month` (Admin-Gegenstück unter `/admin/billing/subscriptions/{id}/meters/history`, `usage:admin`) – Zeitreihen pro Zähler für die Oberfläche der Servicedetails
- WebSocket `meterSummaryUpdate` im Raum `subscription:{id}` nach Nutzungsänderungen; ADMIN kann ohne Eigentümerschaft abonnieren (siehe [Servicedetails](./service-details.md))

## Abrechnung auf der Rechnung (nachträglich)

Für jede Abrechnungsperiode:

1. Effektive Tarifzähler (Tarifverknüpfungen ∪ Servicetyp-Verknüpfungen) → Einträge mit `attachmentType=plan` für diese `meterId` aggregieren → eigene Zeile für den Tarif
2. Jedes abrechenbare Add-on des Abonnements → jede Zählerbindung dieses Add-ons → mit `attachmentType=addon` und dieser `addonId` aggregieren → eigene Zeile für das Add-on
3. Derselbe Katalog-Zähler an Tarif + Add-on A + Add-on B kann bis zu drei Zeilen erzeugen
4. Gibt es überhaupt keine Zählerbindungen an Tarif oder Add-ons → ältere Logik `extractUsageCost` auf der Basiszeile des Abonnements, einmalig in der Periode, die das `periodEnd` des Datensatzes enthält

Pro Bindungszeile:

- `aggregatedValue` – Aggregat im Zeitfenster gemäß dem Aggregator des Zählers im Katalog
- `effectiveIncludedUsage` – `coalesce(link.included_usage, meter.default_included_usage)`
- `billableValue` – `max(0, aggregatedValue - effectiveIncludedUsage)`
- Nettobetrag der Zeile – `billableValue × effectiveUnitPriceNet` (dieselbe coalesce-Preislogik wie bei Bindungen)

Zuordnung zur Periode: Ein Datensatz wird in der Abrechnungsperiode verrechnet, die sein `periodEnd` enthält
(Beginn offen, Ende inklusive). Intervalle, die über eine Grenze reichen, werden einmal abgerechnet, und zwar in der Periode, in der
der Messwert endet – nicht in beiden angrenzenden Perioden. Läuft die Erfassung nach dieser Grenze (vor dem
Abrechnungsdurchlauf), begrenzen Collector-Messwerte ihr `periodEnd` auf das aktuelle `nextBillingAt` des Abonnements, und
bei nachträglicher Abrechnung verankert das Weiterschalten des Plans das nächste `currentPeriodStart` am vorherigen
`nextBillingAt`, sodass verspätete Durchläufe keine Lücke öffnen, in der Messwerte verloren gehen. Zählerzeilen auf der Rechnung verwenden
die Perioden, die die offene Position abdeckt (`bill_from` bis `bill_until`, nicht `invoice.createdAt`), sodass die Abrechnung offener Positionen
keine Collector-Zeilen nach der Grenze überspringen kann.

Leere Aggregate und Nutzung, die vollständig durch das Freikontingent abgedeckt ist (`billableValue = 0`), erzeugen keine Zeile, wenn der Betrag unter dem Mindestabrechnungsbetrag liegt. Vorausbezahlte Tarife überspringen Zählerkosten.

## Benachrichtigungen

| Event                                                              | Wann                                     |
| ------------------------------------------------------------------ | ---------------------------------------- |
| `meter.created` / `updated` / `deleted`                            | Katalog                                  |
| `service_plan.meter_attached` / `meter_updated` / `meter_detached` | Tarifverknüpfung                         |
| `addon.meter_attached` / `meter_updated` / `meter_detached`        | Add-on-Verknüpfung                       |
| `service_type.meter_attached` / `meter_updated` / `meter_detached` | Servicetyp-Verknüpfung                   |
| `usage.recorded` / `updated` / `deleted`                           | Einträge (keine E-Mail; hohes Aufkommen) |

Es gibt keine neuen Webhook-Event-Typen. Bestehende Zähler- und Bindungs-Events erhalten `defaultIncludedUsage` (Katalog) und das optionale `includedUsage` (Binden/Aktualisieren der Verknüpfung). Die `meterCharges[]`-Einträge von `subscription.period_charged` enthalten `attachmentType`, optional `addonId`, `aggregatedValue`, `effectiveIncludedUsage`, `billableValue` und die Gebührenbeträge.

## Weiterführende Dokumentation

- [Add-ons](./addons.md)
- [Servicetypen und Tarife](./service-types-and-plans.md)
- [Dynamische Provider-Plugins](./dynamic-provider-plugins.md)
- [Abonnements](./subscriptions.md)
- [Servicedetails](./service-details.md)
- [Rechnungen](./invoices.md)
- [Vorauszahlung und jährliches Intervall](./advance-billing-and-yearly-interval.md)
- [Webhooks](./webhooks.md)

## Kunden-Cloud-Dienste

Zähler-Verknüpfungen haben optional einen Kunden-Cloud-Stückpreis und eine Freimenge (`customerCloudUnitPriceNet`, `customerCloudIncludedUsage`, explizite Preise an `*_meter_customer_cloud`). Kunden-Cloud-Abonnements nutzen sie; ohne sie behält ein Zähler seinen Standardpreis, außer vom Anbieter gelieferte Zähler: Sie werden nicht berechnet (der Kunde bezahlt den Anbieter). Siehe [Kunden-Cloud-Konten](./customer-cloud-accounts.md).
