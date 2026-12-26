<!-- nav: Aktionen -->

# Aktionen

Mit den Aktionen von Decabill legen Mandanten Aktionscodes fest, die Kunden für Abonnements und Bestellungen von Shop-Artikeln einlösen. Die Vorteile werden bei der Rechnungserstellung automatisch angewendet.

## Mandantenisolation

- Jede Aktion gehört zu einem Mandanten (`tenant_id` in `billing_promotions`).
- Codes sind pro Mandant eindeutig: `(tenant_id, code)`.
- Alle Admin- und Kunden-APIs ermitteln Aktionen im Kontext des Headers `X-Tenant`.

## Vorteilsarten

| Typ                    | Verhalten                                                                                                                                                                                 | Tarife | Artikel |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------- |
| `fixed_amount_net`     | Geldgutschrift, die über mehrere Rechnungen verrechnet wird, bis sie aufgebraucht ist (Artikelbestellungen: einmalig auf der Rechnung der Bestellung)                                     | ja     | ja      |
| `free_days`            | Erlässt Kosten, die sich mit dem Vorteilszeitraum überschneiden (anteilig)                                                                                                                | ja     | nein    |
| `free_billing_periods` | Erlässt die vollständigen Abonnementkosten für N Abrechnungszeiträume (eine Rechnung über mehrere Zeiträume verbraucht mehrere; ein auf zwei Rechnungen verteilter Zeitraum zählt einmal) | ja     | nein    |
| `percentage`           | Prozentrabatt: pro Abrechnungszeitraum für N Zeiträume oder für die gesamte Laufzeit (Artikelbestellungen: einmalig auf die Positionen)                                                   | ja     | ja      |

### Prozentrabatt

Die `advantageConfig` einer Prozentaktion lautet `{ percent, billingPeriods, maxDiscountNet }`:

- `percent`: größer als 0 und höchstens 100.
- `billingPeriods`: nur für Abonnements; die Anzahl der Abrechnungszeiträume, für die der Rabatt gilt (wird in `remaining_billing_periods` heruntergezählt und ist bei 0 aufgebraucht). Leer (`null`) = die gesamte Laufzeit des Abonnements.
- `maxDiscountNet`: optionale Obergrenze des Rabatts pro Rechnung (netto, EUR). Andere Währungen verwenden die zum EZB-Kurs des Einlösungstags umgerechnete Obergrenze; ohne Kurs entfällt der Rabatt für diese Rechnung, und der Zeitraum wird nicht verbraucht.

Bei Abonnements gilt der Prozentsatz für die Kosten des Zeitraums (Tarifpreis pro Abrechnungszeitraum, dieselbe Basis, die kostenlose Abrechnungszeiträume erlassen) einschließlich der gebuchten Add-ons, begrenzt pro Rechnung und nie höher als die Kosten. Das gilt für jede Rechnung des Abonnements, egal ob der Abrechnungslauf oder ein Admin sie erstellt. Rabatte sind ganze kleinste Einheiten der Rechnungswährung (Cent oder ganze Yen). Bei Artikelbestellungen gibt es einmalig X % Rabatt auf die abgedeckten Positionen.

## Währungen

`advantageConfig.amountNet` einer Festbetragsaktion ist in EUR angegeben. Für andere Währungen kann der Admin explizite Beträge festlegen (`prices: [{ currency, amount }]` beim Anlegen / Aktualisieren; nur für Festbeträge, 400 bei anderen Typen; beim Wechsel zu einem anderen Typ werden sie entfernt). Andernfalls wird der Betrag zum EZB-Tageskurs aus EUR abgeleitet. Admin-Antworten enthalten `prices` und `currencyPrices`. Kostenlose Tage und kostenlose Abrechnungszeiträume haben keine Währung; bei Prozentaktionen wird nur die optionale Obergrenze umgerechnet.

- **Validierung** antwortet in der Währung, in der der Code eingelöst würde (die Währung des Abonnements, sonst die Abrechnungswährung des Kunden; standardmäßig EUR): `amountNet`, `currency` und `advantageSummary` verwenden diesen Betrag. Ohne expliziten Betrag und ohne Kurs wird der Code mit einer klaren Meldung als ungültig beantwortet.
- **Einlösung** bindet die Gutschrift an diese Währung: `currency` und `remaining_amount_net` der Einlösung sind in der Währung des Abonnements. `POST /promotions/redeem` akzeptiert die validierte `currency`; eine abweichende Abonnementwährung wird mit 400 abgelehnt.
- **Anwendung** rechnet Gutschriften nie um: Eine Festbetragseinlösung wird nur auf Kosten in ihrer eigenen Währung angewendet.

## Produktbezug

Eine Aktion hat einen Tarifbezug und einen Artikelbezug, jeweils `all`, `selected` oder `none`:

| Feld                                    | Werte und Standard                                                                                                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `planScope` + `applicablePlanIds`       | `all` (Standard), `selected` (die aufgeführten Tarife, mindestens einer) oder `none`. Bei Requests ohne `planScope` wird der Wert aus `applicablePlanIds` abgeleitet: leer oder fehlend = `all`. |
| `articleScope` + `applicableArticleIds` | `none` (Standard), `all` (alle Shop-Artikel) oder `selected` (die aufgeführten Lagerartikel, mindestens einer; unbekannte IDs werden abgelehnt).                                                 |

- Bestehende Aktionen behalten ihr Verhalten: Eine Tarifliste wurde zu `selected`, keine Liste zu `all`, und der Artikelbezug ist `none`. So gelten bestehende Codes nicht plötzlich auch für Artikel.
- Nur `fixed_amount_net` und `percentage` können für Artikel gelten; kostenlose Tage und kostenlose Abrechnungszeiträume gelten nur für Tarife (400, wenn der Artikelbezug nicht `none` ist).
- Tarif- und Artikelbezug dürfen nicht beide `none` sein.

## Berechtigung für Abonnements

| Wert       | Einlösestellen                   |
| ---------- | -------------------------------- |
| `new`      | Nur bei der Abonnementbestellung |
| `existing` | Nur auf der Seite `/promotions`  |
| `both`     | An beiden Stellen (Standard)     |

## Ablauf für Kunden

1. **Validieren** `POST /promotions/validate` simuliert die Einlösung (ohne Schreibvorgänge). Prozentcodes antworten mit `percent`, `periods` (befristete Rabatte) und `maxDiscountNet` in der Kundenwährung (Codes mit Obergrenze).
2. **Einlösen** `POST /promotions/redeem` speichert eine aktive Einlösung, die mit einem Abonnement verknüpft ist.
3. **Bestellen** Ein optionaler `promotionCode` bei `POST /subscriptions` wird nach dem Anlegen des Abonnements mit dem Kontext `new` eingelöst.
4. **Checkout des Warenkorbs** Der Kunde gibt auf der Checkout-Seite einen Code ein; der Server ordnet ihn jeder Warenkorbposition zu, für die er gilt (Warenkorbpositionen sind neue Bestellungen, daher gelten Codes nur für `existing` für keine von ihnen und lassen sich nicht auf Artikel beschränken; Artikelpositionen benötigen den Artikelbezug). Jede Position trägt höchstens einen Code. Der Checkout löst den Code pro angelegtem Abonnement und einmal für die Artikelbestellung ein. Siehe [Warenkorb und Kasse](./cart-and-checkout.md).

## Artikelbestellungen

- Ein für eine Artikelbestellung eingelöster Code ist eine Einlösung an der Bestellung (`article_order_id`, mit den abgedeckten `article_ids`). Eine Bestellung kann mehrere Einlösungen tragen, eine pro unterschiedlichem Code, und jede rabattiert nur ihre eigenen Positionen.
- Codes werden direkt nach dem Speichern der Bestellung und vor der sofortigen Bestätigung eingelöst; Bestellungen in Nachbestellung behalten ihre Codes, bis die Nachbestellung erfüllt und in Rechnung gestellt ist. Ein Code, der sich nicht mehr einlösen lässt (Limit zwischenzeitlich erreicht), lässt die Bestellung nicht scheitern: Sie wird ohne diesen Rabatt aufgegeben, und das Checkout-Ergebnis weist darauf hin.
- Der Rabatt wird einmalig auf der Rechnung der Bestellung angewendet: Festbeträge werden anteilig auf die abgedeckten Positionen verteilt (begrenzt auf deren Nettobetrag), Prozentrabatte nehmen den Prozentsatz jeder abgedeckten Position (die Summe begrenzt durch das Maximum pro Rechnung). Rabatte werden pro Steuerkategorie zu negativen Rechnungspositionen zusammengefasst. Danach ist die Einlösung verbraucht (einschließlich verbleibender Gutschrift).
- Die `totalNet` der Bestellung bleibt der unrabattierte Nettobetrag ihrer Positionen; die Rechnung enthält den Rabatt.
- Wird die Rechnung storniert oder ein Entwurf verworfen, der nicht ausgestellt werden konnte, wird der Rabatt zurückgegeben; Stornieren oder Ablehnen der Bestellung storniert ihre Einlösungen.

## Integration in die Abrechnung

- `PromotionApplicationService` läuft bei der Rechnungserstellung, bevor die Summen feststehen.
- Rechnungen werden ausgestellt, wenn die Rohkosten ≥ 0,01 € betragen, selbst wenn Aktionen den Saldo auf null reduzieren.
- Aktionsrechnungen mit Nullsaldo werden sofort als **bezahlt** markiert. Es sind reguläre Rechnungen (E-Rechnungs-Typcode **380**), bei denen der volle Betrag als vorausbezahlt ausgewiesen ist (`TotalPrepaidAmount`) und nichts fällig ist.

## Webhooks

`promotion.created`, `promotion.updated` und `promotion.deactivated` (die Admin-Löschroute deaktiviert) enthalten die Metadaten der Aktion (einschließlich `planScope`, `applicablePlanIds`, `articleScope` und `applicableArticleIds`), aber keine Beschreibung und keine Vorteilskonfiguration. `promotion.redemption.created` wird ausgelöst, nachdem eine Einlösung gespeichert wurde (`promotionId`, `redemptionId`, `subscriptionId` oder `articleOrderId` (das jeweils andere ist `null`), `code`, `userId`, `currency`; der Kunde ist der Client). Siehe [Webhooks](./webhooks.md).

## Weiterführende Dokumentation

- [Rechnungen](./invoices.md) Aktionsrechnungen mit Nullsaldo
- [Abonnements](./subscriptions.md) Aktionscode bei der Bestellung
- [Warenkorb und Kasse](./cart-and-checkout.md) Ein Code pro Warenkorbposition, beim Checkout angewendet
- [Shop und Bestellungen](./shop-and-orders.md) Artikelbestellungen
- [Mandantenfähigkeit](./multi-tenancy.md) mandantenbezogene Kataloge
