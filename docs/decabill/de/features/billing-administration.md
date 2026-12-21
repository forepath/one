<!-- nav: Abrechnungsverwaltung -->

# Abrechnungsverwaltung

Funktionen der Billing Console, die nur Admins zur Verfügung stehen: manuelle Rechnungsverwaltung, Anlegen, Bearbeiten und Löschen von Abrechnungsprofilen der Kunden, betriebliche Dashboards und „Jetzt abrechnen“.

Siehe auch: [API-Referenz](../api-reference/README.md) für die veröffentlichten OpenAPI- und AsyncAPI-Spezifikationen.

## Zugriffskontrolle

Alle Endpunkte unter `/admin/billing/*` erfordern die Rolle Admin oder Manager (`@UsersRoles(ADMIN, MANAGER)`, in jedem Modus aus der lokalen Benutzertabelle ermittelt; Einstellungen und Mitarbeiterprofile bleiben Admins vorbehalten). Frontend-Routen verwenden `authGuard` + `billingAdminGuard`. Manager haben volle Abrechnungsbefugnis über alle Kundenkonten des Mandanten, einschließlich der Kundendatensätze von Admin-Benutzern (siehe [Manager-Rolle](./authentication.md#manager-rolle)).

**Mandantenfähigkeit:** Admin- und Benutzerrouten sind über **`X-Tenant`** und die **`tenant_id`** des Benutzers eingegrenzt. Eine Authentifizierung per API-Schlüssel mit **`STATIC_API_KEY`** und ohne **`STATIC_API_KEY_TENANT_ID`** kann **alle** konfigurierten Mandanten verwalten (akzeptiertes Risiko **[DR-002](../security/accepted-risks.md#dr-002-geltungsbereich-des-api-schlüssels-bei-mandantenfähiger-abrechnung-static_api_key_tenant_id-nicht-gesetzt)**).

## Abrechnungs-Dashboard

**Frontend-Route:** `/administration/billing`

Geteiltes Layout mit Dashboard-Karten und Diagrammen links und der Rechnungsliste rechts.

### Kennzahlen und Statistiken

| Methode | Pfad                                   | Zweck                                                                                                                         |
| ------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| GET     | `/admin/billing/summary`               | Übergeordnete Zusammenfassung der Abrechnung                                                                                  |
| GET     | `/admin/billing/statistics/summary`    | Aggregierte Statistiken                                                                                                       |
| GET     | `/admin/billing/statistics/by-product` | Aufschlüsselung nach Tarif oder Projekt (Unknown, wenn keines von beiden)                                                     |
| GET     | `/admin/billing/statistics/by-country` | Aufschlüsselung nach Land des Käufers                                                                                         |
| GET     | `/admin/billing/statistics/dunning`    | Eingenommene Mahngebühren und Inkassoergebnisse im Zeitverlauf, offene Forderungen nach Mahnstufe ([Mahnwesen](./dunning.md)) |

### Rechnungslisten

| Methode | Pfad                                   | Zweck                             |
| ------- | -------------------------------------- | --------------------------------- |
| GET     | `/admin/billing/invoices`              | Rechnungsliste mit Seitenumbruch  |
| GET     | `/admin/billing/invoices/open-overdue` | Offene und überfällige Rechnungen |

Die Rechnungsliste unterstützt das Laden in Stapeln mit clientseitiger Suche im List-Group-Stil.

### Jetzt abrechnen

`POST /admin/billing/bill-now` löst die sofortige Rechnungserstellung für ausgewählte Benutzer aus und umgeht den Scheduler des Abrechnungstags, wenn Betreiber bei Bedarf abrechnen müssen. Dabei wird derselbe Pfad für Sammelrechnungen genutzt wie beim Job des Abrechnungstags: Liegt der zahlbare Gesamtbetrag unter `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT`, bleiben die offenen Positionen bis zum nächsten Abrechnungstag unberechnet.

## Abonnements (Admin)

**Frontend-Routen:**

| Pfad                                                               | Zweck                                                                    |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `/administration/subscriptions`                                    | Vertragsliste mit untergeordnetem Abschnitt für Dienste / Nutzungszähler |
| `/administration/subscriptions/{subscriptionId}/services/{itemId}` | Dienstdetails (Metadaten, Umbenennen, Energie, Zählerdiagramme)          |

| Methode | Pfad                                                                            | Zweck                                                                                                                       |
| ------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| GET     | `/admin/billing/subscriptions`                                                  | Abonnementliste mit Seitenumbruch (bettet `items[]`, `meters[]` ein)                                                        |
| POST    | `/admin/billing/subscriptions/{id}/cancel`                                      | Kündigung einplanen (gleiche Regeln wie für Kunden)                                                                         |
| POST    | `/admin/billing/subscriptions/{id}/withdraw`                                    | Gesetzlicher Widerruf, sofern zulässig                                                                                      |
| POST    | `/admin/billing/subscriptions/{id}/instant-cancel`                              | Sofortige Entfernung erzwingen (umgeht die Kündigungs- und Widerrufsregeln)                                                 |
| POST    | `/admin/billing/subscriptions/{id}/resume`                                      | Ausstehende Kündigung zurücknehmen                                                                                          |
| GET     | `/admin/billing/subscriptions/{id}/items/{itemId}`                              | Dienstdetails (nur aktiv und bereitgestellt; ohne Eigentümerprüfung)                                                        |
| POST    | `/admin/billing/subscriptions/{id}/items/{itemId}/display-name`                 | Überschreibung des Anzeigenamens eines Dienstes setzen oder entfernen                                                       |
| GET     | `/admin/billing/subscriptions/{id}/items/{itemId}/server-info`                  | Live-Serverinformationen                                                                                                    |
| POST    | `/admin/billing/subscriptions/{id}/items/{itemId}/actions/start\|stop\|restart` | Energieaktionen                                                                                                             |
| POST    | `/admin/billing/subscriptions/{id}/items/{itemId}/actions/suspend\|unsuspend`   | Einen Dienst sperren (optional mit internem `reason`) oder jede Sperre aufheben ([Sperrung](./service-details.md#sperrung)) |
| GET     | `/admin/billing/subscriptions/{id}/meters`                                      | Zählerzusammenfassungen für die aktuelle Periode                                                                            |
| GET     | `/admin/billing/subscriptions/{id}/meters/history`                              | Verlaufsreihen der Zähler (`from`, `to`, `groupBy`)                                                                         |

Die Admin-APIs für die Sichtbarkeit von Diensten erfordern `ADMIN` und den PAT-Scope `subscriptions:admin`. Zählerverlauf sowie Auflisten, Anlegen, Ändern und Löschen von Zählereinträgen verwenden `usage:admin`. Siehe [Servicedetails](./service-details.md).

Die Sofortkündigung setzt `instantRemoval` und stellt Jobs `subscription-instant-cancel` in die Queue. Siehe [Abonnements – Sofortkündigung durch Admins](./subscriptions.md#sofortkündigung-durch-admins).

## Manuelle Rechnungsverwaltung

**Unveränderlichkeit:** Nur Rechnungen im Status `draft` lassen sich bearbeiten oder löschen. Nach der Ausstellung (`issued`, `paid`, `partially_paid`, `overdue` oder `void`) sind Positionen und Beträge unveränderlich. Admins können unbezahlte ausgestellte Rechnungen weiterhin stornieren oder den Zahlungsstatus manuell setzen.

**Ablauf:**

1. `POST /admin/billing/invoices/manual` – Entwurf mit Benutzer, optionalem Abonnement und eigenen Positionen anlegen
2. `POST /admin/billing/invoices/{invoiceRefId}` – Positionen des Entwurfs ändern
3. `POST /admin/billing/invoices/{invoiceRefId}/issue` – Entwurf ausstellen (erfordert ein vollständiges Kundenprofil)
4. `DELETE /admin/billing/invoices/{invoiceRefId}` – Nur Entwürfe löschen

Weitere Admin-Aktionen für ausgestellte Rechnungen:

- `POST /admin/billing/invoices/{invoiceRefId}/void` – Rechnung stornieren
- `POST /admin/billing/invoices/{invoiceRefId}/mark-paid` – Manuell als bezahlt markieren
- `POST /admin/billing/invoices/{invoiceRefId}/mark-unpaid` – Bezahlt-Status zurücksetzen
- `GET /admin/billing/invoices/{invoiceRefId}/audit-logs` – Audit-Protokoll
- `GET /admin/billing/invoices/{invoiceRefId}/pdf` – PDF herunterladen
- `GET /admin/billing/invoices/{invoiceRefId}/void-document/pdf` – PDF des Stornobelegs

```mermaid
sequenceDiagram
    participant Admin
    participant API as Billing Manager
    participant DB as PostgreSQL

    Admin->>API: POST /admin/billing/invoices/manual
    API->>DB: Rechnungsentwurf einfügen
    Admin->>API: POST /admin/billing/invoices/{id} (Positionen bearbeiten)
    Admin->>API: POST /admin/billing/invoices/{id}/issue
    API->>API: Vollständigkeit des Kundenprofils prüfen
    API->>DB: Rechnung ausstellen (unveränderlich)
```

## Abrechnungsprofile der Kunden (Admin)

Die Abrechnungsdaten der Kunden liegen in `billing_customer_profiles` (ein Profil pro Benutzer).

| Methode | Pfad                                                          | Zweck                                                                    |
| ------- | ------------------------------------------------------------- | ------------------------------------------------------------------------ |
| GET     | `/admin/billing/customer-profiles`                            | Liste mit Seitenumbruch                                                  |
| GET     | `/admin/billing/customer-profiles/{id}`                       | Vollständige Profildetails (einschließlich verschlüsselter `customData`) |
| POST    | `/admin/billing/customer-profiles/{id}/data`                  | Schlüssel für eigene Daten hinzufügen (409, falls vorhanden)             |
| POST    | `/admin/billing/customer-profiles/{id}/data/{key}`            | Wert eigener Daten ändern (404, falls nicht vorhanden)                   |
| DELETE  | `/admin/billing/customer-profiles/{id}/data/{key}`            | Schlüssel für eigene Daten löschen (404, falls nicht vorhanden)          |
| GET     | `/admin/billing/customer-profiles/{id}/overview`              | Kontext der Detailseite (Vertrauen, Konto, Kennzahlen)                   |
| GET     | `/admin/billing/customer-profiles/{id}/trust-score`           | Details zum Vertrauensscore (neu berechnet, wenn veraltet)               |
| POST    | `/admin/billing/customer-profiles/{id}/trust-score/recompute` | Neuberechnung des Vertrauensscores erzwingen                             |
| POST    | `/admin/billing/customer-profiles`                            | Für einen Benutzer anlegen                                               |
| POST    | `/admin/billing/customer-profiles/{id}`                       | Ändern                                                                   |
| DELETE  | `/admin/billing/customer-profiles/{id}`                       | Löschen (gesperrt, wenn der Benutzer Rechnungen oder Abonnements hat)    |

Die Selbstbedienung über `GET/POST /customer-profile` bleibt für Endbenutzer erhalten und liefert `customData` **nie** zurück. Siehe [Kundenprofile](./customer-profiles.md).
Das Vertrauensranking bleibt Admins vorbehalten. Siehe [Profil-Vertrauensscore](./customer-trust-score.md).

**Frontend:** `/administration/customer-profiles` in der Billing Console; eine Zeile öffnet die Detailseite des Profils (siehe [Kundenprofile](./customer-profiles.md#detailseite)).

## Abrechnungsprofile der Lieferanten (Admin)

Lieferantendaten der Kreditorenbuchhaltung liegen in `billing_supplier_profiles` (ein Profil pro Lieferant, nicht mit einem Benutzerkonto verknüpft).

| Methode | Pfad                                    | Zweck                                                                    |
| ------- | --------------------------------------- | ------------------------------------------------------------------------ |
| GET     | `/admin/billing/supplier-profiles`      | Liste mit Seitenumbruch                                                  |
| GET     | `/admin/billing/supplier-profiles/{id}` | Vollständige Profildetails (einschließlich verschlüsselter `customData`) |
| POST    | `/admin/billing/supplier-profiles`      | Lieferanten anlegen                                                      |
| POST    | `/admin/billing/supplier-profiles/{id}` | Ändern                                                                   |
| DELETE  | `/admin/billing/supplier-profiles/{id}` | Löschen (gesperrt, wenn der Lieferant Rechnungen hat)                    |

PAT-Scope: `supplier_profile:admin`. Siehe [Lieferantenprofile](./supplier-profiles.md).

## Mitarbeiterprofile (nur Admins)

Personaldatensätze von Admin- und Manager-Konten mit einer `EMP-`-Nummer, verwaltet unter Administration → Personal → Mitarbeitende (`/administration/employee-profiles`). Wie die Einstellungen nur für Admins: Manager erhalten `403` und sehen keinen Navigationseintrag.

| Methode | Pfad                                    | Zweck                                                                         |
| ------- | --------------------------------------- | ----------------------------------------------------------------------------- |
| GET     | `/admin/billing/employee-profiles`      | Liste mit Seitenumbruch (mit `isFormer` für herabgestufte / gelöschte Konten) |
| GET     | `/admin/billing/employee-profiles/{id}` | Vollständige Profildetails (einschließlich verschlüsselter `customData`)      |
| POST    | `/admin/billing/employee-profiles`      | Für ein Admin- oder Manager-Konto anlegen                                     |
| POST    | `/admin/billing/employee-profiles/{id}` | Ändern                                                                        |
| DELETE  | `/admin/billing/employee-profiles/{id}` | Löschen (die Nummer wird nicht erneut vergeben)                               |

PAT-Scope: `employee_profile:admin`. Siehe [Mitarbeiterprofile](./employee-profiles.md).

## Lieferantenrechnungen (Kreditorenbuchhaltung)

Eingehende Ausgabenrechnungen unter `/admin/billing/supplier-invoices`. PAT-Scope: `supplier_invoices:admin`.

Der Ablauf vom Entwurf zur Ausstellung entspricht dem der manuellen Ausgangsrechnungen; unterstützt werden Dokument-Upload, EN16931-Vorschau mit Parsing, Stornierung und manueller Bezahlt-Status. Siehe [Lieferantenrechnungen](./supplier-invoices.md).

## DATEV-Kreditorenbuchhaltung

Monatliche DATEV-Exporte enthalten **sowohl** Ausgangsrechnungen an Kunden als auch Lieferantenrechnungen von Lieferanten. Positionen von Lieferantenrechnungen werden auf die konfigurierten Aufwandskonten gebucht, mit **H** (Haben) auf dem Kreditorenkonto des Lieferanten. Kreditorennummern werden bei Bedarf aus dem Bereich `BILLING_DATEV_CREDITOR_ACCOUNT_START`–`END` vergeben (Standard `70000`–`99999`). Konfigurieren Sie die Aufwandskonten über `BILLING_DATEV_EXPENSE_ACCOUNT_*` und optional `BILLING_DATEV_EXPENSE_BU_KEY_*`. Siehe [Umgebungskonfiguration](../deployment/environment-configuration.md) und [Lieferantenrechnungen](./supplier-invoices.md).

**Fremdwährungen (belegbasierter Export, Buchhaltung deaktiviert):** Der Buchungsstapel ist in EUR (bei aktivierter Buchhaltung in der funktionalen Währung, auch für die belegbasierten Zeilen vor `BILLING_ACCOUNTING_START_DATE`). Zeilen von Belegen in einer anderen Währung enthalten den Belegbetrag mit _WKZ Umsatz_, _Kurs_ (Einheiten der Belegwährung je 1 Einheit der Stapelwährung), _Basis-Umsatz_ (Betrag in der Stapelwährung) und _WKZ Basis-Umsatz_, also dieselben Spalten wie der journalbasierte Export. Maßgeblich ist der Kurs am Belegdatum: Ausstellungsdatum der Rechnung (auch für deren Storno und Teilgutschriften, damit diese zum selben Kurs zurückgebucht werden), Rechnungsdatum der Lieferantenrechnung (ersatzweise Zeitpunkt der Ausstellung); der neueste EZB- bzw. manuelle Kurs, höchstens 14 Tage alt. Fehlt ein Kurs, schlägt der Export mit einer Meldung fehl, die die Belege nennt (`No exchange rate (EUR) for document(s): INV-… (USD, 2026-11-03)`); erfassen Sie auf der Seite für Wechselkurse einen manuellen Kurs und führen Sie den Export erneut aus. Ein Fremdwährungsbetrag wird nie so exportiert, als wäre er in EUR.

**Formel-Injection in Tabellenkalkulationen:** Die CSV-Dateien werden auch in Excel / LibreOffice geöffnet. Freitextzellen (Debitorennamen, Firma, Adresse, E-Mail, Buchungstext, Kontobezeichnungen), die mit `=`, `+`, `-`, `@`, Tabulator oder Wagenrücklauf beginnen, erhalten daher ein vorangestelltes Apostroph. Beträge, Kontonummern, Datumsangaben und Belegfeld 1 bleiben unverändert, und Telefonnummern behalten ihr führendes `+`. DATEV importiert das Apostroph als Teil des Textes (es entfernt es nicht so, wie Excel es ausblendet), sodass ein solcher Text in DATEV mit Apostroph erscheint.

Ist der Mandant des Requests in `TENANTS_ALLOW_GLOBAL_VIEWS` aufgeführt, zeigt die DATEV-Admin-Seite einen Tab pro konfiguriertem Mandanten sowie Unified (Unified erfordert weiterhin `BILLING_DATEV_UNIFIED_EXPORT_ENABLED`). Die mandantenübergreifende Auflistung verwendet `viewTenantId`, während `X-Tenant` der eigene Mandant des Betreibers bleibt.

## Admin-Übersicht

Dashboard der Kennzahlen des Mandanten (Kunden, Forderungen, Verbindlichkeiten, Angebote, Projekte, Lager) mit einem Umsatz- und Ausgabendiagramm für einen wählbaren Zeitraum. Frontend-Route: `/administration/overview`. API: `GET /admin/billing/overview` (`billing:admin`). Mandanten in `TENANTS_ALLOW_GLOBAL_VIEWS` wechseln zu einem anderen Mandanten oder zu allen Mandanten mit zusammengefassten Werten. Siehe [Admin-Übersicht](./admin-overview.md).

## Datei-Explorer

Schreibgeschützter Admin-Browser für verwaltete Speicherdateien (Rechnungs-PDFs, Lieferantendokumente, DATEV-ZIPs). Frontend-Route: `/administration/file-explorer`. API unter `/admin/billing/files` (`files:admin`). Die Abgrenzung nach Mandant und die vereinheitlichte Zusammenführung verwenden dieselbe Erlaubnisliste `TENANTS_ALLOW_GLOBAL_VIEWS` wie DATEV. Siehe [Datei-Explorer](./file-explorer.md).

## Projekte (Admin)

Projekte werden unter `/admin/billing/projects` verwaltet. Admins ordnen jedes Projekt einem Kundenbenutzer zu, erfassen Zeiten und stellen nicht abgerechnete Stunden in Rechnung.

| Methode | Pfad                                                         | Zweck                                                                     |
| ------- | ------------------------------------------------------------ | ------------------------------------------------------------------------- |
| GET     | `/admin/billing/projects`                                    | Liste mit Seitenumbruch (Filter `search`, `userId`)                       |
| POST    | `/admin/billing/projects`                                    | Projekt anlegen                                                           |
| POST    | `/admin/billing/projects/{projectId}`                        | Projekt ändern                                                            |
| DELETE  | `/admin/billing/projects/{projectId}`                        | Löschen (ohne nicht abgerechnete Zeiten oder Fahrten)                     |
| GET     | `/admin/billing/projects/{projectId}/unbilled-effort-bounds` | Standardzeitraum für die Aufwandsabrechnung                               |
| POST    | `/admin/billing/projects/{projectId}/bill-effort`            | Rechnung aus nicht abgerechneten Zeiten und Reisen im Zeitraum ausstellen |

**Frontend:** `/administration/projects`

`unbilled-time-bounds` und `bill-time` bleiben als Aliase erhalten. Unter **[Projekte](./projects.md)** finden Sie Zuordnungsregeln, Kennzahlen und Voraussetzungen für die Aufwandsabrechnung.

## Webhook-Benachrichtigungen

Admin- und API-Schlüssel-Clients verwalten auf den Mandanten beschränkte Webhook-Endpunkte unter `/admin/billing/webhooks`.

| Methode | Pfad                                         | Zweck                                                                                             |
| ------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| GET     | `/admin/billing/webhooks/event-types`        | Katalog der unterstützten Abrechnungsereignisse                                                   |
| GET     | `/admin/billing/webhooks`                    | Endpunkte des aktuellen Mandanten auflisten                                                       |
| POST    | `/admin/billing/webhooks`                    | Endpunkt anlegen (liefert einmalig das Signatur-Secret)                                           |
| GET     | `/admin/billing/webhooks/{id}`               | Endpunkt abrufen                                                                                  |
| POST    | `/admin/billing/webhooks/{id}`               | Endpunkt ändern                                                                                   |
| DELETE  | `/admin/billing/webhooks/{id}`               | Endpunkt löschen                                                                                  |
| POST    | `/admin/billing/webhooks/{id}/rotate-secret` | Signatur-Secret rotieren (wird einmalig geliefert; das alte signiert standardmäßig noch 24 h mit) |
| POST    | `/admin/billing/webhooks/{id}/test`          | Beispielereignis senden                                                                           |
| GET     | `/admin/billing/webhooks/{id}/deliveries`    | Zustellprotokoll mit Seitenumbruch                                                                |

**Frontend:** `/webhooks` in der Billing Console (nur Admins).

Unter **[Webhooks](./webhooks.md)** finden Sie Payload-Umschlag, Signierung und Ereignistypen.

## Weiterführende Dokumentation

- **[Dashboard und Serversteuerung](./dashboard-and-server-control.md)**: Kennzahlen, Diagramme und „Jetzt abrechnen“ im Abrechnungs-Dashboard (`/administration/billing`)
- **[Kundenprofile](./customer-profiles.md)**: Verwaltung der Kundenprofile durch Admins (`/administration/customer-profiles`)
- **[Lieferantenprofile](./supplier-profiles.md)**: Verwaltung der Lieferantenprofile durch Admins (Kreditoren)
- **[Mitarbeiterprofile](./employee-profiles.md)**: Personaldatensätze von Admins und Managern, nur für Admins (`/administration/employee-profiles`)
- **[Lieferantenrechnungen](./supplier-invoices.md)**: Ausgabenrechnungen von Lieferanten (Kreditoren)
- **[Profil-Vertrauensscore](./customer-trust-score.md)**: Ampel-Ranking der Kunden-, Lieferanten- und Mitarbeiterprofile, nur für Admins
- **[Projekte](./projects.md)**: Verwaltung von Projekten und Aufwandsabrechnung durch Admins (`/administration/projects`)
- **[Webhooks](./webhooks.md)**: Auf den Mandanten beschränkte ausgehende Benachrichtigungsendpunkte (`/webhooks`)
- **[Servicetypen und Tarife](./service-types-and-plans.md)**: Katalogverwaltung in der Billing Console
- **[Authentifizierung](./authentication.md)**: Gemeinsame Benutzerverwaltung von Identity (`/users`)
- **[Rechnungen](./invoices.md)**: Statusmodell und offene Positionen
- **[Mahnwesen und Inkasso](./dunning.md)**: Mahnstufen, Mahnungen, Inkassofälle (`/administration/dunning`)
- **[Mandantenfähigkeit](./multi-tenancy.md)**: Mandanteneingrenzung und DR-002
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)**: Vollständige Schemas der Admin-Pfade

---

_Diagramme zur manuellen Rechnungsstellung finden Sie in der Dokumentation des Feature-Moduls des Billing Managers._
