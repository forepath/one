<!-- nav: Umsatzsteuer -->

# Umsatzsteuer und steuerliche Behandlung

Decabill ermittelt die Umsatzsteuer auf Rechnungen anhand expliziter **Steuermodi** und länderspezifischer EU-Steuersatztabellen. Die **Steuerkategorien** der Produkte (`standard` / `reduced`) bleiben die Steuersatzklasse an Tarifen und Positionen; sie enthalten keine Logik zum Leistungsort.

## Steuermodi

- `domestic_vat`
- `eu_reverse_charge`
- `eu_b2c_oss`
- `third_country_b2b_no_vat`
- `third_country_b2c_no_domestic_vat`
- `non_eu_issuer_eu_b2b`
- `non_eu_issuer_eu_b2c`

Reihenfolge der Entscheidung: Rechnungssteller in der EU → gleiches Land → Kunde in der EU → Unternehmen/Verbraucher → Gültigkeit der USt-IdNr. → Modus → Steuersätze und Rechnungshinweise.

Die Preisvorschau für angemeldete Benutzer, Periodensummen von Abonnements und Nachbestellungen, Rechnungsentwürfe und Erstattungen ermitteln die Steuer über das Profil des Kunden. Öffentliche Katalogangebote und Katalogschätzungen für Admins verwenden bis zum Checkout die inländische Umsatzsteuer des Rechnungsstellers aus demselben Resolver. Die Admin-Oberflächen für manuelle Rechnungen und die Abrechnung von Projektzeiten laden die Steuersätze über `POST /admin/billing/tax/preview` (pro Kunde, sofern bekannt).

Reverse Charge setzt **alle** folgenden Bedingungen voraus: Geschäftskunde, nicht leere USt-IdNr., `vatIdValidationStatus === valid`. Eine USt-IdNr. allein löst nie Reverse Charge aus.

`non_eu_issuer_eu_b2b` ist ein eigener Modus, getrennt vom EU-Reverse-Charge (standardmäßig keine inländische Umsatzsteuer; optionaler Ausweis über `BILLING_NON_EU_ISSUER_EU_B2B_CHARGE_VAT`).

## Steuerfelder des Kunden

Gespeichert in `billing_customer_profiles`:

- `customerType` (`business` | `consumer`)
- `vatId`
- `vatIdValidationStatus` (`none` | `pending` | `valid` | `invalid` | `unavailable`)
- `vatIdValidatedAt`
- `vatIdValidationSource`

## VIES-Prüfung

1. Synchrone VIES-Prüfung beim Speichern des Profils / bei erneuter Prüfung, wenn die öffentliche VIES-REST-API erreichbar ist.
2. Bei einem vorübergehenden Fehler trotz Erreichbarkeit: Status `pending` und asynchroner BullMQ-Job.
3. Ist VIES nicht erreichbar: nur Formatprüfung + Admin-Aktion `mark-validated` (`POST /admin/billing/customer-profiles/{id}/vat-id/mark-validated`).

Erneute Prüfung durch den Kunden selbst: `POST /customer-profile/vat-id/revalidate`.

## OSS-Schwelle von 10.000 €

Die Nettosummen grenzüberschreitender EU-B2C-Umsätze (ohne Reverse Charge) werden pro Mandant und Jahr erfasst. Unterhalb der Schwelle → Umsatzsteuer des Heimatlandes; ab der Schwelle → Steuersätze des Bestimmungslandes (`eu_b2c_oss`).

Die Schwelle ist ein gesetzlicher EUR-Grenzwert (`BILLING_OSS_THRESHOLD_EUR`, Standard `10000`). Die Summe wird daher unabhängig von der funktionalen Währung immer in EUR geführt:

- Rechnungen in einer anderen Währung zählen mit ihrem Nettobetrag, umgerechnet in EUR zum Ausstellungsdatum der Rechnung (letzter EZB- / manueller Kurs an oder vor diesem Datum). Ein älterer Kurs wird trotzdem verwendet (mit Warnung im Log), denn das Ausstellen darf nie an einem fehlenden Kurs scheitern.
- Stornierungen und Gutschriften nehmen den Betrag zum Ausstellungsdatum der **ursprünglichen Rechnung** wieder heraus, sodass sich Hinzurechnung und Rückbuchung aufheben.
- Gibt es für die Währung überhaupt keinen Kurs, wird der Betrag pro Rechnung gesondert vorgehalten (`billing_oss_threshold_pending`, Originalwährung, Fehler im Log) und automatisch zur Jahressumme addiert, sobald ein Kurs vorliegt (geprüft bei der nächsten Schwellenentscheidung). Eine Stornierung oder Gutschrift einer solchen Rechnung verringert den vorgehaltenen Betrag statt der Summe.

`BILLING_OSS_REGISTERED=true` erzwingt die Steuersätze des Bestimmungslandes, ohne auf das Schwellenregister zu warten.

## Währung der Umsatzsteuervoranmeldungen

Umsatzsteuervoranmeldungen (mit Buchhaltung) werden in der Umsatzsteuerwährung des Buchhaltungslandes abgegeben: EUR für Euroländer, die Landeswährung für CH / LI (CHF), GB (GBP), NO (NOK), IS (ISK), CZ (CZK), DK (DKK), HU (HUF), PL (PLN), RO (RON) und SE (SEK), andernfalls die funktionale Währung. Dieselbe Zuordnung legt die Umsatzsteuer-Buchungswährung in E-Rechnungen fest. Wird das Hauptbuch (`BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`) in einer anderen Währung geführt, wird jeder Journalbetrag zu seinem Buchungsdatum (bei Ist-Versteuerung: zum Zahlungsdatum) in die Umsatzsteuerwährung umgerechnet, bevor er in die Voranmeldung einfließt; in der Umsatzsteuerwährung ausgestellte Dokumente behalten ihre exakten Beträge, und ein fehlender Wechselkurs stoppt die Berechnung unter Angabe der fehlenden Daten. Siehe [Buchhaltung: Umsatzsteuervoranmeldungen](./accounting.md#umsatzsteuer-voranmeldungen).

## Steuersätze der Länder

Die EU-Steuersätze liegen in `eu-vat-rates.constants.ts` (Stand gemäß „Ihr Europa“; siehe Dateikopf). Für Länder außerhalb der EU gibt es keine Steuersatzzeilen. Die Umgebungsvariablen des Rechnungsstellers `BILLING_TAX_RATE_*` überschreiben nur das Land des Rechnungsstellers bzw. die Altlogik.

## Snapshot auf der Rechnung

Ausgestellte Rechnungen speichern `taxMode`, `taxCountryCode`, `taxNote`, `einvoiceTaxCategoryCode`, `resolvedTaxRate` sowie die Steuerfelder von Käufer und Rechnungssteller, damit PDF, E-Rechnung und DATEV stabil bleiben, auch wenn sich die Steuersatztabellen später ändern.

## Weiterführende Dokumentation

- [Kundenprofile](./customer-profiles.md) USt-IdNr. und Felder zur steuerlichen Ansässigkeit
- [Rechnungen](./invoices.md) Steuerzeilen auf ausgestellten Dokumenten
- [Webhooks](./webhooks.md) Steuerbezogene Abrechnungsbenachrichtigungen
- [Umgebungskonfiguration](../deployment/environment-configuration.md) Variablen zum Rechnungssteller und zur Steuer
