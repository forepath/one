<!-- nav: Shop und Bestellungen -->

# Shop und Bestellungen

Kunden bestellen in der Billing Console zwei Arten von Produkten:

- **Tarife** werden zu Abonnements. Sie werden pro Intervall oder einmalig abgerechnet und können einen Service bereitstellen.
- **Shop-Artikel** sind physische Waren aus dem Lager. Sie werden als **Artikelbestellungen** gekauft.

Beides läuft über eine gemeinsame Seite **Bestellungen** (`/orders`) mit den Tabs **Abonnements**, **Waren** (Artikelbestellungen), **Rückstände** und **Sendungen**. Die Seite behält den bisherigen Bestellablauf für Tarife bei und ergänzt einen Bestellablauf im Stil eines Webshops für Artikel. Offene Entnahme- und Leihanforderungen reservieren Bestand, sodass Produkte, deren Artikel unter ihren Mindestbestand fallen würden, nicht mehr bestellt werden können. Stattdessen werden sie nachbestellt, sofern der Artikel das zulässt.

## Konzepte

| Konzept                                  | Wo                                                      | Hinweise                                                                                                                                                                                               |
| ---------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Einmaliges Intervall                     | `billing_service_plans.billing_interval_type = 'once'`  | Wird einmal im Voraus bei der Aktivierung berechnet, danach nie wieder; läuft bis zur Kündigung                                                                                                        |
| Bestellabwicklung                        | `order_handling` an Tarifen und Artikeln                | `instant` (Standard) oder `confirmation` (ein Administrator bestätigt oder lehnt jede Bestellung ab)                                                                                                   |
| Artikelmodus im Tarif                    | `billing_service_plans.inventory_articles[].mode`       | `per_period` (Standard, jede Periodenrechnung), `once` (eine Entnahme bei der Aktivierung), `lending` (eine Ausleihe bei der Aktivierung)                                                              |
| Art der Anforderung                      | `billing_inventory_withdrawal_requests.kind`            | `withdrawal` oder `lending`; das Annehmen einer Leihanforderung eröffnet eine Lagerausleihe für den Kunden                                                                                             |
| Reservierung                             | berechnet                                               | Offene Anforderungen und Positionen von Bestellungen, die auf Bestätigung warten, reservieren Bestand                                                                                                  |
| Mindestbestand                           | `billing_inventory_articles.minimum_stock`              | Verkaufsstopp-Grenze: `available = on hand − reserved`; ein Produkt ist bestellbar, solange `available − requested ≥ minimum stock` gilt                                                               |
| Nachbestellungen für Artikel             | `billing_inventory_articles.allow_backorders`           | Knappe Artikel, die Nachbestellungen zulassen, machen aus der Bestellung eine Nachbestellung, statt sie abzulehnen                                                                                     |
| Shop-Artikel                             | `billing_inventory_articles.shop_*`                     | Schalter `shop_enabled`, Titel, Beschreibung, Highlights, Spezifikationen, Höchstmenge pro Bestellung, Bilder (`billing_inventory_article_images`)                                                     |
| Tarifbilder                              | `billing_service_plan_images`                           | Bilder eines Tarifs für den Tarifkatalog (gleiche Regeln wie für Artikelbilder); ein Tarif ohne Bilder zeigt die des ersten enthaltenen Artikels mit Bildern                                           |
| Lieferadresse                            | `billing_customer_delivery_addresses`                   | Gespeicherte Adressen pro Kunde, eine davon ist die Standardadresse. Für die Bestellung von Artikeln und von Tarifen, die Artikel versenden, ist eine vollständige Standard-Lieferadresse erforderlich |
| Artikelbestellung                        | `billing_article_orders`, `billing_article_order_lines` | Nummeriert als `ORD-{year}-{nnnnn}`; Snapshot der Lieferadresse; Rechnung bei Bestätigung; eine Entnahmeanforderung pro Position                                                                       |
| Nachbestellungen bei Artikelbestellungen | `billing_article_orders.status = 'backordered'`         | Werden vom Job `article-order-backorder` erneut aufgegeben, die ältesten zuerst, sobald Bestand vorhanden ist; erscheinen neben den Nachbestellungen von Tarifen                                       |

## Einmalige Tarife

`once` ist ein fünftes Abrechnungsintervall neben `hour`, `day`, `month` und `year`. Ein einmaliger Tarif:

- wird genau einmal bei der Aktivierung berechnet (immer im Voraus) und hat kein nächstes Abrechnungsdatum;
- läuft, bis der Kunde kündigt; die Kündigung wird sofort wirksam und erstattet nichts (das gesetzliche Widerrufsrecht bleibt unberührt);
- setzt Intervallwert (`1`), Abrechnungstag, Kündigung zum Periodenende (`false`), Vorauszahlung (`true`), Mindestlaufzeit und Kündigungsfrist (`0`) sowie die tägliche Preisneuberechnung (`false`) zurück und blendet sie aus. Auch die API normalisiert diese Werte;
- bietet keine Add-ons und keine Nutzungszähler (Add-ons haben immer ein wiederkehrendes Intervall).

## Tarifartikel

Der Tarifeditor listet _Artikel pro Tarif_ mit einem von drei Modi:

| Modus                   | Ausgelöst                                             | Angenommen als                                              |
| ----------------------- | ----------------------------------------------------- | ----------------------------------------------------------- |
| Pro Abrechnungszeitraum | bei jeder ausgestellten Periodenrechnung (wie bisher) | Entnahme                                                    |
| Einmalig                | einmal, wenn das Abonnement aktiv wird                | Entnahme                                                    |
| Ausleihe                | einmal, wenn das Abonnement aktiv wird                | Ausleihe an den Kunden (offen, bis der Artikel zurückkommt) |

Anforderungen eines Abonnements tragen den Snapshot der Lieferadresse vom Zeitpunkt der Bestellung. Endet ein Abonnement, werden seine offenen Leihanforderungen storniert, während offene Entnahmen weiterhin versandt werden (sie sind bezahlt: Periodenrechnungen, einmalige Gebühren). Alles Offene wird storniert, wodurch die Reservierung freigegeben wird, wenn nichts behalten oder bezahlt wurde: bei einem gesetzlichen Widerruf (alle offenen Entnahmen des Abonnements, auch die früherer Perioden), bei einer gekündigten oder abgelehnten Bestellung, die auf Bestätigung wartete, oder bei einer Nachbestellung, deren Bereitstellung fehlgeschlagen ist. Das Fälligkeitsdatum der offenen Ausleihen wird auf das Enddatum gesetzt, sodass die Rückgabe in der Aufgabenzentrale als fällig erscheint.

## Verfügbarkeit

`reserved(article)` ist die Summe aus:

- offenen Entnahme- und Leihanforderungen (aus allen Quellen) und
- den Positionen von Artikelbestellungen sowie den Einmal-, Leih- und Erstperiodenartikeln von Abonnements, die auf Bestätigung warten.

Benötigt eine Bestellung `q` Einheiten eines Artikels, ist sie zulässig, wenn `on hand − reserved − q ≥ minimum stock` gilt (der Mindestbestand ist standardmäßig 0). Die Prüfung läuft unter einem Advisory Lock pro Mandant, sodass zwei parallele Bestellungen nicht beide die letzte Einheit erhalten können.

Kunden sehen einen Bestandsstatus (`in_stock`, `backorder`, `out_of_stock`) und die Menge, die sie gerade ab Lager kaufen können: `availableQuantity = max(0, on hand − reserved − minimum stock)` (Katalogartikel und Warenkorbpositionen, angezeigt als „12 Stk. verfügbar“) sowie `allowsBackorder`. Der Mindestbestand selbst, die Reservierungen und der physische Bestand bleiben intern.

Mengeneingaben (Artikeldetails, Warenkorb-Seitenleiste, Checkout-Seite) prüfen dagegen, bevor etwas gesendet wird: Nicht nachbestellbare Artikel lehnen eine größere Menge direkt bei der Eingabe ab („Nur 3 Stk. verfügbar.“, wobei bereits im Warenkorb liegende Mengen mitzählen); nachbestellbare Artikel akzeptieren sie und weisen darauf hin, dass die Bestellung nachbestellt wird. Der Server wendet dieselbe Regel an, wenn eine Warenkorbposition hinzugefügt oder erhöht wird (Verringern ist immer möglich).

## Währungen

Für Tarife und Artikel gilt dieselbe Regel: Ein Element hat eine Basiswährung; Kunden, die in einer anderen Währung abgerechnet werden, zahlen einen expliziten Preis für ihre Währung, sofern einer festgelegt ist, andernfalls den zum heutigen EZB-Kurs umgerechneten Basispreis.

- Tarife: `baseCurrency` (Standard EUR); siehe [Servicetypen und Tarife](./service-types-and-plans.md#preise-in-anderen-währungen).
- Artikel: `currency` ist die Basis von `salesPriceNet`; `prices` enthält explizite Preise in anderen Währungen (auch EUR). Der Shop listet jeden Shop-Artikel in der Abrechnungswährung des Kunden; Artikelbestellungen und ihre Rechnungen sind in dieser Währung. Ein Artikel ohne Preis in der Währung des Kunden (kein Wechselkurs) ist nicht kaufbar, bis ein Kurs vorliegt.

## Artikelbestellungen

1. Der Kunde öffnet **Bestellungen → Waren → Artikel bestellen**: den Katalog (Bilder, Beschreibung, Highlights, Spezifikationen, Preis, Bestandsstatus, verfügbare Menge; die Suche bleibt oben, während der Katalog scrollt) mit einer Detailansicht pro Artikel. **In den Warenkorb** legt die Menge in den [Warenkorb](./cart-and-checkout.md), in dem Artikel und Tarife gemeinsam bestellt werden: ein Checkout mit Lieferadresse, Aktionscodes und einer einzigen Zustimmung zu den Bedingungen (erfordert ein vollständiges Rechnungsprofil und eine Lieferadresse).
2. Die Bestellung wird wie folgt aufgegeben:
   - Alle Positionen sind verfügbar, und kein Artikel erfordert eine Bestätigung: Die Bestellung ist **bestätigt**. Die Rechnung wird sofort ausgestellt, und jede Position erzeugt eine Entnahmeanforderung (Quelle `order`) mit der Lieferadresse.
   - Ein Artikel erfordert eine Bestätigung: Die Bestellung **wartet auf Bestätigung**, und ihre Positionen reservieren Bestand. Ein Administrator bestätigt sie (was den obigen Schritt ausführt) oder lehnt sie ab (was die Reservierung freigibt).
   - Eine Position ist knapp, und jeder knappe Artikel lässt Nachbestellungen zu: Die Bestellung ist **nachbestellt** (der Warenkorb-Checkout wendet diese Regel immer an; API-Clients von `POST /article-orders` aktivieren sie mit `autoBackorder`). Der Job `article-order-backorder` (alle 5 Minuten, `ARTICLE_ORDER_BACKORDER_INTERVAL_MS`) gibt sie erneut auf, die ältesten zuerst, sobald jede Position vorrätig ist und der Kunde unter der Obergrenze unbestätigter Bestellungen liegt. Der Kunde kann sie stornieren. Der Warenkorb zeigt für jede Position den Bestandsstatus für die gewünschte Menge (`backorder`-Positionen werden nachbestellt).
   - Andernfalls wird die Bestellung abgelehnt (409).
3. Angenommene Anforderungen sind entnommene Waren; das Lager packt sie in [Sendungen](./shipments.md). Ist jede Position in einer versandten Sendung, wechselt die Bestellung zu **versandt**, und der Kunde verfolgt das Paket (Versanddienstleister, Sendungsnummer) unter **Bestellungen → Sendungen**. Eine abgelehnte Anforderung markiert die Bestellung als **teilweise abgelehnt**; die Gutschrift bleibt dann dem Administrator überlassen.

Ein Kunde hat höchstens 5 Bestellungen, die auf Bestätigung warten (Artikel- und Tarifbestellungen zusammen); das Limit wird unter der Reservierungssperre geprüft, sodass parallele Bestellungen es nicht überschreiten können. Schlägt eine Bestätigung fehl, nachdem die Rechnung ausgestellt wurde, bleibt die Bestellung mit dieser Rechnung ausstehend: Der Kunde kann sie nicht mehr stornieren, eine erneute Bestätigung verwendet die Rechnung wieder, und eine Ablehnung storniert die Rechnung.

Status: `pending_confirmation`, `backordered`, `confirmed`, `shipped`, `partially_rejected`, `declined`, `cancelled`, `withdrawn`.

Der Job `article-order-backorder` korrigiert außerdem den Status bestätigter Bestellungen, deren Aktualisierung ausgeblieben ist (die Aktualisierung läuft, wenn über eine Anforderung entschieden wird und wenn eine Sendung versandt wird; ein Fehler dabei wird nur protokolliert). Wird die Rechnung einer Bestellung von Hand storniert (Rechnungen), bleibt das Lager unberührt: Ihre Entnahmeanforderungen bleiben bestehen. Lehnen Sie stattdessen die Bestellung ab, um die Rechnung zu stornieren und ihre offenen Anforderungen gemeinsam zu stornieren.

## Versandkosten

Warenbestellungen und Tarife, die Waren versenden, zahlen Versandkosten nach Zielzone und Gewicht, sobald Versandzonen konfiguriert sind (die Umsatzsteuer folgt den Waren; ab einer Grenze kostenlos). Siehe [Versandkosten](./shipping-costs.md).

## Gesetzlicher Widerruf

Kunden können eine Artikelbestellung **bis zum Beginn der Abwicklung** widerrufen (gesetzlicher Widerruf), so wie einen Tarif vor der Bereitstellung:

- möglich, solange die Bestellung auf Bestätigung wartet, nachbestellt ist oder bestätigt ist, während jede Position noch im Lager liegt (noch keine Entnahmeanforderung angenommen);
- abgelehnt, sobald ein Artikel aus dem Bestand genommen wurde (eine Anforderung angenommen), bei versandten und teilweise abgelehnten Bestellungen und bei abgeschlossenen (abgelehnt, storniert, widerrufen); spätere Rücksendungen bearbeitet ein Administrator.

Wege: das Zeilenmenü unter **Bestellungen → Waren** des Kunden (`POST /article-orders/{id}/withdraw`, `orders:write`), das öffentliche Widerrufsformular mit dem Typ **Waren** (Bestellnummer, Name, E-Mail-Adresse, Bestelldatum und der per E-Mail gesendete Code; siehe [Öffentlicher Widerruf](./public-withdrawal.md)) sowie Administratoren im Namen des Kunden (`POST /admin/billing/article-orders/{id}/withdraw`, `orders:admin`, optionale Notiz). Das Mahnwesen blockiert den Widerruf nicht (vertragliches Recht).

Auswirkungen (`withdrawn`, `withdrawn_at`):

- offene Entnahmeanforderungen werden storniert (reservierter Bestand wird freigegeben);
- die Rechnung: Ein Entwurf wird verworfen; eine unbezahlte Rechnung wird storniert (Stornobeleg); eine (teilweise) bezahlte Rechnung wird vollständig gutgeschrieben, mit einer Gutschrift pro Steuersatz, die ihre Positionen einschließlich Rabatten spiegelt, und der gezahlte Betrag wird wie bei einem Tarifwiderruf über den Zahlungsanbieter erstattet (eine fehlgeschlagene Erstattung bleibt unter den Zahlungserstattungen sichtbar);
- Aktionseinlösungen der Bestellung werden storniert;
- `article_order.withdrawn` wird gesendet; die Antwort meldet das Ergebnis für die Rechnung, die Gutschriftsnummern und den Erstattungsstatus.

Lässt sich die Rechnung nicht stornieren oder gutschreiben (z. B. nach manuellen Änderungen), bleibt der Widerruf bestehen, und eine Audit-Warnung fordert einen Administrator auf, die Rechnung zu klären.

## Tarife mit Artikeln

Ein Tarif mit Artikeln erfordert eine Standard-Lieferadresse (oder eine ausgewählte gespeicherte Adresse) und ist nur bestellbar, solange jeder Artikel seinen Mindestbestand nicht unterschreitet. Das gilt auch für Tarife, die bereits vor diesem Release Artikel hatten (Modus `per_period`): Neue Bestellungen dieser Tarife benötigen eine Lieferadresse und ausreichend Bestand; bestehende Abonnements sind nicht betroffen. Eine Tarifbestellung, die nachbestellt wird, behält die gewählte Lieferadresse für ihre Erfüllung. Ist ein Artikel knapp:

- werden Tarife mit Servicetyp zu einer regulären Nachbestellung, wenn jeder knappe Artikel Nachbestellungen zulässt (der Warenkorb-Checkout wendet diese Regel immer an; `POST /subscriptions` benötigt `autoBackorder`; der erneute Versuch prüft den Bestand erneut);
- werden Tarife ohne Servicetyp und Tarife mit Bestätigungspflicht abgelehnt (409).

Die Einmal- und Leihanforderungen der Artikel werden ausgelöst, wenn das Abonnement aktiv wird (sofort, nach der Bestätigung oder wenn die Nachbestellung erfüllt wird).

## Tarife mit Bestätigung

Ein Tarif mit `order_handling = confirmation` legt das Abonnement im Status `pending_confirmation` an. Bis ein Administrator es bestätigt, wird nichts bereitgestellt, abgerechnet oder entnommen. Die Bestätigung aktiviert das Abonnement: Der Zeitplan startet, die Vorauszahlung wird berechnet, die Bereitstellung wird in die Queue gestellt, und die Einmal- und Leihanforderungen werden ausgelöst. Eine Ablehnung storniert das Abonnement und seine Aktionseinlösung. Der Kunde kann es stornieren, solange es wartet.

## API

| Methode und Pfad                                                                  | Scope                 | Zweck                                                                                                  |
| --------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------ |
| `GET /shop/articles`, `GET /shop/articles/{id}`                                   | `catalog:read`        | Shop-Katalog mit Bestandsstatus und der ab Lager verfügbaren Menge                                     |
| `GET /shop/articles/{id}/images/{imageId}`                                        | `catalog:read`        | Artikelbild                                                                                            |
| `GET /shop/plan-articles/{planId}`                                                | `catalog:read`        | Artikeldarstellung der Artikel eines Tarifs                                                            |
| `GET /service-plans/{planId}/images/{imageId}/content`                            | `catalog:read`        | Tarifbild (Kunden: nur aktive Tarife)                                                                  |
| `GET/POST /article-orders`, `GET /article-orders/{id}`                            | `orders:read`/`write` | Artikelbestellungen des Kunden                                                                         |
| `POST /article-orders/preview`                                                    | `catalog:read`        | Preisaufschlüsselung von Artikelpositionen (netto, Steuern, brutto)                                    |
| `/cart`, `/cart/items`, `/cart/checkout`, ...                                     | `cart:read`/`write`   | Warenkorb mit Artikeln und Tarifen, ein Checkout (siehe [Warenkorb und Kasse](./cart-and-checkout.md)) |
| `POST /article-orders/{id}/cancel`                                                | `orders:write`        | Stornieren, solange die Bestellung auf Bestätigung wartet / nachbestellt ist                           |
| `GET/POST/PUT/DELETE /customer-profile/delivery-addresses[/{id}]`                 | `customer_profile:*`  | Lieferadressen                                                                                         |
| `GET /admin/billing/article-orders[/{id}]`                                        | `orders:admin`        | Alle Artikelbestellungen (optionaler Filter `userId`: Bestellungen eines Kunden)                       |
| `POST /admin/billing/article-orders/{id}/confirm`, `…/decline`                    | `orders:admin`        | Über Bestellungen entscheiden, die auf Bestätigung warten                                              |
| `POST /admin/billing/subscriptions/{id}/confirm`, `…/decline`                     | `subscriptions:admin` | Über Tarifbestellungen entscheiden, die auf Bestätigung warten                                         |
| `GET/POST/PATCH/DELETE /admin/billing/inventory/articles/{id}/images[/{imageId}]` | `inventory:admin`     | Shop-Bilder verwalten                                                                                  |
| `GET/POST/PATCH/DELETE /service-plans/{planId}/images[/{imageId}]`                | `catalog:admin`       | Tarifbilder verwalten (Admins, Manager)                                                                |

## Webhooks

Die neuen Events sind unten aufgeführt.

- `article_order.created`, `article_order.confirmed`, `article_order.declined`, `article_order.cancelled`, `article_order.backordered`, `article_order.shipped`, `article_order.withdrawn`
- `shipment.shipped`, `shipment.delivered` (siehe [Sendungen](./shipments.md))
- `subscription.confirmation_pending`, `subscription.confirmed`, `subscription.declined`
- `withdrawal_request.cancelled`
- `checkout.completed` (siehe [Warenkorb und Kasse](./cart-and-checkout.md))

Die Payloads bleiben schlank: IDs, Nummern, Status und Beträge. Sie enthalten keine Lieferadresse.

## Konsole

- Kunde: **Bestellungen** (`/orders/subscriptions`, `/orders/articles`, `/orders/backorders`; `/subscriptions` leitet weiter) mit einer Übersichtsleiste, die auch das Rechnungsprofil und die Lieferadresse enthält. Der Dialog für Tarifbestellungen öffnet sich mit einem Tarifkatalog wie dem Artikelkatalog (Karten mit Titelbild, Badges, Beschreibung und Preis; clientseitige Suche über Name, Beschreibung, Highlights und Servicetyp sowie ein Filter nach Servicetyp, beide bleiben oben; ein Pager, der unten bleibt). Ein Klick auf einen Tarif öffnet den Assistenten (Add-ons, Server, Konfiguration, Zusammenfassung; [Domain-Tarife](./domains.md) haben statt der Server-Schritte einen Domain-Schritt), und **Zurück** im ersten Schritt führt zurück zum Katalog. Ein vorausgewählter Tarif (Link, Warenkorbposition) überspringt den Katalog; beim Bearbeiten einer Warenkorbposition bleibt der Tarif fest. Der Assistent zeigt die Artikel des Tarifs in derselben Artikelansicht wie der Shop. Tarifbilder werden im Bearbeitungsdialog des Tarifs verwaltet (**Bilder**); die Positionen in Warenkorb und Checkout zeigen das Titelbild des Tarifs. Sowohl der Tarifassistent als auch der Artikelkatalog enden mit **In den Warenkorb**; die Warenkorb-Seitenleiste (obere Leiste) und die Checkout-Seite (`/orders/checkout`) schließen die Bestellung ab. Auch das **Dashboard** zeigt den Status der Lieferadresse.
- Admin: **Waren** (`/administration/article-orders`, alle Artikelbestellungen), Bestätigen / Ablehnen unter **Abonnements**, der Shop-Bereich und die Bilder im Artikeleditor, Leihanforderungen unter **Lager → Anforderungen**.

## Aufgabenzentrale

- `decabill.orders.confirmation_pending`: Artikelbestellungen und Abonnements, die auf Bestätigung warten.
- Offene Leihanforderungen erscheinen im bestehenden Eintrag für Entnahmeanforderungen.
