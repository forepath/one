<!-- nav: Warenkorb und Kasse -->

# Warenkorb und Kasse

Kunden sammeln alles, was sie bestellen möchten, in einem **Warenkorb** und bestellen es mit einem einzigen **Checkout**:

- **Shop-Artikel** (physische Waren aus dem Lager) und **Tarife** (Abonnements) liegen im selben Warenkorb.
- Der Warenkorb gehört zum Kundenkonto und wird in der Datenbank gespeichert: Er bleibt nach dem Neuladen, nach dem Abmelden und auf anderen Geräten erhalten, sodass Kunden weiter einkaufen und später bestellen können.
- Produkte werden weiterhin an der gewohnten Stelle konfiguriert: Die Detailansicht des Artikels und der Bestellassistent für Tarife enden mit **In den Warenkorb**, statt sofort zu bestellen.
- Die AGB und die Datenschutzerklärung werden pro Checkout **einmal** für alles darin akzeptiert.
- Nach dem Checkout wird jeder Bestandteil genau so angelegt wie bei einer Einzelbestellung: eine Artikelbestellung für alle Artikel und ein Abonnement pro Tarifposition, jeweils mit eigener Behandlung von Bestätigung, Nachbestellung, Rechnung und Bereitstellung.

Ablauf: Artikel oder Tarif auswählen, konfigurieren, Warenkorb prüfen, auf der Kassenseite einmal die Bedingungen akzeptieren, bestellen.

## Konzepte

| Konzept                  | Ort                                 | Hinweise                                                                                                                                                                                             |
| ------------------------ | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Warenkorb                | `billing_carts`                     | Einer pro Kunde und Mandant. Enthält die gemeinsamen Checkout-Angaben (Lieferadresse, Kundennotiz) und eine `revision`, die mit jeder Änderung steigt                                                |
| Warenkorbposition        | `billing_cart_items`                | `article` (Artikel-ID, Menge; eine Position pro Artikel) oder `plan` (Tarif-ID, Add-ons, Add-on-Konfigurationen, angeforderte Konfiguration; ein Abonnement pro Position)                            |
| Tarifeinstellungen       | `billing_cart_items.*_config`       | Wie Abonnementpositionen und Nachbestellungen verschlüsselt gespeichert (AES-256-GCM). API-Antworten ersetzen geheime Werte (Secrets, Passwörter, Token, Schlüssel, eigene Umgebungsvariablenwerte)  |
| Kein gespeicherter Preis | berechnet                           | Positionen werden bei jedem Lesen live bepreist: Artikel zum Shop-Preis, Tarife über die Bestellvorschau des Tarifs (Servertyp, Add-ons), alles in der Abrechnungswährung des Kunden                 |
| Keine Reservierung       | berechnet                           | Der Warenkorb reserviert keinen Bestand. Der Bestand wird beim Anzeigen der Positionen und erneut bei der Bestellung geprüft                                                                         |
| Aktionscode              | `billing_cart_items.promotion_code` | Höchstens ein Code pro Position (siehe [Aktionen](./promotions.md))                                                                                                                                  |
| Checkout-Datensatz       | `billing_checkouts`                 | Die rechtliche Zustimmung (Zeitpunkt, Links der AGB und der Datenschutzerklärung wie angezeigt), die Revision des Warenkorbs, die Artikelbestellung, die Abonnements und das Ergebnis je Bestandteil |

Grenzen: 50 Positionen pro Warenkorb, davon höchstens 10 Tarife; für jede Position gelten die Mengenregeln des Shops für Artikel.

## Preise im Warenkorb

Jede Position zeigt, was **mit der Bestellung fällig** ist; Tarife zeigen zusätzlich ihren **wiederkehrenden** Preis:

- Artikel: die Positionssumme.
- Einmalige Tarife: der Tarifpreis.
- Im Voraus abgerechnete Tarife: die erste Periode (taggenau, wenn sie kürzer als eine volle ist, siehe [Erster Zeitraum](./advance-billing-and-yearly-interval.md#erster-zeitraum)). Bei allen Tarifen zeigt die Position, was ein kürzerer erster Zeitraum kostet.
- Nachträglich abgerechnete Tarife: Jetzt ist nichts fällig, nur der wiederkehrende Preis pro Intervall.

Die Summen unten im Warenkorb und auf der Kassenseite (Zwischensumme, Rabatt, Steuern je Steuersatz, Gesamtbetrag) umfassen, was mit der Bestellung fällig ist, getrennt nach Währung. Rabatte sind Schätzungen auf Basis des Aktionscodes der Position; die Rechnungen wenden den tatsächlichen Rabatt an.

Zustände einer Position:

- `ok`: bestellbar.
- `backorder`: nicht ausreichend auf Lager (bzw. die Artikel des Tarifs nicht), und das Produkt lässt Nachbestellungen zu. Die Position wird nachbestellt.
- `unavailable`: nicht bestellbar (nicht mehr im Verkauf, Tarif deaktiviert, nicht auf Lager und nicht nachbestellbar, ungültige Konfiguration, kein Preis in der Währung des Kunden). Der Checkout ist gesperrt, bis die Position geändert oder entfernt wird.

Versandkosten werden je Bestandteil des Checkouts (einer für alle Warenpositionen, einer pro Tarif, der Waren versendet) für die gewählte Lieferadresse berechnet und in den Summen angezeigt; Positionen, deren Waren nicht dorthin versendet werden können, sind nicht verfügbar. Siehe [Versandkosten](./shipping-costs.md).

## Nachbestellungen

Für Kunden gibt es keine Option für Nachbestellungen mehr; es gilt eine feste Regel:

- Ein Produkt mit zu geringem Bestand, das Nachbestellungen zulässt, wird nachbestellt: Artikelbestellungen werden `backordered`, Tarife werden zu einer regulären Tarif-Nachbestellung. Das gilt auch für Bestand, der zwischen den Vorprüfungen und der Bestellung ausgeht (ein anderer Kunde war schneller).
- Ein Produkt mit zu geringem Bestand, das keine Nachbestellungen zulässt, kann nicht bestellt werden: Die Position wird im Warenkorb gekennzeichnet.
- Tarife, die auf Bestätigung warten, und Tarife ohne Servicetyp können nicht nachbestellt werden (wie bisher).

Das Feld `autoBackorder` von `POST /subscriptions` und `POST /article-orders` bleibt für API-Clients erhalten.

## Checkout

`POST /cart/checkout` mit `{ revision, acceptLegal: true, termsUrl?, privacyUrl? }`:

1. **Ein Checkout zur selben Zeit** pro Kunde: Der Warenkorb wird für den Checkout belegt (ohne offene Datenbanksitzung). Ein zweiter Checkout (Doppelklick, zweiter Tab) erhält sofort 409, und Änderungen am Warenkorb erhalten 409, bis der Checkout endet, sodass nichts mit veralteten Positionen bestellt wird. Eine Belegung, die ein abgestürzter Prozess hinterlassen hat, verfällt nach 10 Minuten.
2. **Unveränderter Warenkorb**: Die Revision, die der Kunde gesehen hat, muss noch die Revision des Warenkorbs sein, sonst 409 („review it and order again“).
3. **Vorprüfungen, bevor etwas geschrieben wird**:
   - die Sperre durch das Mahnwesen (Kunden, die durch das Mahnwesen gesperrt sind, können nicht bestellen);
   - ein vollständiges Abrechnungsprofil;
   - jede Position bestellbar (Live-Vorschau);
   - eine Lieferadresse, wenn eine Position Waren versendet (Artikel, Tarife mit Artikeln);
   - die Obergrenze von 5 Bestellungen, die auf Bestätigung warten, wobei jeder neue Bestandteil mitzählt, der warten wird.
4. **Bestandteile** werden von den regulären Bestelldiensten aufgegeben:
   - eine Artikelbestellung für alle Artikelpositionen (gemeinsame Lieferadresse, Kundennotiz, die Aktionscodes der Positionen);
   - ein Abonnement pro Tarifposition (dieselbe Lieferadresse für Tarife, die Artikel versenden).
5. **Teilerfolg**: Aufgegebene und nachbestellte Bestandteile verlassen den Warenkorb direkt nach dem Aufgeben (ein späterer Fehler bestellt sie nie doppelt); Bestandteile, die trotzdem fehlschlagen, bleiben mit dem Fehler im Warenkorb (z. B. ein Tarif, der auf Bestätigung wartet und dessen Artikel inzwischen ausverkauft sind).
6. Ein Aktionscode, der nicht mehr eingelöst werden kann (sein Limit wurde inzwischen ausgeschöpft), lässt den Bestandteil nicht fehlschlagen: Er wird ohne Rabatt aufgegeben, und das Ergebnis weist darauf hin (`promotionLost`).
7. Der Checkout-Datensatz wird geschrieben und `checkout.completed` gesendet.

Das Ergebnis listet jeden Bestandteil mit Status (`placed`, `awaiting_confirmation`, `backordered`, `failed`), Bestell- bzw. Abonnementnummer und ggf. dem Fehler auf.

Tarifpositionen behalten ihre `requestedConfig`, einschließlich des gewählten Betriebssystems (`osImage`, siehe [Betriebssystemwahl durch Kunden](./customer-os-image-selection.md)). Das Image wird beim Anlegen des Abonnements im Checkout mit denselben Regeln wie bei `POST /subscriptions` ermittelt und geprüft: Ist es für den Tarif und die Add-ons der Position nicht (mehr) wählbar, schlägt dieser Bestandteil fehl und bleibt mit dem Fehler im Warenkorb.

Tarife, die eine [Domain](./domains.md) kaufen, brauchen im Checkout `confirmDomainOrder: true`, weil eine Registrierung nicht zurückgegeben werden kann (sonst 400 `DOMAIN_ORDER_CONFIRMATION_REQUIRED`). Die Kassenseite fragt das mit einem eigenen Kontrollkästchen ab. Transfercodes im Warenkorb werden verschlüsselt gespeichert und nie zurückgegeben.

### Kundenreferenzen

`PUT /cart` nimmt `customerReferences` an (Bestellnummer, Bestelldatum, Vertrag, Projekt, Käuferreferenz). Der Checkout überträgt sie auf die Artikelbestellung und jedes erzeugte Abonnement und leert sie, sobald der Warenkorb leer ist. Kunden mit `orderReferenceRequired` im Profil können ohne Bestellreferenz nicht bestellen (400; eine Dauerbestellreferenz erfüllt die Pflicht). Siehe [Kundenreferenzen](./customer-references.md).

## Aktionscodes

Die Kassenseite hat ein Codefeld:

- Der Code wird auf jede Warenkorbposition angewendet, für die er gilt (Tarifbereich, Artikelbereich, Berechtigung neuer Abonnements).
- Eine Position trägt höchstens einen Code. Würde der neue Code auf einigen Positionen einen anderen Code ersetzen, entscheidet der Kunde: **Bisherige Codes behalten** (der neue Code gilt nur für die übrigen Positionen) oder **Neuen Code verwenden** überall dort, wo er gilt.
- Die Nutzungslimits der Aktion begrenzen, wie viele Bestandteile sie erhalten: Jede Tarifposition zählt als eine Einlösung, alle Artikelpositionen zusammen als eine (sie werden zu einer Artikelbestellung). Positionen über dem Limit erhalten keinen Code und werden in `limitedItemIds` aufgeführt.
- Codes, die nur für bestehende Abonnements gelten, werden nie auf Warenkorbpositionen angewendet (der Warenkorb enthält nur neue Bestellungen); solche Aktionen lassen sich nicht auf Artikel beschränken.
- Unbekannte, abgelaufene oder nicht anwendbare Codes erhalten die allgemeine Antwort „invalid or expired promotion code“. Versuche werden gedrosselt.

## API

| Methode und Pfad                         | Scope        | Zweck                                                                                                                  |
| ---------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `GET /cart`                              | `cart:read`  | Der Warenkorb mit Live-Preisen, Zuständen und Summen                                                                   |
| `GET /cart/summary`                      | `cart:read`  | Revision und Anzahl der Positionen (Zähler in der oberen Leiste)                                                       |
| `PUT /cart`                              | `cart:write` | Lieferadresse und Kundennotiz                                                                                          |
| `DELETE /cart`                           | `cart:write` | Warenkorb leeren                                                                                                       |
| `POST /cart/items`                       | `cart:write` | Einen Artikel (Menge) oder einen konfigurierten Tarif hinzufügen                                                       |
| `PATCH /cart/items/{id}`                 | `cart:write` | Artikelmenge oder Tarifkonfiguration ändern                                                                            |
| `DELETE /cart/items/{id}`                | `cart:write` | Eine Position entfernen                                                                                                |
| `POST /cart/promotion-code`              | `cart:write` | Einen Code anwenden (Konflikte, Nutzungslimits)                                                                        |
| `DELETE /cart/items/{id}/promotion-code` | `cart:write` | Den Code einer Position entfernen                                                                                      |
| `POST /cart/checkout`                    | `cart:write` | Den Warenkorb bestellen; Token benötigen außerdem `orders:write` / `subscriptions:write` für den Inhalt des Warenkorbs |

Der Warenkorb ist immer der eigene des Aufrufers: Keine Route akzeptiert eine Kunden- oder Warenkorb-ID, und Positionen anderer Kunden werden als nicht gefunden gemeldet.

Geheime Konfigurationswerte von Tarifpositionen werden als `__decabill_secret_unchanged__` zurückgegeben. Wird der Platzhalter bei `PATCH` zurückgesendet, bleibt der gespeicherte Wert an derselben Stelle erhalten; ein Platzhalter ohne gespeicherten Wert wird verworfen und gelangt so nie in eine Bestellung.

## Live-Aktualisierungen

Billing-Socket (`/socket/billing`): `subscribeCart` (ohne Payload) tritt dem Warenkorb-Raum des Aufrufers bei; `cartUpdated` `{ revision, count }` kommt nach jeder Änderung des Warenkorbs an, von jedem Tab und jedem Gerät. Token benötigen `websocket:billing:read` und `cart:read`. Siehe [Echtzeitstatus](./real-time-status.md).

## Webhooks

- `checkout.completed`: Checkout-ID, Kunden-ID, die ID der Artikelbestellung, die Abonnement-IDs und je Bestandteil Art, Status, Bestell- bzw. Abonnement-ID und `promotionLost`. Nicht über GET-Webhooks zustellbar.
- Die Bestandteile lösen wie bisher ihre eigenen Ereignisse aus (`article_order.*`, `subscription.created`, `subscription.confirmation_pending`, `promotion.redemption.created`, ...).

## Konsole

- **Obere Leiste**: für jeden angemeldeten Kunden eine Warenkorb-Schaltfläche mit der Anzahl der Positionen, links neben der Schaltfläche **To-dos**. Sie öffnet die Warenkorb-Seitenleiste; Warenkorb- und To-do-Seitenleiste werden nie gleichzeitig angezeigt.
- **Warenkorb-Seitenleiste**: die Positionen (Bilder, Zusammenfassung der Konfiguration, Menge, jetzt fällige und wiederkehrende Preise, Rabatte, Zustand), Bearbeiten (Tarife öffnen den Bestellassistenten mit der gespeicherten Konfiguration erneut) und Entfernen von Positionen sowie eine feste Fußzeile mit Zwischensumme, Steuern, Gesamtbetrag und **Zur Kasse**.
- **Kassenseite** (`/orders/checkout`): die Positionen (jede Tarifposition mit eigenen Zahlungs- und Lieferbedingungen, Preisanpassung und Widerrufsbelehrung unter **Bedingungen und Widerruf**, eingeklappt, bis sie geöffnet werden), die Lieferadresse, die Kundennotiz, der Aktionscode, die Summen (eine Karte **Jetzt** und je eine Karte pro Abrechnungsintervall der wiederkehrenden Tarifpreise, jeweils mit netto, Steuern und brutto), die eine rechtliche Checkbox und **Kostenpflichtig bestellen**, danach das Ergebnis je Bestandteil.
- **Bestellassistent für Tarife** und **Detailansicht des Artikels**: enden mit **In den Warenkorb**. Die rechtliche Checkbox, die Lieferadresse, der Aktionscode und die Option für Nachbestellungen wurden auf die Kassenseite verschoben oder sind entfallen.
