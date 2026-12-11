<!-- nav: Versandkosten -->

# Versandkosten

Versandkosten für Waren: Zielzonen mit Gewichtsstaffeln, berechnet bei Warenbestellungen und bei Tarifen, die Waren versenden, besteuert wie die Waren, auf ein eigenes Erlöskonto gebucht und beim gesetzlichen Widerruf erstattet. Administratoren können erfassen, was eine Sendung tatsächlich gekostet hat (Frachtkosten), um sie in der Kostenrechnung zu berücksichtigen.

## Konfiguration

Administratoren und Manager verwalten die Zonen unter **Administration → Sendungen → Versandzonen** (`/administration/shipments/zones`, Scope `inventory:admin`).

| Feld                         | Bedeutung                                                                                                                                                |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name                         | Wird im Warenkorb und im Audit-Log angezeigt                                                                                                             |
| Länder                       | Codes nach ISO 3166-1 alpha-2; jedes Land gehört zu höchstens einer Zone                                                                                 |
| Währung                      | Basiswährung der Tarife und der Grenze für versandkostenfreie Lieferung                                                                                  |
| Versandkostenfrei ab (netto) | Nettowarenwert, ab dem der Versand kostenlos ist; leer: nie kostenlos                                                                                    |
| Aktiv                        | Inaktive Zonen werden ignoriert                                                                                                                          |
| Tarife (Gewichtsstaffeln)    | Bis zu einem Gesamtgewicht (kg; leer: jedes Gewicht) und ein Nettopreis; höchstens 50 pro Zone, eindeutige Gewichte, höchstens eine Staffel ohne Gewicht |

Tarife und die Grenze für versandkostenfreie Lieferung können feste Beträge in anderen Währungen enthalten (`billing_catalog_prices`, Ziele `shipping_rate` und `shipping_zone`; EUR ist zulässig, wenn die Zone eine andere Währung verwendet). Sie werden wie andere Katalogpreise direkt unter dem Tarif bzw. der Grenze bearbeitet. Jede andere Währung wird wie bei Artikelpreisen zum EZB-Tageskurs umgerechnet.

**Ohne aktive Zone werden keine Versandkosten berechnet** (Mandanten, die keine Versandkosten nutzen, arbeiten wie bisher weiter). Sobald eine Zone existiert, werden Waren nur noch in die Länder versandt, die die aktiven Zonen abdecken.

## Berechnung

Eine Berechnung berücksichtigt das Zielland (die Lieferadresse), das Gesamtgewicht der Waren (Artikel-`weightKg` × Menge; Artikel ohne Gewicht zählen als 0) und ihren Nettowert:

1. Keine aktive Zone: keine Kosten.
2. Keine Zone für das Land: Die Waren können dorthin nicht bestellt werden („We do not ship goods to this country“).
3. Warenwert in der Bestellwährung erreicht oder überschreitet die Grenze der Zone für versandkostenfreie Lieferung (fester Betrag für diese Währung, sonst zum EZB-Kurs umgerechnet): kostenlos.
4. Andernfalls gilt die kleinste Staffel, deren Höchstgewicht das Gewicht abdeckt (die offene Staffel zuletzt); Waren, die schwerer als jede Staffel sind, können nicht bestellt werden.
5. Der Preis in der Bestellwährung: die Zonenwährung, ein expliziter Währungspreis, sonst der EZB-Kurs (ohne Kurs: derzeit nicht bestellbar).

## Wo berechnet wird

| Komponente                 | Berechnung                                                                                                                                                                                                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Waren-(Artikel-)Bestellung | Wird bei der Bestellung berechnet und an der Bestellung eingefroren (`shippingNet`); wird bei der Rechnungsstellung der Bestellung als Rechnungsposition(en) `Shipping` abgerechnet (auch wenn eine Nachbestellung später erfüllt wird). Aktionen rabattieren nie Versandkosten. |
| Tarif, der Waren versendet | Wird aus den Artikeln des Tarifs berechnet (Gewicht; Warenwert zu ihren Shop-Preisen); wird einmal pro Abonnement auf dessen nächster Rechnung berechnet, wenn es aktiv wird (bestellt, bestätigt oder aus einer Nachbestellung erfüllt), als einmalige Gebühr                   |
| Warenkorb und Checkout     | Eine Gebühr für alle Warenpositionen (eine Warenbestellung) plus eine pro Tarif, der Waren versendet, an die gewählte Lieferadresse (sonst die Standardadresse). Die Summen zeigen sie zwischen Rabatt und Zwischensumme („Kostenlos“ ab der Grenze)                             |

Der Bestellablauf zeigt die Versandkosten, bevor etwas im Warenkorb liegt (`GET /shop/shipping-preview`, Scope `catalog:read`, mit dem eigenen Warenkorb und den eigenen Adressen des Aufrufers): Der Artikelkatalog nennt die Bedingungen der Zone („Shipping to Germany from 4.95 (net), free from 50.00 (net)“), die Artikeldetails die Kosten für die gewählte Menge zusammen mit den Waren, die bereits im Warenkorb liegen, und was bis zum kostenlosen Versand noch fehlt (das Hinzufügen ist gesperrt, wenn die Waren nicht versendet werden können), und der Bestellassistent für Tarife zeigt die Versandkosten des Tarifs in jedem Schritt unter den Summen. Ohne Lieferadresse weist er darauf hin, dass die Versandkosten mit ihr berechnet werden.

Positionen, deren Waren nicht an die Adresse versendet werden können, werden im Warenkorb mit Begründung als nicht verfügbar markiert; die Bestell-Endpoints lehnen sie auf dieselbe Weise ab.

## Steuer, Buchhaltung und Controlling

- **Die Umsatzsteuer folgt den Waren.** Warenbestellungen: Die Kosten werden anteilig nach Nettowert auf die Steuerkategorien der Waren aufgeteilt (Rundungsdifferenzen beim größten Anteil), eine Rechnungsposition pro Kategorie. Tarife: die Steuerkategorie des Tarifs (der Tarif ist die Hauptleistung).
- Rechnungspositionen haben `line_kind = shipping`.
- **Erlöskonto:** Bei inländischer Umsatzsteuer werden Versandpositionen auf das in der Mandanteneinstellung `BILLING_SHIPPING_REVENUE_ACCOUNT` hinterlegte Konto gebucht (Journal und DATEV-Export), sofern es ein aktives Konto ist; andernfalls wie die Waren (Erlöskonto ihres Steuerschlüssels). Rechnungen mit Reverse Charge, OSS und an Drittländer behalten ihre besonderen Konten.
- **Kostenstellen:** Versandpositionen folgen den Waren: der Kostenstelle des Tarifs (Abonnements) bzw. des Artikels der größten Warenposition (Warenbestellungen), sonst der Standardkostenstelle des Mandanten.
- **Gesetzlicher Widerruf:** Bei Warenbestellungen wird die gesamte Rechnung einschließlich Versand gutgeschrieben oder storniert. Tarife: Noch nicht abgerechnete Versandkosten entfallen; bereits abgerechnete werden gutgeschrieben (Gutschrift pro Steuersatz, Zahlung wie bei Warenbestellungen erstattet).

## Frachtkosten pro Sendung

Unter **Administration → Sendungen** erfasst die Zeilenaktion **Frachtkosten**, was der Zustelldienst berechnet hat (netto, Währung, optional Kostenstelle), in jedem Status. Das dient nur dem Controlling: Das Kostenstellen-Ledger bucht den Betrag als Aufwand (Quelle `shipment_carrier_cost`) auf die explizite Kostenstelle, sonst auf die des Tarifs oder Artikels der ersten Waren der Sendung, sonst auf die Standardkostenstelle des Mandanten. Jede Änderung storniert die vorherige Buchung. Die Rechnung des Versanddienstleisters selbst wird weiterhin als Lieferantenrechnung erfasst (Buchhaltung).

## API

| Endpoint                                            | Scope             | Zweck                                                               |
| --------------------------------------------------- | ----------------- | ------------------------------------------------------------------- |
| `GET/POST /admin/billing/shipping-zones`            | `inventory:admin` | Zonen auflisten und anlegen                                         |
| `GET/PUT/DELETE /admin/billing/shipping-zones/{id}` | `inventory:admin` | Zonen lesen, ersetzen (mit Tarifen) und löschen                     |
| `POST /admin/billing/shipments/{id}/carrier-cost`   | `inventory:admin` | Frachtkosten setzen oder entfernen                                  |
| `GET /shop/shipping-preview`                        | `catalog:read`    | Versandkosten vor der Bestellung (Artikel mit Warenkorb oder Tarif) |

Antworten: Artikelbestellungen enthalten `shippingNet`; Warenkorbsummen `shippingNet` und `shippingFree`; Admin-Sendungen `carrierCostNet`, `carrierCostCurrency`, `carrierCostCenterId`.
