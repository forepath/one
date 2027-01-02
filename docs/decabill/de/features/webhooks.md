<!-- nav: Webhooks -->

# Webhooks (Decabill)

Mit ausgehenden Webhook-Benachrichtigungen registrieren Mandanten-Administratoren HTTPS-Endpunkte, die strukturierte Abrechnungs-Events empfangen.

## Zugriff

- **Admin-Oberfläche:** `/webhooks` in der Billing Console (neben der Benutzerverwaltung)
- **REST-API:** `/admin/billing/webhooks` (Admin-Rolle oder API-Schlüssel mit `X-Tenant`)
- **Geltungsbereich:** Endpunkte und Zustellungen werden pro Datenbank der Bereitstellung gespeichert und über `tenant_id` abgegrenzt

## Console

Die Webhook-Seite der Billing Console listet die Endpunkte mit Status, Methode und Anzahl der abonnierten Events auf; die Zeilenaktionen (Zustellungen, Testen, Bearbeiten, Signaturgeheimnis erneuern, Aktivieren / Deaktivieren, ID kopieren, Löschen) befinden sich im Kontextmenü der Zeile.

- **Lesbare Event-Namen:** Die Event-Auswahl im Dialog zum Anlegen / Bearbeiten zeigt jedes Event mit einem lesbaren Namen, einer Beschreibung in einem Satz und darunter dem rohen Event-Typ (z. B. `ticket.comment.created`). Die Suche durchsucht Namen, Beschreibung und rohen Typ. Zustellungen und Testergebnisse zeigen den lesbaren Namen; fahren Sie mit der Maus darüber, um den rohen Typ zu sehen. Event-Typen, die die Console noch nicht kennt, werden mit einem aus dem Typ abgeleiteten Namen angezeigt.
- **Erneuern des Signaturgeheimnisses:** **Signaturgeheimnis erneuern** im Kontextmenü der Zeile fragt, wie lange das alte Geheimnis weiter gilt (sofort, 1 Stunde, 24 Stunden (Standard) oder 7 Tage). Während dieser Überschneidung wird jede Zustellung mit beiden Geheimnissen signiert. Das neue Geheimnis wird einmal mit einer Kopierschaltfläche angezeigt, zusammen mit dem Datum, bis zu dem das alte Geheimnis gültig bleibt; nach dem Schließen des Dialogs lässt es sich nicht erneut anzeigen.
- **Gleichzeitige Änderungen:** Hat jemand anderes den Webhook inzwischen geändert, zeigt die Konsole beide Stände, bevor etwas gespeichert wird. API-Clients senden die `version` des Webhooks im Header `X-Entry-Version` und erhalten 409 mit dem gespeicherten Webhook; ohne den Header gilt die letzte Änderung.

## Authentifizierungsmodi

Jeder Endpunkt unterstützt:

| Modus           | Beschreibung                                           |
| --------------- | ------------------------------------------------------ |
| `none`          | Kein ausgehender Auth-Header                           |
| `authorization` | Setzt den Header `Authorization`                       |
| `custom_header` | Setzt einen benutzerdefinierten Header-Namen und -Wert |
| `query_param`   | Hängt einen Query-Parameter an (nur **GET**-Requests)  |

Zusätzlich signiert Forepath jede Zustellung mit HMAC-SHA256 im Header `Forepath-Signature`.

## Signaturen und Erneuerung des Geheimnisses

Jede Zustellung enthält `Forepath-Signature: t=<unix seconds>,v1=<hex>`, wobei `v1` ein HMAC-SHA256 mit dem Signaturgeheimnis des Endpunkts über `<t>.<raw request body>` ist. Prüfen Sie die Signatur mit einem zeitkonstanten Vergleich und lehnen Sie Zeitstempel ab, die älter als einige Minuten sind.

Das Signaturgeheimnis wird einmal angezeigt, wenn der Endpunkt angelegt wird. Um es zu ersetzen, verwenden Sie **Signaturgeheimnis erneuern** in der Console (siehe [Console](#console)) oder rufen `POST /admin/billing/webhooks/{id}/rotate-secret` auf (Scope `webhooks:admin`, Admin-Rolle). Die Response enthält das neue `signingSecret` (ebenfalls nur einmal angezeigt) und `previousSigningSecretExpiresAt`:

- Während des Überschneidungsfensters (`overlapHours`, Standard 24, maximal 168) tragen Zustellungen eine `v1=`-Signatur pro aktivem Geheimnis, die neueste zuerst (`t=...,v1=<new>,v1=<old>`). Akzeptieren Sie eine Zustellung, wenn **irgendein** `v1`-Wert zu Ihrem Geheimnis passt, und stellen Sie Ihren Empfänger zu einem beliebigen Zeitpunkt innerhalb des Fensters auf das neue Geheimnis um.
- `{ "overlapHours": 0 }` widerruft das alte Geheimnis sofort (verwenden Sie das nach einem Leak).
- Eine erneute Erneuerung während einer Überschneidung ersetzt das ältere vorherige Geheimnis.

## Sichere Zustellung

Webhook-URLs müssen HTTPS verwenden und zu öffentlichen Adressen auflösen. Der Zustell-Client verbindet sich nur mit Adressen, die diese Prüfung zum Verbindungszeitpunkt bestanden haben (kein zweiter DNS-Lookup zwischen Prüfung und Verbindung, sodass DNS-Rebinding eine Zustellung nicht auf einen internen Host umleiten kann), folgt nie Weiterleitungen und speichert höchstens 8 KiB der Antwort des Empfängers. DNS- und Netzwerkfehler werden mit einer generischen Meldung erfasst; Details bleiben in den Server-Logs. Private / Loopback-Ziele und unverschlüsseltes HTTP sind nur erlaubt, wenn `NODE_ENV` ausdrücklich `development` oder `test` ist.

## Benennung von Events

Event-Typen folgen in allen Forepath-Anwendungen einer einheitlichen Konvention (im Stil von Stripe / Standard Webhooks, siehe [Benennung von Webhook-Events](../../../forepath/features/webhook-events.md)). Das Benachrichtigungsmodul prüft sie beim Start:

- `<resource>.<action>`, z. B. `invoice.paid`, `project.created`
- `<resource>.<child>.<action>` nur, wenn `<child>` ein abhängiger Datensatz mit eigener ID ist, z. B. `ticket.comment.created`, `offer.line.fulfilled`, `subscription.service.started`
- Segmente in Kleinbuchstaben und `snake_case`, insgesamt zwei oder drei Segmente
- `<resource>` ist die Singularform der Ressource des passenden PAT-Scopes (`invoices:read` → `invoice.*`, `customer_profile:read` → `customer_profile.*`, `attachments:read` → `attachment.*`)
- `<action>` ist ein Verb in der Vergangenheitsform (`created`, `updated`, `deleted`, `paid`, `failed`) oder der resultierende Zustand (`exhausted`). Änderungen an Attributen und Beziehungen verwenden `<noun>_<verb>` (`meter_attached`, `level_changed`, `auto_initiated`)
- Modi, Arten und Plugin-Schlüssel sind nie ein Segment. Sie sind Payload-Felder (`mode`, `addonKey`, `ownerType`)
- Dasselbe Konzept verwendet in jeder Anwendung denselben Event-Typ. Identität (`user.*`), Anwendungsupdates (`application.*`), Suche (`search.*`), Tickets (`ticket.*`, `ticket.comment.created`) und Anhänge (`attachment.*`) teilt Decabill mit Agenstra.

### Umbenannte Events

Die Migration `UnifyBillingWebhookEventNames1793800000000` schreibt gespeicherte Endpunkt-Abonnements und das Zustellprotokoll um. Empfänger, die nach `type` unterscheiden, müssen die neuen Namen akzeptieren:

| Bisher                                                   | Aktuell                                                                                                         |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `payment.auto.initiated`                                 | `payment.auto_initiated`                                                                                        |
| `payment.auto.retry_scheduled`                           | `payment.auto_retry_scheduled`                                                                                  |
| `payment.auto.exhausted`                                 | `payment.auto_exhausted`                                                                                        |
| `addon.container_manager.collection_failed`              | `addon.collection_failed` (das Add-on wird über `addonKey` identifiziert)                                       |
| `ticket.attachment.created`, `ticket.attachment.deleted` | `attachment.created`, `attachment.deleted` (die Payload enthält zusätzlich `ownerType: "ticket"` und `ownerId`) |

## Event-Umschlag

```json
{
  "id": "uuid",
  "object": "event",
  "type": "invoice.issued",
  "created": "2026-07-14T14:00:00.000Z",
  "api_version": "2026-07",
  "application": "decabill",
  "tenant_id": "default",
  "client_id": "customer-user-uuid",
  "data": { "object": {} }
}
```

`client_id` ist die Benutzer-ID des Kunden, wenn sich das Event auf ein Abonnement, eine Rechnung oder ein Projekt bezieht.

## Event-Katalog

Events veröffentlicht der **Billing**-Service nach erfolgreichen Änderungen. Änderungen innerhalb einer Datenbanktransaktion (Verrechnungen, Bankabgleich, Buchungen, Sperren von Geschäftsjahren und Perioden) werden erst nach dem Commit der Transaktion veröffentlicht; bei einem Rollback wird nichts veröffentlicht.

Installierte Pakete können eigene Events mitbringen. Wird ein Paket entfernt, bleiben bestehende Abonnements seiner Events erhalten, es wird dafür aber nichts mehr gesendet.

### Abrechnung und Abonnements

- `invoice.created`, `invoice.issued`, `invoice.voided`
- `invoice.updated`, `invoice.deleted`: Ein manueller Rechnungsentwurf wurde bearbeitet oder gelöscht (`updated` enthält die Rechnungs-Payload, `deleted` `id`, `subscriptionId`, `projectId`, `offerId`, `userId`, `status`)
- `invoice.paid`: Die Rechnung wurde unter Geldfluss beglichen (Checkout oder automatische Zahlung, Zahlung durch einen Admin, Bankabgleich, Synchronisierung mit dem Zahlungsanbieter oder Ausstellung einer Rechnung mit Saldo null); die Payload enthält `paidAt`. Teilzahlungen senden nur `payment.succeeded`.
- `invoice.credited`: Die Rechnung wurde ohne Geldfluss durch Gutschriften / Kundenguthaben beglichen
- `invoice.unpaid`: Ein Admin hat die Zahlungen zurückgenommen oder einen Bankabgleich rückgängig gemacht (Status zurück auf ausgestellt / überfällig)
- `invoice.sent`: Eine Rechnung oder die Gutschrift einer stornierten Rechnung wurde versendet (`documentKind` `invoice` | `credit_note`, `channel` `email` | `letter` | `manual`, `sentAt`, `spoolJobId`, `supplementary`)
- `invoice.overdue`: Das Fälligkeitsdatum ist bei offenem Saldo verstrichen
- `invoice.refunded`: Geld wurde aus einem Kundenguthaben zurückgezahlt
- `invoice.settlement_recorded`, `invoice.written_off`: Verrechnungs-Events
- `credit_note.created`, `payment.refunded`
- `dunning_notice.issued`, `dunning_notice.sent`, `dunning_case.paused`, `dunning_case.resumed`, `dunning_case.charges_waived`, `dunning_case.closed` (siehe [Mahnwesen und Inkasso](./dunning.md))
- `collection_case.created`, `collection_case.submitted`, `collection_case.failed`, `collection_case.payout_recorded`, `collection_case.closed`
- `offer.created`, `offer.updated` (Entwurf bearbeitet), `offer.deleted` (Entwurf gelöscht; `offerId`, `offerNumber`), `offer.sent`, `offer.archived`, `offer.revoked`, `offer.accepted`, `offer.declined`, `offer.expired`, `offer.line.fulfilled`, `offer.line.fulfillment_failed`, `offer.confirmation.sent` (Auftragsbestätigung gesendet), `offer.invoice.held` (Rechnung eines angenommenen Angebots als Entwurf zurückgehalten oder ihr Ausstellungsdatum verschoben), `offer.invoice.released` (zurückgehaltene Rechnung ausgestellt) (siehe [Angebote](./offers.md))
- `article.created`, `article.updated`, `article.deleted`, `article.low_stock`, `inventory_movement.created`, `withdrawal_request.created`, `withdrawal_request.accepted`, `withdrawal_request.rejected`, `withdrawal_request.cancelled` (das Abonnement / die Bestellung endete vor einer Entscheidung), `inventory_lending.created`, `inventory_lending.returned` (siehe [Lager](./inventory.md)); die Payloads von Entnahmeanfragen enthalten `kind` (`withdrawal` | `lending`), `articleOrderId` und `lendingId`
- `article_order.created`, `article_order.confirmed`, `article_order.declined`, `article_order.cancelled`, `article_order.backordered`, `article_order.shipped`, `article_order.withdrawn` (gesetzlicher Widerruf vor der Erfüllung): Artikelbestellungen im Shop (`id`, `orderNumber`, `userId`, `status`, `currency`, `totalNet`, `shippingNet`, `invoiceId`, Artikel-IDs / Mengen / Preise der Zeilen; nie die Lieferadresse oder Notizen; siehe [Shop und Bestellungen](./shop-and-orders.md))
- `checkout.completed`: Ein Kunde hat den Warenkorb bestellt (`checkoutId`, `userId`, `articleOrderId`, `subscriptionIds`, je Bestandteil `kind`, `status` (`placed`, `awaiting_confirmation`, `backordered`, `failed`), `articleOrderId` / `subscriptionId` und `promotionLost`; keine Preise, Konfiguration oder Adressen). Nicht über GET-Webhooks zustellbar. Siehe [Warenkorb und Kasse](./cart-and-checkout.md)
- `shipment.shipped`, `shipment.delivered`: Sendungen entnommener Waren (`id`, `shipmentNumber`, `userId`, `status`, Versanddienstleister, Sendungsnummer und Tracking-Link, Daten, Inhalt als Anfrage-IDs, Artikel-IDs und Mengen; nie die Lieferadresse; siehe [Sendungen](./shipments.md))
- `subscription.confirmation_pending`, `subscription.confirmed`, `subscription.declined`: Bestellungen von Tarifen mit Bestätigungspflicht (gleiche Payload wie die übrigen `subscription.*`-Events)
- `warehouse.created`, `warehouse.updated`, `warehouse.deleted`, `warehouse.compartment.created`, `warehouse.compartment.updated`, `warehouse.compartment.deleted`: Lagerorte (`id`, `code`, `warehouseId`, `isActive`; nie Namen, Beschreibungen oder Adressen)
- `cost_center.created`, `cost_center.updated`, `cost_center.deleted`, `cost_center.budget.saved`, `cost_center.budget.deleted`, `cost_center.assignment.updated`, `cost_center.reallocation.booked`, `cost_center.reallocation.reversed`, `cost_center.allocation_key.created`, `cost_center.allocation_key.updated`, `cost_center.allocation_key.deleted`, `cost_center.allocation.booked` (manuelle und automatische Läufe), `cost_center.allocation.reversed`; auf den geschriebenen Mandanten beschränkt, interne Controlling-Daten (siehe [Kostenrechnung](./cost-accounting.md))
- `invoice.tax_mode_applied` (nicht inländische Steuermodi zum Zeitpunkt der Ausstellung)
- `payment.initiated`, `payment.succeeded`, `payment.failed`
- `payment.auto_initiated`, `payment.auto_retry_scheduled`, `payment.auto_exhausted`
- `auto_billing.enabled`, `auto_billing.disabled`
- `payment_method.attached`
- `customer_trust.level_changed`, `supplier_trust.level_changed`, `employee_trust.level_changed`: Die Vertrauensampel eines Profils hat sich geändert (siehe [Profil-Vertrauensscore](./customer-trust-score.md))
- `customer_profile.created`, `customer_profile.updated`, `customer_profile.deleted`: nur Kennungen (`profileId`, `userId`, `customerNumber`, `language`)
- `customer_profile.custom_data_added`, `customer_profile.custom_data_updated`, `customer_profile.custom_data_deleted`
- `supplier_profile.created`, `supplier_profile.updated`, `supplier_profile.deleted`
- `supplier_profile.custom_data_added`, `supplier_profile.custom_data_updated`, `supplier_profile.custom_data_deleted`
- `supplier_invoice.created`, `supplier_invoice.issued`, `supplier_invoice.voided`
- `supplier_invoice.updated`, `supplier_invoice.deleted`: Ein Entwurf einer Lieferantenrechnung wurde bearbeitet oder gelöscht (`invoiceId`, `supplierId`)
- `supplier_invoice.marked_paid`, `supplier_invoice.marked_unpaid`, `supplier_invoice.document_uploaded`
- `datev.creditor_range_exhausted`
- `supplier_creditor.allocated`
- `subscription.created`, `subscription.updated`, `subscription.cancel_scheduled`, `subscription.canceled`, `subscription.resumed`, `subscription.period_charged`
- `subscription.config_change_requested`, `subscription.config_changed`, `subscription.config_change_failed`
- `subscription.provisioned`, `subscription.provision_failed` (itemId plus Hostname/Service/providerReference oder errorMessage; nie Secrets). `subscription.provisioned` enthält zusätzlich `osImage`, die kanonische ID des Betriebssystem-Images, aus dem der Server erstellt wurde (`null` bei Providern ohne Betriebssystem-Images)
- `subscription.ssh_access_granted` (nur Metadaten: IDs von Abonnement/Position, Hostname, grantedAt – nie der private Schlüssel)
- `addon.activated`, `addon.deactivated`, `addon.provision_failed`, `addon.teardown_failed`
- `addon.collection_failed` (nur Webhook; keine E-Mail – die SSH-/Docker-Erfassung des Add-ons Container ist fehlgeschlagen)
- `addon.action_performed` (nur Webhook; keine E-Mail – ein Add-on-Modul hat eine Aktion am Service ausgeführt, z. B. hat das Add-on Container einen Container gestartet oder ein Image entfernt)
- `addon.notice` (Webhook und Live-Benachrichtigung; keine E-Mail – ein Add-on-, Provider-, Stack- oder Skript-Modul hat eine Zustandsänderung eines Service gemeldet, z. B. `update_manager.reboot_required` oder `antivirus.signatures_outdated`)
- `addon.notice_resolved` (nur Webhook; keine E-Mail – der Zustand eines früheren Warn- oder Fehlerhinweises ist vorbei, z. B. läuft der Virenscanner wieder oder es stehen keine Sicherheitsupdates mehr aus)
- `meter.created`, `meter.updated`, `meter.deleted`
- `service_plan.meter_attached`, `service_plan.meter_updated`, `service_plan.meter_detached`
- `addon.meter_attached`, `addon.meter_updated`, `addon.meter_detached`
- `service_type.meter_attached`, `service_type.meter_updated`, `service_type.meter_detached`
- `service_type.allowed_providers_changed`, `service_plan.allowed_providers_changed` (siehe [Provider-Auswahl durch Kunden](./customer-provider-selection.md))
- `service_plan.allowed_os_images_changed` (nur Webhook; keine E-Mail): Die Betriebssystemwahl durch Kunden oder die erlaubten Betriebssystem-Images eines Tarifs haben sich geändert. Payload: `servicePlanId`, `servicePlanName`, `tenantId`, `serviceTypeId`, `previousAllowCustomerOsImageSelection`, `previousAllowedOsImages`, `nextAllowCustomerOsImageSelection`, `nextAllowedOsImages` (kanonische Image-IDs). Wird beim Anlegen gesendet, wenn das Flag aktiv oder die Liste nicht leer ist, und beim Ändern, wenn sich eines von beiden geändert hat (siehe [Betriebssystemwahl durch Kunden](./customer-os-image-selection.md))
- `service_type.created`, `service_type.updated`, `service_type.deleted`, `service_plan.created`, `service_plan.updated`, `service_plan.deleted`, `addon.created`, `addon.updated`, `addon.deleted`, `script.created`, `script.updated`, `script.deleted`: CRUD im Katalog (siehe unten; Skript-Payloads enthalten `id`, `key`, `name`, `provisioningMode`, `isActive`, `integrated` und `moduleKey`, nie Vorlagen oder Umgebungsvariablen)
- `promotion.created`, `promotion.updated`, `promotion.deactivated` (die Lösch-Route deaktiviert), `promotion.redemption.created` (siehe [Aktionen](./promotions.md))
- `backorder.created`, `backorder.fulfilled`, `backorder.canceled` (siehe [Nachbestellungen](./backorders.md))
- `dunning_level.updated`: Die Mahnstufen des Mandanten wurden ersetzt oder zurückgesetzt (siehe [Mahnwesen und Inkasso](./dunning.md))
- `service_plan.price_recalculated`, `subscription.price_changed` (siehe [Automatische Preisneuberechnung](./automatic-price-recalculation.md))
- `subscription.service.renamed`, `subscription.service.started`, `subscription.service.stopped`, `subscription.service.restarted`, `subscription.service.suspended`, `subscription.service.unsuspended`, `subscription.service.removed` (siehe [Servicedetails](./service-details.md))
- `subscription.service.deletion_failed`: Der Server eines beendeten Dienstes konnte im Anbieterkonto der Plattform nicht gelöscht werden, auch die erste Wiederholung schlug fehl (`subscriptionId`, `subscriptionNumber`, `itemId`, `providerId`, `providerReference`, `attempts`; einmal je Server, ohne Fehlertext des Anbieters)
- `subscription.service.deletion_resolved`: Ein zuvor gemeldeter Server ist gelöscht (gleiche Felder ohne `attempts`, zusätzlich `resolution`: `deleted` oder `marked_deleted`)
- `usage.recorded`, `usage.updated`, `usage.deleted` (hohes Aufkommen; keine E-Mail)

`subscription.period_charged` kann `meterCharges[]` (`meterId`, `attachmentType`, optional `addonId`, `aggregatedValue`, `effectiveIncludedUsage`, `billableValue`, Gebührenbeträge) mit `currency` enthalten (die Währung des Abonnements, standardmäßig EUR). `subscription.created` mit Add-ons ergänzt `addonsCurrency` für die `periodPrice`-Werte der Add-ons, und `subscription.price_changed` enthält die `currency` des Abonnements. Events zum Zählerkatalog und zu Bindungen enthalten, sofern zutreffend, `defaultIncludedUsage` / `includedUsage`. Siehe [Nutzungszähler](./usage-meters.md).

Tarife mit `serviceTypeId: null` (nur Abrechnung, keine Bereitstellung) senden weder `subscription.provisioned` noch `provision_failed`; die Erfüllung erfolgt sofort und ohne Event, wie bei anderen Providern ohne Cloud. Bestellungen senden weiterhin `subscription.created`.

CRUD im Katalog sendet `service_type.*`, `service_plan.*` und `addon.created|updated|deleted`. Die Payloads enthalten nur Metadaten: Servicetypen `id`, `key`, `name`, `isActive`; Tarife `id`, `name`, `serviceTypeId` (`null` bei Tarifen ohne Servicetyp), `isActive`, `billingIntervalType`, `billInAdvance`; Add-ons `id`, `key`, `name`, `implementationType`, `isActive`, `billingIntervalType`. Provider-Konfiguration, Standardwerte, Schemas, Skripte und Preise sind nie enthalten; `*.deleted` kann nur die `id` enthalten. Das Anlegen eines Servicetyps oder Tarifs sendet zusätzlich zu `*.created` weiterhin `*.allowed_providers_changed` (mit leeren vorherigen Listen); Konsumenten, die nur eines davon benötigen, können das andere ignorieren. `addon.created|updated|deleted` betreffen das Add-on im Katalog; `addon.activated|deactivated|...` betreffen ein Add-on eines Abonnements. Siehe [Servicetypen und Tarife](./service-types-and-plans.md#tarife-ohne-servicetyp-null).

Add-on-Payloads enthalten ID/Nummer des Abonnements, ID/Name des Tarifs, ID/Schlüssel/Name des Add-ons und Status-Zeitstempel. Konfigurations-Snapshots und Secrets sind nie enthalten. Siehe [Add-ons](./addons.md).

`addon.collection_failed` enthält zusätzlich `itemId` und eine generische `errorMessage` (nie Docker-stdout oder SSH-Material). `addon.action_performed` enthält `subscriptionId`, `itemId`, `addonKey`, `moduleKey`, `action`, `resourceType` und `resourceId`; Aktionen an Swarms verwenden die Ressourcentypen `swarm_swarm`, `swarm_node`, `swarm_stack` und `swarm_service`. Siehe [Container](./container-manager.md).

`addon.notice` enthält `moduleKey`, `code` (`<modul>.<code>`, z. B. `update_manager.security_updates_pending`), `severity` (`success`, `info`, `warning`, `danger`), `subscriptionId`, `itemId` (beide `null` bei Hinweisen ohne Service) und `params` (nur IDs, Namen und Anzahlen). Hinweise werden bei Zustandsänderungen gesendet und sind auf 20 pro Modul und Service und Minute begrenzt.

`addon.notice_resolved` enthält `moduleKey`, `code` (der Code des ursprünglichen Hinweises, z. B. `antivirus.daemon_inactive`), `subscriptionId` und `itemId`. Es wird nur gesendet, wenn ein offener Hinweis dieses Codes und Service behoben wurde (siehe [Benachrichtigungen](./notifications.md#auflösung)). Wie `addon.notice` wird es nie per `GET` zugestellt.

Payloads zu Konfigurationsänderungen enthalten die Abonnement-Payload plus `configChangeId`, `appliedSteps` (Schrittschlüssel wie `serverType` oder `addonAdd:<addonId>`), `billingOutcome` (`none` | `charged` | `credited` | `deferred`) und `errorCode`. Die angeforderte Payload ist nie enthalten, da die Add-on-Konfiguration Zugangsdaten enthalten kann.

Abonnement-Payloads enthalten `billInAdvance` und `billingIntervalType`. **Inkompatible Änderung:** Kündigungsanfragen senden `subscription.cancel_scheduled`; `subscription.canceled` ist dem endgültigen Rückbau vorbehalten. Siehe [Vorauszahlung und jährliches Intervall](./advance-billing-and-yearly-interval.md).

Die Sofortkündigung durch Admins sendet (wie die Annahme eines gesetzlichen Widerrufs) beim Einreihen `subscription.updated` und beim Rückbau `subscription.canceled`. Erstattungen ungenutzter Perioden bei Vorauszahlung verwenden die Erstattungsbuchhaltung des Widerrufs; das abschließende Event bleibt `canceled` (kein eigener Typ für Widerruf). Siehe [Abonnements – Sofortkündigung durch Admins](./subscriptions.md#sofortkündigung-durch-admins).

Payloads zu erfolgreichen/fehlgeschlagenen Zahlungen können `mode` (`checkout` | `auto`) enthalten. Die Events der automatischen Abrechnung sind unter [Automatische Abrechnung](./auto-billing.md) dokumentiert.
`customer_trust.level_changed` (`userId`, `profileId`), `supplier_trust.level_changed` (`profileId`, `supplierNumber`) und `employee_trust.level_changed` (`userId`, `profileId`) enthalten nur diese Kennungen sowie `previousLevel`, `level` und `score`; nie Adressfelder oder andere personenbezogene Daten. Sie werden nur gesendet, wenn sich eine gespeicherte Stufe ändert, nicht bei der ersten Berechnung eines Profils.
`customer_profile.created` / `updated` / `deleted` enthalten nie Adress-, Kontakt- oder Steuerfelder. Rufen Sie das Profil über die API ab (`customer_profile:read`), wenn Sie diese benötigen. `customer_profile.updated` wird bei Änderungen durch den Kunden selbst und durch Admins ausgelöst, bei Änderungen der Rechnungswährung (durch Admin oder Kunde; die Payload ergänzt `changed: ["currency"]`) und wenn ein Admin die USt-IdNr. als geprüft markiert (`changed: ["vat_id_validated"]`). `customer_profile.custom_data_*`-Events enthalten nur `profileId`, `userId` und `key` – Werte benutzerdefinierter Daten sind nie in Webhook-Payloads enthalten.

Payloads zu Mahnwesen und Inkasso enthalten nur Kennungen und Beträge, nie Adressen oder die Fallakte: `dunning_notice.issued` enthält `noticeId`, `noticeNumber`, `invoiceId`, `invoiceNumber`, `level`, `levelName`, `noticeDate`, `deadline`, `currency`, `principalDue`, `chargesOpen`, `totalDue`; `dunning_case.*` enthalten `caseId`, `invoiceId`, `invoiceNumber`, `status`, `level`, `nextActionOn`, `pausedUntil`, `closeReason`, `collectionCaseId` (`charges_waived` ergänzt `waived`); `collection_case.*` enthalten `caseId`, `caseNumber`, `invoiceId`, `invoiceNumber`, `provider`, `status`, `outcome`, `currency`, `principalAmount`, `chargesAmount`, `recoveredAmount`, `commissionAmount`, `handedOverAt`, `closedAt` (`failed` ergänzt `reason`, `payout_recorded` ergänzt `amount` und `commission`). Wird ein Kunde vom Mahnwesen ausgenommen, wird `customer_profile.updated` mit `userId` und `dunningBlocked` gesendet.

`subscription.service.suspended` enthält `subscriptionId`, `itemId`, `source` (`admin` oder `dunning`) und `suspendedAt`; `subscription.service.unsuspended` enthält `subscriptionId`, `itemId` und die `source` der aufgehobenen Sperrung. Die Begründung des Admins ist nie enthalten. Siehe [Servicedetails](./service-details.md#sperrung).

`supplier_profile.*`- und `supplier_invoice.*`-Events sind mandantenbezogene Admin-Vorgänge; `client_id` entfällt. Werte benutzerdefinierter Daten sind nie enthalten. Siehe [Lieferantenprofile](./supplier-profiles.md) und [Lieferantenrechnungen](./supplier-invoices.md).

`employee_profile.*`-Events sind mandantenbezogene Admin-Vorgänge; `client_id` entfällt. `created` / `updated` / `deleted` enthalten `profileId`, `userId`, `employeeNumber` und `language` (`updated` ergänzt `changed`, die Namen der geänderten Felder; ein geänderter interner Stundenkostensatz erscheint als `hourlyCostRate`, nie mit seinem Wert); `employee_profile.custom_data_*` enthalten nur `profileId`, `userId` und `key`. Keine Adress-, Kontakt- oder benutzerdefinierten Datenwerte. Siehe [Mitarbeiterprofile](./employee-profiles.md).

`supplier_creditor.allocated` wird ausgelöst, wenn der DATEV-Export einem Lieferanten ein neues Kreditorenkonto zuweist. Es enthält `tenantId`, `supplierId` und `creditorNumber` (keine Adressfelder).

`supplier_profile.custom_data_*`-Events enthalten nur `profileId` und `key` (keine Werte).

### Kundenreferenzen

- `customer_reference.created`, `customer_reference.updated`, `customer_reference.deleted`: Registereinträge der Referenzen eines Kunden (`customerReference`: `id`, `userId`, `kind`, `value`, `issuedOn`, `validUntil`, `createdByAdmin`)
- `reference_document.uploaded`, `reference_document.deleted`: Dokumente zu einer Referenz oder Lieferantenrechnung (`referenceDocument`: `id`, `ownerType` `customer_reference` | `supplier_invoice`, `ownerId`, `userId`, `contentType`, `byteSize`, `uploadedByAdmin`; kein Dateiname)

Die Payloads der Events `offer.*`, `invoice.*`, `subscription.*`, `project.*` und `article_order.*` enthalten `customerReferences` (`orderReference`, `orderDate`, `contractReference`, `projectReference`, `buyerReference` oder `null`). Anders als sonstiger Freitext sind Referenzwerte bewusst Teil der Payloads: Eine Bestellnummer ist das Geschäftsmerkmal, über das Integrationen (ERP, Einkauf) Dokumente zuordnen. Siehe [Kundenreferenzen](./customer-references.md).

### Kunden-Cloud-Konten

- `customer_cloud_account.created`, `customer_cloud_account.updated`, `customer_cloud_account.deleted`: eigene Cloud-Anbieter-Konten eines Kunden (`customerCloudAccountId`, `userId`, `name`, `providerId`, `status`, `isActive`, `verificationErrorCode`; nie Zugangsdaten)
- `customer_cloud_account.verified`, `customer_cloud_account.verification_failed`: Ergebnis einer Prüfung der Zugangsdaten (gleiche Felder)
- `customer_dns_account.created`, `customer_dns_account.updated`, `customer_dns_account.deleted`, `customer_dns_account.verified`, `customer_dns_account.verification_failed`: [eigene DNS-Konten](./dns-manager.md#eigene-dns-konten) eines Kunden (`customerDnsAccountId`, `userId`, `name`, `providerType`, `status`, `isActive`, `verificationErrorCode`; nie Zugangsdaten)
- `customer_cloud_account.locked`, `customer_cloud_account.unlocked`, `customer_dns_account.locked`, `customer_dns_account.unlocked`: Mitarbeiter haben das Konto gesperrt oder entsperrt (gleiche Felder wie die übrigen Ereignisse des Kontos)
- `subscription.service.left_in_customer_cloud`: Der Rückbau konnte den Server im Cloud-Konto des Kunden nicht löschen (`subscriptionId`, `subscriptionNumber`, `itemId`, `customerCloudAccountId`, `providerReference`)

### Dokumente und E-Signaturen

- `document.created`, `document.updated`, `document.deleted`: Entwürfe angelegt, geändert oder gelöscht
- `document.sent` (zur Unterschrift gesendet), `document.completed` (endgültiges PDF archiviert; ergänzt `documentIdShort`), `document.declined`, `document.voided`, `document.expired`
- `document.delivered`: endgültige Kopie über den Spooler an den Kunden gesendet (ergänzt `channel`: `email` | `letter`)
- `document.party.invited`, `document.party.viewed`, `document.party.signed`, `document.party.declined`: Ereignisse einer Partei
- `document_template.version_published`, `document_building_block.version_published`: eine Version wurde veröffentlicht (`templateId` bzw. `buildingBlockId`, `number`, `version`, `versionId`, `languages`)

Dokument-Payloads: `documentId`, `number`, `status`, `language`, `source`, `templateId`, `templateVersionId`, `customerUserId`, `sentAt`, `expiresAt`, `completedAt` und, wo zutreffend, `counts` (`signers`, `signed`, `copyRecipients`). Partei-Events ergänzen `partyId`, `roleKey`, `kind`, `action`, `partyStatus`, `signingOrder`, `userId` und `method`. Titel, Namen, E-Mail-Adressen, Feldwerte, Ablehnungs- oder Rückzugsbegründungen, IP-Adressen und Signaturnachweise sind nie enthalten. Siehe [Dokumente und E-Signaturen](./documents-and-signatures.md).

### Identität

- `user.created`, `user.updated`, `user.deleted` (gemeinsame Identitäts-Events, gleiche Namen wie bei Agenstra; `client_id` entfällt)
- `mcp.settings_updated`: Ein Administrator hat die Einstellungen des [MCP-Servers](./mcp-server.md) geändert

### Projekte

- `project.created`, `project.updated`, `project.deleted` (die Payload enthält `billingCurrency`: mit der ersten Abrechnung eingefroren, davor `null`)
- `project.effort_billed` (Aufwand abrechnen: Rechnung, Beträge für Zeit und Fahrten; `currency` ist die Abrechnungswährung der Rechnung, `hourlyRateNet`, `travelPricePerKmNet` und `travelPricePerHourNet` sind die darin angewendeten Sätze; siehe [Projekte](./projects.md#aufwand-abrechnen))

### Projektmeilensteine

- `milestone.created`, `milestone.updated`, `milestone.deleted`

### Zeiteinträge in Projekten

- `time_entry.created`, `time_entry.updated`, `time_entry.deleted` (die Payload enthält `employeeUserId`: wessen Stunden das sind, `null` = das erfassende Konto; nie den internen Kostensatz)

### Projekt-Tickets

- `ticket.created`, `ticket.updated`, `ticket.deleted`
- `ticket.comment.created`
- `attachment.created`, `attachment.deleted`: Die Payload enthält `ownerType: "ticket"`, `ownerId` (Ticket-ID), `ticketId`, `projectId`, `fileName`, `contentType`, `byteSize` und `createdByUserId`

Ticket-Payloads enthalten nur Metadaten; der vollständige Ticketinhalt ist nicht in Webhook-Events enthalten.

**Unteraufgaben:** Unteraufgaben sind Tickets mit einer `parentId`. Das Hinzufügen einer Unteraufgabe veröffentlicht `ticket.created` (mit `parentId`). Das Entfernen einer Unteraufgabe veröffentlicht `ticket.deleted`. Ein Wechsel des übergeordneten Tickets veröffentlicht `ticket.updated`. Das übergeordnete Ticket erhält kein eigenes Event, wenn sich seine Unteraufgaben ändern.

**Kommentare:** Das Hinzufügen eines Kommentars veröffentlicht `ticket.comment.created`. Es gibt keine API zum Aktualisieren/Löschen von Kommentaren und daher auch keine entsprechenden Webhook-Events.

Durch Verrechnung ausgelöste Events aus Bankabgleich und Synchronisierung mit dem Zahlungsanbieter (`payment.succeeded`, `invoice.paid`, `invoice.credited`, `invoice.unpaid`, `supplier_invoice.marked_paid`, `supplier_invoice.marked_unpaid`) ergänzen `source` (`bank_match` | `processor_sync`), `bankTransactionId` und `matchMode` (`manual` | `auto` | `rule`; `null` bei einem rückgängig gemachten Abgleich). `payment.succeeded` aus einem Bankabgleich enthält zusätzlich `settlementId` und `amount`. Die Pfade für Zahlungen, Admin-Aktionen und Webhooks veröffentlichen wie bisher, sodass jede Änderung genau einmal veröffentlicht wird.

### Briefe und Spooler

- `letter.submitted` (an den Postdienstleister übergeben), `letter.sent`, `letter.delivered`, `letter.undeliverable`, `letter.action_required`, `letter.canceled`: ein Event pro Provider-Status (siehe [Postversand](./postal-delivery.md)). Payload: `letterId`, `provider`, `externalId`, `status`, `previousStatus`, `documentType`, `documentId`, `documentNumber`, `supplementary`, `pageCount`, `documentEffect` (`released` | `claimed` | `null`). Empfängeradresse, Land und die Begründung des Providers sind nie enthalten.
- `spool_job.completed`, `spool_job.failed` (nur endgültige Fehlschläge nach dem letzten Wiederholungsversuch), `spool_job.canceled` (siehe [Spooler](./spooler.md)). Payload: `spoolJobId`, `kind`, `outputTarget`, `status`, `documentType`, `documentId`, `attempts`, `createdByUserId`, `finishedAt`; `failed` ergänzt `errorCode` (`retries_exhausted` | `permanent_error` | `no_handler`). Titel, Payload, Dateiname und Fehlertext sind nie enthalten.

Beide sind auf den Mandanten des Briefs / Jobs beschränkt; `client_id` ist bei Briefen der Kunde und entfällt bei Spool-Jobs.

### DNS

- `dns_zone.created`, `dns_zone.updated` (auch bei geänderten Angeboten in Tarifen), `dns_zone.deleted`, `dns_zone.verified` (Status und Nameserver aktualisiert): Zonenverwaltung (siehe [DNS](./dns-manager.md)). Payload: `id`, `name`, `kind`, `providerType`, `status`, `isServiceHostnameZone`.
- `dns_zone.activated` (delegiert, Einträge aktiv), `dns_zone.expiring` (ungenutzte Domain wird bald entfernt, `removalAt`), `dns_zone.expired` (entfernt), `dns_zone.records_left` (`records`: Einträge eines beendeten Service, die im eigenen DNS-Konto des Kunden nicht gelöscht werden konnten): Zustand von Kundendomains. Gleiche Payload.
- `dns_zone.grant.created`, `dns_zone.grant.updated`, `dns_zone.grant.deleted`: Zone oder Subdomain einem Service freigegeben, Zugriff geändert oder freigegeben. Payload: `id`, `subscriptionId`, `zoneId`, `scope`, `label` (nur Subdomains), `access`, `origin`.
- `dns_zone.record.created`, `dns_zone.record.updated`, `dns_zone.record.deleted`: Änderungen an Einträgen über das Add-on DNS. Payload: `subscriptionId`, `grantId`, `zoneId`, `recordId`, `recordType`, `name`, `actor` (`admin` | `customer`). Der Inhalt von Einträgen ist nie enthalten.

### Add-ons zur Serververwaltung

Nur IDs, Anzahlen und Namen; nie Scan-Ausgaben, Dateipfade, Signaturnamen, Paketprotokolle oder Regeldetails über IDs hinaus. Aktionen dieser Module senden außerdem `addon.action_performed` (siehe oben).

- `antivirus_scan.completed`, `antivirus_scan.failed`: Ein Virenscan wurde abgeschlossen oder ist fehlgeschlagen (nicht bei abgebrochenen Scans). Payload: `subscriptionId`, `itemId`, `addonKey`, `moduleKey`, `scanId`, `kind` (`manual` | `scheduled`), `status`, `infectedFiles`, `scannedFiles`.
- `antivirus_threat.detected`: Ein Scan hat infizierte Dateien gefunden. Payload: `subscriptionId`, `itemId`, `addonKey`, `moduleKey`, `scanId`, `kind`, `infectedFiles`. Sendet außerdem die E-Mail `antivirus-threat-detected` (Routing-Gruppe Service). Siehe [Antivirus](./antivirus.md).
- `system_update.completed`, `system_update.failed`: Ein Paketvorgang wurde beendet (Aktualisieren der Liste, Upgrade, Installieren, Entfernen, Sperren, Entsperren, automatische Updates, Installation oder Entfernung der Werkzeuge; Neustarts senden nichts). Payload: `subscriptionId`, `itemId`, `runId`, `addonKey`, `moduleKey`, `action`, `manager`, `packageCount`, `exitCode`. Siehe [Updates](./update-manager.md).
- `firewall_rule.created`, `firewall_rule.deleted`: Eine Firewall-Regel wurde über das Add-on Netzwerk hinzugefügt oder entfernt. Payload: `subscriptionId`, `itemId`, `ruleId`, `backend`.
- `network_change.applied`, `network_change.rolled_back`: Eine Netzwerk- oder Firewall-Änderung wurde bestätigt oder zurückgesetzt, weil der Server danach nicht erreichbar war. Payload: `subscriptionId`, `itemId`, `changeId`, `kind`. Siehe [Netzwerk](./network-manager.md).
- `interconnect_network.created`, `interconnect_network.updated`, `interconnect_network.deleted`: Ein Interconnect-Netzwerk wurde erstellt, geändert (Name, Standardwerte, Routing) oder gelöscht. Payload: `networkId`, `name`, dazu `changes` (updated: die Namen der geänderten Felder).
- `interconnect_member.joined`, `interconnect_member.left`, `interconnect_member.failed`: Ein Server ist einem Netzwerk beigetreten (oder ein externes Gerät wurde hinzugefügt), ein Mitglied ist ausgetreten oder ein Server konnte nicht beitreten. Payload: `networkId`, `memberId`, `kind` (`server` | `external`), `subscriptionId`, `itemId` (Server), `errorMessage` (failed: ein fester Text, nie Ausgaben des Hosts).
- `interconnect_link.up`, `interconnect_link.down`: Eine Verbindung zwischen zwei Mitgliedern ist aktiv geworden oder unterbrochen (Erfassungsjob). Payload: `networkId`, `linkId`, `memberAId`, `memberBId`, `interfaceName`, `transport`, `subscriptionId`, `itemId` (der meldende Server).
- `interconnect_peering.requested`, `interconnect_peering.accepted`, `interconnect_peering.revoked`: Eine Peering-Einladung wurde erstellt, angenommen oder widerrufen; accepted und revoked gehen an beide Netzwerkinhaber (`client_id` ist der Inhaber von `networkId`). Payload: `peeringId`, `networkId`, `peerNetworkId` (accepted). Accepted sendet außerdem die E-Mail `interconnect-peering-accepted` an beide Inhaber, revoked die E-Mail `interconnect-peering-revoked` an die andere Seite (an beide Seiten, wenn ein Administrator widerruft; Routing-Gruppe Service). Nie das Einladungstoken, Schlüssel oder Pre-Shared Keys. Siehe [Interconnect](./interconnect.md).
- `app_installation.installed`, `app_installation.updated`, `app_installation.uninstalled`, `app_installation.failed`, `app_installation.taken_down`: Eine Installation des Application Stores wurde installiert, geändert (Update, Änderung der Einstellungen, Neubereitstellung), entfernt, ist fehlgeschlagen (ein Vorgang, oder ihre Container laufen nicht mehr) oder ihre Version wurde vom Herausgeber zurückgezogen. Payload: `installationId`, `subscriptionId`, `itemId` (beide null in einem Swarm, der stattdessen `swarmId` hat), `app`, `name`, `version`, dazu `previousVersion` (updated), `operation`, `errorMessage` (failed: ein kurzer Text) und `reason` (taken down). Nie Werte, Geheimnisse oder Ausgaben. Failed sendet zusätzlich die E-Mail `app-installation-failed` (Routing-Gruppe Service). Siehe [Application Store](./application-store.md).
- `app_repository.synced`, `app_repository.sync_failed`: Ein Vorlagen-Repository wurde abgerufen und verifiziert oder konnte nicht abgerufen oder verifiziert werden (mandantenweit, ohne `client_id`). Payload: `repositoryId`, `name`, dazu `commit`, `apps`, `versions`, `installable` (synced) oder `errorMessage` (failed).
- `backup.completed`, `backup.failed`: Ein Backup eines Service wurde abgeschlossen oder ist fehlgeschlagen. Payload: `backupId`, `subscriptionId`, `itemId`, `serviceName`, `planId`, `planName`, `targetName`, `kind` (`backup` | `safety`), `mode` (`incremental` | `full`), `status`, `bytesTotal`, `bytesAdded` und `errorCode` (fehlgeschlagen: ein fester Code). Bei Fehlschlag geht auch die E-Mail `backup-failed` hinaus (Routing-Gruppe Service). Siehe [Backups](./backups.md).
- `backup.overdue`: Ein Plan hatte doppelt so lange wie sein Intervall kein verwendbares Backup (einmal bis zum nächsten verwendbaren Backup). Payload: `subscriptionId`, `itemId`, `serviceName`, `planId`, `planName`, `lastSuccessAt`. Sendet auch die E-Mail `backup-overdue` (Routing-Gruppe Service).
- `backup_restore.completed`, `backup_restore.failed`: Ein Backup wurde auf einem Service wiederhergestellt, oder die Wiederherstellung ist fehlgeschlagen. Payload: `restoreId`, `backupId`, `subscriptionId`, `itemId`, `serviceName`, `scope` (`server` | `files` | `volumes` | `projects` | `dump`), `status`, `errorCode`.
- `backup_target.missing`: Backups sind für einen Service aktiv, aber sein Kunde hat kein Backup-Ziel. Payload: `subscriptionId`, `itemId`, `serviceName`. Kein Backup-Ereignis enthält Adressen, Zugangsdaten, Dateinamen oder Ausgaben.
- `alert.triggered`, `alert.resolved`: Ein Alarm eines Service hat begonnen oder ist beendet. Die Payload steht unter [Alarme](./alerts.md); sie enthält Namen, Zahlen und Codes, nie Adressen von Kanälen.

### Domains

- `domain.activated`, `domain.failed`, `domain.renewed`, `domain.renewal_failed`, `domain.expiring`, `domain.expired`, `domain.verification_required` (der Inhaber muss die Kontaktdaten bestätigen), `domain.transfer_out` (ein Umzug zu einem anderen Registrar hat begonnen), `domain.ended`: Lebenszyklus einer Domain (siehe [Domains](./domains.md)). Payload: `domainId`, `name`, `subscriptionId`, `itemId`, `providerId`, `action` (`register` | `transfer` | `connect`), `status`, `expiresAt`, `errorCode` (ein fester Code). Nie Kontaktdaten, Transfercodes oder Zugangsdaten. Alle außer `domain.renewed` senden auch eine E-Mail (Verteilergruppe Service).

### Node-Agents

- `node_agent.enrolled`, `node_agent.online` (wieder erreichbar nach einer Offline-Meldung), `node_agent.offline` (länger still als `BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS`), `node_agent.key_rotated`, `node_agent.revoked`: Lebenszyklus des Node-Agents eines Service (siehe [Node-Agent](./node-agent.md)). Payload: `nodeAgentId`, `subscriptionItemId`, `subscriptionId`, `hostname`, dazu `agentVersion` (enrolled), `lastSeenAt` (offline) oder `reason` (revoked). `client_id` ist der Inhaber des Service.
- `node_action.failed`: Ein dauerhafter Node-Vorgang (Bereitstellungsskript, Add-on-Skript, Stack-Update, Docker-Einrichtung, Agent-Update) ist fehlgeschlagen, abgelaufen oder hat das Zeitlimit überschritten. Payload: `nodeAgentId`, `subscriptionItemId`, `subscriptionId`, `hostname`, `actionId`, `purpose`, `exitCode`, `error`. Skripte und ihre Ausgaben sind nie enthalten.

### Buchhaltung

Beschränkt auf den Mandanten des geschriebenen Datensatzes (Datensätze ohne Mandant, etwa Kontenrahmen, Geschäftsjahre und Umsatzsteuervoranmeldungen, verwenden den Mandanten des Requests); `client_id` entfällt. Die Payloads enthalten nur IDs, Nummern, Daten, Beträge, Währungen und Status: nie Namen von Geschäftspartnern, IBANs, Verwendungszwecke, Buchungstexte, Konto- oder Anlagennamen, Dateinamen oder Fehlertexte (siehe [Buchhaltung](./accounting.md#webhooks)).

- `accounting.journal_entry.posted`, `accounting.journal_entry.reversed`: manuelle Buchungen und Stornobuchungen in der Console oder über die API (automatische Buchungen veröffentlichen nichts)
- `accounting.posting_issue.created` (erster fehlgeschlagener Buchungsversuch), `accounting.posting_issue.resolved` (ein offenes Problem wurde später gebucht)
- `accounting.bank_import.completed`, `accounting.bank_import.failed`, `accounting.bank_import.rolled_back`
- `accounting.bank_transaction.matched` (`matchMode` `manual` | `auto` | `rule`, `targets[]` aus `{ type, id }` mit `type` `invoice` | `supplier_invoice` | `account`, die Sachkontonummer als `id`), `accounting.bank_transaction.unmatched`, `accounting.bank_transaction.ignored`
- `accounting.financial_account.sync_failed`: Die Synchronisierung eines Finanzkontos mit dem Zahlungsanbieter ist fehlgeschlagen (`errorCode: "processor_sync_failed"`)
- `accounting.period.locked` (ein Event pro Periode, auch wenn die Abgabe einer Umsatzsteuervoranmeldung Perioden sperrt), `accounting.fiscal_year.opened`, `accounting.fiscal_year.closed`
- `accounting.vat_return.computed`, `accounting.vat_return.submitted`, `accounting.vat_return.paid` (Kennzahlen, Übermittlungsreferenz und Notizen sind nie enthalten)
- `accounting.account.created`, `accounting.account.updated`, `accounting.account.deleted`, `accounting.chart.created`, `accounting.chart.accounts_imported` (`count` der angelegten und aktualisierten Konten)
- `accounting.fixed_asset.created`, `accounting.fixed_asset.disposed`, `accounting.depreciation.booked` (ein Event pro Abschreibungslauf, der etwas gebucht hat: `through`, `assetCount`, `amount`, `currency`)

### Fuhrpark

Beschränkt auf den geschriebenen Mandanten, interne Daten (siehe [Fahrzeuge und Fahrtenbuch](./vehicles.md#webhooks)):

- `vehicle.created`, `vehicle.updated`, `vehicle.deleted`
- `vehicle.trip.created`, `vehicle.trip.updated`, `vehicle.trip.voided`
- `vehicle.fuel_entry.created`, `vehicle.fuel_entry.updated` (Notizen oder Verknüpfung zur Lieferantenrechnung geändert), `vehicle.fuel_entry.voided`
- `vehicle.maintenance.created`, `vehicle.maintenance.updated`, `vehicle.maintenance.deleted` (Wartungspositionen), `vehicle.maintenance.due`, `vehicle.maintenance.overdue`, `vehicle.maintenance.completed` (durchgeführte Wartung erfasst), `vehicle.maintenance_record.deleted`
- `vehicle.licence_check.created`, `vehicle.licence_check.due`, `vehicle.licence_check.overdue`, `vehicle.licence_check.deleted`
- `vehicle.accident.created`, `vehicle.accident.updated`, `vehicle.accident.deleted`
- `vehicle.attachment.created`, `vehicle.attachment.deleted`

Ein manuell erfasster Kilometerstand sendet `vehicle.updated` mit `changed: ["odometer"]`; das Anhängen eines GPX-Tracks sendet `vehicle.trip.updated` mit `changed: ["track"]`. Die Payloads enthalten nur IDs, Nummern, Status, Stände und Beträge; der Fahrer erscheint als `driverUserId` (siehe [Inkompatible Änderung: schlanke Payloads](#inkompatible-änderung-schlanke-payloads)).

Fälligkeits- und Überfälligkeits-Events sendet der tägliche Job `vehicle-reminders.coordinator` einmal pro Fälligkeitsdatum (`BILLING_VEHICLE_REMINDERS_CRON`, Standard `15 6 * * *` in `BILLING_ACCOUNTING_TIMEZONE`).

### Einstellungen und Dateien

- `setting.updated`, `setting.deleted`: Eine Überschreibung einer Einstellung wurde geschrieben oder zurückgesetzt. Payload: `key`, `level` (`tenant` | `global`), `tenantId` (`null` für die Überschreibung aller Mandanten), `isSecret`. Der Wert ist nie enthalten, auch nicht bei nicht geheimen Einstellungen.
- `file.created`: Eine Dokumentdatei wurde in der Dateiregistrierung erfasst (erzeugte oder hochgeladene Dokumente). Payload: `fileId`, `scope`, `tenantId`, `sha256`, `byteSize`. Speicherschlüssel und Dateiname sind nie enthalten. Das Neuerzeugen des Inhalts einer vorhandenen Datei sendet das Event nicht.

### Suchindex

- `search.reindex.started`, `search.reindex.completed`, `search.reindex.failed`: Die OpenSearch-Neuindizierung eines Mandanten wurde gestartet, abgeschlossen oder ist fehlgeschlagen (`tenantId`, `entityTypes`, Zeitstempel; `failed` enthält `error`, `message` bleibt aus Kompatibilitätsgründen erhalten)
- `search.document.sync_failed`: Ein einzelnes Dokument konnte nicht in den Index geschrieben oder daraus entfernt werden (`tenantId`, `entityType`, `id`, `action`, `error`, `failedAt`)

### DATEV-Exporte

- `datev_export.started`, `datev_export.completed`, `datev_export.failed`
- `datev.debtor_range_exhausted`, `datev.creditor_range_exhausted`
- `vat_id.validation_succeeded`, `vat_id.validation_failed`, `vat_id.validation_pending`, `vat_id.validation_unavailable`
- `oss.threshold_exceeded`

DATEV-Export-Events sind mandantenbezogene Admin-Vorgänge; `client_id` entfällt. Inhalte und Speicherpfade der Exportdateien sind nie in Webhook-Payloads enthalten.

`datev.debtor_range_exhausted` wird ausgelöst, wenn die Vergabe von DATEV-Debitorennummern das nächste Konto nicht zuweisen kann, weil der konfigurierte Bereich (`debtorAccountStart`–`debtorAccountEnd`) voll ist. Payload-Felder: `tenantId`, `nextCandidate`, `rangeStart`, `rangeEnd`, `allocationScope` (keine personenbezogenen Kundendaten).

`datev.creditor_range_exhausted` wird ausgelöst, wenn die Vergabe von DATEV-**Kreditorennummern** (Lieferanten, Kreditorenbuchhaltung) das nächste Konto nicht zuweisen kann, weil der konfigurierte Bereich (`creditorAccountStart`–`creditorAccountEnd`) voll ist. Gleicher Aufbau der Payload wie beim erschöpften Debitorenbereich, mit den Feldern des Kreditorenbereichs.

### Anwendungsupdates

Nur Webhook (keine E-Mail). Gesendet vom Update-Check-Job des Billing Managers und von Instanz-Heartbeats:

- `application.update_available` – ein neueres GitHub-Release als das zuvor gespeicherte neueste wurde erkannt
- `application.update_check_failed` – die GitHub-Releases-API war nicht erreichbar oder lieferte einen Fehler
- `application.instance_outdated` – nach einer erfolgreichen Prüfung ist eine Instanz in den Status `update_available` gewechselt
- `application.dependency_health_changed` – der Zustand von Valkey, Queue oder Datenbank hat sich bei einer überwachten Instanz geändert

Siehe [Anwendungsupdates](./application-updates.md).

### Events der Aufgabenzentrale

Nur Webhook (keine E-Mail). Gesendet, wenn ein Admin eine Aufgabe in der [Aufgabenzentrale](./action-center.md) für alle stummschaltet oder eine solche Stummschaltung aufhebt (persönliche Stummschaltungen werden nicht veröffentlicht):

- `action_center.silence.created` – ein Typ oder Datensatz wurde für alle stummgeschaltet (oder das Ende der Stummschaltung wurde geändert)
- `action_center.silence.removed` – eine Stummschaltung wurde aufgehoben

Payload: `{ silenceId, itemType, itemId, audience: "everyone", until, actorUserId }` (`itemId` / `until` sind `null` für einen ganzen Typ / bis zur Aufhebung).

## Payload-Beispiele

### `project.created`

```json
{
  "id": "project-uuid",
  "userId": "customer-user-uuid",
  "name": "Website redesign",
  "description": "Q3 delivery",
  "status": "active",
  "hourlyRateNet": 120,
  "pricingModel": "capped",
  "priceLimitNet": 4800,
  "targetHours": 40,
  "currency": "EUR",
  "billingCurrency": null,
  "createdAt": "2026-07-01T10:00:00.000Z",
  "updatedAt": "2026-07-02T10:00:00.000Z"
}
```

### `milestone.updated`

```json
{
  "id": "milestone-uuid",
  "projectId": "project-uuid",
  "name": "Phase 1",
  "description": null,
  "targetDate": "2026-08-01T00:00:00.000Z",
  "sortOrder": 0,
  "lockedAt": null,
  "createdAt": "2026-07-01T10:00:00.000Z",
  "updatedAt": "2026-07-02T10:00:00.000Z"
}
```

### `time_entry.created`

```json
{
  "id": "time-entry-uuid",
  "projectId": "project-uuid",
  "ticketId": "ticket-uuid",
  "recordedByUserId": "admin-user-uuid",
  "employeeUserId": "manager-user-uuid",
  "durationMinutes": 60,
  "description": "Implementation",
  "startedAt": "2026-07-03T08:00:00.000Z",
  "endedAt": "2026-07-03T09:00:00.000Z",
  "invoiceId": null,
  "billedAt": null,
  "createdAt": "2026-07-03T09:00:00.000Z"
}
```

### `ticket.created`

```json
{
  "id": "ticket-uuid",
  "projectId": "project-uuid",
  "parentId": null,
  "milestoneId": "milestone-uuid",
  "title": "Homepage",
  "status": "todo",
  "priority": "medium",
  "locked": false,
  "createdByUserId": "admin-user-uuid",
  "createdAt": "2026-07-01T10:00:00.000Z",
  "updatedAt": "2026-07-02T10:00:00.000Z"
}
```

Lösch-Events können optionale Felder weglassen, wenn nur Kennungen verfügbar sind.

### `ticket.comment.created`

```json
{
  "id": "comment-uuid",
  "ticketId": "ticket-uuid",
  "projectId": "project-uuid",
  "userId": "admin-user-uuid",
  "body": "Looks good",
  "createdAt": "2026-07-01T11:00:00.000Z"
}
```

Die E-Mail-Adresse des Benutzers ist nie enthalten.

### `datev_export.completed`

```json
{
  "id": "export-uuid",
  "scope": "tenant",
  "tenantId": "default",
  "periodYear": 2026,
  "periodMonth": 6,
  "status": "completed",
  "fileName": "datev-export-2026-06.zip",
  "bookingCount": 12,
  "invoiceCount": 4,
  "debtorCount": 3,
  "includedTenantIds": ["default"],
  "triggeredBy": "scheduler",
  "errorMessage": null,
  "startedAt": "2026-07-01T08:00:00.000Z",
  "completedAt": "2026-07-01T08:05:00.000Z",
  "createdAt": "2026-07-01T08:00:00.000Z",
  "updatedAt": "2026-07-01T08:05:00.000Z"
}
```

`datev_export.failed` hat denselben Aufbau mit `status: "failed"` und einer befüllten `errorMessage`.

### `invoice.sent`

```json
{
  "invoiceId": "invoice-uuid",
  "invoiceNumber": "INV-2026-00042",
  "userId": "customer-user-uuid",
  "documentKind": "invoice",
  "channel": "letter",
  "sentAt": "2026-12-01T09:00:00.000Z",
  "spoolJobId": "spool-job-uuid",
  "supplementary": false
}
```

`offer.sent` enthält `offerId`, `offerNumber`, `userId` und dieselben Versandfelder; `dunning_notice.sent` enthält `noticeId`, `noticeNumber`, `invoiceId`, `level` und die Versandfelder. Dokumente, die außerhalb von Decabill versendet und als versendet markiert wurden, verwenden `channel: "manual"` und `spoolJobId: null`.

### `invoice.paid` (Bankabgleich)

```json
{
  "id": "invoice-uuid",
  "userId": "customer-user-uuid",
  "invoiceNumber": "INV-2026-00042",
  "status": "paid",
  "currency": "EUR",
  "totalGross": 119,
  "balanceDue": 0,
  "paidAt": "2026-12-01T12:00:00.000Z",
  "source": "bank_match",
  "bankTransactionId": "bank-transaction-uuid",
  "matchMode": "auto"
}
```

Die übrigen Rechnungsfelder (`subscriptionId`, `issuedAt`, …) entsprechen denen jedes Rechnungs-Events.

### `letter.delivered`

```json
{
  "tenantId": "default",
  "letterId": "letter-uuid",
  "provider": "pingen",
  "externalId": "provider-letter-id",
  "status": "delivered",
  "previousStatus": "sent",
  "documentType": "invoice",
  "documentId": "invoice-uuid",
  "documentNumber": "INV-2026-00042",
  "supplementary": false,
  "pageCount": 3,
  "documentEffect": null
}
```

### `spool_job.failed`

```json
{
  "tenantId": "default",
  "spoolJobId": "spool-job-uuid",
  "kind": "document.send",
  "outputTarget": "postal",
  "status": "failed",
  "documentType": "invoice",
  "documentId": "invoice-uuid",
  "attempts": 3,
  "createdByUserId": "admin-user-uuid",
  "finishedAt": "2026-12-01T09:05:00.000Z",
  "errorCode": "retries_exhausted"
}
```

### `accounting.journal_entry.posted`

```json
{
  "tenantId": "default",
  "entryId": "entry-uuid",
  "entryNumber": 1042,
  "fiscalYearId": "fiscal-year-uuid",
  "periodId": "period-uuid",
  "postingDate": "2026-12-01",
  "documentDate": "2026-12-01",
  "documentNumber": "RE-77",
  "kind": "manual",
  "sourceType": "manual",
  "currency": "EUR",
  "total": 250,
  "reversalOfEntryId": null,
  "createdByUserId": "admin-user-uuid"
}
```

`accounting.journal_entry.reversed` beschreibt die Stornobuchung (`reversalOfEntryId` ist die stornierte Buchung).

### `accounting.bank_transaction.matched`

```json
{
  "tenantId": "default",
  "transactionId": "bank-transaction-uuid",
  "financialAccountId": "financial-account-uuid",
  "importId": "import-uuid",
  "bookingDate": "2026-12-01",
  "valueDate": "2026-12-01",
  "amount": 119,
  "currency": "EUR",
  "matchStatus": "matched",
  "matchMode": "manual",
  "targets": [{ "type": "invoice", "id": "invoice-uuid" }],
  "journalEntryId": null,
  "userId": "admin-user-uuid"
}
```

### `accounting.bank_import.completed`

```json
{
  "tenantId": "default",
  "importId": "import-uuid",
  "financialAccountId": "financial-account-uuid",
  "format": "camt.053",
  "status": "completed",
  "statementCount": 1,
  "transactionCount": 42,
  "duplicateCount": 0,
  "matchedCount": 30,
  "uploadedByUserId": "admin-user-uuid",
  "completedAt": "2026-12-01T09:00:00.000Z"
}
```

### `accounting.vat_return.submitted`

```json
{
  "vatReturnId": "vat-return-uuid",
  "definitionKey": "DE-USTVA",
  "periodStart": "2026-11-01",
  "periodEnd": "2026-11-30",
  "status": "submitted",
  "vatBasis": "invoice",
  "currency": "EUR",
  "resultAmount": 1520.4,
  "functionalResultAmount": null,
  "computedAt": "2026-12-05T08:00:00.000Z",
  "submittedAt": "2026-12-05T08:10:00.000Z",
  "paymentEntryId": null
}
```

Weitere Buchhaltungs-Payloads: `posting_issue.*` (`issueId`, `sourceType`, `sourceId`, `sourceEvent`, `attempts`, `resolvedAt`), `period.locked` (`periodId`, `fiscalYearId`, `periodIndex`, `startDate`, `endDate`, `status`, `lockedAt`, `lockedByUserId`), `fiscal_year.*` (`fiscalYearId`, `name`, `startDate`, `endDate`, `chartId`, `status`, `closedAt`, `closedByUserId`), `account.*` (`accountId`, `chartId`, `number`, `type`, `role`, `isActive`, `isAutomatic`), `chart.*` (`chartId`, `code`, `country`, `templateKey`, `accountLength`, plus `count`), `fixed_asset.*` (`assetId`, `assetNumber`, Kennzahlen zu Anschaffung, Abschreibung und Abgang, `status`, `supplierInvoiceId`), `financial_account.sync_failed` (`financialAccountId`, `kind`, `processor`, `currency`, `lastSyncedAt`, `errorCode`).

### `datev.debtor_range_exhausted`

```json
{
  "tenantId": "default",
  "nextCandidate": 70000,
  "rangeStart": 10000,
  "rangeEnd": 69999,
  "allocationScope": "__shared__"
}
```

### `service_plan.created`

```json
{
  "id": "6f1b0c7e-3f4a-4b8e-9c1d-2a3b4c5d6e7f",
  "name": "Cloud S",
  "serviceTypeId": "1c9e3d55-4b9a-4f2e-8a3b-7d6c5b4a3f21",
  "isActive": true,
  "billingIntervalType": "month",
  "billInAdvance": true
}
```

### `promotion.redemption.created`

```json
{
  "promotionId": "0b5c4d3e-2f1a-4b9c-8d7e-6f5a4b3c2d1e",
  "redemptionId": "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d",
  "subscriptionId": "3d2c1b0a-9f8e-4d7c-8b6a-5f4e3d2c1b0a",
  "articleOrderId": null,
  "code": "SPRING26",
  "userId": "7e6d5c4b-3a2f-4e1d-9c8b-7a6f5e4d3c2b",
  "currency": "EUR"
}
```

Eine Einlösung gehört zu einem Abonnement oder zu einer Artikelbestellung (Checkout-Codes für Shop-Artikel): Genau eines der Felder `subscriptionId` und `articleOrderId` ist gesetzt, das andere ist `null`.

`promotion.created|updated|deactivated` enthalten `id`, `code`, `isActive`, `advantageType` (`fixed_amount_net`, `free_days`, `free_billing_periods` oder `percentage`), `redeemableFrom`, `redeemableTo`, `maxTotalRedemptions`, `maxPerUserRedemptions`, `planScope`, `applicablePlanIds`, `articleScope`, `applicableArticleIds` und `subscriptionEligibility` (nie die Beschreibung oder die Konfiguration des Vorteils).

### `backorder.fulfilled`

```json
{
  "backorderId": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
  "userId": "7e6d5c4b-3a2f-4e1d-9c8b-7a6f5e4d3c2b",
  "serviceTypeId": "1c9e3d55-4b9a-4f2e-8a3b-7d6c5b4a3f21",
  "planId": "6f1b0c7e-3f4a-4b8e-9c1d-2a3b4c5d6e7f",
  "status": "fulfilled",
  "subscriptionId": "3d2c1b0a-9f8e-4d7c-8b6a-5f4e3d2c1b0a"
}
```

`subscriptionId` ist nur bei `backorder.fulfilled` gesetzt. Die angeforderte Konfiguration, Provider-Fehler und Fehlergründe sind nie enthalten.

### `dunning_level.updated`

```json
{
  "reset": false,
  "defaults": false,
  "levels": [
    { "level": 1, "daysAfterPrevious": 7, "paymentDeadlineDays": 10, "costReimbursement": 0 },
    { "level": 2, "daysAfterPrevious": 10, "paymentDeadlineDays": 7, "costReimbursement": 2.5 }
  ]
}
```

Ein Event pro Ersetzen oder Zurücksetzen (`reset: true`, `defaults: true` mit den integrierten Stufen). Namen der Stufen und Mahntexte sind nie enthalten.

### `setting.updated`

```json
{
  "tenantId": "default",
  "key": "BILLING_DUNNING_ENABLED",
  "level": "tenant",
  "isSecret": false
}
```

### `file.created`

```json
{
  "tenantId": "default",
  "fileId": "2b1a0f9e-8d7c-4b6a-9f5e-4d3c2b1a0f9e",
  "scope": "invoices",
  "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "byteSize": 48213
}
```

### `vehicle.trip.created`

```json
{
  "tenantId": "default",
  "trip": {
    "id": "8c7b6a5f-4e3d-4c2b-9a1f-0e9d8c7b6a5f",
    "vehicleId": "4d3c2b1a-0f9e-4d8c-8b7a-6f5e4d3c2b1a",
    "vehicleNumber": "FZ-0003",
    "sequence": 412,
    "tripType": "business",
    "status": "complete",
    "source": "manual",
    "driverUserId": "7e6d5c4b-3a2f-4e1d-9c8b-7a6f5e4d3c2b",
    "startedAt": "2026-12-04T07:30:00.000Z",
    "endedAt": "2026-12-04T08:15:00.000Z",
    "durationMinutes": 45,
    "startOdometerKm": 48210,
    "endOdometerKm": 48262,
    "distanceKm": 52,
    "projectId": null,
    "billable": false,
    "invoiceId": null,
    "billedAt": null,
    "trackPointCount": 0,
    "revision": 1,
    "locked": false,
    "voidedAt": null,
    "missingFields": [],
    "createdAt": "2026-12-04T08:20:00.000Z",
    "updatedAt": "2026-12-04T08:20:00.000Z"
  }
}
```

### `inventory_lending.created`

```json
{
  "id": "1f0e9d8c-7b6a-4f5e-8d3c-2b1a0f9e8d7c",
  "status": "open",
  "overdue": false,
  "documentNumber": "LS-2026-0042",
  "articleId": "0e9d8c7b-6a5f-4e4d-9c2b-1a0f9e8d7c6b",
  "quantity": 1,
  "returnedQuantity": 0,
  "outstandingQuantity": 1,
  "borrowerUserId": "7e6d5c4b-3a2f-4e1d-9c8b-7a6f5e4d3c2b",
  "borrowerKind": "staff",
  "sourceCompartmentId": "6b5a4f3e-2d1c-4b0a-9f8e-7d6c5b4a3f2e",
  "dueDate": "2026-12-31",
  "movementIds": ["5a4f3e2d-1c0b-4a9f-8e7d-6c5b4a3f2e1d"],
  "createdAt": "2026-12-05T09:00:00.000Z",
  "returnedAt": null
}
```

`borrowerUserId` ist bei Entleihern ohne Konto `null`.

## Inkompatible Änderung: schlanke Payloads

Fuhrpark- und Lager-Events enthielten bisher die vollständige API-Darstellung. Jetzt enthalten sie nur noch IDs, Nummern, Status, Mengen, Stände und Beträge; Personen erscheinen als Benutzer-IDs. Rufen Sie den Datensatz über die API ab, wenn Sie mehr benötigen. Entfernte Felder:

| Event                                                    | Entfernte Felder                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vehicle.created`, `vehicle.updated`                     | `licensePlate`, `vin`, `vinCheckDigitValid`, `make`, `model`, `variant`, `color`, `modelYear`, `firstRegistrationOn`, technische Daten (`tankCapacityL`, `batteryCapacityKwh`, `seats`, `grossWeightKg`, `co2GKm`), `listPriceGross`, `currency`, `acquiredOn`, `disposedOn`, `initialOdometerKm`, `defaultDriverName`, `fixedAssetNumber`, `inventoryWarehouseCode`, `insurer`, `insurancePolicyNumber`, `expenseAccountNumber`, `costCenterNumber`, `notes`, Aufgabenzähler, `tenantId` innerhalb von `vehicle` (weiterhin in der Payload des Umschlags) |
| `vehicle.deleted`                                        | `licensePlate`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `vehicle.trip.*`                                         | `licensePlate`, `driverName`, `startAddress`, `startLat`, `startLon`, `endAddress`, `endLat`, `endLon`, `waypoints`, `route`, `purpose`, `businessPartner`, `notes`, `projectName`, `invoiceNumber`, `billedAmountNet`, `trackDistanceKm`, `editableUntil`, `voidReason`, `odometerGapKm`                                                                                                                                                                                                                                                                  |
| `vehicle.fuel_entry.*`                                   | `licensePlate`, `station`, `address`, `lat`, `lon`, `driverName`, `supplierInvoiceNumber`, `consumptionPer100Km`, `notes`, `voidReason`, `attachmentCount`                                                                                                                                                                                                                                                                                                                                                                                                 |
| `vehicle.maintenance.due`, `vehicle.maintenance.overdue` | `title`, `licensePlate`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `vehicle.maintenance.completed`                          | `licensePlate`, `title`, `workshop`, `result`, `supplierInvoiceNumber`, `notes`, `attachmentCount`                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `vehicle.licence_check.created`                          | `driverName`, `driverKey`, `licenceNumber`, `licenceClasses`, `issuingCountry`, `notes`                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `vehicle.licence_check.due`                              | `driverName`, `driverKey`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `vehicle.accident.created`, `vehicle.accident.updated`   | `licensePlate`, `address`, `lat`, `lon`, `driverName`, `tripSequence`, `description`, `circumstances`, `conditions`, `odometerKm`, `injuriesDescription`, `policeReportNumber`, `policeStation`, `otherParties`, `witnesses`, `damageDescription`, `insurer`, `insuranceClaimNumber`, `notes`, `attachments` (ersetzt durch `attachmentCount`)                                                                                                                                                                                                             |
| `vehicle.attachment.*`                                   | `fileName`, `caption`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `article.created`, `article.updated`                     | `description`, `manufacturer`, `manufacturerPartNumber`, `supplierArticleNumber`, `purchasePriceNet`, `salesPriceNet`, `averageCost`, Gewichte und Abmessungen, `hsCode`, `countryOfOrigin`, `locationCount`, `requestedQuantity`                                                                                                                                                                                                                                                                                                                          |
| `inventory_movement.created`                             | `articleName`, `source` und `target` (ersetzt durch `sourceCompartmentId` / `targetCompartmentId`), `reference`, `note`, `serialNumbers` (ersetzt durch `serialNumberCount`), `lending` (Name und Art des Entleihers), `performedByEmail`                                                                                                                                                                                                                                                                                                                  |
| `inventory_lending.*`                                    | `article` (ersetzt durch `articleId`), `borrower` (ersetzt durch `borrowerUserId` / `borrowerKind`; Name, E-Mail und Kundennummer entfernt), `source` (ersetzt durch `sourceCompartmentId`), `note`, `outstandingSerialNumbers`                                                                                                                                                                                                                                                                                                                            |
| `withdrawal_request.*`                                   | `article` (ersetzt durch `articleId`), `sourceLabel`, `availableQuantity`, `customerEmail`, `decisionNote`                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

## GET-Endpunkte

Endpunkte mit `GET` erhalten das Event als Query-Parameter. Sie können keine Events abonnieren, die personenbezogene Daten, Kunden-, Lieferanten- oder Finanzdaten oder Benutzerinhalte enthalten:

- Identität und Projekte: `user.*`, `project.*`, `milestone.*`, `time_entry.*`, `ticket.created|updated|deleted`, `ticket.comment.created`, `attachment.*`
- Kunden und Lieferanten: `customer_profile.*`, `customer_trust.level_changed`, `supplier_trust.level_changed`, `vat_id.*`, `supplier_profile.*`, `supplier_invoice.*`, `employee_trust.level_changed`
- Abrechnung: `invoice.*`, `credit_note.created`, `dunning_notice.*`, `dunning_case.*`, `collection_case.*`, `payment.*`, `payment_method.attached`, `auto_billing.*`, `offer.*`, `promotion.redemption.created`, `backorder.*`
- Abonnements: `subscription.created|updated|canceled|cancel_scheduled|resumed|period_charged|price_changed|confirmation_pending|confirmed|declined`
- Shop: `article_order.*`
- Buchhaltung: `accounting.*`
- Briefe und Spooler: `letter.*`, `spool_job.*` (Dokumentnummern und Benutzer-IDs)
- DNS: `dns_zone.*` (Kundendomains, Subdomains und Namen von Einträgen)
- Fuhrpark und Lager: `vehicle.trip.*`, `vehicle.fuel_entry.*`, `vehicle.accident.*`, `vehicle.licence_check.*`, `inventory_lending.*`, `inventory_movement.created`, `withdrawal_request.*`
- Einstellungen: `setting.*`

Die Migration `RemoveSensitiveEventsFromGetWebhooks1796240000000` hat diese Event-Typen aus bestehenden `GET`-Endpunkten entfernt. Ein Endpunkt, der danach keine Events mehr hat, wird mit einem `disabledReason` deaktiviert (eine leere Abonnementliste bedeutet nie „alle Events“); stellen Sie ihn auf `POST` um und wählen Sie die Events erneut aus.

## Zustellung und Wiederholungen

Zustellungen werden in die BullMQ-Queue `webhooks` eingereiht. Jede Zustellung wird bis zu **3-mal** mit exponentiellem Backoff wiederholt (beginnend bei 5 Sekunden). Jeder Versuch wird mit seiner Versuchsnummer im Zustellverlauf protokolliert. Der Zähler `consecutive_failures` des Endpunkts erhöht sich erst, wenn alle Wiederholungen für ein Event ausgeschöpft sind. Endpunkte werden nach **10** aufeinanderfolgenden fehlgeschlagenen Events automatisch deaktiviert.

## Aufbewahrung des Zustellprotokolls

Jeder Webhook-Endpunkt führt sein eigenes Zustellprotokoll. Die Aufbewahrung wird **pro Endpunkt** in zwei Phasen durchgesetzt:

1. **Nach Alter:** Zustellzeilen, die älter als das konfigurierte Aufbewahrungsfenster sind, werden gelöscht.
2. **Nach Anzahl:** Hat der Endpunkt danach noch mehr Zeilen als das konfigurierte Maximum, werden die ältesten überzähligen Einträge gelöscht (die neuesten bleiben erhalten).

| Einstellung          | Feld am Endpunkt           | Plattform-Standard                              |
| -------------------- | -------------------------- | ----------------------------------------------- |
| Aufbewahrungsfenster | `deliveryLogRetentionDays` | `WEBHOOK_DELIVERY_LOG_RETENTION_DAYS` (30 Tage) |
| Maximale Einträge    | `deliveryLogMaxEntries`    | `WEBHOOK_DELIVERY_LOG_MAX_ENTRIES` (500)        |

Setzen Sie eines der Felder beim Aktualisieren auf `null`, um zu den Plattform-Standards zurückzukehren. Lassen Sie beim Anlegen beide weg, um sofort die Standards zu verwenden.

Die Bereinigung läuft:

- nach jedem Eintrag in das Zustellprotokoll (ohne auf das Ergebnis zu warten, beschränkt auf diesen Endpunkt)
- in einem geplanten Koordinator-Job (`webhook-delivery-retention.coordinator`, standardmäßig stündlich über `WEBHOOK_DELIVERY_RETENTION_INTERVAL_MS`)
- sofort, wenn die Aufbewahrungseinstellungen eines Endpunkts geändert werden

## Löschen von Endpunkten

Das Löschen eines Webhook-Endpunkts entfernt sofort alle zugehörigen Zustellprotokolle (Bereinigung auf Anwendungsebene plus `ON DELETE CASCADE` in der Datenbank). Zustell-Jobs, die nach dem Löschen noch abschließen, speichern kein Zustellprotokoll, statt verwaiste Zeilen anzulegen.

Weitere Admin-Funktionen finden Sie unter [Abrechnungsverwaltung](./billing-administration.md).
