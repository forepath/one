<!-- nav: Angebote -->

# Kundenangebote

Mit Kundenangeboten in Decabill stellen Admins Angebotsentwürfe für einen Kunden zusammen, archivieren sie als nummerierte PDF-Angebote und lassen Kunden sie annehmen oder ablehnen. Angenommene Angebote richten je nach Zeilentyp Abonnements, Projekte und Rechnungen ein.

## Begriffe

- **Archivieren** (Angebot) – einen Entwurf abschließen: Nummer, eingefrorene Preise und Bedingungen, PDF (nicht dasselbe wie die Rechnungsausstellung). Standardmäßig wird das Angebot im selben Schritt an den Kunden gesendet; es lässt sich aber auch ohne Versand archivieren.
- **Senden** – das Angebots-PDF dem Kunden zustellen: per E-Mail beim Archivieren oder, bei einem ohne Versand archivierten Angebot, später per E-Mail, als physischer Brief oder als außerhalb von Decabill versendet markiert (`sentAt` erfasst, wann, `sentVia`, auf welchem Weg). Wie Rechnungen sind archivierte Angebote in jedem Fall im Kundenkonto sichtbar.
- **Ausstehend** – Status `archived`, versendet, nicht abgelaufen, wartet auf eine Aktion des Kunden.
- **Verlauf** – angenommene, abgelehnte, abgelaufene oder widerrufene Angebote.

Angebotsnummern folgen dem Muster `OFF-{year}-{nnnnn}` (siehe [Nummernkreise](./numbering.md)).

## Lebenszyklus

Siehe auch das [Sequenzdiagramm zum Angebotslebenszyklus](../offers-lifecycle.mmd).

| Status     | Bedeutung                                                                 |
| ---------- | ------------------------------------------------------------------------- |
| `draft`    | Von Admins bearbeitbar; für den Kunden nicht sichtbar                     |
| `archived` | Abgeschlossen; PDF gespeichert; für den Kunden sichtbar; kann ablaufen    |
| `accepted` | Vom Kunden angenommen (oder von einem Admin erfasst); die Erfüllung läuft |
| `declined` | Vom Kunden abgelehnt (oder von einem Admin erfasst)                       |
| `expired`  | `expires_at` überschritten, während das Angebot noch archiviert war       |
| `revoked`  | Von einem Admin aus `draft` oder `archived` widerrufen                    |

Ein Widerruf ist nur in `draft` oder `archived` möglich. Endzustände lassen sich nicht widerrufen.

### Abschließen und senden

Vor dem Archivieren (Zeilenaktion oder Massenaktion **Archivieren**) fragt die Console, ob das Angebot sofort gesendet werden soll (standardmäßig aktiviert) und ob der Kunde bei Ablauf eine E-Mail erhalten soll (standardmäßig aktiviert). Ein ohne Versand archiviertes Angebot erscheint als **Antwort ausstehend (nicht gesendet)**; wie eine stillschweigend ausgestellte Rechnung ist es trotzdem im Kundenkonto sichtbar und kann dort angenommen werden, nur die Zustellung wird zurückgehalten.

Ein nicht gesendetes Angebot lässt sich später über einen von drei Kanälen zustellen (Zeilenmenü oder Vorschau):

| Kanal    | Endpunkt                                      | Was passiert                                                                                                                                                                    |
| -------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `email`  | `POST /admin/billing/offers/{id}/send`        | Gespoolt: Das Angebots-PDF wird per E-Mail versendet                                                                                                                            |
| `letter` | `POST /admin/billing/offers/{id}/send-letter` | Gespoolt: Der Postdienstleister des Mandanten druckt und verschickt das PDF (siehe [Postversand](./postal-delivery.md)); PAT-Scope `letters:admin` zusätzlich zu `offers:admin` |
| `manual` | `POST /admin/billing/offers/{id}/mark-sent`   | Es wird nichts gesendet: Erfasst, dass das Angebot auf anderem Weg versendet wurde; optionaler Body `{ "sentAt": "<ISO date>" }`                                                |

E-Mail- und Briefversand laufen als `document.send`-Jobs des [Spoolers](./spooler.md). Das Angebot gilt als gesendet, sobald der Request zurückkehrt (`sentAt` und `sentVia` werden atomar reserviert, sodass gleichzeitige Klicks nur einmal senden und ein zweiter Versand abgelehnt wird); die Antwort enthält `spoolJobId`. Schlägt der Job endgültig fehl oder wird er abgebrochen, wird das Angebot freigegeben und erscheint wieder als nicht gesendet; bei Briefen kann auch der spätere Status des Dienstleisters es freigeben (siehe [Postversand](./postal-delivery.md#lebenszyklus-eines-briefs)).

Der Versand wird abgelehnt (400, nichts ändert sich) bei Angeboten, die bereits gesendet wurden, nicht mehr archiviert oder abgelaufen sind, und je nach Kanal, wenn der Kunde keine Rechnungs-E-Mail-Adresse hat (E-Mail) oder der Postversand nicht konfiguriert ist, der Aussteller unvollständig ist oder das Abrechnungsprofil des Kunden keine vollständige Postanschrift enthält (Brief). „Als versendet markieren“ setzt nur ein archiviertes, nicht gesendetes Angebot voraus; `sentAt` ist standardmäßig der aktuelle Zeitpunkt und darf weder in der Zukunft noch vor dem Tag der Archivierung liegen. Audit-Einträge: `offer.send` / `offer.send_letter`, sobald der gespoolte Versand stattgefunden hat, `offer.mark_sent` für manuelle Versendungen.

### Annahme oder Ablehnung für den Kunden erfassen

Ein Angebot, das nicht über das System versendet wurde, hat den Kunden in der Regel auf anderem Weg erreicht; daher können Admins die Antwort des Kunden erfassen: **Annehmen** und **Ablehnen** (Zeilenmenü oder Vorschau) gelten für genau die Angebote, die der Kunde in seinem Konto beantworten könnte, ob versendet oder nicht: Annehmen, solange das Angebot archiviert und nicht abgelaufen ist, Ablehnen, solange es archiviert ist. Beide führen dieselben Prüfungen und dieselbe Erfüllung aus wie der Weg über den Kunden (Annehmen erfordert zusätzlich ein vollständiges Kundenprofil). Die Statusänderung wird atomar reserviert, sodass bei gleichzeitiger Antwort von Kunde und Admin (oder bei einem Doppelklick) das Angebot nur einmal erfüllt wird; die unterlegene Anfrage erhält 400.

Der Annahmedialog fragt, ob die Annahmebestätigung per E-Mail gesendet werden soll und ob die durch die Annahme ausgestellten Rechnungen sofort per E-Mail gesendet werden sollen (beides standardmäßig aktiviert; zurückgehaltene Rechnungen lassen sich später aus den Rechnungen senden). Abonnements, die aus Tarifzeilen entstehen, senden in jedem Fall ihre üblichen Abonnement-E-Mails. Der Ablehnungsdialog fragt, ob eine Ablehnungsbestätigung per E-Mail gesendet werden soll (standardmäßig aktiviert); lehnt ein Kunde in seinem Konto ab, erhält er keine E-Mail. Das Audit-Log erfasst diese Antworten mit `recordedByAdmin`, dem Admin-Benutzer und der gewählten Benachrichtigung.

Beim Widerrufen fragt die Console wie beim Stornieren einer Rechnung, ob der Kunde benachrichtigt werden soll: Das Kontrollkästchen ist standardmäßig aktiviert, wenn das Angebot gesendet wurde, andernfalls deaktiviert (Massenwiderruf: aktiviert). Die Ablauf-E-Mail folgt der beim Archivieren getroffenen Wahl. Angebote, die vor Einführung dieser Option archiviert wurden, behalten ihr bisheriges Verhalten (gesendet, keine Ablauf-E-Mail).

## Zeilentypen

| Typ                | Bei Annahme                                                                                                            |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `standard`         | Rechnungsposition oder offener Posten (je nach Angebots-Kennzeichen)                                                   |
| `article`          | Wie `standard`, zusätzlich eine Entnahmeanforderung im Lager für Artikel und Menge der Zeile ([Lager](./inventory.md)) |
| `project_template` | Legt aus dem gespeicherten Vorlagen-Payload ein Kundenprojekt an                                                       |
| `plan_template`    | Legt ein Abonnement aus vorbereiteten Tarif- und Add-on-Snapshots an                                                   |

Abonnements und offene Posten werden in der Abrechnungswährung des Kunden abgerechnet (EUR, sofern der Kunde keine andere hat). `plan_template`-Zeilen und `billToOpenPositions` sind daher nur erlaubt, wenn die Angebotswährung der Abrechnungswährung des Kunden entspricht (`CustomerCurrencyService.resolve`); andernfalls antworten Anlegen, Aktualisieren, Abschließen (Archivieren) und Senden mit 400 und dem Grund, und die Console deaktiviert beide Optionen (mit Hinweis) für solche Angebote. Die Erfüllung prüft erneut und lässt die Zeile fehlschlagen, statt ein Abonnement oder einen offenen Posten in der falschen Währung anzulegen. Tarifvorlagenzeilen eines Angebots in einer anderen Währung als EUR werden in dieser Währung bepreist (Tarif + Add-ons, wie die Preisvorschau für Kunden; `pricingSnapshot` enthält zusätzlich `currency` und `periodUnitPriceNet`), und das bei der Erfüllung angelegte Abonnement rechnet den angenommenen Zeilenpreis in dieser Währung ab (auch offene Posten aus dem Angebot tragen ihn). EUR-Angebote verhalten sich wie bisher. Standard-, Artikel- und Projektzeilen von Angeboten in beliebiger Währung werden mit einer Rechnung in der Angebotswährung abgerechnet.

### Preisgestaltung von Projektvorlagen

Ein `project_template`-Payload enthält den `hourlyRateNet` des Projekts, optionale `targetHours` und ein `pricingModel`:

| `pricingModel`      | Betrag der Angebotszeile                  | Angelegtes Projekt                                             |
| ------------------- | ----------------------------------------- | -------------------------------------------------------------- |
| `hourly` (Standard) | `targetHours` (sonst 1) × `hourlyRateNet` | Stundenweise abgerechnet, unbegrenzt                           |
| `capped`            | `priceLimitNet` (Höchstpreis), Menge 1    | Stundenweise abgerechnet, Summe übersteigt nie `priceLimitNet` |
| `fixed`             | `priceLimitNet` (Festpreis), Menge 1      | Zum Festpreis abgerechnet (auf einmal oder in Raten)           |

`priceLimitNet` ist für `capped` und `fixed` erforderlich. Beide Werte werden im Vorlagen-Payload gespeichert und auf das bei der Annahme angelegte Projekt angewendet (siehe [Projekte](./projects.md#preismodelle)).

Tarifvorlagenzeilen speichern beim Sichern des Entwurfs über `SubscriptionOrderPreparationService` verschlüsselte GCM-Snapshots (`effectiveConfigSnapshot`, `addonConfigsSnapshot`).

Ein optionales `scheduledAt` verschiebt die Erfüllung in einen BullMQ-Job.

## Admin-API

Basispfad: `/admin/billing/offers` – Scope `offers:admin`.

- Liste mit Seitenumbruch und `?search=` (OpenSearch mit PostgreSQL-ILIKE als Fallback)
- `GET /statistics` – Pipeline-Kennzahlen (nicht der Rechnungsumsatz)
- CRUD für Entwürfe, `POST :id/archive` (`{ notifyCustomer?, notifyOnExpiry? }`, beide standardmäßig `true`), `POST :id/send`, `POST :id/send-letter` (zusätzlich `letters:admin`), `POST :id/mark-sent` (`{ sentAt? }`), `POST :id/revoke` (`{ notifyCustomer? }`, Standard `true`)
- `POST :id/accept` (`{ notifyCustomer?, notifyInvoices? }`, beide standardmäßig `true`), `POST :id/decline` (`{ notifyCustomer? }`, Standard `true`): die Antwort des Kunden erfassen
- Listeneinträge und Details enthalten `sentAt`, `sentVia` (`email`, `letter`, `manual`; null, solange nicht gesendet), `canSend`, `notifyOnExpiry`, `canAccept` und `canDecline`
- `GET :id/pdf`, `GET :id/audit-logs`

## Kunden-API

Basispfad: `/offers` – Scopes `offers:read`; Annehmen und Ablehnen erfordern zusätzlich `offers:write`. Das Annehmen wird abgelehnt (403), solange die Bestellsperre des Mahnwesens des Mandanten für den Kunden gilt (siehe [Mahnwesen und Inkasso](./dunning.md#bestellsperre-und-service-sperre)); Admins können eine Annahme trotzdem erfassen.

- `GET /summary` – Anzahl ausstehender Angebote und Anzahl im Verlauf
- `GET /pending`, `GET /history` – vollständige Listen mit optionalem `?search=`
- `GET /:id`, `GET /:id/pdf`
- `POST /:id/accept`, `POST /:id/decline`

## Erfüllung

`OfferFulfillmentService` läuft bei der Annahme synchron für sofortige Zeilen und über BullMQ-Jobs `offer-fulfillment` für geplante Zeilen. Er kann aufrufen:

- `SubscriptionService.createSubscriptionFromPrepared()`
- `ProjectsAdminService.create()`
- `InvoiceIssuanceService` oder die Erfassung offener Posten, wenn `billToOpenPositions` true ist

Angelegte Rechnungen können auf `offer_id` verweisen.

## PDF und E-Rechnung

Angebots-PDFs folgen dem Rechnungslayout (`offer-pdf.template.html`). Das eingebettete ZUGFeRD verwendet den Dokumenttyp **325 (Proformarechnung)** ohne Zahlungsmittel: EN 16931 kennt keinen Code für Angebote (BR-CL-01), und 330 bedeutet „Angebotsanfrage“.

Angebote enthalten optionale Zahlungs- und Lieferbedingungen (Angebotseditor; leer = globaler Standard). Sie werden beim Archivieren eingefroren, auf das PDF gedruckt, in das XML eingebettet und in die bei der Annahme erstellte Rechnung übernommen. Siehe [Zahlungs- und Lieferbedingungen](./document-terms.md).

Angebote können außerdem einen optionalen Freitext-Hinweis enthalten (Angebotseditor), der auf das PDF gedruckt und als Dokumenthinweis (BT-22) eingebettet wird. Anders als die Bedingungen wird der Hinweis nicht in die Rechnung übernommen. Siehe [Dokumentnotizen](./document-notes.md).

## Benachrichtigungen und E-Mail

Webhook-Events: `offer.created`, `offer.updated` (Entwurf bearbeitet), `offer.deleted` (Entwurf gelöscht; `offerId`, `offerNumber`), `offer.sent` (per E-Mail, als Brief gesendet oder als versendet markiert; `channel`, `sentAt`, `spoolJobId`), `offer.archived`, `offer.revoked`, `offer.accepted`, `offer.declined`, `offer.expired`, `offer.line.fulfilled`, `offer.line.fulfillment_failed`.

| Event            | E-Mail-Vorlage                | Anhang       | Gesendet, wenn                                                  |
| ---------------- | ----------------------------- | ------------ | --------------------------------------------------------------- |
| `offer.archived` | `offer-archived`              | Angebots-PDF | Mit Benachrichtigung archiviert oder später per E-Mail gesendet |
| `offer.accepted` | `offer-accepted-confirmation` | Nein         | Kunde hat angenommen oder ein Admin hat es erfasst              |
| `offer.declined` | `offer-declined-confirmation` | Nein         | Ein Admin hat eine Ablehnung mit Benachrichtigung erfasst       |
| `offer.revoked`  | `offer-revoked`               | Nein         | Mit Benachrichtigung widerrufen                                 |
| `offer.expired`  | `offer-expired`               | Nein         | Abgelaufen, mit Ablaufbenachrichtigung archiviert               |

Der Webhook `offer.archived` wird beim Archivieren ausgelöst, unabhängig davon, ob das Angebot an den Kunden gesendet wurde.

## Suche

Angebote werden im OpenSearch-Index der Abrechnung (`entityType: offers`) mit den Feldern `offerNumber`, `status`, `userEmail`, `userId`, `id` indexiert. Die Neuindexierung läuft über den Standard-Koordinator für die Neuindexierung der Abrechnungssuche.

## Audit

Angebotsbezogene Audit-Einträge verwenden `offer_id` in `billing_audit_logs`. Vorbereitung und Erfüllung auf Zeilenebene erzeugen eigene Audit-Zeilen.

## Oberfläche

- Kunde: `/offers` – zweispaltiges Layout mit ausstehenden Angeboten und Verlauf (wie bei Rechnungen)
- Admin: `/administration/offers` – Liste mit Batch-Prefetch, Statistikspalte, CRUD-Modals mit Zeileneditor

## Weiterführende Dokumentation

- [Rechnungen](./invoices.md)
- [Abonnements](./subscriptions.md)
- [Projekte](./projects.md)
- [Postversand](./postal-delivery.md)
- [Spooler](./spooler.md)
- [Nummernkreise](./numbering.md)
- [Webhooks](./webhooks.md)
- [E-Mail-Benachrichtigungen](./email-notifications.md)
- [Suchindizes](./search-indexes.md)
- [Kundenprofile](./customer-profiles.md)
