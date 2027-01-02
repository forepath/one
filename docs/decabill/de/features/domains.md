<!-- nav: Domains -->

# Domains

Kundinnen und Kunden bestellen, übertragen, verbinden und verlängern Domains wie Server: über Tarife, mit einem eigenen Abonnement je Domain. Das Add-on **Domain** enthält die gesamte Domainlogik und arbeitet mit jedem Registrar; die DNS-Zone einer Domain führt das Add-on [DNS](./dns-manager.md).

## Überblick

- Ein Servicetyp ist entweder für **Server** oder für **Domains**. Darüber entscheidet sein Anbieter: Registrare sind Anbieter der Art `domain`. Server-Anbieter und Registrare lassen sich in einem Servicetyp oder Tarif nicht mischen.
- **Ein Abonnement je Domain**: mit eigener Nummer, Verlängerung, Kündigung und eigenen Rechnungspositionen. Domains können mit Servern in einem Warenkorb liegen.
- Das Add-on **Domain** (Modulschlüssel `domain-manager`) setzt das Add-on **DNS** voraus. Beide gehören zu jedem Domain-Tarif und lassen sich nicht entfernen; in Server-Tarifen wird das Add-on Domain nicht angeboten.
- Statt des Kontos des Betreibers kann ein **eigenes Registrar-Konto** genutzt werden, auf Wunsch mit einem niedrigeren Preis im Tarif.
- Die Seiten **Domains** und **Domain-Kontakte** brauchen keinen Service: Sie sind verfügbar, sobald ein Tarif Domains anbietet.

### Architektur

- **Backend** (`libs/domains/decabill/contributors/domain-manager/backend`): eine eigene Bibliothek mit Controllern, Services, Entities, Einstellungen, Hintergrundaufgaben und einer Wurzeldatei (`domain-manager.contributor.ts`), die alles angibt, was das Add-on beiträgt.
- **Konsole** (`libs/domains/decabill/contributors/domain-manager/console`): eine eigene Bibliothek mit der Wurzeldatei `domain-manager.contributor-ui.ts`, dem Service-Tab, den Seiten, den Feldern für Bestellungen und Angebote, ihrem NgRx-Store, HTTP-Services, Typen und Texten.
- **Registrare** sind eigene Contributors und melden sich mit `domainRegistrar` an ([Pakete entwickeln](./building-packages.md)). Registrar-Konten der Kundschaft, Preise der Tarife und die öffentliche Liste der Endungen gehören zum Kern.

## Registrare

| Registrar            | Anbieter-ID            | Zugangsdaten                                                        |
| -------------------- | ---------------------- | ------------------------------------------------------------------- |
| OpenSRS              | `opensrs`              | `OPENSRS_USERNAME`, `OPENSRS_API_KEY`                               |
| Dynadot              | `dynadot`              | `DYNADOT_API_KEY`, `DYNADOT_API_SECRET`                             |
| ResellerInterface    | `resellerinterface`    | `RESELLERINTERFACE_USERNAME`, `RESELLERINTERFACE_PASSWORD`          |
| Cloudflare Registrar | `cloudflare-registrar` | `CLOUDFLARE_REGISTRAR_API_TOKEN`, `CLOUDFLARE_REGISTRAR_ACCOUNT_ID` |

OpenSRS, Dynadot und ResellerInterface haben zusätzlich ein Testsystem: `OPENSRS_SANDBOX`, `DYNADOT_SANDBOX`, `RESELLERINTERFACE_SANDBOX` (`true` oder `false`).

Zugangsdaten werden in dieser Reihenfolge gesucht: das eigene Registrar-Konto (ist eines gewählt, wird nie auf ein anderes ausgewichen), die Vorgaben des Servicetyps, die Einstellungen des Mandanten oder der Umgebung.

Was ein Registrar oder eine Endung nicht kann, bietet die Konsole nicht an:

| Registrar            | Grenzen                                                                                                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| OpenSRS              | Kein `.de`. Keine Transfersperre und kein WHOIS-Datenschutz bei Endungen, deren Registrierungsstellen beides nicht kennen (zum Beispiel `.eu`, `.nl`, `.at`, `.ch`, `.uk`)                                                                 |
| Dynadot              | DNS-Einträge lassen sich erst verwalten, wenn die Domain die Dynadot-Nameserver nutzt; keine `SRV`-Einträge                                                                                                                                |
| ResellerInterface    | Datenschutz und Sperre hängen von der Endung ab                                                                                                                                                                                            |
| Cloudflare Registrar | Nutzt immer die Cloudflare-Nameserver, daher werden Nameserver, Transfersperre und Transfercode bei Cloudflare verwaltet. Eine Domain muss die Nameserver ihrer Cloudflare-Zone nutzen, **bevor** sie zu Cloudflare übertragen werden kann |

Endungen, deren Registrierungsstellen Angaben verlangen, die das Add-on nicht abfragt (Firmennummern, Sitz im Land), fehlen bei jedem Registrar.

**Vor dem Verkauf:** Prüfen Sie die Bedingungen des Registrars für den Weiterverkauf. Der Verkauf von Domains über ein Cloudflare-Konto des Betreibers braucht die schriftliche Erlaubnis von Cloudflare. Eigene Konten der Kundschaft sind davon nicht betroffen.

## Domain-Tarife einrichten

1. Die Zugangsdaten des Registrars unter **Administration → Einstellungen → Anbieter** oder am Servicetyp eintragen.
2. Einen **Servicetyp** mit dem Registrar als Anbieter anlegen.
3. Einen **Tarif** anlegen. Domain-Tarife rechnen **ein Jahr im Voraus** ab; andere Intervalle werden abgelehnt.
4. **Einrichtungsgebühr**, **Erstpreis** und **Preis** eintragen ([Einrichtungsgebühr und Erstpreis](./service-types-and-plans.md#einrichtungsgebühr-und-erstpreis)). Die Einkaufspreise einer Endung werden einmal am Tag beim Registrar gelesen und sind die Grundlage der Margen.
5. Die **Endungen** eingrenzen (`domainTlds` in den Anbieter-Vorgaben, durch Kommas getrennt). Leer: alle Endungen des Registrars.
6. Optional: **mehrere Registrare** erlauben. Die Kundin oder der Kunde wählt einen aus, sonst wird der Registrar mit dem niedrigsten Verlängerungspreis genutzt.
7. Optional: **eigene Registrar-Konten** erlauben oder verlangen ([Eigene Cloud-Konten](./customer-cloud-accounts.md)).

Endungen und Preise eines neuen Tarifs stehen wenige Minuten nach dem Speichern bereit. Websites können sie ohne Anmeldung anzeigen ([öffentlicher Katalog](./service-types-and-plans.md#öffentlicher-katalog)).

**Widerruf:** Verbraucherinnen und Verbraucher können eine Bestellung in der Regel widerrufen. Registrierungen lassen sich nicht an die Registrierungsstelle zurückgeben. Prüfen Sie daher die Option zum Ausschluss des gesetzlichen Widerrufs am Servicetyp und lassen Sie die Formulierung rechtlich prüfen. Wird ein Widerruf angenommen, werden Einrichtungsgebühr und Preis vollständig erstattet.

## Bestellen

Domains werden im normalen [Bestellassistenten für Tarife](./cart-and-checkout.md) bestellt. Bei einem Domain-Tarif hat er statt der Server-Schritte einen Schritt **Domain** mit Namensprüfung, Kontakten und Nameservern. **Domain bestellen** auf der Seite Domains öffnet den Tarifkatalog, gefiltert auf Domains.

Die Namensprüfung umfasst bis zu 10 Namen auf einmal. Sobald eine Domain gewählt ist, steht neben dem Formular der Preis ihrer Endung; ein abweichender erster Preis und eine Einrichtungsgebühr sind darunter genannt.

| Art der Bestellung       | Was passiert                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| **Registrieren**         | Die Domain wird registriert und nutzt eine neue DNS-Zone                                                               |
| **Übertragen**           | Die Domain kommt von einem anderen Registrar. Braucht ihren Transfercode; dauert meist bis zu einer Woche              |
| **Vorhandene verbinden** | Eine Domain, die schon im eigenen Registrar-Konto liegt. Es wird nichts gekauft; ihre Nameserver bleiben, wie sie sind |

- Ein **Kontakt für den Inhaber** ist Pflicht, weitere Kontakte sind optional.
- **Premium-Domains** können nicht bestellt werden.
- Bestellungen, die eine Domain kaufen, brauchen eine ausdrückliche Bestätigung (`confirmDomainOrder: true`, sonst 400 `DOMAIN_ORDER_CONFIRMATION_REQUIRED`), auch an der Kasse und bei der Annahme eines Angebots.
- Angebote können Domains mit ausgehandelter Einrichtungsgebühr, ausgehandeltem Erstpreis und Preis enthalten.

**Keine doppelten Käufe.** Jede kostenpflichtige Anfrage wird vor dem Senden vermerkt. Geht die Antwort des Registrars verloren, wird die Domain dort zuerst nachgeschlagen und die Anfrage nie blind wiederholt. Die Bestellung bleibt „in Bearbeitung“, bis das Ergebnis feststeht. Vorübergehende Probleme mit dem Konto des Betreibers (Guthaben, Zugangsdaten, gesperrte Adresse) sieht das Team als Aufgabe; für die Kundschaft heißt es nur, dass sich die Bestellung verzögert.

## Domain-Einstellungen

Der Tab **Domain** des Service und die Seite der Domain zeigen Status, Ablauf, Registrar und Kontakte. Je nach Registrar und Endung ist möglich:

- **Transfersperre** und **WHOIS-Datenschutz** umschalten
- **DNSSEC** ein- oder ausschalten, für die Zone hier oder mit eigenen DS-Einträgen bei externen Nameservern
- die **DNS-Zone hier** oder **andere Nameserver** nutzen (2 bis 8)
- die **Kontakte** ändern; die Registrierungsstelle bittet den neuen Inhaber eventuell um eine Bestätigung per E-Mail
- **vorzeitig verlängern**
- den **Transfercode** anzeigen, um die Domain umzuziehen. Er erscheint nur in einer angemeldeten Sitzung, wird nie lesbar gespeichert und nie protokolliert

## Kontakte

Kontakte (Inhaber, Verwaltung, Technik, Rechnung) werden unter **Domains → Kontakte** verwaltet, bis zu 100 je Kunde. Sie werden verschlüsselt gespeichert. Ein Kontakt, den eine Domain nutzt, kann nicht gelöscht werden; eine Änderung geht auch an den Registrar.

## DNS-Zone

Jede registrierte oder übertragene Domain bekommt eine DNS-Zone im Add-on DNS, standardmäßig beim DNS-Anbieter des Betreibers oder beim DNS des Registrars. Einträge werden wie bei jeder eigenen Domain verwaltet, und die Domain kann Services zugewiesen werden. Lässt sich die Zone nicht anlegen, ist die Domain trotzdem sicher: Das Team bekommt eine Aufgabe, und es wird erneut versucht. Verbundene Domains behalten ihre Nameserver, bis sie umgestellt werden.

## Verlängerung und Ende

- Domains werden `BILLING_DOMAIN_RENEWAL_LEAD_DAYS` Tage (Standard 14) vor dem Ablauf beim Registrar verlängert. Die automatische Verlängerung beim Registrar ist ausgeschaltet, außer bei Cloudflare, wo es keinen anderen Weg gibt.
- **Gekündigt**: Die Domain wird nicht verlängert und läuft bis zu ihrem Ablauf. Decabill löscht nie eine Domain.
- **Gesperrt**: Die Domain funktioniert weiter, kann aber nicht geändert werden und wird erst nach Aufhebung der Sperre verlängert.
- **Wegzug**: Das Abonnement endet ohne Erstattung.
- **Eigenes Registrar-Konto**: Nach Vertragsende bleibt die Domain im Konto der Kundin oder des Kunden.

## Einstellungen

**Administration → Einstellungen → Add-ons → Domain**:

| Einstellung                        | Standard | Bereich         | Bedeutung                                                                                                                         |
| ---------------------------------- | -------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `BILLING_DOMAIN_RENEWAL_LEAD_DAYS` | `14`     | 2 bis 60        | Tage vor dem Ablauf, an denen verlängert wird. Eine spätere Kündigung wirkt eine Periode später                                   |
| `BILLING_DOMAIN_MIN_BALANCE`       | `0`      | 0 bis 1.000.000 | Das Team bekommt eine Aufgabe, wenn das Guthaben bei einem Registrar unter diesen Betrag fällt; `0`: nie                          |
| `BILLING_OUTBOUND_ADDRESSES`       | leer     |                 | Adressen, von denen Anfragen dieser Installation kommen (durch Kommas getrennt); wird angezeigt, wo sie freigegeben werden müssen |

## Benachrichtigungen

Ereignisse: `domain.activated`, `domain.failed`, `domain.renewed`, `domain.renewal_failed`, `domain.expiring`, `domain.expired`, `domain.verification_required`, `domain.transfer_out`, `domain.ended`. Alle sind [Webhooks](./webhooks.md) und [Hinweise](./notifications.md); alle außer `domain.renewed` senden auch eine E-Mail (Gruppe **Service**). Sie enthalten Namen, Daten und Codes, nie Kontaktdaten oder Transfercodes. Fehlgeschlagene Bestellungen und Verlängerungen, blockierte Zonen, unbestätigte Inhaber und Probleme mit Registraren findet das Team im [Action Center](./action-center.md).

## API

Berechtigungen: `domains:read|write|admin` und `domain_contacts:read|write|admin`.

| Zielgruppe | Methode          | Pfad                                                                                    | Berechtigung            |
| ---------- | ---------------- | --------------------------------------------------------------------------------------- | ----------------------- |
| Kunde      | GET              | `/contributor/addon/domain-manager/plans`, `…/plans/{planId}/tlds`                      | `domains:read`          |
| Kunde      | POST             | `/contributor/addon/domain-manager/check`                                               | `domains:read`          |
| Kunde      | GET              | `/contributor/addon/domain-manager/accounts/{accountId}/domains`                        | `domains:read`          |
| Kunde      | GET              | `/contributor/addon/domain-manager/domains`, `…/domains/{id}`, `…/{id}/operations`      | `domains:read`          |
| Kunde      | PUT              | `…/domains/{id}/nameservers`, `/lock`, `/privacy`, `/dnssec`, `/contacts`               | `domains:write`         |
| Kunde      | POST             | `…/domains/{id}/renew`, `/retry`, `/refresh`, `/verification-email`                     | `domains:write`         |
| Kunde      | POST             | `…/domains/{id}/auth-code`                                                              | nur angemeldete Sitzung |
| Kunde      | GET, POST        | `/contributor/addon/domain-manager/contacts`                                            | `domain_contacts:*`     |
| Kunde      | GET, PUT, DELETE | `/contributor/addon/domain-manager/contacts/{id}`                                       | `domain_contacts:*`     |
| Admin      | GET, PUT, POST   | `/admin/billing/contributor/addon/domain-manager/…` (gleiche Routen, kein Transfercode) | `domains:admin`         |
| Admin      | GET              | `/admin/billing/contributor/addon/domain-manager/contacts`                              | `domain_contacts:admin` |

Domains werden über die normalen Endpunkte für Bestellung, Warenkorb und Angebote bestellt, mit `domain`, `domainAction` und `domainOwnerContactId` in der gewünschten Konfiguration.

**MCP-Server:** Kauf, Verlängerung, erneuter Versuch, DNSSEC und Kontaktänderungen lassen sich nicht rückgängig machen; Assistenten brauchen dafür [`run_delete_operation`](./mcp-server.md). Den Transfercode bekommen Assistenten nicht.
