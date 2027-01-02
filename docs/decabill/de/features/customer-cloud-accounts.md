<!-- nav: Kunden-Cloud-Konten -->

# Kunden-Cloud-Konten

Kunden können Dienste in **ihrem eigenen Cloud-Anbieter-Konto** betreiben (zum Beispiel in ihrem eigenen Hetzner-Projekt) statt im Konto der Plattform. Sie hinterlegen die Zugangsdaten jedes Kontos einmal im Kundenportal (**Konto → Cloud-Konten**) und wählen das Konto bei der Bestellung eines Tarifs, der es erlaubt. Decabill stellt den Server dann mit diesen Zugangsdaten bereit, betreibt, überwacht und entfernt ihn. Ein Kunden-Cloud-Konto ist eine weitere Ebene über den Plattform-Anbietervorgaben des Diensttyps; ein Kunde kann mehrere Konten pro Diensttyp haben (zum Beispiel eines pro Projekt).

Konten bei **DNS-Providern** für eigene Domains des Kunden stehen auf derselben Seite (Tab **DNS**), siehe [DNS: Eigene DNS-Konten](./dns-manager.md#eigene-dns-konten).

Konten bei **Registraren** stehen im Tab **Domains**. Sie funktionieren wie die anderen Konten; ein Tarif kann sie erlauben oder verlangen, mit eigenem Preis. Manche Registrare nehmen Anfragen nur von freigegebenen Adressen an: Das Formular zeigt dann die Adressen aus `BILLING_OUTBOUND_ADDRESSES`. Nach Vertragsende bleibt die Domain im Konto des Kunden. Siehe [Domains](./domains.md).

## Tarife

Die Karte **Kundenauswahl** eines Tarifs legt fest, ob Kunden ihr eigenes Konto nutzen dürfen:

| Modus        | Bedeutung                                                                                            |
| ------------ | ---------------------------------------------------------------------------------------------------- |
| `prohibited` | Nur Plattform-Infrastruktur (Standard; alle bestehenden Tarife). Angefragte Konten werden ignoriert. |
| `optional`   | Kunden wählen Plattform-Infrastruktur oder eines ihrer Cloud-Konten.                                 |
| `required`   | Kunden müssen den Dienst in einem ihrer Cloud-Konten betreiben.                                      |

Die Option setzt einen Diensttyp voraus, dessen Anbieter Kunden-Cloud-Konten unterstützt (`supportsCustomerCloudAccounts` in `GET /service-types/providers`; alle eingebauten Anbieter unterstützen es). Das gewählte Konto bestimmt den Anbieter: Mit Anbieterauswahl im Tarif folgt der Anbieter dem Konto; ein auf einen Anbieter festgelegter Tarif akzeptiert nur Konten dieses Anbieters.

## Provider ohne Zugangsdaten der Plattform

Kunden können mit dem eigenen Konto jeden Provider nutzen, den der Tarif erlaubt (`allowedProviders`). Die Plattform braucht dafür keine Zugangsdaten: Servertypen, Regionen, Betriebssystem-Images, Verfügbarkeit und Preise werden mit den Zugangsdaten des gewählten Kontos gelesen. Um eigene Infrastruktur bei weniger Providern anzubieten als für Kundenkonten, erlauben Sie im Tarif alle Provider und hinterlegen Zugangsdaten der Plattform nur für Ihre.

Der öffentliche Preisrechner kennt kein Konto. Er bietet Provider ohne Zugangsdaten der Plattform für eigene Konten an, kann deren Servertypen aber nicht auflisten: Er zeigt den Standardtyp des Tarifs (falls für den Provider einer festgelegt ist) und verweist auf die Bestellung, die jeden erlaubten Typ anbietet (`serverTypesAtOrder`). Hängt der Preis vom Servertyp ab, folgt auch der Preis in der Bestellung (`priceAtOrder`). Mit `customerCloudPricingMode: custom` oder einem festen Preis (ohne tägliche Neuberechnung und ohne Servertyp-Auswahl) zeigt der Rechner für jeden Provider einen Preis.

## Preise

Dienste in einem Kunden-Cloud-Konto werden mit dem **Kunden-Cloud-Preisset** abgerechnet, das am Abonnement eingefroren wird (`priceVariant: customer_cloud`):

- **Tarif**: `customerCloudPricingMode` ist `standard` (gleiche Preise wie auf Plattform-Infrastruktur, Standard) oder `custom` (eigener Grundpreis, prozentuale und feste Marge in der Basiswährung des Tarifs). Eigene Preise addieren nie den Preis des Servertyps (der Kunde bezahlt den Anbieter direkt) und werden nicht täglich neu berechnet.
- **Add-ons** (und die Kinder von Cloud-Init-Konfigurationen): standardmäßig `standard`, `custom` mit eigenem Grundpreis am Add-on.
- **Verbrauchszähler**: Jede Zähler-Verknüpfung an Tarif, Diensttyp und Add-on hat optional einen Kunden-Cloud-Stückpreis und eine Freimenge. Ohne sie behält ein Zähler seinen Standardpreis, außer **vom Anbieter gelieferte Zähler** (zum Beispiel vom Anbieter gemeldeter Traffic): Sie werden bei Kunden-Cloud-Diensten nicht berechnet.
- **Währungen**: wie bei den Standardpreisen: Ein expliziter Preis je Währung an den `*_customer_cloud`-Katalogzielen (`service_plan_customer_cloud`, `addon_customer_cloud`, `service_plan_meter_customer_cloud`, `service_type_meter_customer_cloud`, `addon_meter_customer_cloud`) gewinnt, sonst wird der EUR-Preis zum EZB-Kurs umgerechnet. Eine Basiswährung außer EUR behält den eingegebenen Betrag als verwalteten expliziten Preis.

Tarif-Antworten enthalten `customerCloudCustomerPrice` (den Preis in der Währung des Kunden), die Bestellvorschau (`POST /pricing/preview`) und das Abonnement enthalten `priceVariant`. Preisänderungen des Kunden-Cloud-Preissets migrieren nur Kunden-Cloud-Abonnements (Änderungen der Standardpreise nur Standard-Abonnements).

## Konten

| Endpunkt                                      | Scope                  | Zweck                                                                   |
| --------------------------------------------- | ---------------------- | ----------------------------------------------------------------------- |
| `GET /customer-cloud-accounts/options`        | `cloud_accounts:read`  | Anbieter mit ihren Zugangsdatenfeldern und die passenden Diensttypen    |
| `GET /customer-cloud-accounts`                | `cloud_accounts:read`  | Eigene Konten                                                           |
| `POST /customer-cloud-accounts`               | `cloud_accounts:write` | Konto hinzufügen (Zugangsdaten werden geprüft)                          |
| `PATCH /customer-cloud-accounts/:id`          | `cloud_accounts:write` | Umbenennen, Diensttypen zuordnen, (de)aktivieren, Zugangsdaten erneuern |
| `POST /customer-cloud-accounts/:id/verify`    | `cloud_accounts:write` | Gespeicherte Zugangsdaten erneut prüfen                                 |
| `DELETE /customer-cloud-accounts/:id`         | `cloud_accounts:write` | Konto ohne laufende Dienste löschen                                     |
| `GET /customer-cloud-accounts/:id/services`   | `cloud_accounts:read`  | Dienste im Konto                                                        |
| `GET /customer-cloud-accounts/choices`        | `cloud_accounts:read`  | Gültige, aktive Konten für eine Bestellung (`serviceTypeId`, nur Namen) |
| `/admin/billing/customer-cloud-accounts(...)` | `cloud_accounts:admin` | Admins und Manager: Liste je Kunde, prüfen, sperren, Auswahl            |

- **Felder je Anbieter**: Hetzner, DigitalOcean, Vultr und Akamai (Linode) benötigen ein Token oder einen Schlüssel, AWS eine Zugriffsschlüssel-ID und den geheimen Schlüssel, Azure Mandanten-, Client- und Abonnement-ID sowie ein Clientgeheimnis, dataforest ein API-Token und eine Projekt-ID. Nötige Berechtigungen: siehe [Server-Bereitstellung](./server-provisioning.md#unterstützte-provider).
- **Zugangsdaten sind nur schreibbar**: verschlüsselt gespeichert (AES-256-GCM), nie zurückgegeben; Antworten nennen nur, welche Felder gesetzt sind (`credentialsConfigured`). Admins sehen oder ändern sie nie.
- **Prüfung** beim Anlegen, beim Erneuern und auf Wunsch: Das Token muss akzeptiert werden und Server anlegen dürfen. Abgelehnte, nur lesende oder unvollständige Zugangsdaten werden zurückgewiesen (400 mit `code`); ist der Anbieter nicht erreichbar, wird das Konto als `unverified` gespeichert. Nur `valid` und aktive Konten sind bestellbar.
- **Erneuerung** hält laufende Dienste am Laufen: Die neuen Zugangsdaten müssen jeden laufenden Server des Kontos sehen (gleiches Projekt), sonst wird die Änderung abgelehnt (`project_mismatch`).
- **Vorab einrichten**: Ein Konto kann hinzugefügt werden, bevor ein Tarif es erlaubt, auch ohne Servicetypen; diese werden später beim Bearbeiten zugewiesen. Bestellungen setzen voraus, dass der Servicetyp des Tarifs zugewiesen ist.
- **Löschen** wird abgelehnt, solange Dienste im Konto laufen (409); beendete Dienste verlieren die Verknüpfung. Deaktivierte Konten sind für neue Bestellungen nicht wählbar.
- **Sperre**: Mitarbeiter können ein Konto sperren (`PATCH` mit `isActive: false`) und wieder entsperren (`isActive: true`). Ein gesperrtes Konto ist für neue Bestellungen nicht wählbar, und der Kunde kann es weder aktivieren noch löschen (403 `customer_account_locked`); Umbenennen, das Erneuern der Zugangsdaten und laufende Dienste sind nicht betroffen. Der Kunde wird über beides benachrichtigt. Eine Sperre gilt nur für diesen Kontoeintrag: Sie hindert den Kunden nicht daran, ein weiteres Konto hinzuzufügen.
- Höchstens 50 Konten pro Kunde; Schreibzugriffe und Prüfungen sind begrenzt.

## Bestellungen, Angebote und Bereitstellung

- **Bestellungen und Warenkörbe** senden das gewählte Konto als `requestedConfig.customerCloudAccountId`. Der Server prüft es (Inhaber, Mandant, gültig, aktiv, dem Diensttyp des Tarifs zugeordnet, Anbieter des Tarifs) und speichert es am Abonnement-Element. Tarifvorgaben, die auf Ressourcen des Plattform-Kontos verweisen (Hetzner `firewallId`, AWS `subnetId` und `securityGroupId`, Azure `networkSecurityGroupId`), werden entfernt. Kunden-Cloud-Bestellungen werden nie nachbestellt: Eine nicht verfügbare Konfiguration wird abgelehnt.
- **Angebote**: Tarifpositionen können als Kunden-Cloud markiert werden (`customerCloud`, bei Pflicht-Tarifen erzwungen) und optional `recommendedCloudAccountId` tragen. Der Kunde wählt das Konto bei der Annahme (`cloudAccountSelections` an `POST /offers/:id/accept`; Admins, die die Annahme erfassen, nutzen dasselbe Feld); ohne Wahl gilt die Empfehlung.
- **Strikte Zugangsdaten**: Jeder Anbieteraufruf des Dienstes (Bereitstellung, Ein- und Ausschalten, Sperre, Metriken, Updates, Servertyp-Wechsel, Add-ons, Rückbau) nutzt die Zugangsdaten des Kontos und fällt nie auf das Plattform-Token zurück.
- **Rückbau** mit abgelehnten Zugangsdaten wird dreimal versucht; danach endet das Abonnement trotzdem und der Server verbleibt in der Cloud des Kunden (`leftInCustomerCloudAt` am Element, Ereignis `subscription.service.left_in_customer_cloud`, E-Mail an den Kunden, Aufgabe für das Team für 30 Tage).
- **Sperre**: Admins können Kunden-Cloud-Dienste nicht manuell sperren (400 `customer_cloud_manual_suspension`); automatische Sperren (Mahnwesen) und alle anderen Aktionen bleiben.

## Benachrichtigungen und Webhooks

| Ereignis                                                 | Webhook | In-App                                       | E-Mail (Verteilergruppe Dienste) |
| -------------------------------------------------------- | ------- | -------------------------------------------- | -------------------------------- |
| `customer_cloud_account.created` / `updated` / `deleted` | ja      | nein                                         | nein                             |
| `customer_cloud_account.verified`                        | ja      | löst den Hinweis zu abgelehnten Zugangsdaten | nein                             |
| `customer_cloud_account.verification_failed`             | ja      | Kunde, Gefahr                                | ja (einmal je Wechsel)           |
| `customer_cloud_account.locked`                          | ja      | Kunde, Warnung                               | ja                               |
| `customer_cloud_account.unlocked`                        | ja      | Kunde, Erfolg; löst den Hinweis zur Sperre   | ja                               |
| `subscription.service.left_in_customer_cloud`            | ja      | Kunde, Warnung                               | ja                               |

Nutzdaten enthalten nur IDs, Namen, Anbieter und Status-Codes, nie Zugangsdaten. Das Aufgabencenter zeigt dem Team **Kunden-Cloud-Konten ungültig** (laufende Dienste in abgelehnten Konten) und **Server in Kunden-Clouds verblieben**.

## Siehe auch

- [Kundenseitige Anbieterauswahl](./customer-provider-selection.md)
- [Diensttypen und Tarife](./service-types-and-plans.md)
- [Mehrwährung](./multi-currency.md)
- [Verbrauchszähler](./usage-meters.md)
- [Angebote](./offers.md)
- [Mahnwesen](./dunning.md)
