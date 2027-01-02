<!-- nav: Kundenprofile -->

# Kundenprofile

Abrechnungsdaten für die Rechnungsstellung und die Bestellung von Abonnements. Pro Benutzer und Mandant gibt es ein Profil.

## Übersicht

Kundenprofile speichern die rechtlichen Angaben und Kontaktdaten, die für ordnungsgemäße Rechnungen und Stripe-Kundendatensätze nötig sind. Beim Anlegen eines Abonnements werden unvollständige Profile mit 400 Bad Request abgelehnt.

Beim **ersten Anlegen** (Self-Service-Upsert oder Anlegen durch Administratoren) vergibt der Billing Manager eine schreibgeschützte **Kundennummer** (`CUS-######`) aus demselben `TENANTS_SHARED_NUMBERS`-Pool wie bei Abonnements. Aktualisierungen vergeben nie eine neue Nummer. Siehe [Nummernkreise](./numbering.md).

Kunden verwalten ihre Profile über Self-Service-Endpoints, Betreiber über die Admin-CRUD-Endpoints.

## Pflichtfelder für Bestellungen

Vor `POST /subscriptions` prüft das Backend:

- Vorname
- Nachname
- E-Mail
- Adresszeile
- Ort
- Land

Bestellungen werden außerdem abgelehnt (403), solange für den Kunden die Bestellsperre des Mahnwesens im Mandanten greift (`DUNNING_ORDER_BLOCK_THRESHOLD`, siehe [Mahnwesen und Inkasso](./dunning.md#bestellsperre-und-service-sperre)).

Je nach Konfiguration der Bereitstellung und den Regeln des Rechnungsausstellers können optionale Felder hinzukommen: Firmenname, Kundenart (Unternehmen/Verbraucher), USt-IdNr. (mit VIES-Prüfstatus), Postleitzahl und Telefonnummer.

Informationen zur Steuerschuldumkehr (Reverse Charge) und zu grenzüberschreitenden Regeln finden Sie unter [Umsatzsteuer und steuerliche Behandlung](./vat-and-tax-treatment.md).

## Lieferadressen

Waren (Bestellungen von Shop-Artikeln und Tarife, die Artikel versenden) gehen an eine gespeicherte **Lieferadresse**, die von der Rechnungsadresse getrennt ist: `GET|POST /customer-profile/delivery-addresses`, `PUT|DELETE /customer-profile/delivery-addresses/{id}`, `POST /customer-profile/delivery-addresses/{id}/default` (`customer_profile:read` / `customer_profile:write`). Pro Kunde sind höchstens 20 Adressen möglich. Die erste gespeicherte Adresse und jede mit `isDefault` gespeicherte Adresse wird zur Standardadresse; wird die Standardadresse gelöscht, rückt die älteste verbleibende nach. Eine Warenbestellung ohne Standard-Lieferadresse liefert 400. Bestellungen, Abonnements und Widerrufsanfragen speichern einen Snapshot der Adresse, an die geliefert wird. Siehe [Shop und Bestellungen](./shop-and-orders.md).

## Bevorzugter Zustellweg

`preferredDeliveryChannel` legt fest, wie Dokumente den Kunden erreichen: `email` (Standard) oder `letter`. Bei `letter` wird jede per E-Mail versendete Rechnung, Gutschrift, jedes Angebot und jede Mahnung zusätzlich über den Postdienstleister des Mandanten verschickt (die E-Mail geht trotzdem raus). Kunden und Administratoren können die Einstellung setzen. Sie steht nur zur Verfügung, solange ein Postdienstleister konfiguriert ist, und erfordert eine vollständige Postanschrift. Siehe [Postversand](./postal-delivery.md#präferenz-des-kunden).

## Sprache

`language` ist die bevorzugte Ausgabesprache des Kunden (`en`, `de` oder leer / `null` für die Standardsprache des Mandanten `BILLING_DEFAULT_LANGUAGE`). Rechnungen, Gutschriften, Angebote, Auftragsbestätigungen, Mahnungen, zu unterzeichnende Dokumente und alle Kunden-E-Mails werden in dieser Sprache erzeugt; die Sprache wird bei jedem ausgestellten Datensatz eingefroren, eine Änderung wirkt sich also nur auf danach erzeugte Dokumente aus. Kunden setzen sie in ihrem Profilformular, Admins und Manager in der Kundenverwaltung; die Console füllt sie beim Anlegen des Profils mit der Console-Sprache vor. Die Webhooks `customer_profile.*` enthalten sie. Siehe [Dokumentsprachen](./document-languages.md).

## Individuelle Benachrichtigungsweiterleitung

`notificationRouting` sendet die E-Mails einer Benachrichtigungsgruppe (`invoicing`, `payments`, `sales`, `contracts`, `service`, `documents`) an einen anderen Empfänger, mit bis zu 20 Kopien: `{ "invoicing": { "email": "ap@example.com", "cc": ["controller@example.com"] } }`. Das Senden ersetzt die gespeicherte Weiterleitung vollständig (`null` oder `{}` entfernt sie, eine leere `email` leert eine Gruppe); Gruppen ohne Weiterleitung gehen weiterhin an die Profil-E-Mail (sonst an die Konto-E-Mail). Kunden sowie Administratoren / Manager können sie setzen (`customer_profile:write` / `customer_profile:admin`); die Konsole zeigt sie im eingeklappten Abschnitt „Individuelle Benachrichtigungsweiterleitung“ des Profilformulars. Jede Änderung der Weiterleitung sendet einen Sicherheitshinweis an die bisherige Profil-E-Mail (Kopie an die Konto-E-Mail). Gruppen und Reihenfolge siehe [E-Mail-Benachrichtigungen](./email-notifications.md#empfänger-und-individuelle-benachrichtigungsweiterleitung), Weiterleitungen je Referenz siehe [Kundenreferenzen](./customer-references.md#rechnungs-e-mail-weiterleitung).

## Abrechnungswährung

Jeder Kunde wird in genau einer **Abrechnungswährung** abgerechnet und bepreist: `billingCurrency` im Profil (`effectiveCurrency` in den Antworten). Jedes Profil speichert diesen Wert: Profile, die schon vor der Mehrwährungsfähigkeit existierten, wurden auf EUR gesetzt; neue Profile erhalten beim Anlegen den Mandanten-Standard `BILLING_DEFAULT_CURRENCY` (EUR, wenn nicht gesetzt). Eine Änderung des Mandanten-Standards wirkt sich daher nur auf neue Profile (und den Standard der Landingpage) aus, nie auf bestehende Kunden. Katalogpreise im Portal, neue Abonnements und deren Rechnungen verwenden diese Währung (siehe [Portalpreise in der Kundenwährung](./service-types-and-plans.md#portalpreise-in-der-kundenwährung)).

Die Währung lässt sich nur ändern, solange **nichts offen ist**: kein Abonnement, das noch nicht beendet ist, keine nicht abgerechnete offene Position, keine ausgestellte Rechnung mit Saldo (oder Guthaben), kein Angebot, das auf Antwort wartet oder angenommene, aber noch nicht erfüllte Positionen hat, und kein verbleibendes Aktionsguthaben. Die Antworten enthalten `currencyChangeable` und `currencyBlockers` (`[{ reason, count }]`, Gründe `subscriptions`, `open_positions`, `invoices`, `offers`, `promotions`).

- Kunden: `PUT /customer-profile/currency` `{ "currency": "USD" }` (`null` speichert den aktuellen Mandanten-Standard).
- Administratoren: `PUT /admin/billing/customer-profiles/{id}/currency`, gleicher Body und gleiche Regel.
- Unbekannte Codes: 400; ist noch etwas offen: 409 mit `blockers`. Die allgemeine Profilaktualisierung ändert die Währung nie (das Feld wird abgelehnt).

Die Profilformulare der Konsole (Kundenprofil des Kunden, Kundenbearbeitung durch Administratoren) zeigen eine Währungsauswahl mit der effektiven Währung (standardmäßig EUR). Solange etwas offen ist, ist sie deaktiviert und listet auf, was noch offen ist. Die Kundenliste für Administratoren hat eine optionale Spalte _Währung_.

## Self-Service

| Methode | Pfad                                     | Zweck                                                                      |
| ------- | ---------------------------------------- | -------------------------------------------------------------------------- |
| GET     | `/customer-profile`                      | Profil des aktuellen Benutzers abrufen (inklusive Anzahl offener Angebote) |
| POST    | `/customer-profile`                      | Profil anlegen oder aktualisieren                                          |
| PUT     | `/customer-profile/currency`             | Abrechnungswährung ändern (nur, solange nichts offen ist)                  |
| POST    | `/customer-profile/auto-billing/setup`   | Einrichtung einer Zahlungsmethode starten                                  |
| POST    | `/customer-profile/auto-billing/enable`  | Automatische Abrechnung aktivieren                                         |
| POST    | `/customer-profile/auto-billing/disable` | Automatische Abrechnung deaktivieren                                       |

Die Billing Console bietet angemeldeten Benutzern eine Kundenprofilseite, auf der sie ihre Abrechnungsdaten vor der Bestellung vervollständigen oder aktualisieren. Die Einstellungen zur automatischen Abrechnung befinden sich im Profildialog; siehe [Automatische Abrechnung](./auto-billing.md).

### Stripe-Integration

Startet der Benutzer eine Zahlung, legt der Billing Manager einen Stripe Customer an oder aktualisiert ihn und speichert die Stripe-Kunden-ID im Profil für spätere Checkout-Sessions. Setup-Sessions und erfolgreiche Checkout-Zahlungen können außerdem eine Standard-Zahlungsmethode für die automatische Abrechnung hinterlegen.

## Verwaltung durch Administratoren

Administratoren verwalten Profile unter `/admin/billing/customer-profiles`. Siehe [Abrechnungsverwaltung](./billing-administration.md).
Über dieselbe Admin-Oberfläche steht auch der [Profil-Vertrauensscore](./customer-trust-score.md) zur Prüfung durch Betreiber bereit.

Die **Detailansicht** eines Profils für Administratoren liefert zusätzlich:

- `numberScope`: der Pool-Schlüssel, aus dem die Kundennummer vergeben wurde
- `datevDebtorNumber`: optionale DATEV-Debitorennummer, sofern für den Benutzer bereits eine existiert (wird erst beim DATEV-Export vergeben, nicht über diese Oberfläche angelegt)

Keines der beiden Felder ist beschreibbar. Die Self-Service-APIs für Kunden geben `datevDebtorNumber` und `numberScope` nie aus.

**Ausschluss vom Mahnwesen.** `dunningBlocked` im Profil schließt den Kunden vom Mahnwesen aus: keine neuen Mahnfälle, keine Mahnungen oder Mahnstufen für offene Fälle, keine Übergabe an das Inkasso. Gesetzt wird das Flag mit `PUT /admin/billing/dunning/customers/{userId}/block` `{ "blocked": true|false }` (`dunning:admin`) aus dem Mahndialog der Rechnung, wo es auch angezeigt wird (`customerDunningBlocked`); in den Profil-Payloads ist es nicht enthalten. Die Kundenart (`business` / `consumer`) bestimmt außerdem den gesetzlichen Verzugszinssatz und ob die Pauschale für Unternehmensschuldner anfällt. Siehe [Mahnwesen und Inkasso](./dunning.md#pausieren-und-ausschließen).

Regeln:

- Ein Profil pro Benutzer
- Das Löschen ist gesperrt, wenn für den Benutzer bereits Rechnungen oder Abonnements existieren
- Das Anlegen durch Administratoren dient dem Onboarding von Kunden, die sich nicht selbst registrieren können
- **Benutzerdefinierte Daten** (verschlüsselte Schlüssel-Wert-Map) sind nur für Administratoren sichtbar und dienen der Verknüpfung mit externen Systemen. Sie werden von `GET /admin/billing/customer-profiles/{id}` zurückgegeben und über verschachtelte `/data`-Endpoints verwaltet. Im Self-Service für Kunden (`GET/POST /customer-profile`) erscheinen sie **nie**.

**Frontend-Route:** `/administration/customer-profiles`

## Detailseite

Ein Klick auf eine Zeile unter **Administration → Kundenprofile** öffnet die Detailseite des Profils unter `/administration/customer-profiles/{profileId}/{tab}` (der Tab ist Teil der URL, Links und Neuladen behalten ihn bei). **Bearbeiten** bleibt im Zeilenmenü der Liste und ist zusätzlich eine Aktion im Kopfbereich der Seite.

- **Kopfbereich.** Link zurück zur Liste, Badge mit der Kundennummer, Vertrauens-Badge (siehe [Profil-Vertrauensscore](./customer-trust-score.md)) und Konto-Badges (_Konto gesperrt_, _Kein Konto_). Schnellaktionen: **ID kopieren**, **Benutzerdefinierte Daten**, **Bearbeiten** und **Löschen**. Sie öffnen dieselben Dialoge wie die Liste, mit denselben Bestätigungen; das Löschen bleibt gesperrt, solange der Kunde Rechnungen oder Abonnements hat.
- **Tab Übersicht.** Kennzahlen-Karten (aktive Abonnements, offene Rechnungen, offener Betrag, überfällig, offene Angebote, Mahnstufe), die Profildetails, der Vertrauensscore-Bereich (Score, Ampel, Aufschlüsselung nach Faktoren mit übersetzten Bezeichnungen, **Neu berechnen**), der Konto-Bereich (siehe [Kontoaktionen](#kontoaktionen)) und ein Diagramm des Umsatzes mit dem Kunden in den letzten 12 Monaten.
- **Tabs.** Abonnements, Rechnungen, Angebote, Bestellungen, Sendungen, Projekte, Mahnwesen, Dokumente und Referenzen zeigen die Datensätze des Kunden mit denselben Aktionen wie die passende Admin-Seite, beschränkt auf diesen Kunden. Abonnements, Rechnungen, Angebote, Bestellungen, Sendungen und Projekte binden die Admin-Liste selbst ein (ohne Seitenkopf und Statistik): Anlegen (Rechnungen, Angebote, Projekte), Bearbeiten, Löschen sowie alle Zeilen- und Sammelaktionen funktionieren wie auf der globalen Seite, und der Kunde ist in Anlage-Dialogen vorbelegt (keine Kundenauswahl). Mahnwesen bietet die Aktionen der Mahnwesen-Seite (Mahnungen und Details, nächste Mahnung, pausieren, fortsetzen, Gebühren erlassen, an Inkasso übergeben, Inkassofall). Referenzen lassen sich anlegen, öffnen und löschen, Dokumente anlegen. Bestellungen, Abonnements und Sendungen entstehen auf Kundenseite (Shop, Checkout, Entnahmeanforderungen), daher haben diese Tabs keine Anlegen-Schaltfläche.

Die Seite lädt ihren Kontext über `GET /admin/billing/customer-profiles/{id}/overview` (`customer_profile:admin`, Administratoren und Manager): `profileId`, `userId`, `trust` (`score`, `level`, `updatedAt`; ein veralteter Snapshot wird vorher aktualisiert), `account` (Sicherheitszustand des Kontos, `null`, wenn es nicht mehr existiert, bei persönlichen Zugriffstoken ohne `users:admin` weggelassen) und `counts` (die Werte der Kennzahlen-Karten). Die Tab-Listen nutzen die bestehenden Admin-Listenrouten mit ihren Kundenfiltern (`userId`, siehe [Shop und Bestellungen](./shop-and-orders.md#api), [Sendungen](./shipments.md), [Nachbestellungen](./backorders.md) und [Mahnwesen und Inkasso](./dunning.md)).

## Kontoaktionen

Der Konto-Bereich im Tab Übersicht zeigt das Konto hinter dem Profil: Anmelde-E-Mail, Rolle, Status (aktiv, Anmeldung nach Fehlversuchen pausiert, gesperrt), E-Mail bestätigt, Methoden der Zwei-Faktor-Authentifizierung, aktive Sitzungen, letzte Aktivität, fehlgeschlagene Anmeldungen und Registrierungsdatum. Geheimnisse, Tokens oder Sitzungskennungen werden nicht zurückgegeben.

Im Authentifizierungsmodus `users` bietet der Bereich die Aktionen der Benutzerverwaltung für das Konto an. Jede Aktion muss zuerst bestätigt werden:

| Aktion                         | API                                 | Wirkung                                                                                                                                                                 |
| ------------------------------ | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sperren / Entsperren           | `POST /users/{id}/lock`, `…/unlock` | Sperren beendet alle Sitzungen, App-Sitzungen und persönlichen Zugriffstoken; die Vertrauensstufe bleibt Rot, solange gesperrt                                          |
| Überall abmelden               | `POST /users/{id}/sessions/revoke`  | Beendet alle interaktiven Sitzungen und App-Sitzungen; persönliche Zugriffstoken bleiben gültig                                                                         |
| Authenticator zurücksetzen     | `DELETE /users/{id}/2fa/totp`       | Entfernt die Authenticator-App und beendet die Sitzungen                                                                                                                |
| Sicherheitsschlüssel entfernen | `DELETE /users/{id}/2fa/webauthn`   | Entfernt alle Sicherheitsschlüssel und Passkeys und beendet die Sitzungen                                                                                               |
| E-Mail bestätigen              | `POST /users/{id}/confirm-email`    | Markiert die E-Mail-Adresse ohne Code als bestätigt                                                                                                                     |
| Rolle ändern                   | `POST /users/{id}`                  | Nur Administratoren; die Sitzungen werden beendet, damit die neue Rolle bei der nächsten Anmeldung gilt                                                                 |
| Konto löschen                  | `DELETE /users/{id}`                | Abgelehnt mit `409` (`blockers`: `invoices`, `subscriptions`, `domains`), solange Abrechnungsdaten oder DNS-Domains auf das Konto verweisen; das Profil bleibt erhalten |

Wird die Rolle eines Kundenkontos auf Manager oder Admin geändert, erscheint ein zusätzlicher Hinweis: Das Konto sieht dann die Administration, und nur noch Administratoren können es verwalten.

Die Aktionen nutzen die API der Benutzerverwaltung mit ihren Regeln (`users:admin`; Manager nur für normale Benutzer; keine Aktionen am eigenen Konto). Siehe [Authentifizierung](./authentication.md#endpunkte-der-benutzerverwaltung-nur-admins).

## Gleichzeitige Änderungen

Seiten mit Kunden zeigen Änderungen anderer Personen von selbst. Offene Dialoge behalten das Eingegebene. Hat jemand anderes den Kunden inzwischen gespeichert, zeigt die Konsole beide Stände, bevor etwas gespeichert wird, und Sie entscheiden, womit Sie weiterarbeiten. Das gilt auch für Kunden, die ihr eigenes Profil bearbeiten.

API-Clients senden die `version` des Profils im Header `X-Entry-Version` und erhalten **409** mit dem gespeicherten Profil. Benutzerdefinierte Daten haben eine eigene `customDataVersion`, damit ihre Änderung niemanden stört, der das Profil bearbeitet. Ohne den Header gilt die letzte Änderung.

## Benutzerdefinierte Daten (nur Administratoren)

Betreiber können einem Abrechnungsprofil beliebige Schlüssel-Wert-Paare (Strings) für Integrationen anhängen (ERP-IDs, CRM-Referenzen und Ähnliches).

| Methode | Pfad                                               | Zweck                                                     |
| ------- | -------------------------------------------------- | --------------------------------------------------------- |
| POST    | `/admin/billing/customer-profiles/{id}/data`       | Schlüssel hinzufügen (409, falls er bereits existiert)    |
| POST    | `/admin/billing/customer-profiles/{id}/data/{key}` | Vorhandenen Schlüssel aktualisieren (404, falls er fehlt) |
| DELETE  | `/admin/billing/customer-profiles/{id}/data/{key}` | Vorhandenen Schlüssel löschen (404, falls er fehlt)       |

Speicherung: Spalte `custom_data` in `billing_customer_profiles`, im Ruhezustand mit AES-256-GCM (`ENCRYPTION_KEY`) über `createJsonAes256GcmTransformer` verschlüsselt (der Chiffretext wird als `text` gespeichert, nicht als PostgreSQL-`jsonb`).

Webhook-Events (ohne die Werte): `customer_profile.custom_data_added`, `customer_profile.custom_data_updated`, `customer_profile.custom_data_deleted`. Siehe [Webhooks](./webhooks.md).

## Bestellreferenzen

- `standingOrderReference`: Dauerbestellreferenz des Kunden (z. B. eine Rahmenbestellung), als "Ihr Zeichen" (BT-13) auf Dokumenten ohne eigene Bestellreferenz.
- `orderReferenceRequired`: Jede Bestellung braucht eine Bestellreferenz; Angebotsannahme, Checkout und direkte Bestellungen scheitern ohne (eine Dauerbestellreferenz erfüllt die Pflicht).

Beide gehören zu den Profilrouten für Kunden und Administratoren. Profilantworten liefern außerdem die E-Rechnungseinstellungen `einvoiceFormat`, `buyerReference` (BT-10, z. B. Leitweg-ID) und `einvoiceEndpoint`. Siehe [Kundenreferenzen](./customer-references.md).

## Prüfablauf

```mermaid
flowchart TD
    Order[POST /subscriptions] --> Check{Profil vollständig?}
    Check -->|Nein| Reject[400 Bad Request]
    Check -->|Ja| Avail[Verfügbarkeitsprüfung]
    Avail --> Create[Abonnement anlegen]
    Issue["POST .../issue manuelle Rechnung"] --> CheckIssue{Profil vollständig?}
    CheckIssue -->|Nein| RejectIssue[400 Bad Request]
    CheckIssue -->|Ja| Issued[Rechnung ausstellen]
```

Beim Ausstellen manueller Rechnungen gelten für den Zielbenutzer dieselben Vollständigkeitsregeln.

Auch das Abrechnen von Projektzeiten (`POST /admin/billing/projects/{projectId}/bill-time`) erfordert ein vollständiges Profil des dem Projekt zugeordneten Kunden. Siehe **[Projekte](./projects.md)**.

## Datenspeicherung

Profile liegen in PostgreSQL in `billing_customer_profiles` und sind über die `tenant_id` des Benutzers einem Mandanten zugeordnet. Jedes Profil hat innerhalb des Nummernpools eine eindeutige Kombination `(number_scope, customer_number)`.

Sensible Felder unterliegen der üblichen Verschlüsselung und den Zugriffskontrollen der Anwendung. Stripe-Kunden-IDs werden nur für die Zahlungsabwicklung gespeichert. Benutzerdefinierte Admin-Daten sind im Ruhezustand mit AES-256-GCM verschlüsselt und fehlen in den Profilantworten für Kunden.

## Abrechnungstag des Benutzers

Das Registrierungsdatum des Benutzers (Tag des Monats, höchstens 28) dient standardmäßig als sein **Abrechnungstag** für das Sammeln offener Positionen. Er wird am Benutzerdatensatz gespeichert und ist unabhängig von `billing_day_of_month` des Tarifs. Siehe [Rechnungen](./invoices.md).

## Weiterführende Dokumentation

- **[Nummernkreise](./numbering.md)** Kundennummern (`CUS-######`) sowie gemeinsame und mandanteneigene Pools
- **[Abonnements](./subscriptions.md)** Profil bei der Bestellung erforderlich
- **[Rechnungen](./invoices.md)** Aussteller- und Kundendaten auf PDFs
- **[Projekte](./projects.md)** Profil für die Abrechnung von Projektzeiten erforderlich
- **[Abrechnungsverwaltung](./billing-administration.md)** Profilverwaltung (CRUD) für Administratoren
- **[Profil-Vertrauensscore](./customer-trust-score.md)** Vertrauensscore und Faktorenaufschlüsselung, nur für Administratoren
- **[Mahnwesen und Inkasso](./dunning.md)** Ausschluss vom Mahnwesen und Bestellsperre
- **[Zahlungsabwicklung](./payment-processing.md)** Verknüpfung mit Stripe-Kunden
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)** DTO-Schemas für Profile

---

_Vervollständigen Sie Ihr Profil in der Billing Console, bevor Sie Ihr erstes Abonnement bestellen._
