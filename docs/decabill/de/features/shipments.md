<!-- nav: Sendungen -->

# Sendungen

Einfache Sendungsverfolgung für Waren, die das Lager verlassen haben: Administratoren fassen entnommene Artikel zu Sendungen zusammen, erfassen den Zustelldienst und die Sendungsnummer, und Kunden verfolgen ihre Pakete in der Konsole. Eine Anbindung an Paketdienste gibt es nicht; Versanddienstleister liefern nur einen Tracking-Link.

## Konzept

| Konzept              | Wo                                                  | Hinweise                                                                                                                                  |
| -------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Sendung              | `billing_shipments`                                 | Nummer `SHP-YYYY-NNNNN`, ein Empfänger (Kunde) und eine Zieladresse, Versanddienstleister, Sendungsnummer                                 |
| Sendungsinhalt       | `billing_inventory_withdrawal_requests.shipment_id` | Angenommene Entnahmeanforderungen (einschließlich Ausgaben von Leihartikeln); eine Anforderung gehört zu höchstens einer Sendung          |
| Versanddienstleister | `billing_shipments.carrier`                         | `dhl`, `dpd`, `gls`, `ups`, `hermes`, `fedex`, `deutsche_post` oder `other` (mit frei wählbarem Namen)                                    |
| Tracking-Link        | berechnet (`trackingUrl`)                           | Wird bei bekannten Versanddienstleistern aus der Sendungsnummer gebildet; bei `other` kann eine explizite Tracking-URL gespeichert werden |

### Welche Anforderungen versendet werden können

Eine Entnahmeanforderung kann einer Sendung hinzugefügt werden, wenn sie **angenommen** ist (die Waren wurden aus dem Bestand genommen), eine **Lieferadresse** (Artikelbestellungen und Tarife mit Artikeln) und einen **Kunden** hat und noch in keiner anderen Sendung ist. Alle Anforderungen einer Sendung haben denselben Kunden und dieselbe Lieferadresse (feldweise verglichen, ohne Beachtung der Groß-/Kleinschreibung und umgebender Leerzeichen); die erste Anforderung legt beides fest.

### Lebenszyklus

1. **Offen**: Wird über das Kontextmenü einer angenommenen Anforderung angelegt (**Zu Sendung hinzufügen** → eine offene Sendung desselben Kunden und derselben Adresse oder eine neue). Solange die Sendung offen ist, lassen sich Anforderungen hinzufügen (nur passende werden angeboten) und entfernen, Versanddienstleister und Tracking-Daten bearbeiten, und die Sendung kann gelöscht werden (ihre Anforderungen sind dann wieder versendbar).
2. **Versandt**: **Als versandt markieren** erfordert einen Versanddienstleister (bei `other` zusätzlich dessen Namen) und eine Sendungsnummer (bei `other` optional, z. B. bei eigener Zustellung). Danach ist die Sendung gesperrt. Der Kunde erhält eine E-Mail mit dem Tracking-Link, `shipment.shipped` wird gesendet, und Artikelbestellungen, deren Positionen sich alle in versandten Sendungen befinden, wechseln zu `shipped`.
3. **Zugestellt**: Wird von einem Administrator manuell gesetzt; `shipment.delivered` wird gesendet.

Kunden sehen nur versandte und zugestellte Sendungen.

### Waren ohne Sendung

Bestellungen, die abgeholt oder persönlich übergeben werden, schließen Sie mit **Ohne Sendung abschließen** ab (Administration, Waren, Zeilenmenü; `POST /admin/billing/article-orders/{id}/close`, optional mit interner Notiz). Voraussetzung ist eine bestätigte Bestellung, deren Artikel alle entnommen sind und von denen keiner in einer offenen Sendung wartet. Die Bestellung wechselt zu `shipped`, und `article_order.shipped` wird gesendet.

Die Aufgabenzentrale listet **Waren warten auf Versand**: entnommene Artikel mit Lieferadresse, die in keiner Sendung oder nur in einer offenen Sendung sind, sofern ihre Bestellung nicht ohne Sendung abgeschlossen wurde.

### Auswirkung auf Artikelbestellungen

Eine Artikelbestellung ist `confirmed`, solange ihre Positionen kommissioniert werden. Jede Position zeigt ihren Abwicklungsstand: `pending` (wartet auf das Lager), `accepted` (entnommen, noch nicht versandt), `shipped` (in einer versandten Sendung), `rejected` oder `cancelled`. Die Bestellung wechselt zu `shipped`, sobald jede Position in einer versandten Sendung ist, und zu `partially_rejected`, wenn eine Position abgelehnt wurde (sobald keine Position mehr aussteht).

Jede Sendung kann die **Frachtkosten** enthalten (netto, in jedem Status), die in der Kostenrechnung als Aufwand gebucht werden. Siehe [Versandkosten](./shipping-costs.md#frachtkosten-pro-sendung).

## Konsole

- **Administration → Lager → Anforderungen**: Das Kontextmenü einer angenommenen Anforderung mit Lieferadresse bietet **Zu Sendung hinzufügen**. Ein Dialog listet die offenen Sendungen desselben Kunden und derselben Adresse auf und bietet eine neue Sendung an. Die Detailansicht der Anforderung zeigt ihre Sendung.
- **Administration → Sendungen**: Übersichtsleiste (offen, versandt, zugestellt), Liste mit Suche und Statusfilter. Die Zeilendetails listen den Inhalt auf; das Kontextmenü bearbeitet Versanddienstleister und Tracking, fügt passende angenommene Anforderungen hinzu, entfernt Inhalte, markiert die Sendung als versandt oder zugestellt, löscht eine offene Sendung und kopiert die Nummer.
- **Bestellungen → Sendungen** (Kunden): Liste der versandten und zugestellten Sendungen (Nummer, Status, Versanddienstleister, Sendungsnummer mit Link, Datumsangaben, Anzahl der Artikel); **Details** öffnet einen Dialog mit der Lieferadresse, dem Tracking-Link und den Artikeln (Name, Artikelnummer, Menge, Bestellung oder Herkunft).

## API

| Methode und Pfad                                                 | Scope             | Zweck                                                                                    |
| ---------------------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------- |
| `GET /shipments`                                                 | `orders:read`     | Eigene versandte / zugestellte Sendungen (`limit`, `offset`)                             |
| `GET /shipments/summary`                                         | `orders:read`     | Anzahl der eigenen versandten / zugestellten Sendungen                                   |
| `GET /shipments/{id}`                                            | `orders:read`     | Eine eigene Sendung mit Inhalt                                                           |
| `GET /admin/billing/shipments`                                   | `inventory:admin` | Liste (`status`, `search`, `limit`, `offset`)                                            |
| `GET /admin/billing/shipments/summary`                           | `inventory:admin` | Anzahl pro Status                                                                        |
| `GET /admin/billing/shipments/{id}`                              | `inventory:admin` | Eine Sendung                                                                             |
| `GET /admin/billing/shipments/for-request/{requestId}`           | `inventory:admin` | Offene Sendungen, denen eine Anforderung beitreten kann                                  |
| `GET /admin/billing/shipments/{id}/candidates`                   | `inventory:admin` | Angenommene, nicht versandte Anforderungen, die zur Sendung passen                       |
| `POST /admin/billing/shipments`                                  | `inventory:admin` | Offene Sendung aus `requestIds` anlegen (optional mit Versanddaten)                      |
| `POST /admin/billing/shipments/{id}`                             | `inventory:admin` | Versanddienstleister, dessen Namen, Sendungsnummer, Tracking-URL und Notiz aktualisieren |
| `POST /admin/billing/shipments/{id}/requests`                    | `inventory:admin` | `requestIds` hinzufügen                                                                  |
| `POST /admin/billing/shipments/{id}/requests/{requestId}/remove` | `inventory:admin` | Eine Anforderung entfernen                                                               |
| `POST /admin/billing/shipments/{id}/ship`                        | `inventory:admin` | Als versandt markieren (sperrt sie, E-Mail, Webhook, Bestellstatus)                      |
| `POST /admin/billing/shipments/{id}/deliver`                     | `inventory:admin` | Als zugestellt markieren                                                                 |
| `DELETE /admin/billing/shipments/{id}`                           | `inventory:admin` | Offene Sendung löschen                                                                   |

Zugriff haben Administratoren und Manager (Rollenprüfung) mit einer Sitzung oder einem Token mit dem jeweiligen Scope. Antworten zu Entnahmeanforderungen enthalten `shipmentId`, `shipmentNumber` und `shipmentStatus`.

## Webhooks

`shipment.shipped` und `shipment.delivered` (schlanker Payload: ID, Nummer, Status, Kunden-ID, Versanddienstleister, Sendungsnummer, Datumsangaben, Inhalt als Anforderungs-IDs, Artikel-IDs und Mengen; keine Adresse). Wie die anderen Bestell-Events werden sie nur an Webhooks zugestellt, nie über `GET`.
