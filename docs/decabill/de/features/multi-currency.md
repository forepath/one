<!-- nav: Mehrwährungsfähigkeit -->

# Mehrwährungsfähigkeit

Decabill verkauft, rechnet ab und berichtet in mehreren Währungen. **Wo keine Währung gesetzt ist, gilt EUR**; Installationen, die nur EUR nutzen, verhalten sich daher genau wie bisher: gleiche Preise, Rechnungen, Dokumente und Kennzahlen und keine Abfragen von Wechselkursen.

Diese Seite gibt einen Überblick; die Details stehen auf den verlinkten Funktionsseiten.

## Bekannte Währungen

Wählbar sind nur **bekannte Währungen**: die aktiven ISO-4217-Codes (keine Fonds, Edelmetalle, SZR oder Testcodes) mit ihren Untereinheiten (JPY ohne Nachkommastellen, KWD mit drei). Die Backend-Validierung (getrimmt und in Großbuchstaben umgewandelt, sodass `usd` funktioniert) und jede Währungsauswahl der Console (Typeahead nach Code oder Name) verwenden dieselbe Liste. Früher gespeicherte Dokumente behalten ihren jeweiligen Code. Beträge werden mit den Nachkommastellen der jeweiligen Währung angezeigt und gerundet. Siehe [Rechnungen: Währungen](./invoices.md#währungen).

## Abrechnungswährung des Kunden

Jedes [Abrechnungsprofil eines Kunden](./customer-profiles.md) hat eine **Abrechnungswährung**. Ein neues Profil erhält den Mandanten-Standard `BILLING_DEFAULT_CURRENCY` (EUR, wenn nicht gesetzt); bestehende Profile wurden auf EUR gesetzt. Eine spätere Änderung des Mandanten-Standards betrifft nur neue Profile.

- Kunden ändern sie mit `PUT /customer-profile/currency`, Admins mit `PUT /admin/billing/customer-profiles/{id}/currency`; die allgemeine Profilaktualisierung kann sie nicht ändern.
- Sie lässt sich nur ändern, **solange nichts offen ist**: kein nicht beendetes Abonnement, kein nicht abgerechneter offener Posten, keine ausgestellte Rechnung mit Saldo, kein ausstehendes oder nicht erfülltes angenommenes Angebot, kein verbleibendes Aktionsguthaben. Andernfalls antwortet die Änderung mit `409` und den offenen Elementen (`blockers`), und die Console zeigt sie neben dem deaktivierten Feld an.

## Preise pro Währung

Tarife, Add-ons, Zähler (und ihre Überschreibungen auf Ebene von Tarif, Servicetyp oder Add-on) sowie Aktionen mit festem Betrag behalten ihren **EUR-Preis** als maßgeblichen Preis. Tarife, Add-ons und Lagerartikel lassen sich in einer anderen **Basiswährung** als EUR bepreisen: Der EUR-Preis eines Tarifs oder Add-ons wird dann beim Speichern daraus abgeleitet (Kunden in der Basiswährung zahlen den eingegebenen Preis); der Verkaufspreis eines Artikels bleibt in seiner eigenen Währung, und andere Währungen (auch EUR) erhalten einen expliziten Preis oder den zum heutigen EZB-Kreuzkurs umgerechneten Preis. Shop-Artikel werden jedem Kunden in seiner Abrechnungswährung angezeigt. Für andere Währungen kann ein Admin in den Katalog-Editoren einen **expliziten Preis** pro Währung festlegen; ohne ihn wird der Preis **aus dem EUR-Preis zum heutigen EZB-Kurs abgeleitet** und auf die Untereinheiten der Währung gerundet. Siehe [Servicetypen und Tarife](./service-types-and-plans.md), [Add-ons](./addons.md), [Nutzungszähler](./usage-meters.md) und [Aktionen](./promotions.md).

- **Projektsätze** (Stundensatz, Reisepreise) werden in der Projektwährung als Basis bepreist; andere Währungen (auch EUR) können einen expliziten Satz erhalten. **Interne Stundenkostensätze von Mitarbeitenden** funktionieren genauso, mit der Währung des Satzes als Basis. Beide werden wie Katalogpreise gespeichert, sind aber keine Katalogeinträge (keine Vorschau, keine Preisänderungen). Siehe [Projekte](./projects.md#sätze-pro-währung) und [Mitarbeiterprofile](./employee-profiles.md#interner-stundenkostensatz).
- Kunden sehen Katalog, Preisvorschauen und Aktionen in ihrer Abrechnungswährung; Elemente ohne Preis in dieser Währung (kein expliziter Preis und kein Kurs) werden als nicht verfügbar angezeigt und lassen sich nicht bestellen.
- Admins sehen in den Editoren weiterhin den EUR-Katalogpreis sowie die Preise pro Währung (explizit oder abgeleitet).

## Abonnements und Rechnungen

- Ein Abonnement übernimmt bei der Bestellung die Währung des Kunden und **friert seinen Preis ein** (expliziter Preis oder EUR-Preis zum Kurs des Bestelltags). Spätere Abrechnungen nutzen diese eingefrorene Grundlage, sodass tägliche Wechselkursschwankungen den abgerechneten Betrag nie ändern; später hinzugefügte Add-ons nutzen denselben eingefrorenen Kurs. Siehe [Abonnements](./subscriptions.md#währung-des-abonnements).
- Abgeleitete Preise ändern sich nur über den regulären Preisänderungsablauf mit Kundenbenachrichtigung, und zwar wenn sich der Kurs um mindestens 2 % bewegt hat; explizite Preise folgen den Änderungen durch Admins. Siehe [Automatische Preisneuberechnung](./automatic-price-recalculation.md).
- **Projekte werden in der Abrechnungswährung des Kunden abgerechnet.** Die erste Abrechnung friert diese Währung und ihren Wechselkurs im Projekt ein (wie bei einem Abonnement); spätere Abrechnungen verwenden beides wieder. Sätze: der explizite Satz in dieser Währung, sonst der Basissatz zum eingefrorenen Kreuzkurs; die Preisobergrenze wird zum selben Kurs umgerechnet. Ohne Kurs antwortet die Abrechnung mit `400`. Siehe [Projekte: Abrechnungswährung](./projects.md#abrechnungswährung).
- Offene Posten tragen ihre Währung; **Sammelrechnungen werden pro Währung erstellt**. Manuelle Rechnungen und Angebote verwenden ihre eigene Währung, Projektrechnungen die Abrechnungswährung des Projekts. Angebote können Tarifvorlagen verwenden oder auf offene Posten abrechnen, wenn die Angebotswährung der Währung des Kunden entspricht. Siehe [Rechnungen](./invoices.md) und [Angebote](./offers.md).
- Zahlungen laufen in der Rechnungswährung (Stripe-Untereinheiten, Stripe-Mindestbeträge pro Währung, der EUR-Mindestzahlungsbetrag zum heutigen Kurs umgerechnet). Siehe [Zahlungsabwicklung](./payment-processing.md).
- E-Rechnungen in einer anderen Währung als der Umsatzsteuerwährung des Ausstellers enthalten den Umsatzsteuerbetrag in dieser Währung (BT-6 / BT-111). Siehe [E-Rechnungsformate](./e-invoice-formats.md).

## Berichte und Buchhaltung

- Statistiken, Dashboards, die Admin-Übersicht, die Kundenübersicht, die Kostenrechnung und die Metriken **rechnen in die funktionale Währung des Mandanten um** (`BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`): Bewegungen zum Datum ihres Dokuments oder Ereignisses, offene Beträge zum heutigen Kurs. Beträge ohne Kurs werden **ausgelassen und pro Währung benannt**, nie geschätzt. Ansichten über alle Mandanten verwenden die funktionale Währung der betrachtenden Person.
- **Interne Kosten** (Kostensätze von Mitarbeitenden) werden pro Zeiteintrag und Dienstreise in der funktionalen Währung des Mandanten zum Kurs ihres Tages bewertet und eingefroren; ein Wechsel der funktionalen Währung bewertet sie neu. Sie erscheinen in den Statistiken zu Projekten, Übersicht, Fuhrpark und Kostenstellen (nur für Admins) und werden nie gebucht.
- Die [Buchhaltung](./accounting.md#fremdwährung) bucht in der funktionalen Währung und bewahrt die ursprünglichen Beträge auf; Kursdifferenzen gehen auf Kursgewinne bzw. -verluste. Alle Mandanten, die sich die Bücher teilen, müssen **dieselbe funktionale Währung** verwenden; jede relevante Einstellungsänderung erzwingt das. Umsatzsteuer-Voranmeldungen werden in die Umsatzsteuerwährung des Landes umgerechnet (siehe [Umsatzsteuer und steuerliche Behandlung](./vat-and-tax-treatment.md)).
- Die OSS-Schwelle, das Mahnminimum und die gesetzliche Pauschale sind EUR-Beträge und werden für andere Währungen umgerechnet (siehe [Umsatzsteuer und steuerliche Behandlung](./vat-and-tax-treatment.md) und [Mahnwesen](./dunning.md)).

## Wechselkurse

EZB-Referenzkurse werden an Werktagen abgerufen, sobald eine andere Währung als EUR im Einsatz ist, einschließlich der Währungen von Kostensätzen für Mitarbeitende (der erste Abruf lädt 90 Tage rückwirkend); manuelle Kurse haben Vorrang. Kurse werden bis zu 14 Tage nach ihrem Datum verwendet. Die Console-Seite **Administration → Finanzen → Wechselkurse** funktioniert mit und ohne Buchhaltung. Siehe [Buchhaltung: Wechselkurse ohne Buchhaltung](./accounting.md#wechselkurse-ohne-buchhaltung).

PAT-Scopes: Zum Lesen von Kursen ist `billing:admin` (`GET /admin/billing/exchange-rates*`) oder `accounting_audit:admin` (`GET /admin/billing/accounting/fx-rates`) nötig; zum Setzen eines manuellen Kurses oder Abrufen von EZB-Kursen ist auf beiden Routenfamilien `exchange_rates:admin` nötig, da Kurse für jeden Mandanten gelten. Die Währungseinstellungen (`BILLING_DEFAULT_CURRENCY`, `BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`) erfordern `settings:admin`. Siehe [Authentifizierung](./authentication.md#scope-modell).

## Landingpages

Die Landingpages von Decabill, Agenstra und ForePath teilen sich ein Währungskonzept (`@forepath/shared/frontend/feature-landingpage`):

- **Umschalter in der Fußzeile** neben der Sprachauswahl; beide Chips zeigen ihren aktuellen Wert (Globus + `English`, Währungssymbol + `EUR`) und heißen für Hilfstechnologien „Language“ / „Currency“. Das Währungsmenü listet EUR und jede Währung mit aktuellem Wechselkurs auf (bei langen Listen scrollbar).
- **Auswahl**: Ein `?currency=` in der URL hat Vorrang und wird im Browser gespeichert (`landing-currency`); andernfalls gilt der Mandanten-Standard (`BILLING_DEFAULT_CURRENCY`, EUR, wenn nicht gesetzt). Das serverseitige Rendering zeigt immer EUR; der Browser wechselt nach dem Laden der Kurse.
- **Live-Katalogpreise** stammen aus der öffentlichen Angebots-API in der gewählten Währung (`?currency=`, explizite oder aus EZB-Kursen abgeleitete Katalogpreise).
- **Feste Preise im Text** (Lizenzpreise, Umsatzstufen, Preistabellen, Ergebnisse von Rechnern, Beispielbeträge) sind EUR-Beträge, die mit den aktuellen Kursen aus `GET /public/exchange-rates` umgerechnet werden (ohne Authentifizierung, 15 Minuten Cache; EUR plus jede bekannte Währung mit einem Kurs, der höchstens 14 Tage alt ist) und mit den Nachkommastellen der jeweiligen Währung angezeigt werden. Ohne Kurs wird der EUR-Betrag angezeigt. Rechtliche Seiten behalten ihren vertraglichen EUR-Text.

Ist EUR ausgewählt, zeigen die Seiten genau die bisherigen EUR-Preise. Siehe [Servicetypen und Tarife](./service-types-and-plans.md).

## Weiterführende Dokumentation

- [Kundenprofile](./customer-profiles.md) – Abrechnungswährung und Regel für ihre Änderung
- [Abonnements](./subscriptions.md) – eingefrorene Preisgrundlage
- [Projekte](./projects.md) – Projektsätze pro Währung und eingefrorene Abrechnungswährung
- [Rechnungen](./invoices.md) – Währungen und bekannte Währungen
- [Buchhaltung](./accounting.md) – Fremdwährung, Wechselkurse, eine Währung pro Buchführungskreis
- [Kostenrechnung](./cost-accounting.md) – Währungen im Kostenstellenbuch
- [Umgebungskonfiguration](../deployment/environment-configuration.md) – `BILLING_DEFAULT_CURRENCY`, `BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`, `BILLING_ACCOUNTING_FX_*`

## Kunden-Cloud-Preise

Das Kunden-Cloud-Preisset (Dienste im eigenen Cloud-Konto des Kunden) hat eigene explizite Preise je Währung an den `*_customer_cloud`-Katalogzielen und folgt denselben Regeln (expliziter Preis, sonst EUR zum EZB-Kurs, am Abonnement eingefroren). Siehe [Kunden-Cloud-Konten](./customer-cloud-accounts.md).
