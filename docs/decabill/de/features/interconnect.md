<!-- nav: Interconnect -->

# Interconnect

Eigenes Decabill-Add-on-Modul, das die Server eines Kunden (und externe Geräte wie Laptops oder Büro-Router) zu **privaten Netzen** verbindet: standardmäßig ein WireGuard-Mesh, auf Wunsch Hub and Spoke, optional GRE-, gretap- oder VXLAN-Verbindungen, statisches oder dynamisches Routing (FRR mit OSPF, BGP und BFD) und Peering mit Netzen anderer Kunden. Netze umfassen mehrere Services und werden deshalb in einem eigenen Bereich **Netzwerke** verwaltet (Kunden öffnen ihn über den Tab **Module** des Dashboards, Admins über den Bereich **Erweiterungen** der Seitenleiste); jeder Service zeigt zusätzlich einen Tab **Interconnect** auf der Seite [Servicedetails](./service-details.md).

Interconnect ist ein **in sich geschlossener eigener Contributor**:

- **Backend** (`libs/domains/decabill/contributors/interconnect/backend`): eine eigene Bibliothek mit Controllern, Services, Entities, Repositories, Einstellungen, Jobs, E-Mails und einer Stammdatei (`interconnect.contributor.ts`), die alles nennt, was sie beiträgt. Der Rest von Decabill kennt nur die allgemeinen Hooks der Add-on-Module (Service-Tabs, Navigationseinträge, benötigte Module, Bereitschaft, Jobs, Einstellungen, `getServiceSummary`, `getMetrics`). Alle Änderungen am Server laufen über die interne API des Add-ons [Netzwerk](./network-manager.md#interne-modul-api).
- **Konsole** (`libs/domains/decabill/contributors/interconnect/console`): eine eigene Bibliothek mit der Stammdatei `interconnect.contributor-ui.ts`, dem Service-Tab, den Seiten **Netzwerke** für Kunden und Admins (`routes` für den Navigationseintrag `networks`), NgRx-Store, HTTP-Service, Schlüsselhilfen im Browser, Typen und den Bezeichnungen seiner Einstellungen.
- **API** (`libs/domains/decabill/contributors/interconnect/api`): die Schnittstelle `InterconnectApi` hinter dem Token `INTERCONNECT_API`, über die andere Add-ons etwas in Netzen betreiben.

## Übersicht

| Aspekt           | Details                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Katalogschlüssel | `interconnect`                                                                                                                                                           |
| Modulschlüssel   | `interconnect`                                                                                                                                                           |
| Typ              | `module` (eigener Contributor)                                                                                                                                           |
| Benötigtes Modul | `network-manager` (`requiredModules`): wird mit ausgewählt, vor Interconnect bereitgestellt und danach abgebaut; lässt sich nicht entfernen, solange Interconnect bleibt |
| Service-Tab      | `id: interconnect`, Bezeichnung `Interconnect`, `order: 150`                                                                                                             |
| Navigation       | Eintrag `networks` (Symbol `diagram-3`, `order: 100`) im Kundenbereich (`/addons/networks`) und in der Administration (`/administration/extensions/networks`)            |
| Bereitstellung   | Nicht blockierend: Die Aktivierung registriert den Service und tritt im Hintergrund bei, sobald das Add-on Netzwerk bereit ist                                           |
| Betriebssystem   | Ubuntu ab 22.04, Debian ab 12, Rocky Linux, AlmaLinux und CentOS Stream ab 9                                                                                             |
| Preise           | Mit Preis `0` angelegt; vom Admin wie jedes andere Add-on konfigurierbar (abgerechnet je Service, Netze sind kostenlos)                                                  |

Interconnect ist wie das Add-on Netzwerk ein **integriertes Add-on**: Decabill hält sein Katalog-Add-on in jedem Mandanten vor (immer aktiv, nicht löschbar; Schlüssel, Implementierungstyp und Modulschlüssel sind fest). Admins hängen es wie jedes andere Add-on an Tarife (siehe [Add-ons: Integrierte Add-ons](./addons.md#integrierte-add-ons)). Wegen `requiredModules` ist das Add-on Netzwerk ein gesperrtes Abhängigkeits-Kind: Wer Interconnect bestellt, bestellt das Add-on Netzwerk mit; das Entfernen von Interconnect lässt das Add-on Netzwerk bestehen, und das Entfernen des Add-ons Netzwerk, solange Interconnect bleibt, wird mit `CONFIG_CHANGE_ADDON_REQUIRED` abgelehnt (siehe [Add-ons: Modulabhängigkeiten und Laufzeit-Guards](./addons.md#modulabhängigkeiten-und-laufzeit-guards)).

### Konfiguration des Katalog-Add-ons

| Feld                                     | Standard | Bedeutung                                                                                                         |
| ---------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------- |
| `INTERCONNECT_CUSTOMER_ACCESS`           | `write`  | `read`: Kunden sehen ihre Netze nur; Admins können sie immer ändern                                               |
| `INTERCONNECT_UNINSTALL_ON_DEACTIVATION` | `false`  | `true`: Das Entfernen des Add-ons von einem laufenden Service entfernt auch die Interconnect-Werkzeuge vom Server |

Die Werte kommen aus dem aktuellen Katalog-Add-on (Standardwerte des Admins; `true`, `1` und `yes` gelten unabhängig von Groß- und Kleinschreibung als wahr); bei der Bestellung erfasste Werte werden nie verwendet. Netzweite Änderungen nutzen den strengsten Wert: Sobald eines der aktiven Interconnect-Add-ons des Kunden `read` ist, ist der Kunde nur lesend (`403`, `code: INTERCONNECT_READ_ONLY`).

Kunden können Netze vorbereiten, **bevor einer ihrer Services Interconnect hat**: Sie legen eigene Netze innerhalb des Limits je Kunde an, bearbeiten und löschen sie, sofern das aktive Katalog-Add-on nicht `read` ist. Mitglieder, externe Geräte, Verbindungen, Subnetze, Richtlinie, Routing und Peerings lassen sich erst ändern, wenn ein Service das Add-on hat; bis dahin meldet die API `serviceRequired: true`. Bietet kein aktiver Tarif Interconnect an, werden Anlegen und Bearbeiten abgelehnt (`403`, `code: ADDON_NOT_OFFERED`); Löschen bleibt möglich.

## Einstellungen

Die Einstellungen stehen unter **Administration → Einstellungen → Add-ons → Interconnect**. Jeder Leser begrenzt auf den Bereich; ein ungültiger Wert fällt auf den Standard zurück.

| Einstellung                                             | Standard        | Bereich                   | Bedeutung                                                                                   |
| ------------------------------------------------------- | --------------- | ------------------------- | ------------------------------------------------------------------------------------------- |
| `BILLING_INTERCONNECT_MAX_NETWORKS_PER_CUSTOMER`        | `10`            | 0 bis 1000                | Netze, die ein Kunde anlegen kann                                                           |
| `BILLING_INTERCONNECT_MAX_MEMBERS_PER_NETWORK`          | `50`            | 2 bis 250                 | Mitglieder (Server und externe Geräte) eines Netzes                                         |
| `BILLING_INTERCONNECT_MAX_EXTERNAL_MEMBERS_PER_NETWORK` | `20`            | 0 bis 250                 | Externe Geräte (WireGuard-Clients) eines Netzes                                             |
| `BILLING_INTERCONNECT_MAX_LINKS_PER_MEMBER`             | `64`            | 1 bis 500                 | Verbindungen eines Servers (ein volles Mesh wächst quadratisch)                             |
| `BILLING_INTERCONNECT_MAX_SUBNETS_PER_MEMBER`           | `16`            | 0 bis 256                 | Subnetze, die ein Mitglied in ein Netz ankündigt                                            |
| `BILLING_INTERCONNECT_MAX_PEERINGS_PER_NETWORK`         | `8`             | 0 bis 100                 | Peerings mit anderen Netzen (offen und aktiv)                                               |
| `BILLING_INTERCONNECT_OVERLAY_POOL_V4`                  | `10.200.0.0/16` | IPv4-Netz, /8 bis /24     | Pool, aus dem die IPv4-Bereiche neuer Netze vergeben werden                                 |
| `BILLING_INTERCONNECT_NETWORK_PREFIX_LENGTH`            | `24`            | 16 bis 28                 | Größe des IPv4-Bereichs eines neuen Netzes (nie kürzer als der Pool)                        |
| `BILLING_INTERCONNECT_IPV6_ULA`                         | `true`          | boolesch                  | Neue Netze erhalten ein IPv6-/64 aus einem Unique-Local-/48 des Mandanten                   |
| `BILLING_INTERCONNECT_PORT_RANGE_START`                 | `51820`         | 1024 bis 65535            | Erster UDP-Port von WireGuard- und VXLAN-Verbindungen auf den Servern                       |
| `BILLING_INTERCONNECT_PORT_RANGE_END`                   | `52819`         | 1024 bis 65535            | Letzter UDP-Port (ein umgekehrter Bereich fällt auf den Standard zurück)                    |
| `BILLING_INTERCONNECT_ASN_RANGE_START`                  | `4200000000`    | 4200000000 bis 4294967294 | Erste private ASN (RFC 6996) für Netze mit dynamischem Routing                              |
| `BILLING_INTERCONNECT_ASN_RANGE_END`                    | `4200099999`    | 4200000000 bis 4294967294 | Letzte private ASN (ein umgekehrter Bereich fällt auf den Standard zurück)                  |
| `BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED`          | `true`          | boolesch                  | Netze mit dynamischem Routing (FRR) erlauben                                                |
| `BILLING_INTERCONNECT_PEERING_ENABLED`                  | `true`          | boolesch                  | Peering mit Netzen anderer Kunden erlauben                                                  |
| `BILLING_INTERCONNECT_PEERING_INVITATION_TTL_HOURS`     | `72`            | 1 bis 720                 | Wie lange eine Peering-Einladung angenommen werden kann                                     |
| `BILLING_INTERCONNECT_COLLECT_INTERVAL`                 | `300000`        | mindestens 60000          | Intervall der Abfrage von Verbindungszustand und Datenverkehr in ms (Neustart erforderlich) |
| `BILLING_INTERCONNECT_COLLECT_CONCURRENCY`              | `3`             | 1 bis 16                  | Parallel abgefragte und abgeglichene Server                                                 |
| `BILLING_INTERCONNECT_RECONCILE_INTERVAL`               | `300000`        | mindestens 60000          | Intervall in ms des Jobs, der die Server an ihre Netze angleicht (Neustart erforderlich)    |
| `BILLING_INTERCONNECT_HANDSHAKE_STALE_SECONDS`          | `180`           | 30 bis 86400              | Eine WireGuard-Verbindung ohne Handshake für diese Dauer gilt als inaktiv                   |
| `BILLING_INTERCONNECT_CHANGE_RETENTION_DAYS`            | `90`            | 1 bis 3650                | Aufbewahrung des Änderungsverlaufs der Netze in Tagen                                       |

Beide Job-Intervalle werden zusätzlich auf den Bereich der Contributor-Jobs begrenzt (15 Sekunden bis 24 Stunden).

## Funktionsweise

### Netze und Mitglieder

Ein **Netz** gehört einem Kunden und hat einen Namen (je Kunde eindeutig), einen IPv4-Bereich (aus dem Overlay-Pool vergeben oder gewählt, nie überlappend mit einem anderen Netz des Mandanten oder einem reservierten Bereich), ein optionales IPv6-/64, einen Standard-Transport, eine optionale MTU, eine Standardrichtlinie und einen Routing-Modus (`static` oder `dynamic`).

**Mitglieder** sind die Server des Kunden (Services mit aktivem Interconnect-Add-on) und externe Geräte. Jedes Mitglied erhält je Familie eine Overlay-Adresse (IPv4 ab `.1` aufwärts; die IPv6-Adresse spiegelt den IPv4-Host-Anteil). Ein Server kann Mitglied mehrerer Netze sein; die Netze eines Servers erreichen sich nie gegenseitig.

| Rolle     | Bedeutung                                                                                                                                                |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `member`  | Einfaches Mitglied (ein Spoke, sobald das Netz einen Hub hat). Externe Geräte sind immer einfache Mitglieder; sie können Subnetze hinter sich ankündigen |
| `hub`     | Transit-Server: Spokes verbinden sich nur mit Hubs, Hubs leiten zwischen ihnen weiter                                                                    |
| `gateway` | Transit-Server, der zusätzlich Subnetze hinter sich ankündigen, mit anderen Netzen peeren und BGP mit externen Routern sprechen darf                     |

Mitgliedsstatus: `waiting` (das Add-on Netzwerk ist noch nicht bereit), `joining` (die Interconnect-Werkzeuge werden installiert), `active`, `failed`, `leaving`, `unreachable` (der Service ist gesperrt oder nicht erreichbar). Ein eigener Synchronisationsstatus (`in_sync`, `pending`, `failed`) zeigt, ob der Server den aktuellen Stand trägt.

### Topologie

| Netz                     | Verbindungen                                                                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Ohne Hubs                | Volles Mesh aller Server (Gateways eingeschlossen)                                                                                        |
| Mit mindestens einem Hub | Hubs und Gateways bilden untereinander ein Mesh; jeder Spoke verbindet sich mit jedem Hub (Verkehr zwischen Spokes läuft über einen Hub)  |
| Externe Geräte           | Verbinden sich mit jedem Hub und Gateway; ein Netz mit externen Mitgliedern braucht mindestens einen (`409`, `INTERCONNECT_HUB_REQUIRED`) |

Die Verbindungen werden bei jeder Änderung an Mitgliedern oder Rollen neu berechnet. Die Zahl der Verbindungen je Server begrenzt `BILLING_INTERCONNECT_MAX_LINKS_PER_MEMBER`.

### Verbindungen, Schnittstellen und Ports

Jede Verbindung ist eine eigene Schnittstelle `dic-<8 hex>` (auf beiden Seiten derselbe Name, abgeleitet von der ID der Verbindung) mit der Overlay-Adresse des Mitglieds und einer Host-Route zur Gegenseite. WireGuard- und VXLAN-Verbindungen nutzen je Verbindung und Server einen UDP-Port aus dem Port-Bereich. VXLAN-Verbindungen erhalten eine feste VNI, GRE-Verbindungen einen festen Schlüssel. Im statischen Modus werden die angekündigten Subnetze der Gegenseite über die Verbindung geroutet, Spokes routen den Netzbereich über ihren Hub. WireGuard-`AllowedIPs` enthalten die Overlay-Adressen und angekündigten Subnetze der Gegenseite, nie deren Underlay-Endpunkt. UDP-Ports, die Anwendungen des Application Store auf dem Server veröffentlichen, werden ausgelassen.

Die MTU einer Verbindung ist die MTU des Netzes oder der Standard des Transports (WireGuard `1420`, GRE `1476`, gretap `1462`, VXLAN `1450`), abgesenkt passend zum Underlay (z. B. bei privaten Netzen des Providers) und nie unter `1280`.

### Transporte

| Transport   | Verschlüsselung | Hinweise                                                                                |
| ----------- | --------------- | --------------------------------------------------------------------------------------- |
| `wireguard` | Ja              | Standard; einziger Transport für externe Geräte und Peerings; optionaler Pre-Shared Key |
| `gre`       | **Nein**        | Layer-3-Tunnel (IP-Protokoll 47)                                                        |
| `gretap`    | **Nein**        | Layer 2 über GRE                                                                        |
| `vxlan`     | **Nein**        | Layer 2 über UDP                                                                        |

Der Transport wird je Netz festgelegt und lässt sich je Verbindung überschreiben (`transport`, `null` kehrt zum Standard des Netzes zurück). GRE, gretap und VXLAN sind auf jedem Underlay erlaubt, auch über das Internet, übertragen den Verkehr aber **unverschlüsselt**: Verbindungen zeigen in der Konsole die Warnung **Unverschlüsselt** und tragen in der API `unencrypted: true`.

Server bei Vultr, Akamai (Linode), AWS, Azure und dataforest werden immer über ihre öffentlichen Adressen verbunden: Ihre privaten Netze gehören meist nur zu einem Server, einem Konto oder einer Region, auch wenn die Adressbereiche gleich aussehen. Bei AWS und Azure übersetzt der Provider die öffentliche Adresse, Tunnel beginnen deshalb bei der privaten Adresse des Servers. Nutzen Sie für Azure-Server WireGuard: Azure leitet GRE zwischen virtuellen Maschinen nicht über das Internet weiter.

### Privates Underlay

Interconnect braucht keine Einrichtung beim Provider und ruft keine Provider-API auf. Die Erkennung des Add-ons Netzwerk listet die privaten Netze, an denen ein Server hängt (RFC 1918, 100.64.0.0/10 und IPv6-ULA-Adressen auf anderen Schnittstellen als der primären, dazu die private IP des Providers). Haben beide Enden einer Verbindung eine Adresse im selben privaten Netz, das der Provider bestätigt (die private IP, die der Provider für jeden Server meldet, etwa ein privates Hetzner-Netz oder eine DigitalOcean-VPC), nutzt die Verbindung diese Adressen automatisch (bevorzugt), sonst die öffentlichen Adressen (IPv4, wenn beide eine haben, sonst IPv6). Andere private Netze, die die Erkennung findet (lokale VLANs, Bonds, selbst angelegte Netze), werden nie automatisch gewählt, weil ein gemeinsames Subnetz allein nicht beweist, dass sich die Server erreichen; sie lassen sich je Verbindungsende auswählen (siehe unten). Das Underlay lässt sich je Verbindung festlegen (`underlay: private` wird abgelehnt, wenn die beiden Server kein privates Netz teilen; `null` kehrt zur Automatik zurück).

**Endpunkt je Verbindungsende:** Die Underlay-Adresse jedes Server-Endes lässt sich je Verbindung auswählen (Konsole: **Verbindung bearbeiten**, Feld **Endpunkt** je Ende; API: `endpointA` / `endpointB`, `null` oder eine leere Zeichenkette kehrt zur Automatik zurück). Die auswählbaren Adressen stammen aus dem zwischengespeicherten Host-Zustand (`GET …/links/{linkId}/endpoint-candidates`, kein Host-Aufruf): die öffentliche IPv4- / IPv6-Adresse des Servers (Interconnect-Zusammenfassung, sonst die öffentliche IP des Providers) und seine Adressen in erkannten privaten Netzen, jeweils mit Familie, Schnittstelle und Netz. Ein ausgewählter Endpunkt hat Vorrang vor dem festgelegten Underlay; das Underlay (`private` / `public`) ergibt sich aus den Adressen. Ist nur ein Ende ausgewählt, wählt das andere Ende seine Adresse im selben privaten Netz (private Adresse) oder seine öffentliche Adresse derselben Familie. Angenommen werden nur auf dem Server erkannte Adressen (`400`, `INTERCONNECT_ENDPOINT_INVALID`, auch für externe Geräte, die ihren eigenen Endpunkt nutzen); Enden, die sich nicht erreichen können (verschiedene Familien, keine Adresse des anderen Endes im selben privaten Netz), werden abgelehnt (`409`, `INTERCONNECT_ENDPOINT_UNREACHABLE`). Bei einer Peering-Verbindung wählt die verwaltende Seite nur ihr eigenes Ende. Ein geänderter Endpunkt baut die Verbindung neu auf (neue Pre-Shared-Key-Generation) und gleicht beide Server ab. Wird eine ausgewählte Adresse nicht mehr erkannt, fällt die Verbindung auf die automatische Wahl zurück und die Netzdetails enthalten die Warnung `INTERCONNECT_ENDPOINT_PIN_STALE` (`linkId`, `address`), bis die Auswahl geändert wird oder die Adresse zurück ist. Verbindungen mit ausgewähltem Endpunkt zeigen in der Verbindungstabelle ein Nadel-Symbol.

### Angekündigte und erkannte Subnetze

Gateways können Subnetze hinter sich ankündigen (z. B. ein privates Netz des Providers oder ein Docker-Netz): manuell (`source: manual`) oder aus den auf dem Server erkannten Subnetzen gewählt (`source: detected`, `GET …/members/{memberId}/subnet-candidates`, angenommen werden nur tatsächlich erkannte Subnetze). Jedes Subnetz hat eine Metrik (Standard `100`); kündigen mehrere Gateways dasselbe Subnetz an, entstehen redundante Wege. Standardrouten, reservierte Bereiche und die Overlay-Bereiche der Netze des Kunden können nie angekündigt werden. Öffentliche Subnetze bleiben für eigene Netze erlaubt, ein Subnetz, das sich mit dem eigenen Underlay des Gateways überschneidet (seine öffentlichen Adressen und die Netze seiner primären Schnittstelle), wird jedoch abgelehnt (`409`, `INTERCONNECT_ADDRESS_CONFLICT`), damit ein Gateway seine eigene Anbindung nicht in das Mesh routet.

**Subnetze hinter externen Geräten:** Auch ein externes Gerät (zum Beispiel ein Büro-Router) kann Subnetze hinter sich ankündigen, manuell eingegeben. Kündigen Sie ein Subnetz bei dem Mitglied an, hinter dem es tatsächlich liegt:

- Jeder Server erhält die Route und die WireGuard-Freigabe (`AllowedIPs`) automatisch: Verbundene Hubs und Gateways senden den Verkehr direkt an das Gerät, alle anderen Server über einen Hub oder ein Gateway. In dynamischen Netzen verteilt ein verbundener Server die Subnetze und die Adresse des Geräts über OSPF, weil Geräte kein OSPF sprechen.
- Das Gerät muss den Verkehr weiterleiten (zum Beispiel `net.ipv4.ip_forward=1`), und die Hosts im Subnetz brauchen eine Route zurück in den Overlay-Bereich über das Gerät (oder das Gerät maskiert).
- Ein Subnetz, das sich mit einem Netz eines beliebigen Servers des Interconnect-Netzes überschneidet (öffentliche Adressen, primäre Schnittstelle, erkannte private Netze), wird abgelehnt (`409`, `INTERCONNECT_ADDRESS_CONFLICT`). Tritt ein solcher Server später bei, lässt er das Subnetz aus, und das Netz zeigt die Warnung `INTERCONNECT_SUBNET_REJECTED`.
- Andere externe Geräte brauchen ihre Konfiguration erneut, wenn sich Subnetze ändern; die eigenen Subnetze eines Geräts sind nie Teil seiner Konfiguration.

**Routen werden verwaltet:** Die Routen auf `dic-*`-Schnittstellen erscheinen im Tab Netzwerk als von Interconnect verwaltet und lassen sich dort nicht entfernen; von Hand angelegte Routen über diese Schnittstellen werden abgelehnt. Eine einfache Route könnte allein nicht funktionieren, weil WireGuard Verkehr zu Zielen ohne Freigabe verwirft.

**Nicht erreichbare Subnetze:** Kündigt ein Gateway ein Subnetz an, zu dem es keine Route hat (die Standardroute und Schnittstellen von Interconnect zählen nicht), zeigen Netz und Service die Warnung `INTERCONNECT_SUBNET_UNREACHABLE`.

### Richtlinie

Die Verkehrsrichtlinie des Mesh liegt in einer eigenen nftables-Tabelle `inet decabill_ic` (Datei `policy.nft`), die nur Verkehr auf `dic-*`-Schnittstellen filtert; alles andere bleibt der Firewall des Servers überlassen. Je Netz gilt die Reihenfolge:

1. Bestehender und zugehöriger Verkehr passiert.
2. Peering-Schnittstellen dürfen nur ihre erlaubten Präfixe erreichen (und nur über sie erreicht werden).
3. Verkehr zwischen zwei Netzen desselben Servers wird verworfen.
4. Die geordneten Regeln des Netzes (`allow` oder `deny`; Protokoll `any`, `tcp`, `udp` oder `icmp`; optionaler Port oder Bereich; Quelle und Ziel `any`, ein Mitglied, ein Subnetz oder ein CIDR; Kommentar), der erste Treffer gilt (höchstens 200 Regeln).
5. Die Standardrichtlinie des Netzes (`allow` oder `deny`).

Weitergeleiteter Verkehr (Hubs, Gateways, Peering-Gateways) folgt denselben Regeln, auch Verkehr, der von einer anderen Schnittstelle des Servers (zum Beispiel einem angekündigten LAN) in das Mesh geht, sodass die Standardrichtlinie `deny` in beide Richtungen gilt; Server, die für ein Netz nicht weiterleiten, verwerfen dessen weitergeleiteten Verkehr. `PUT …/policy` ersetzt die ganze geordnete Liste.

Add-ons können für eigene Zwecke Ports zwischen Mitgliedern öffnen, zum Beispiel ein Docker-Swarm des Add-ons [Container](./container-manager.md). Die Richtlinie zeigt sie als gesperrte Einträge unter **Von Add-ons geöffnet**. Solange ein Netz so genutzt wird, können die beteiligten Mitglieder es nicht verlassen, und das Netz kann nicht gelöscht werden (`409`, `INTERCONNECT_IN_USE`). Sie gelten vor Peerings und Regeln: offen nur für die beteiligten Server über die Verbindungen dieses Netzwerks, geschlossen für alle anderen, auch für per Peering verbundene Netzwerke und andere Netzwerke desselben Servers.

### Zusammenspiel mit dem Add-on Netzwerk

Interconnect fasst Firewall und Netzwerkkonfiguration des Servers nie selbst an. Jede Änderung am Server ist eine eigene Änderung über `NetworkManagerApi.applyOwnedChange` (Besitzermodul `interconnect`, Referenz = ID der Verbindung oder des Mitglieds) und nutzt damit die Sperre je Service, die Sperre auf dem Server `/run/decabill-network-change.lock`, Commit-Confirm mit automatischer Rücknahme und den Änderungsverlauf des Add-ons Netzwerk (Arten `interconnect.*`). Das Add-on Netzwerk hält für Interconnect:

- eingehende Freigaben für den UDP-Port jeder WireGuard- und VXLAN-Verbindung (Quelle: die Underlay-Adresse der Gegenseite) und für GRE (Protokoll `gre`) bei GRE- und gretap-Verbindungen,
- das Annehmen von Verkehr auf `dic-*`-Schnittstellen (bei firewalld mit genauen Schnittstellennamen, da firewalld keine Platzhalter kennt),
- Forward-Regeln und IPv4- / IPv6-Weiterleitung auf Hubs, Gateways und Peering-Gateways.

Diese Einträge erscheinen im Tab des Add-ons Netzwerk mit Schloss und **Verwaltet von Interconnect** und lassen sich dort nicht entfernen (siehe [Netzwerk: Von anderen Add-ons verwaltete Einträge](./network-manager.md#von-anderen-add-ons-verwaltete-einträge)); `dic-*`-Schnittstellen sind ebenso markiert. Auf Docker-Servern (die `FORWARD`-Richtlinie von Docker verwirft gerouteten Verkehr) nimmt das Anwendungsprogramm `dic-+`-Verkehr in der Kette `DOCKER-USER` an und entfernt diese Regeln wieder, wenn der Server keine Verbindungen mehr hat.

### Bereitschaft und Beitritt

Die Aktivierung ist **nicht blockierend**: Die Installation des Add-ons Netzwerk kann bis zu 20 Minuten dauern, länger als ein Konfigurationsänderungs-Job laufen darf. Die Bereitstellung registriert den Service sofort (die Add-on-Zeile wird aktiv) und wartet im Hintergrund auf die allgemeine Bereitschaft des Add-ons Netzwerk (Abfrage alle 20 Sekunden, höchstens 30 Minuten); so lange zeigen die Mitglieder **Wartet auf das Add-on Netzwerk**. Sobald es bereit ist, werden die Interconnect-Werkzeuge installiert und der Server tritt seinen Netzen bei. Der Abgleich-Job holt das nach, wenn die API zwischendurch neu gestartet wurde oder das Warten abgelaufen ist. Eine fehlgeschlagene Installation des Add-ons Netzwerk lässt die Mitglieder mit Fehler auf `waiting`; **Erneut versuchen** im Tab beginnt von vorn.

Jede Änderung über die API löst einen sofortigen Abgleich der betroffenen Server aus (entprellt, begrenzt durch `BILLING_INTERCONNECT_COLLECT_CONCURRENCY`); der Abgleich-Job vergleicht den Sollzustand jedes Servers (aus der Datenbank berechnet) mit dem Server und wendet nur Unterschiede an. Ein unveränderter Zustand führt zu keiner Änderung am Server.

### Externe Mitglieder

Externe Geräte (Laptops, Telefone, Router) treten über WireGuard bei und verbinden sich mit den Hubs und Gateways des Netzes.

- **Schlüssel im Browser:** Die Konsole erzeugt das Schlüsselpaar im Browser (natives WebCrypto X25519) und sendet nur den öffentlichen Schlüssel; alternativ lässt sich ein vorhandener öffentlicher Schlüssel einfügen. Der private Schlüssel wird **nie** an Decabill gesendet oder dort gespeichert.
- **Konfiguration:** Nach dem Speichern setzt die Konsole eine wg-quick-Konfiguration zusammen, in die sie den privaten Schlüssel lokal einfügt, und bietet sie einmal als Download und QR-Code an. `GET …/external-members/{memberId}/config` liefert die serverseitigen Teile erneut (Adressen, MTU, Gegenstellen mit öffentlichem Schlüssel, Endpunkt, `AllowedIPs`, Keepalive `25`, `pskEnabled`), nie einen privaten Schlüssel.
- **Optional:** ein fester Endpunkt (`endpointHost`, `listenPort`), wenn das Gerät erreichbar ist; mobile Geräte verbinden sich zu den Servern.

### Pre-Shared Keys

WireGuard-Verbindungen können einen Pre-Shared Key nutzen (`pskEnabled`). Schlüssel sind **nur auf der Durchreise**: Decabill erzeugt je Schlüsselgeneration 32 zufällige Bytes (externe Geräte: der Browser), hält sie im Speicher des Prozesses, bis beide Enden sie angewendet haben, und schreibt sie nie in die Datenbank, den Änderungsverlauf, das Audit-Protokoll oder Logs. Auf den Servern liegen sie in `/etc/decabill/interconnect/psk/<interface>.key` (`600`), damit Verbindungen einen Neustart überstehen. **Erneuern** (`POST …/links/{linkId}/psk/rotate`) startet eine neue Schlüsselgeneration für beide Enden; bei Verbindungen mit einem externen Gerät liefert der Browser den Schlüssel (`presharedKey`), und die neue Konfiguration muss auf dem Gerät geladen werden. Ein Schlüssel, der verloren geht, bevor beide Enden ihn angewendet haben (z. B. nach einem Neustart der API), wird durch eine neue Generation für beide Enden ersetzt. Wird eine Verbindung zwischen zwei Servern neu aufgebaut, wird ihr Schlüssel ebenfalls erneuert: Ändern sich Transport, Underlay, Endpunkte oder Ports (vom Kunden festgelegt oder vom Abgleich erkannt), erhalten beide Enden eine neue Schlüsselgeneration. Verbindungen zu externen Geräten behalten ihren Schlüssel, bis er mit dem Gerät ausdrücklich erneuert wird.

### Dynamisches Routing

`PUT …/routing` mit `mode: dynamic` stellt ein Netz auf FRR um (bei Bedarf aus den Paketquellen der Distribution installiert, ospfd, bgpd und bfdd eingeschaltet; läuft im Hintergrund und kann Minuten dauern):

- **OSPF** (IPv4) auf den Mesh-Verbindungen (Punkt-zu-Punkt), Bereich einstellbar (Standard `0.0.0.0`), optional **BFD**; angekündigte Subnetze werden mit ihrer Metrik verteilt. Hubs (oder ohne Hub die Gateways) verteilen auch die Overlay-Adressen der mit ihnen verbundenen Mitglieder, damit sich Mitglieder ohne direkte Verbindung finden. IPv6 behält seine statischen Routen.
- **BGP** von Gateways zu externen Routern (`…/routing/bgp-peers`: Adresse, ASN, optional BFD, Beschreibung, optionales MD5-Passwort); das Netz erhält eine private ASN aus dem ASN-Bereich. BGP-Passwörter sind wie Pre-Shared Keys nur auf der Durchreise (auf dem Server in `/etc/decabill/interconnect/secrets/bgp-<id>.pw`, `600`, nie in `frr.conf`).
- **Präfixfilter** lehnen immer `0.0.0.0/0`, `::/0` und die Underlay-Präfixe des Servers ab.
- **Redundante Gateways:** mehrere Gateways, die dasselbe Subnetz ankündigen.

Ein Server kann nur in einem Netz mit dynamischem Routing sein (`409`, `INTERCONNECT_DYNAMIC_NETWORK_CONFLICT`). Der dynamische Modus wird abgelehnt (`409`, `INTERCONNECT_FOREIGN_FRR_CONFIG`), wenn ein Server des Netzes eine `frr.conf` hat, die nicht von Decabill stammt (jede Decabill-Datei beginnt mit `! managed by decabill interconnect`). Die Einstellung `BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED` schaltet dynamisches Routing für den Mandanten ab (`409`, `INTERCONNECT_DYNAMIC_ROUTING_DISABLED`).

### Peering zwischen Kunden

Zwei Netze desselben Mandanten (meist verschiedener Kunden) lassen sich verbinden:

1. Kunde A erstellt eine **Einladung** für eines seiner Gateways und nennt die Präfixe, die B erreichen darf (nur Overlay-Bereich und angekündigte Subnetze des Netzes, höchstens 32). Peering-Präfixe müssen im **privaten Adressraum** liegen (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 100.64.0.0/10, fc00::/7) und mindestens /8 (IPv4) bzw. /32 (IPv6) lang sein; alles andere antwortet `400`. Der Token wird **einmal** angezeigt; Decabill speichert nur seinen SHA-256-Hash.
2. A übergibt den Token auf anderem Weg. Kunde B nimmt ihn an (`POST /contributor/addon/interconnect/peerings/accept`) mit seinem Netz, Gateway und seinen Präfixen. Die Einladung ist **einmalig** nutzbar und läuft nach `BILLING_INTERCONNECT_PEERING_INVITATION_TTL_HOURS` ab; überlappende Netze oder Präfixe sowie Präfixe einer Seite, die den Bereich des anderen Netzes überschneiden, werden abgelehnt (`409`, `INTERCONNECT_ADDRESS_CONFLICT`).
3. Eine WireGuard-Verbindung verbindet die beiden Gateways. Jede Seite sieht vom anderen Netz nur den Namen und die freigegebenen Präfixe.

**Erreichbarkeit:** Über das Peering werden nur die erlaubten Präfixe geroutet, und die Richtlinie lässt Verkehr von der Peering-Schnittstelle nur zu den lokal erlaubten Präfixen. Hosts von A außerhalb der erlaubten Präfixe von A erhalten keine Antworten von B. Jede Seite kann das Peering **widerrufen** (`DELETE`), wodurch die Verbindung entfernt wird.

**Präfixe ändern:** `PUT …/peerings/{peeringId}` ändert die Präfixe, die eine Seite freigibt. Vor der Annahme der Einladung und bei Verkleinerungen (jedes neue Präfix liegt in einem bisherigen) gilt die Änderung sofort. Eine Erweiterung eines angenommenen Peerings ist ein **Vorschlag**: `pendingPrefixes` der Seite enthält ihn, die andere Seite sieht ihn als `remote.pendingPrefixes` und bestätigt ihn (`POST …/peerings/{peeringId}/confirm-prefixes`, die Präfixe gelten dann und beide Gateways werden abgeglichen) oder lehnt ihn ab (`POST …/peerings/{peeringId}/reject-prefixes`); bis dahin bleiben die geltenden Präfixe. Beim Bestätigen wird der Vorschlag erneut geprüft; ohne offenen Vorschlag lautet die Antwort `409`, `INTERCONNECT_PEERING_NO_PROPOSAL`. Protokolliert als `interconnect.peering.prefixes_proposed`, `prefixes_confirmed` und `prefixes_rejected`.

**Importfilter:** Jeder Server verwirft importierte Peering-Präfixe, die sich mit dem überschneiden, was er außerhalb des Mesh erreichen muss oder was seine eigenen Netze routen: seine öffentlichen Adressen, die Netze seiner primären Schnittstelle, seine erkannten privaten Netze, die Underlay-Endpunkte seiner Verbindungen, die Bereiche seiner eigenen Netze und die darin angekündigten Subnetze. Verworfene Präfixe werden weder geroutet noch erlaubt (WireGuard `AllowedIPs`, Routen, Peering-Richtlinie, OSPF und BGP) und als Warnung `INTERCONNECT_PEERING_PREFIX_REJECTED` in der Service-Übersicht gemeldet.

**Peering-Verbindung:** Die Verbindung zwischen den Gateways gehört zum einladenden Netz. Sein Eigentümer (und Administratoren) können sie ändern und ihren Pre-Shared Key rotieren; die annehmende Seite sieht sie schreibgeschützt (`readOnly: true`, Änderungen antworten `403`, `INTERCONNECT_PEERING_LINK_READ_ONLY`). Jede Seite sieht nur ihr eigenes Ende der Verbindung (Mitglied, Underlay-Endpunkt und Port des anderen Endes sind `null`). Wird ein Gateway aus seinem Netz entfernt, werden seine Peerings widerrufen. `BILLING_INTERCONNECT_PEERING_ENABLED=false` schaltet Peering ab (`409`, `INTERCONNECT_PEERING_DISABLED`); ungültige, benutzte oder abgelaufene Tokens antworten `400`, `INTERCONNECT_PEERING_INVALID`.

### Sperrung

Die Verbindungen eines gesperrten Service bleiben bestehen. Kundenänderungen, die einen gesperrten Server betreffen, werden abgelehnt (`403`, „This service is suspended. Please contact support.“); der Abgleich markiert seine Mitglieder als `unreachable` und holt alles nach, sobald die Sperrung aufgehoben ist. Admins behalten den Zugriff.

### Entfernen

- **Deaktivierung** (das Add-on verlässt einen laufenden Service): Der Server verlässt alle Netze (seine Gegenstellen werden abgeglichen, seine Peerings widerrufen), und eine Änderung über das Add-on Netzwerk entfernt alle `dic-*`-Verbindungen, die Tabelle `decabill_ic`, die von Decabill geschriebene FRR-Konfiguration und die Einträge, die das Add-on Netzwerk für Interconnect hält. Die Werkzeuge bleiben, außer `INTERCONNECT_UNINSTALL_ON_DEACTIVATION` ist gesetzt; dann werden sie im Hintergrund entfernt (Verbindungen, Tabelle, FRR-Konfiguration von Decabill, `DOCKER-USER`-Regeln, Unit, Anwendungsprogramm, das Zustandsverzeichnis mit dem Server-Schlüssel und die von Decabill installierten Pakete: `wireguard-tools`, FRR nur, solange seine Konfiguration von Decabill stammt). Eine Schaltfläche oder API zum Deinstallieren gibt es nicht.
- **Ende des Abonnements:** Die Gegenstellen werden abgeglichen, und nur die Datenbankeinträge werden gelöscht (der Server wird direkt danach gelöscht). Der Abbau läuft vor dem des Add-ons Netzwerk (abhängige Module zuerst).

### Abrechnung

Interconnect wird wie jedes andere Add-on je Service abgerechnet (eine Abonnement-Add-on-Zeile je Mitglieds-Server). Netze, externe Geräte und Peerings sind kostenlos und nur durch die Einstellungen oben begrenzt (`409`, `INTERCONNECT_LIMIT_REACHED`).

## Der Bereich Netzwerke und der Tab

| Ort                   | Inhalt                                                                                                                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Netzwerke** (Kunde) | Liste der Netze des Kunden (Name, Bereich, Modus, Mitglieder, aktive / alle Verbindungen, Peerings); Netzdetails mit Mitglieder, Verbindungen, Subnetze, Richtlinie, Routing, Peerings und Verlauf. Nur-Lese-Zugriff blendet Änderungen aus |
| **Netzwerke** (Admin) | Netze aller Kunden (Eigentümer, Suche, Seiten); dieselben Details, immer änderbar                                                                                                                                                           |
| Tab **Interconnect**  | Je Service: Werkzeuge, Bereitschaft des Add-ons Netzwerk, öffentlicher Schlüssel, Verfügbarkeit von WireGuard und FRR, Mitgliedschaften, Verbindungen mit Zustand, Synchronisationsstatus, Warnungen; Aktualisieren und erneut versuchen    |

Der Kundeneintrag erscheint, wenn der Nutzer auf einem seiner Services ein ausstehendes oder aktives Interconnect-Add-on hat, der Admin-Eintrag für Admins und Manager (siehe [Add-ons: Navigationseinträge](./addons.md#navigationseinträge)).

## REST-API

Schreibzugriffe sind auf 30 pro Minute begrenzt. IDs sind UUID v4. Kunden sehen nur ihre eigenen Netze (andere antworten `404`).

### Kunde (`/contributor/addon/interconnect/…`)

| Methode             | Pfad                                                                                                           | Scope                |
| ------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------- |
| GET                 | `networks` (mit `readOnly` und `limits`), `networks/{networkId}`                                               | `interconnect:read`  |
| GET                 | `services` (eigene Services mit aktivem Interconnect, die beitreten können, mit `memberships` und `suspended`) | `interconnect:read`  |
| POST                | `networks`                                                                                                     | `interconnect:write` |
| PATCH, DELETE       | `networks/{networkId}`                                                                                         | `interconnect:write` |
| POST                | `networks/{networkId}/members/servers`, `networks/{networkId}/members/external`                                | `interconnect:write` |
| PATCH, DELETE       | `networks/{networkId}/members/{memberId}`                                                                      | `interconnect:write` |
| GET                 | `networks/{networkId}/members/{memberId}/subnet-candidates`                                                    | `interconnect:read`  |
| GET                 | `networks/{networkId}/external-members/{memberId}/config`                                                      | `interconnect:read`  |
| GET                 | `networks/{networkId}/links`                                                                                   | `interconnect:read`  |
| GET                 | `networks/{networkId}/links/{linkId}/endpoint-candidates`                                                      | `interconnect:read`  |
| PATCH               | `networks/{networkId}/links/{linkId}` (`transport`, `underlay`, `pskEnabled`, `endpointA`, `endpointB`)        | `interconnect:write` |
| POST                | `networks/{networkId}/links/{linkId}/psk/rotate`                                                               | `interconnect:write` |
| GET, POST           | `networks/{networkId}/subnets`                                                                                 | read / write         |
| PATCH, DELETE       | `networks/{networkId}/subnets/{subnetId}`                                                                      | `interconnect:write` |
| GET, PUT            | `networks/{networkId}/policy`                                                                                  | read / write         |
| GET, PUT            | `networks/{networkId}/routing`                                                                                 | read / write         |
| POST, PATCH, DELETE | `networks/{networkId}/routing/bgp-peers`, `networks/{networkId}/routing/bgp-peers/{peerId}`                    | `interconnect:write` |
| GET, POST           | `networks/{networkId}/peerings` (POST liefert den Token einmal)                                                | read / write         |
| PUT, DELETE         | `networks/{networkId}/peerings/{peeringId}` (Präfixe, Widerruf)                                                | `interconnect:write` |
| POST                | `networks/{networkId}/peerings/{peeringId}/confirm-prefixes`, `.../reject-prefixes`                            | `interconnect:write` |
| POST                | `peerings/accept`                                                                                              | `interconnect:write` |
| GET                 | `networks/{networkId}/history`                                                                                 | `interconnect:read`  |

### Admin (`/admin/billing/contributor/addon/interconnect/…`)

Dieselben Routen für Admins und Manager mit Scope `interconnect:admin`, immer änderbar, außer dem Anlegen von Netzen und dem Annehmen von Einladungen. `GET networks` akzeptiert `userId`, `search`, `limit` und `offset`; jedes Netz trägt seine `userId`. `GET services?userId=` (Pflicht) listet die beitrittsfähigen Services eines Kunden, damit Admins Server des Netzinhabers hinzufügen können (`POST networks/{networkId}/members/servers`, nur Services des Inhabers); gesperrte Services dürfen Admins hinzufügen.

### Je Service

| Zielgruppe | Methode | Pfad (`/subscriptions/{subscriptionId}/items/{itemId}/interconnect/…`)        | Scope                |
| ---------- | ------- | ----------------------------------------------------------------------------- | -------------------- |
| Kunde      | GET     | (keiner: die Übersicht)                                                       | `interconnect:read`  |
| Kunde      | POST    | `refresh` (liest den Server sofort; `409`, wenn er nicht erreichbar ist)      | `interconnect:write` |
| Kunde      | POST    | `retry` (startet Beitritt oder Installation der Werkzeuge neu, `202`)         | `interconnect:write` |
| Admin      | gleich  | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/interconnect/…` | `interconnect:admin` |

Die Service-Details enthalten `addonSummaries.interconnect` (`toolingInstalled`, `wireguardAvailable`, `networkCount`, `linkCount`, `linksUp`, `lastCollectedAt`). Fehlercodes: `403 INTERCONNECT_READ_ONLY`, `409 INTERCONNECT_LIMIT_REACHED`, `INTERCONNECT_ADDRESS_CONFLICT`, `INTERCONNECT_POOL_EXHAUSTED`, `INTERCONNECT_HUB_REQUIRED`, `INTERCONNECT_DYNAMIC_ROUTING_DISABLED`, `INTERCONNECT_FOREIGN_FRR_CONFIG`, `INTERCONNECT_DYNAMIC_NETWORK_CONFLICT`, `INTERCONNECT_PEERING_DISABLED`, `INTERCONNECT_PEERING_NO_PROPOSAL`, `INTERCONNECT_ENDPOINT_UNREACHABLE`, `400 INTERCONNECT_PEERING_INVALID`, `INTERCONNECT_ENDPOINT_INVALID`, `403 INTERCONNECT_PEERING_LINK_READ_ONLY`. Die vollständigen Schemas stehen in der OpenAPI-Spezifikation.

Warnungen in Antworten (Netzdetails, Service-Übersicht, Konfiguration externer Geräte) sind strukturiert: `{ code, params?, message }` mit einem stabilen Code (zum Beispiel `INTERCONNECT_EXTERNAL_WITHOUT_HUB`, `INTERCONNECT_WIREGUARD_UNAVAILABLE`, `INTERCONNECT_FOREIGN_FRR_CONFIG`, `INTERCONNECT_ENDPOINT_IN_ALLOWED_IPS`, `INTERCONNECT_SERVER_KEY_UNKNOWN`, `INTERCONNECT_PEERING_PREFIX_REJECTED`, `INTERCONNECT_ENDPOINT_PIN_STALE`, `INTERCONNECT_SUBNET_UNREACHABLE`, `INTERCONNECT_SUBNET_REJECTED`), Parametern wie `linkId`, `cidr` oder `address` und der englischen `message` als Rückfall. Die Konsole zeigt bekannte Codes übersetzt an, sonst die Meldung.

### Scopes

| Scope                | Erlaubt                                                                                        |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| `interconnect:read`  | Netze, Mitglieder, Verbindungen, Richtlinie, Routing, Peerings und die Service-Übersicht lesen |
| `interconnect:write` | Eigene Netze ändern sowie Aktualisieren / erneut versuchen auslösen                            |
| `interconnect:admin` | Die Admin-Routen (Admins und Manager)                                                          |

## Ereignisse und Benachrichtigungen

| Ereignis                                                  | Wann                                                                                                                        |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `interconnect_network.created` / `updated` / `deleted`    | Ein Netz wurde angelegt, geändert oder gelöscht                                                                             |
| `interconnect_member.joined` / `left` / `failed`          | Ein Mitglied wurde aktiv, hat das Netz verlassen oder konnte nicht beitreten                                                |
| `interconnect_link.up` / `down`                           | Die Abfrage hat eine Verbindung aktiv oder inaktiv werden sehen                                                             |
| `interconnect_peering.requested` / `accepted` / `revoked` | Eine Einladung wurde erstellt, angenommen oder ein Peering widerrufen (angenommen und widerrufen gehen an beide Eigentümer) |
| `addon.action_performed`                                  | Jede protokollierte Aktion (`interconnect.<resource>.<action>`)                                                             |

Die Nutzdaten enthalten nur IDs (Netz, Mitglied, Verbindung, Peering, Abonnement und Service), Art, Transport und Schnittstellenname, nie Schlüssel, Tokens oder Präfixe der anderen Seite. Siehe [Webhooks](./webhooks.md) und [Benachrichtigungen](./notifications.md).

Modulhinweise (`addon.notice`) je Service:

| Hinweis                              | Schwere | Erledigt, wenn                           |
| ------------------------------------ | ------- | ---------------------------------------- |
| `interconnect.join_failed`           | danger  | Der Server ist beigetreten               |
| `interconnect.link_down`             | warning | Keine Verbindung des Servers ist inaktiv |
| `interconnect.wireguard_unavailable` | warning | Die WireGuard-Prüfung gelingt            |

Beitritte, fehlgeschlagene Beitritte und der Zustand der Verbindungen erreichen die Konsole nur als diese Hinweise (die Ereignisse `interconnect_member.*` und `interconnect_link.*` sind reine Webhooks), sodass ein Zustand je Service einmal angezeigt wird; ist er vorbei, folgt ein Entwarnungshinweis (`<code>.resolved`, zum Beispiel „Netzwerk beigetreten“ oder „Interconnect-Verbindungen aktiv“) und der gespeicherte Eintrag gilt als erledigt. Peering-Ereignisse erscheinen als Live-Benachrichtigungen bei beiden Netzinhabern.

## Metriken

Der Abfrage-Job speichert Messwerte für den Abschnitt **Monitoring** des Service (30 Tage, siehe [Service-Metriken](./service-metrics.md)):

| Diagramm                     | Inhalt                                          |
| ---------------------------- | ----------------------------------------------- |
| `interconnect_links_up`      | Aktive und alle Verbindungen                    |
| `interconnect_handshake_age` | Alter des WireGuard-Handshakes je Schnittstelle |
| `interconnect_rx`            | Empfangene Bytes pro Sekunde je Schnittstelle   |
| `interconnect_tx`            | Gesendete Bytes pro Sekunde je Schnittstelle    |

Derselbe Job erkennt Abweichungen (eine fehlende Verbindung erzwingt eine Änderung am Server), lässt offene Einladungen ablaufen und löscht alten Änderungsverlauf.

## Was auf dem Server bleibt

| Bestandteil                                          | Zweck                                                                                                                                                                            |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/etc/decabill/interconnect/` (`700`)                | Zustandsverzeichnis (nur root)                                                                                                                                                   |
| `private.key` (`600`)                                | Privater WireGuard-Schlüssel des Servers, auf dem Server erzeugt (`wg genkey`); gemeldet wird nur der öffentliche Schlüssel                                                      |
| `interconnect.conf`                                  | Verbindungen, Adressen und Routen (Zeilen `wg`, `peer`, `psk`, `gre`, `gretap`, `vxlan`, `addr`, `route`, `docker-forward`)                                                      |
| `policy.nft`                                         | Die Mesh-Richtlinie (`table inet decabill_ic`)                                                                                                                                   |
| `psk/<interface>.key`, `secrets/bgp-<id>.pw` (`600`) | Pre-Shared Keys und BGP-Passwörter                                                                                                                                               |
| `frr/frr.conf`                                       | Erzeugte FRR-Konfiguration, im dynamischen Modus nach `/etc/frr/frr.conf` kopiert                                                                                                |
| `installed-packages`                                 | Von Decabill installierte Pakete (bei der Deinstallation wieder entfernt)                                                                                                        |
| `/usr/local/sbin/decabill-interconnect-apply`        | Idempotentes Anwendungsprogramm: lädt zuerst die Richtlinie, legt geänderte `dic-*`-Verbindungen an oder neu an, entfernt veraltete Verbindungen, Adressen, Routen und Schlüssel |
| `decabill-interconnect.service`                      | Oneshot-Unit, führt das Programm beim Start nach `network-online.target` und `decabill-network.service` aus                                                                      |
| `/run/decabill-interconnect`                         | Laufzeitzustand (Signaturen der Verbindungen, Ergebnis der WireGuard-Prüfung; nach einem Neustart weg)                                                                           |

Die Installation ergänzt fehlende Pakete `wireguard-tools`, `nftables` und `iproute2` / `iproute`, wartet auf cloud-init, nutzt die Paketsperre der anderen Add-ons und protokolliert nach `/var/log/decabill-interconnect-install.log`. Ein fehlendes WireGuard-Paket ist kein Fehler: GRE und VXLAN funktionieren weiterhin.

## Betriebssysteme

Ubuntu ab 22.04, Debian ab 12, Rocky Linux, AlmaLinux und CentOS Stream ab 9 (die eingebauten Bereitstellungs-Images). FRR kommt aus den Paketquellen der Distribution.

**Enterprise Linux 10:** Wegen RHEL-84185 kann der Kernel unter Umständen keine WireGuard-Schnittstellen anlegen. Die Installation und jedes Auslesen des Servers prüfen WireGuard durch Anlegen einer Testschnittstelle (das Ergebnis liegt in `/run`, wird also nach einem Neustart erneut geprüft, z. B. nach einem Kernel-Update); schlägt das fehl, meldet die Übersicht `wireguardAvailable: false`, der Hinweis `interconnect.wireguard_unavailable` wird ausgelöst, und WireGuard-Verbindungen des Servers bleiben inaktiv. Nutzen Sie für solche Server GRE- oder VXLAN-Verbindungen (die Warnung zu unverschlüsselten Transporten gilt).

## Node-Agent

Mit verbundenem [Node-Agenten](./node-agent.md) laufen alle Befehle über den Agenten statt über SSH (Zwecke `interconnect` und `interconnect-setup` im Aktionsverlauf). Änderungen mit Pre-Shared Keys oder BGP-Passwörtern sind als sensibel markiert: Die gespeicherten Nutzdaten der Node-Aktion werden nach der Zustellung gelöscht.

## Sicherheit

- Netze gehören ihrem Eigentümer; Kundenrouten prüfen das Eigentum an Netzen und Services (sonst `404`), setzen ein aktives Interconnect-Add-on voraus und lehnen Änderungen ab, die einen gesperrten Server betreffen (`403`)
- Jeder Wert, der den Server erreicht, wird vorher geprüft (CIDRs, Adressen, Ports, Schnittstellennamen `dic-<8 hex>`, WireGuard-Schlüssel, ASNs, OSPF-Bereiche, BGP-Passwörter, Namen und Kommentare) und beim Erzeugen der Dateien erneut geprüft; Dateien werden base64-kodiert übertragen
- Private Schlüssel der Server verlassen nie den Server, private Schlüssel der Geräte nie den Browser; Pre-Shared Keys und BGP-Passwörter sind nur auf der Durchreise (Prozessspeicher, 30 Minuten)
- Peering-Tokens werden als SHA-256-Hash gespeichert, sind einmalig nutzbar und laufen ab; jede Seite sieht vom anderen Netz nur Namen und Präfixe (und von der Peering-Verbindung nur ihr eigenes Ende)
- Peering-Präfixe stammen nur aus dem privaten Adressraum; Erweiterungen eines angenommenen Peerings brauchen die Bestätigung der anderen Seite; jeder Server filtert importierte Präfixe gegen sein Underlay und seine eigenen Netze; die Peering-Verbindung verwaltet nur die einladende Seite
- Das Lesen der Service-Übersicht startet nie eine Installation der Werkzeuge (Bereitschaftsprüfung ohne Nebenwirkungen)
- Jede Änderung schreibt einen Audit-Eintrag `interconnect.<resource>.<action>` und sendet `addon.action_performed`; Webhooks und Verlauf enthalten nur IDs
- Die Schutzmechanismen des Add-ons Netzwerk gelten: Regeln, die SSH oder den Node-Agenten sperren würden, werden abgelehnt, und jede Änderung am Server wird automatisch zurückgenommen, wenn Decabill den Server danach nicht wieder erreicht

Siehe auch [Akzeptierte Risiken: DR-010](../security/accepted-risks.md#dr-010-interconnect-private-netze-und-peering).

## Grenzen und bekannte Einschränkungen

- Pre-Shared Keys und BGP-Passwörter liegen 30 Minuten im Speicher eines API-Prozesses. Bei mehreren API-Instanzen startet ein Abgleich auf einer anderen Instanz eine neue Schlüsselgeneration für beide Enden, was eine Verbindung kurz unterbrechen kann
- OSPF läuft nur über IPv4 (kein OSPFv3)
- Ein Netz mit dynamischem Routing je Server (`409`, wenn ein Server einem zweiten beitreten würde)
- Peering: Nur Quellen innerhalb der erlaubten Präfixe erhalten Antworten
- FRR wird während des Abgleichs im Hintergrund installiert und kann Minuten dauern; dynamisches Routing wartet auf dem Server so lange
- Feste Grenzen: 200 Richtlinienregeln je Netz, 16 BGP-Nachbarn je Gateway, 32 Präfixe je Peering-Seite

## Verwandte Themen

- [Netzwerk](./network-manager.md)
- [Add-ons](./addons.md)
- [Servicedetails](./service-details.md)
- [Service-Metriken](./service-metrics.md)
- [Node-Agent](./node-agent.md)
- [Webhooks](./webhooks.md)
