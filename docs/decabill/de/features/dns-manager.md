<!-- nav: DNS Manager -->

# DNS Manager

DNS-Zonen des Betreibers und von Kunden, verwaltet über einen DNS-Provider. Decabill nutzt sie für die Hostnamen bereitgestellter Services und lässt Kunden mit dem Add-on **DNS Manager** die Einträge ihres Service in einem Tab **DNS Manager** verwalten.

## Übersicht

- **DNS-Provider** sind austauschbar. Eingebaut ist der Provider `cloudflare`; weitere Provider werden über `DYNAMIC_DNS_PROVIDERS` geladen (siehe [Dynamische Provider-Plugins](./dynamic-provider-plugins.md#dns-provider)). `BILLING_DEFAULT_DNS_PROVIDER` wählt den Provider pro Mandant (Standard `cloudflare`).
- **DNS-Zonen** werden unter **Administration → Anbieter → DNS** verwaltet (Route `/administration/dns-zones`). Die Seite **Anbieter** hat zwei Tabs: **Tarife** (Servicetypen) und **DNS**.
- Eine Plattformzone pro Mandant kann die **Hostnamen-Zone** sein: Dort entstehen die generierten Hostnamen bereitgestellter Services (`<hostname>.<zone>`). Siehe [Server-Bereitstellung](./server-provisioning.md#tls-und-dns).
- Das Add-on **DNS Manager** (Modulschlüssel `dns-manager`) ergänzt die [Servicedetails](./service-details.md) um den Tab **DNS Manager**. Kunden verwalten dort Einträge von Subdomains unter Plattformzonen und von eigenen Domains.
- Die Zugangsdaten des Providers werden bei jedem Aufruf im Mandantenkontext gelesen. Mandanten-Overrides wirken daher ohne Neustart, und jeder Mandant kann ein eigenes Konto beim Provider nutzen.

## DNS-Provider

`GET /admin/billing/dns/providers` listet die registrierten Provider mit `type`, `displayName`, `configured`, `isDefault` und `capabilities` (`recordTypes`, `zoneCreation`, `proxied`).

### Cloudflare

| Einstellung             | Zweck                                                                                                                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | API-Token. Benötigt **Zone → DNS → Edit** für die von Decabill verwalteten Zonen; für Kundenzonen zusätzlich **Zone → Zone → Edit** auf dem Konto (Zonen anlegen und löschen) |
| `CLOUDFLARE_ACCOUNT_ID` | Konto (32 Hex-Zeichen), in dem neue Kundenzonen angelegt werden. Nur zum Anlegen von Zonen bei Cloudflare nötig                                                               |

Beide sind Mandanten-Einstellungen unter **Administration → Einstellungen → Anbieter → DNS** (Gruppe **Cloudflare**) und wirken ohne Neustart. Die Provider-Referenz einer Cloudflare-Zone ist ihre Zone-ID (32 Hex-Zeichen). Cloudflare unterstützt alle unten genannten Eintragstypen, das Anlegen von Zonen und Proxy-Einträge.

## DNS-Zonen

| Feld                      | Bedeutung                                                                                                                          |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `name`                    | Zonen-Apex (Kleinbuchstaben; internationalisierte Namen als Punycode). Pro Mandant eindeutig                                       |
| `kind`                    | `platform` (Zone des Betreibers, von Services gemeinsam nutzbar) oder `customer` (eigene Domain eines Kunden). Als Typ markiert    |
| `providerType`            | DNS-Provider der Zone (Standard: `BILLING_DEFAULT_DNS_PROVIDER`)                                                                   |
| `providerZoneRef`         | Referenz der Zone beim Provider (Cloudflare: Zone-ID)                                                                              |
| `status`                  | `pending` (Nameserver noch nicht delegiert), `active` oder `error`                                                                 |
| `nameservers`             | Nameserver, an die die Domain delegiert werden muss (vom Provider gemeldet)                                                        |
| `isServiceHostnameZone`   | Hostnamen von Services entstehen in dieser Zone. Höchstens eine Zone pro Mandant; das Setzen entfernt die Markierung anderer Zonen |
| `allowCustomerSubdomains` | Tarife dürfen Subdomains dieser Zone für das Add-on DNS Manager anbieten                                                           |
| `ownerUserId`             | Kundenzonen: der Kunde, dem die Domain gehört (optional)                                                                           |
| `createdAtProvider`       | Decabill hat die Zone beim Provider angelegt (nur solche Zonen lassen sich beim Provider löschen)                                  |
| `description`             | Freitext für Admins                                                                                                                |

Kundenzonen können weder Hostnamen-Zone sein noch Kunden-Subdomains anbieten.

### Zone hinzufügen

Der Dialog **Zone hinzufügen** (`POST /admin/billing/dns/zones`) kennt drei Varianten:

1. **Per Referenz übernehmen**: Mit `providerZoneRef` wird die Zone beim Provider gelesen; ihr Name muss `name` entsprechen. So wird ein Name nie an eine andere Zone des Provider-Kontos gebunden.
2. **Per Name suchen**: Ohne Referenz sucht Decabill im Provider-Konto eine Zone mit diesem Namen.
3. **Beim Provider anlegen**: Mit `createAtProvider: true` und ohne vorhandene Zone legt der Provider sie an (erfordert `zoneCreation`). Die Zone bleibt `pending`, bis die Domain an die angezeigten Nameserver delegiert ist.

Der Provider muss für den Mandanten konfiguriert sein. **Beim Anbieter prüfen** (`POST …/zones/{id}/verify`) aktualisiert Status und Nameserver.

### Zone löschen

`DELETE /admin/billing/dns/zones/{id}` wird abgelehnt, solange Services Freigaben in der Zone haben oder Hostnamen von Services darin liegen. Mit `?deleteAtProvider=true` wird die Zone auch beim Provider gelöscht; das ist nur für Zonen erlaubt, die Decabill dort angelegt hat.

### Angebote in Tarifen

Eine Plattformzone mit `allowCustomerSubdomains` kann in Tarifen angeboten werden (`GET` / `PUT /admin/billing/dns/zones/{id}/plans`, Body `{ offers: [{ planId, labelMode }] }`). Jeder Tarif steht einmal in der Liste, mit einem Label-Modus:

| Label-Modus           | In der Konsole         | Verhalten                                                                 |
| --------------------- | ---------------------- | ------------------------------------------------------------------------- |
| `generated`           | Generiert              | Beim Aktivieren des Add-ons DNS Manager wird ein zufälliges Label erzeugt |
| `custom`              | Vom Kunden gewählt     | Der Kunde wählt im Tab DNS ein Label nach Wunsch                          |
| `custom_or_generated` | Gewählt oder generiert | Der Kunde wählt ein Label oder lässt Decabill eines erzeugen              |

Nur Services eines anbietenden Tarifs mit aktivem Add-on DNS Manager erhalten Subdomains der Zone.

## Hostnamen von Services

Die Bereitstellung (Sofortbestellungen und [Nachbestellungen](./backorders.md)) legt den A-Eintrag `<hostname>.<zone>` in der Hostnamen-Zone des Mandanten an. Die Position speichert die Zone (`dns_zone_id`) und die Eintrags-ID (`dns_record_ref`). Beim Rückbau wird der Eintrag daher aus der Zone gelöscht, in der er angelegt wurde, auch wenn sich die Hostnamen-Zone inzwischen geändert hat.

**Bisherige Konfiguration:** Ohne Hostnamen-Zone funktionieren `CLOUDFLARE_ZONE_ID` und `DNS_BASE_DOMAIN` weiter wie bisher. Beim Start übernimmt ein Mandant ohne DNS-Zonen diese Werte einmalig als Plattformzone mit Hostnamen-Markierung (idempotent; Provider `cloudflare`). Danach verwalten Sie die Zone auf der DNS-Seite; die beiden Einstellungen werden nicht mehr benötigt.

## Add-on DNS Manager

| Aspekt         | Details                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------- |
| Modulschlüssel | `dns-manager`                                                                                            |
| Typ            | `module` (hauseigener Contributor; auch über `DYNAMIC_ADDON_MODULES` ladbar)                             |
| Service-Tab    | `id: dns-manager`, Bezeichnung `DNS Manager`, `order: 110`                                               |
| Aktivierung    | Legt pro Tarifangebot im Modus `generated` eine generierte Subdomain an (im Rahmen des Subdomain-Limits) |
| Deaktivierung  | Gibt Subdomains frei (alle Einträge darunter werden gelöscht) und löst Kundenzonen vom Service           |

Der DNS Manager ist ein **integriertes Add-on**: Decabill hält sein Katalog-Add-on in jedem Mandanten vor (beim Start mit Preis `0` angelegt; ein vorhandenes Katalog-Add-on des Moduls wird samt Konfiguration übernommen). Integrierte Add-ons sind immer aktiv und können nicht gelöscht werden; Schlüssel, Implementierungstyp und Modulschlüssel sind fest. Name, Beschreibung, Preise, Standardwerte, Kompatibilität, Unter-Add-ons und Zähler bleiben konfigurierbar. Im Katalog zu stehen bietet es noch nirgends an: Hängen Sie es wie jedes andere Add-on an (siehe [Add-ons: Integrierte Add-ons](./addons.md#integrierte-add-ons)), genau wie der [Container Manager](./container-manager.md).

Das Add-on ist ein **eigenständiger hauseigener Contributor**, aufgebaut wie der Container Manager:

- **Backend** (`contributors/dns-manager`): `DnsManagerContributorModule` mit den DNS-Manager-Controllern für Kunden und Admins, dem DNS-Manager-Service, den Label-Reservierungen und der Definition des Add-on-Moduls. Plattform-DNS bleibt im Kern (`dns/`): Provider, Zonen, Zonenangebote der Tarife, Zonenfreigaben und Service-Hostnamen. Die DNS-Provider-Registry ist ein gemeinsamer Host-Singleton.
- **Konsole** (`contributors/dns-manager`): das Modul `dnsManagerContributorUi` mit Service-Tab, HTTP-Service, Typen und Konstanten.

### Konfiguration

Die Limits stammen aus den Admin-Standardwerten des Katalog-Add-ons. Die Felder erscheinen nicht im Bestellformular, und Werte aus der Bestellung werden für Limits nie verwendet. Werte über dem Maximum werden gekappt; ungültige Werte fallen auf den Standard zurück. Für Admins gilt das Subdomain-Limit nicht.

| Feld                       | Werte             | Standard | Bedeutung                                                         |
| -------------------------- | ----------------- | -------- | ----------------------------------------------------------------- |
| `DNS_DEFAULT_ACCESS`       | `read` \| `write` | `write`  | Zugriff neuer Freigaben                                           |
| `DNS_RECORD_QUOTA`         | 0 bis 1000        | `50`     | Maximale Einträge pro Zone oder Subdomain                         |
| `DNS_SUBDOMAIN_LIMIT`      | 0 bis 50          | `3`      | Maximale Subdomains pro Service                                   |
| `DNS_ALLOW_CUSTOMER_ZONES` | `true` \| `false` | `false`  | Kunden dürfen eigene Domains hinzufügen (höchstens 5 pro Service) |

### Freigaben und Zugriff

Ein Service erreicht DNS nur über **Freigaben** (Grants):

| Scope       | Zonenart | Umfasst                                               |
| ----------- | -------- | ----------------------------------------------------- |
| `zone`      | customer | Die gesamte Kundenzone                                |
| `subdomain` | platform | Ein Label einer Plattformzone und alle Namen darunter |

Jede Freigabe hat einen eigenen Zugriff, `read` (**Nur lesen**) oder `write` (**Bearbeitbar**). Im Admin-Modus ist der Tab immer schreibbar; Admins können Zonen und Subdomains freigeben, den Zugriff einer Freigabe umschalten und jede Freigabe entfernen. Kunden können Freigaben entfernen, die sie selbst angelegt haben (beanspruchte und generierte Subdomains, eigene Domains), aber keine von einem Admin zugewiesenen.

### Aktionen für Kunden

- **Domain kopieren**: die Kopier-Schaltfläche (erste in der Schaltflächengruppe neben der Domain-Auswahl) kopiert die gewählte Zone bzw. Subdomain; das Menü jedes Eintrags bietet **Namen kopieren** (vollständige Domain des Eintrags) und **Inhalt kopieren**, auch bei Freigaben nur zum Lesen.
- **Subdomain hinzufügen**: ein Label in einer vom Tarif angebotenen Zone beanspruchen, gemäß Label-Modus. Eigene Labels brauchen mindestens 3 Zeichen (Buchstaben, Ziffern, einzelne Bindestriche). Reservierte Labels werden abgelehnt, etwa `www`, `mail`, `api`, `admin`, `ns1`, `mx1` und weitere Infrastrukturnamen, ebenso Labels, die in der Zone bereits vergeben sind (einschließlich Hostnamen von Services in der Hostnamen-Zone).
- **Generieren** (Label-Modi `generated` und `custom_or_generated`): läuft automatisch, wenn der Dialog auf einer Subdomain-Zone mit leerem Namen öffnet (und beim Zonenwechsel); die Schaltfläche trägt ein neues freies Label ein und reserviert es 15 Minuten für den Service; von anderen Services reservierte Labels gelten als vergeben. Angelegt wird erst mit **Subdomain hinzufügen**. Erneutes Generieren ersetzt die Reservierung.
- **Eigene Domain hinzufügen** (wenn `DNS_ALLOW_CUSTOMER_ZONES` `true` ist): Die Zone wird beim Standard-DNS-Provider des Mandanten angelegt und bleibt ausstehend, bis der Kunde die Domain an die angezeigten Nameserver delegiert. Abgelehnt, wenn die Domain sich mit einer bereits von Decabill verwalteten Zone überschneidet (gleicher Name, übergeordnete oder untergeordnete Zone) oder im Provider-Konto schon existiert. Beim Entfernen wird die Zone auch beim Provider gelöscht.
- **Einträge**: Einträge einer Freigabe auflisten, anlegen, bearbeiten und löschen (Änderungen erfordern Schreibzugriff).

### Einträge

| Regel      | Details                                                                                                    |
| ---------- | ---------------------------------------------------------------------------------------------------------- |
| Typen      | `A`, `AAAA`, `CNAME`, `TXT`, `MX`, `SRV`, `CAA`, `NS` (soweit der Provider sie unterstützt)                |
| Subdomains | `NS` ist nicht erlaubt (keine Delegation innerhalb einer gemeinsamen Zone); Namen bleiben in der Subdomain |
| Geschützt  | `NS` und `SOA` des Zonen-Apex verwaltet die Plattform; sie lassen sich nicht ändern                        |
| TTL        | `1` (automatisch) oder 60 bis 86400 Sekunden                                                               |
| Proxy      | Nur `A`, `AAAA` und `CNAME`, wenn der Provider es unterstützt                                              |
| Kontingent | `DNS_RECORD_QUOTA` Einträge pro Freigabe                                                                   |

Eintragsnamen werden relativ zur Freigabe angegeben (`@` für ihre Wurzel). Vor dem Ändern oder Löschen wird der Eintrag erneut beim Provider gelesen und gegen die Freigabe geprüft.

### Verwaltete Einträge

Einträge, die ein anderes Add-on über die interne Modul-API des DNS Managers anlegt (`DnsManagerModuleApi.ensureOwnedRecord`, `removeOwnedRecords`), z. B. die Hostnamen von Installationen des [Application Stores](./application-store.md), sind in `billing_dns_owned_records` gekennzeichnet (Freigabe, Eintrags-ID beim Provider, Eigentümer-Modul und Referenz; keine Inhalte). Der Tab zeigt sie mit Schloss und dem Namen des Eigentümers und ohne Bearbeiten oder Löschen; die API lehnt Änderungen mit `403` und `code: DNS_RECORD_OWNED_BY_MODULE` ab, über jede Freigabe, die die Zone abdeckt. Der Eigentümer handelt für den Kunden: Einträge kommen nur in Freigaben, die der Kunde beschreiben darf, das Kontingent gilt, und ein bestehender Eintrag gleichen Namens wird nie übernommen. Wird eine Freigabe zurückgegeben, verschwinden ihre Zeilen mit ihren Einträgen.

### Sicherheit

- Kunden-Routen setzen voraus, dass das Abonnement dem Aufrufer gehört (sonst 404) und einen aktiven Status hat. Ohne aktives Add-on DNS Manager antworten sie mit 404.
- Gesperrte Services: Kunden-Routen antworten mit 403; Admins behalten den Zugriff (siehe [Servicedetails: Sperrung](./service-details.md#sperrung)).
- Anlegen, Ändern und Löschen von Einträgen, Beanspruchen von Subdomains, Hinzufügen von Domains und Entfernen von Freigaben sind auf 30 Anfragen pro Minute und Client begrenzt.
- Beim Freigeben einer Subdomain werden zuerst ihre Einträge gelöscht, sodass ein späterer Inhaber sie nie übernimmt.
- Fehler des Providers werden als allgemeine Meldungen zurückgegeben; Zugangsdaten verlassen den Server nie.

## API

| Zielgruppe | Methode      | Pfad                                                                                                    | Scope       |
| ---------- | ------------ | ------------------------------------------------------------------------------------------------------- | ----------- |
| Kunde      | GET          | `/subscriptions/{subscriptionId}/items/{itemId}/dns-manager` (Übersicht: Freigaben, Angebote, Limits)   | `dns:read`  |
| Kunde      | POST         | `…/dns-manager/subdomains` (`{ zoneId, label?, generate? }`)                                            | `dns:write` |
| Kunde      | POST         | `…/dns-manager/subdomains/suggest` (`{ zoneId }`: freies Label, 15 Minuten reserviert, nichts angelegt) | `dns:write` |
| Kunde      | POST         | `…/dns-manager/zones` (`{ name }`)                                                                      | `dns:write` |
| Kunde      | DELETE       | `…/dns-manager/grants/{grantId}`                                                                        | `dns:write` |
| Kunde      | GET          | `…/dns-manager/grants/{grantId}/records`                                                                | `dns:read`  |
| Kunde      | POST         | `…/dns-manager/grants/{grantId}/records`                                                                | `dns:write` |
| Kunde      | PUT / DELETE | `…/dns-manager/grants/{grantId}/records/{recordId}`                                                     | `dns:write` |
| Admin      | GET          | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/dns-manager`                              | `dns:admin` |
| Admin      | POST         | `…/dns-manager/grants` (`{ zoneId, label?, access? }`), `…/dns-manager/zones`                           | `dns:admin` |
| Admin      | POST         | `…/dns-manager/grants/{grantId}` (`{ access }`)                                                         | `dns:admin` |
| Admin      | DELETE       | `…/dns-manager/grants/{grantId}`                                                                        | `dns:admin` |
| Admin      | GET / POST   | `…/dns-manager/grants/{grantId}/records`                                                                | `dns:admin` |
| Admin      | PUT / DELETE | `…/dns-manager/grants/{grantId}/records/{recordId}`                                                     | `dns:admin` |
| Admin      | GET          | `/admin/billing/dns/providers`                                                                          | `dns:admin` |
| Admin      | GET / POST   | `/admin/billing/dns/zones` (`?kind=`, `?search=`)                                                       | `dns:admin` |
| Admin      | GET / POST   | `/admin/billing/dns/zones/{id}` (POST aktualisiert)                                                     | `dns:admin` |
| Admin      | DELETE       | `/admin/billing/dns/zones/{id}` (`?deleteAtProvider=true`)                                              | `dns:admin` |
| Admin      | POST         | `/admin/billing/dns/zones/{id}/verify`                                                                  | `dns:admin` |
| Admin      | GET / PUT    | `/admin/billing/dns/zones/{id}/plans`                                                                   | `dns:admin` |

Admin-Routen erfordern die Rolle Admin oder Manager. Body von Einträgen: `{ type, name?, content, ttl?, priority?, proxied? }` (`priority` für `MX` und `SRV`). Die Antwortschemas stehen in der OpenAPI-Spezifikation.

### Scopes für persönliche Zugriffstoken

| Scope       | Erlaubt                                                                                              |
| ----------- | ---------------------------------------------------------------------------------------------------- |
| `dns:read`  | Zonen und Einträge der eigenen Services (Tab DNS Manager)                                            |
| `dns:write` | Einträge der eigenen Services, Beanspruchen von Subdomains, Hinzufügen und Entfernen eigener Domains |
| `dns:admin` | Zonenverwaltung, Angebote in Tarifen und DNS aller Services (nur Admins und Manager)                 |

## Webhooks

| Event                                                                           | Payload                                                                                                  |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `dns_zone.created`, `dns_zone.updated`, `dns_zone.deleted`, `dns_zone.verified` | `id`, `name`, `kind`, `providerType`, `status`, `isServiceHostnameZone`                                  |
| `dns_zone.grant.created`, `dns_zone.grant.updated`, `dns_zone.grant.deleted`    | `id`, `subscriptionId`, `zoneId`, `scope`, `label` (nur Subdomains), `access`, `origin`                  |
| `dns_zone.record.created`, `dns_zone.record.updated`, `dns_zone.record.deleted` | `subscriptionId`, `grantId`, `zoneId`, `recordId`, `recordType`, `name`, `actor` (`admin` \| `customer`) |

Der Inhalt von Einträgen ist nie enthalten (er kann Verifizierungs-Token enthalten). Die Events nennen Kundendomains und können nicht an `GET`-Webhook-Endpunkte zugestellt werden. Siehe [Webhooks](./webhooks.md#dns).

## Einstellungen

Unter **Administration → Einstellungen → Anbieter → DNS** (Mandanten-Einstellungen, kein Neustart):

| Einstellung                    | Standard     | Zweck                                                                          |
| ------------------------------ | ------------ | ------------------------------------------------------------------------------ |
| `BILLING_DEFAULT_DNS_PROVIDER` | `cloudflare` | Provider für neue Zonen und Kundendomains                                      |
| `CLOUDFLARE_API_TOKEN`         | leer         | Cloudflare-API-Token (geheim)                                                  |
| `CLOUDFLARE_ACCOUNT_ID`        | leer         | Cloudflare-Konto für neue Zonen                                                |
| `CLOUDFLARE_ZONE_ID`           | leer         | Bisherige Konfiguration: Zone der Service-Hostnamen (Gruppe **Legacy**)        |
| `DNS_BASE_DOMAIN`              | leer         | Bisherige Konfiguration: Basisdomain der Service-Hostnamen (Gruppe **Legacy**) |

Plugin-Provider ergänzen diese Kategorie um eigene Einstellungen. Siehe [Umgebungskonfiguration](../deployment/environment-configuration.md#bereitstellung-und-dns).

## Weiterführende Dokumentation

- **[Server-Bereitstellung](./server-provisioning.md)** Hostnamen von Services und TLS
- **[Add-ons](./addons.md)** Katalog-Add-ons und Modulschlüssel
- **[Servicedetails](./service-details.md)** Tab DNS
- **[Servicetypen und Tarife](./service-types-and-plans.md)** Provider-Seite und Tarife
- **[Dynamische Provider-Plugins](./dynamic-provider-plugins.md#dns-provider)** Eigene DNS-Provider
- **[Webhooks](./webhooks.md)** Zustellung von Events
