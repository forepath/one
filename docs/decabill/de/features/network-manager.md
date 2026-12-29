<!-- nav: Netzwerk -->

# Netzwerk

Eigenes Decabill-Add-on-Modul, das auf der Seite [Servicedetails](./service-details.md) Firewall, Schnittstellen, Adressen, Routen, Weiterleitung und NAT des Servers eines Service verwaltet. Jede Änderung wird mit **automatischer Rücknahme** angewendet: Erreicht Decabill den Server danach nicht wieder, stellt der Server den vorherigen Zustand selbst wieder her.

Das Add-on Netzwerk ist ein **in sich geschlossener eigener Contributor**:

- **Backend** (`contributors/network-manager`): Nest-Modul mit Controllern, Services, Entities, Repositories, Einstellungen und der Definition des Add-on-Moduls. Der Rest von Decabill kennt nur die allgemeinen Hooks der Add-on-Module (Service-Tabs, Jobs, Einstellungen, `getServiceSummary`).
- **Konsole** (`contributors/network-manager`): das Modul `networkManagerContributorUi` mit Service-Tab, NgRx-Store, HTTP-Service, Typen und den Bezeichnungen seiner Einstellungen.

## Übersicht

| Aspekt           | Details                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------- |
| Katalogschlüssel | `network-manager`                                                                                             |
| Modulschlüssel   | `network-manager`                                                                                             |
| Typ              | `module` (eigener Contributor)                                                                                |
| Service-Tab      | `id: network-manager`, Bezeichnung `Netzwerk`, `order: 140`                                                   |
| Bereitstellung   | Die Aktivierung installiert die Werkzeuge im Hintergrund; die Deaktivierung lässt Firewall, Regeln und Routen |
| Betriebssystem   | Ubuntu ab 22.04, Debian ab 12, Rocky Linux, AlmaLinux und CentOS Stream ab 9                                  |
| Preise           | Mit Preis `0` angelegt; vom Admin wie jedes andere Add-on konfigurierbar                                      |

Das Add-on Netzwerk ist wie das Add-on [Container](./container-manager.md) und das Add-on [DNS](./dns-manager.md) ein **integriertes Add-on**: Decabill hält sein Katalog-Add-on in jedem Mandanten vor (immer aktiv, nicht löschbar; Schlüssel, Implementierungstyp und Modulschlüssel sind fest). Admins hängen es wie jedes andere Add-on an Tarife (siehe [Add-ons: Integrierte Add-ons](./addons.md#integrierte-add-ons)).

### Konfiguration des Katalog-Add-ons

| Feld                                | Standard | Bedeutung                                                                                            |
| ----------------------------------- | -------- | ---------------------------------------------------------------------------------------------------- |
| `NETWORK_CUSTOMER_ACCESS`           | `write`  | `read`: Kunden sehen die Einstellungen nur; Admins können sie immer ändern                           |
| `NETWORK_ROLLBACK_SECONDS`          | `120`    | Zeit, nach der eine unbestätigte Änderung auf dem Server zurückgenommen wird (60 bis 600 Sekunden)   |
| `NETWORK_UNINSTALL_ON_DEACTIVATION` | `false`  | `true`: Das Entfernen des Add-ons von einem laufenden Service entfernt auch die Werkzeuge vom Server |

Die Werte kommen aus dem aktuellen Katalog-Add-on (Standardwerte des Admins; `true`, `1` und `yes` gelten unabhängig von Groß- und Kleinschreibung als wahr); bei der Bestellung erfasste Werte werden nie verwendet.

## Der Tab

| Bereich       | Inhalt                                                                                                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linke Spalte  | Eine Liste mit den Gruppen **Firewall** (Regeln, offene Ports), **Schnittstellen**, **Routen** (Routing-Tabelle, Policy-Regeln), **Weiterleitung / NAT** und **Verlauf**; eine Suche über alle Gruppen; Aktualisieren |
| Firewall      | Aktive Firewall, Standard für eingehenden Verkehr, installierte Firewalls, geschützte Ports, Netzwerkkonfiguration und Betriebssystem; Regeltabelle; Firewall ein- oder ausschalten                                   |
| Schnittstelle | Status, MAC-Adresse, MTU, Datenverkehr; Adressen mit Herkunft (DHCP / SLAAC, Server, Decabill); Adressen hinzufügen und entfernen; eine weitere Schnittstelle aktivieren oder deaktivieren                            |
| Bonds, VLANs  | Bonds und VLANs des Servers (System, nur lesend) und die über Decabill angelegten (anlegen, bearbeiten, entfernen); siehe [Bonds und VLANs](#bonds-und-vlans)                                                         |
| Routen        | Routing-Tabelle (IPv4 und IPv6, Haupttabelle) mit Hinzufügen und Entfernen; Policy-Regeln (nur lesend)                                                                                                                |
| Weiterleitung | Schalter für IPv4- und IPv6-Weiterleitung; NAT-Regeln (Masquerade) je Quellnetz und ausgehender Schnittstelle                                                                                                         |
| Verlauf       | Die letzten Änderungen mit Ergebnis (angewendet, nicht bestätigt, zurückgenommen, fehlgeschlagen)                                                                                                                     |

Ohne Werkzeuge zeigt der Tab **Installieren**. Lesender Zugriff (siehe Konfiguration) blendet alle Änderungen aus. Aktionen in den Kopfzeilen des Inhalts sind Symbol-Schaltflächen (ihr Name erscheint als Tooltip). Solange das Add-on aktiv ist, lassen sich die Werkzeuge nicht entfernen: Sie werden nur entfernt, wenn das Add-on den Service verlässt und `NETWORK_UNINSTALL_ON_DEACTIVATION` gesetzt ist.

### Erkannte Einrichtung

Decabill liest die Einrichtung bei jedem Aufruf (`ip -j`, `ss`, `sshd -T`, die Firewall-Werkzeuge):

| Art      | Erkannt                                                                                                    |
| -------- | ---------------------------------------------------------------------------------------------------------- |
| Firewall | ufw (Ubuntu), firewalld (Enterprise Linux), nftables, iptables (`nf_tables` oder `legacy`, nur aufgeführt) |
| Netzwerk | netplan, systemd-networkd, NetworkManager, ifupdown, cloud-init (nur aufgeführt: Decabill ändert sie nie)  |
| Sonstige | Offene Ports mit Prozess, SSH-Ports, IP-Weiterleitung, Docker                                              |

Verwaltet wird die aktive Firewall: ufw, sonst firewalld, sonst die nftables-Tabelle von Decabill. **Firewall einschalten** aktiviert die der Distribution: ufw unter Ubuntu, firewalld unter Enterprise Linux, sonst (Debian) die nftables-Tabelle von Decabill. Sie sperrt jede eingehende Verbindung außer den gewählten Ports; die auf dem Server genutzten Ports sind vorausgewählt.

### Firewall-Regeln

Eine Regel erlaubt, verwirft oder lehnt eingehenden Verkehr ab: Protokoll (TCP, UDP, ICMP, GRE, ESP oder alle), ein Port oder Bereich (nur TCP und UDP), optional eine Quelladresse oder ein Quellnetz, optional ein Ziel (eine Adresse oder ein Netz des Servers), optional eine eingehende Schnittstelle (der genaue Name einer erkannten Schnittstelle, z. B. die eines privaten Netzes), die Familie (IPv4, IPv6 oder beide) und ein Kommentar. Decabill übersetzt sie für die aktive Firewall: eine `ufw`-Regel (mit `decabill:<id>` im Kommentar; eine Schnittstelle wird zu `in on <Schnittstelle>`), eine firewalld-Rich-Rule oder eine Anweisung der Decabill-Tabelle `inet decabill` (`iifname`, `ip daddr`, `meta l4proto gre`). ufw kann keine ICMP-Regeln abbilden; firewalld kann nicht nach Schnittstelle filtern, dort wird das Feld daher nicht angeboten.

Die Regeltabelle zeigt standardmäßig die Schnittstelle und den Eigentümer (**Verwaltet von**); **Kette** und **Zielnetz** lassen sich über die Spaltenauswahl einblenden.

Entfernen lassen sich hier nur Regeln, die über Decabill angelegt wurden. Auf dem Server eingerichtete Regeln (andere ufw-Regeln, firewalld-Dienste, -Ports und -Rich-Rules) werden nur angezeigt: Ändern Sie sie auf dem Server. Eine Decabill-Regel, die auf dem Server fehlt, wird als fehlend markiert.

#### Bei ausgeschalteter Firewall

Regeln lassen sich auch hinzufügen und entfernen, solange keine Firewall aktiv ist. Sie werden gespeichert und wirken, sobald die Firewall eingeschaltet wird; der Tab weist über den Regeln darauf hin und markiert sie mit **Wirkt, sobald die Firewall eingeschaltet ist**. Die Regeln gehören zur Firewall, die bereits Decabill-Regeln enthält, sonst zur Firewall der Distribution:

| Firewall  | Gespeichert mit                                                                                                |
| --------- | -------------------------------------------------------------------------------------------------------------- |
| ufw       | Denselben `ufw`-Befehlen (ufw behält Regeln auch inaktiv); aufgeführt aus `ufw show added`                     |
| firewalld | `firewall-offline-cmd` (dauerhafte Konfiguration, nichts wird neu geladen); aufgeführt aus dessen `--list-all` |
| nftables  | Die Decabill-Datei `firewall.nft` wird neu geschrieben, aber nicht geladen                                     |

Diese Änderungen berühren die Erreichbarkeit nicht und laufen daher ohne Rücknahme-Timer und Bestätigung (weiterhin mit der Sperre auf dem Server, im Verlauf als angewendet vermerkt, mit den üblichen Audit-Einträgen und Webhooks). Regeln, die SSH oder den Node-Agenten sperren würden, werden auch hier abgelehnt. **Firewall einschalten** behält die gespeicherten Regeln und ergänzt die geschützten Ports und die gewählten Ports, die noch keine gespeicherte Regel abdeckt; **Firewall ausschalten** behält alle Regeln.

### Von anderen Add-ons verwaltete Einträge

Andere Add-ons (zum Beispiel [Interconnect](./interconnect.md)) ändern Firewall und Netzwerkkonfiguration über das Add-on Netzwerk. Ihre Regeln und Einträge gehören dem Add-on: Sie erscheinen mit Schloss und dem Namen des Add-ons (**Verwaltet von Interconnect**), haben keine Aktionen und lassen sich weder im Tab noch über die API entfernen (`400 Managed by <Add-on>`). Das Add-on entfernt sie selbst, sobald sie nicht mehr gebraucht werden. Auch Routen auf seinen Schnittstellen gehören ihm: Neue Routen darüber oder zu einem Ziel, das sie bereits routen, werden abgelehnt (eine früher von Hand angelegte Route lässt sich weiterhin entfernen). Eine Weiterleitung, die ein Add-on braucht, lässt sich nicht ausschalten, und Schnittstellen, die es angelegt hat (Interconnect-Verbindungen `dic-*`), tragen seinen Namen und bieten keine Aktionen (Hoch- oder Herunterfahren, Adressen hinzufügen).

Eigene Regeln eines Add-ons können mehr als Kundenregeln: die Forward-Kette (über den Server weitergeleiteter Verkehr), eine ausgehende Schnittstelle und Platzhalter für Schnittstellen (`dic-*`). Je Firewall:

| Firewall  | Regeln eines Add-ons                                                                                                                                                                                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| nftables  | `iifname` / `oifname` (Platzhalter als `"dic-*"`); Forward-Regeln stehen in einer `forward`-Kette der Decabill-Tabelle mit Policy accept (nie drop, Docker und anderes Routing laufen weiter), die nur existiert, solange es Forward-Regeln gibt                                      |
| ufw       | `allow in on dic-+`, Forward-Regeln als `ufw route allow in on <ein> out on <aus> …`                                                                                                                                                                                                  |
| firewalld | Schnittstellen werden der Decabill-Zone `decabill-ic` zugeordnet (Ziel ACCEPT; nur genaue Namen, firewalld kennt keine Platzhalter), Forward-Regeln werden Rich-Rules der Policies `decabill-ic-fwd` (aus der Zone in jede Zone) und `decabill-ic-rev` (aus jeder Zone in sie hinein) |

## Bonds und VLANs

Die Gruppe **Schnittstellen** beginnt mit **Bonds und VLANs**: alle Bonds und VLANs des Servers, jeweils als **System** oder **Decabill** gekennzeichnet.

| Herkunft | Bedeutung                                                                                                                                                                                                    |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| System   | Vom Anbieter, vom Betriebssystem oder einem anderen Werkzeug eingerichtet (z. B. ein vorkonfigurierter Bond mit der primären Schnittstelle). Nur lesend aufgeführt: kann weder geändert noch entfernt werden |
| Decabill | Über das Add-on Netzwerk angelegt (ein Eintrag in `network.conf`): Bearbeiten und Entfernen über das Zeilenmenü                                                                                              |

Schnittstellen anderer Add-ons (z. B. Interconnect-Links `dic-*`) behalten ihren Besitzer. Die Schnittstellenansicht zeigt den Typ (physisch, Bond, VLAN, Bridge, Dummy, WireGuard, VXLAN, GRETAP, ...), die Herkunft und den Bond, zu dem eine Schnittstelle gehört. Adressen kommen auf Bonds und VLANs wie auf jede andere Schnittstelle (nicht auf Bond-Mitglieder).

**Bonds** ("+" im Kopf, **Bond anlegen**): Name (Kleinbuchstaben, Ziffern, `_`, `-`, höchstens 15 Zeichen, z. B. `bond1`), Modus, Mitglieder und Optionen; das Formular zeigt nur die Felder des gewählten Modus.

| Modus                      | Optionen                                                        |
| -------------------------- | --------------------------------------------------------------- |
| `active-backup` (Standard) | Bevorzugtes Mitglied                                            |
| `balance-rr`, `broadcast`  | (keine)                                                         |
| `balance-xor`              | Hash-Richtlinie (Senden)                                        |
| `802.3ad` (LACP)           | LACP-Rate (`slow` Standard, `fast`), Hash-Richtlinie            |
| `balance-tlb`              | Bevorzugtes Mitglied, Hash-Richtlinie                           |
| `balance-alb`              | Bevorzugtes Mitglied                                            |
| Alle                       | Link-Überwachung `miimon` (Standard 100 ms), MTU (576 bis 9216) |

Hash-Richtlinien: `layer2` (Standard), `layer2+3`, `layer3+4`, `encap2+3`, `encap3+4`.

| Regel                | Detail                                                                                                                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mitglieder           | 1 bis 8 vorhandene physische oder Dummy-Schnittstellen; System-NICs dürfen beitreten, **nie die primäre Schnittstelle** (Standardroute, SSH) oder eine Schnittstelle mit Standardroute               |
| Nur freie Mitglieder | Kein Mitglied eines anderen Bonds (System oder Decabill), keine Schnittstelle eines anderen Add-ons, keine VLANs darauf, keine Decabill-Adressen, -Routen oder -NAT-Regeln darauf (vorher entfernen) |
| Änderungen           | Der Name bleibt; eine Änderung von Modus oder LACP-Rate legt den Bond auf dem Server neu an (seine Adressen und VLANs werden direkt danach wiederhergestellt)                                        |
| Entfernen            | Abgelehnt, solange Adressen, Routen, NAT-Regeln (beliebiger Add-ons) oder VLANs den Bond nutzen; die Meldung nennt sie. Mitglieder werden freigegeben und aktiviert                                  |

**VLANs** ("+" im Kopf, **VLAN anlegen**): übergeordnete Schnittstelle, VLAN-ID (1 bis 4094), Name (Standard `<parent>.<id>`, höchstens 15 Zeichen) und MTU.

| Regel        | Detail                                                                                                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Übergeordnet | Ethernet-artige Schnittstellen: physisch (auch die primäre: sie bleibt unverändert), Bonds (System oder Decabill), Bridges, Dummies und Layer-2-Tunnel anderer Add-ons (Interconnect-Links mit GRETAP / VXLAN)           |
| Abgelehnt    | Layer-3-Schnittstellen (WireGuard, GRE, IPIP, SIT, TUN, Loopback: "VLAN tagging needs an Ethernet-type interface"), Bond-Mitglieder (den Bond taggen), VLANs auf VLANs, eine auf der Schnittstelle bereits verwendete ID |
| Namen        | Namen im Namensraum eines anderen Add-ons (z. B. `dic-…`) werden abgelehnt; einen anderen Namen wählen (der Standardname eines langen Tunnelnamens passt eventuell nicht)                                                |
| Änderungen   | Die übergeordnete Schnittstelle bleibt; ID, Name und MTU können sich ändern (ein Standardname folgt der ID). Umbenennen und Entfernen werden abgelehnt, solange Adressen, Routen oder NAT-Regeln das VLAN nutzen         |
| Wartend      | Ein VLAN, dessen übergeordnete Schnittstelle (noch) nicht existiert, z. B. ein Tunnel, der nach dem Start hochkommt, zeigt **Wartet auf die übergeordnete Schnittstelle** und wird angelegt, sobald sie da ist           |

Jede Änderung ist wie alle anderen eine Commit-Confirm-Änderung: die Rücknahme stellt die vorherige `network.conf` wieder her und wendet sie erneut an; dabei verschwindet ein neuer Bond oder ein neues VLAN, ein entferntes wird neu angelegt und freigegebene Mitglieder werden wieder aufgenommen.

## Aussperrschutz

| Schutz                 | Details                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Geschützte Ports       | Die SSH-Ports (`sshd -T`) und der Port des Node-Agenten (`BILLING_NODE_AGENT_LISTEN_PORT`, Standard 17443) lassen sich nie sperren (Regeln für eine andere als die primäre Schnittstelle und Forward-Regeln zählen nicht). Beim Einschalten der Firewall sind sie immer erlaubt; ihre Erlauben-Regeln sind nicht entfernbar. Das gilt auch für Regeln anderer Add-ons |
| Automatische Rücknahme | Jede Änderung sichert, was sie überschreibt, plant eine Rücknahme auf dem Server (`systemd-run --on-active`) und wendet erst dann an. Decabill bestätigt über eine **neue** Verbindung; ohne Bestätigung nimmt der Server zurück                                                                                                                                      |
| Primäre Schnittstelle  | Die Schnittstelle der Standardroute lässt sich nicht deaktivieren, ihre erste Adresse nicht entfernen                                                                                                                                                                                                                                                                 |
| Eine Änderung zur Zeit | Je Service läuft nur eine Änderung: in der API und auf dem Server (`flock` auf `/run/decabill-network-change.lock`, auch mehrere API-Instanzen überschneiden sich nie); eine Änderung, die auf ihre Rücknahme wartet, sperrt weitere Änderungen, bis sie geklärt ist                                                                                                  |
| Neustart               | Der Rücknahme-Timer überlebt keinen Neustart. `decabill-network-recover.service` läuft beim Start nach den Firewalls und dem Netzwerkzustand und nimmt jede nie bestätigte Änderung zurück (`/etc/decabill/network/pending/*.pending`)                                                                                                                                |

Eine Änderung, die nicht bestätigt werden konnte, zeigt **Nicht bestätigt**, und der Server stellt innerhalb der eingestellten Zeit den vorherigen Zustand her; die nächste Abfrage vermerkt **Zurückgenommen** und sendet `network_change.rolled_back` (einmal, auch wenn mehrere API-Instanzen und der Abfrage-Job gleichzeitig abgleichen). Eine unbestätigte Änderung ohne Rücknahme-Timer (Neustart, nie gelaufener Timer) wird zurückgenommen, sobald Decabill den Server wieder liest. Eine Änderung, die nach einem Neustart der API zwischen Anwenden und Bestätigen `pending` blieb, übernimmt nach 15 Minuten das Ergebnis vom Server: bestätigt (`<changeId>.confirmed`), zurückgenommen oder fehlgeschlagen, wenn der Server keine Spur davon hat. Eine Änderung, die auf dem Server fehlschlägt, wird sofort zurückgenommen und mit einem Fehler beantwortet.

## Docker

Docker veröffentlicht Container-Ports über eigene iptables-Regeln, die ufw und firewalld umgehen. Ist Docker installiert, zeigt der Tab einen Hinweis: Binden Sie solche Ports an `127.0.0.1` oder filtern Sie sie in der Kette `DOCKER-USER`.

## Was auf dem Server bleibt

| Bestandteil                                                                    | Zweck                                                                                                    |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `/usr/local/sbin/decabill-network-apply`                                       | Wendet Bonds, VLANs, Adressen, Routen, Weiterleitung und NAT aus `/etc/decabill/network/network.conf` an |
| `decabill-network.service`                                                     | Führt das Programm nach jedem Start aus (Änderungen über Decabill bleiben erhalten)                      |
| `decabill-firewall.service`, `firewall.nft`                                    | Lädt die nftables-Tabelle von Decabill beim Start (nur bei nftables-Firewall)                            |
| `decabill-network-recover.service`, `/usr/local/sbin/decabill-network-recover` | Nimmt unbestätigte Änderungen beim Start zurück                                                          |
| `/etc/decabill/network/pending`                                                | Rücknahme-Skripte und Markierungen von Änderungen (`<changeId>.pending`, solange unbestätigt)            |
| `/etc/decabill/network/links`                                                  | Vom Anwendungsprogramm angelegte Bonds und VLANs: nur diese ändert oder entfernt es jemals               |

Die Installation ergänzt fehlende Pakete `nftables` und `iproute2` / `iproute` sowie die Firewall der Distribution (ufw unter Ubuntu, firewalld unter Enterprise Linux), **ohne sie einzuschalten** (ein neu installiertes firewalld wird wieder deaktiviert). Sie wartet auf cloud-init, nutzt die Paketsperre der anderen Add-ons und protokolliert nach `/var/log/decabill-network-install.log`. Server, die vor dem Rücknahme-Schritt eingerichtet wurden, zeigen wieder **Installieren**; die Installation ergänzt ihn.

**Das Entfernen der Werkzeuge** (nur im Hintergrund, wenn das Add-on vom Service entfernt wird und `NETWORK_UNINSTALL_ON_DEACTIVATION` gesetzt ist; dafür gibt es weder Schaltfläche noch API) schaltet die Firewall nie ab und entfernt keine Regeln, Adressen oder Routen. Das Programm und seine Unit bleiben, solange `network.conf` Einträge hat, die Firewall-Unit, solange `firewall.nft` existiert, der Rücknahme-Schritt, solange eine Änderung unbestätigt ist; von Decabill installierte Firewall-Pakete werden nur entfernt, wenn sie inaktiv sind. Ansonsten ändert die **Deaktivierung** des Add-ons nichts auf dem Server: Der Tab verschwindet. Endet das Abonnement, werden nur die Decabill-Daten entfernt (der Server wird gelöscht).

## REST-API

Setzt ein **aktives** Abonnement-Add-on mit `moduleKey: network-manager` und einen erreichbaren Server voraus (Node-Agent oder öffentliche IP und SSH-Schlüssel).

| Zielgruppe | Methode | Pfad (`/subscriptions/{subscriptionId}/items/{itemId}/network-manager/…`)        | Scope           |
| ---------- | ------- | -------------------------------------------------------------------------------- | --------------- |
| Kunde      | GET     | (keiner: die Übersicht)                                                          | `network:read`  |
| Kunde      | POST    | `tooling/install` (im Hintergrund, 202)                                          | `network:write` |
| Kunde      | POST    | `firewall/enable` (`ports`), `firewall/disable`                                  | `network:write` |
| Kunde      | POST    | `firewall/rules`                                                                 | `network:write` |
| Kunde      | DELETE  | `firewall/rules/{ruleId}`                                                        | `network:write` |
| Kunde      | POST    | `addresses`, `routes`, `masquerades`                                             | `network:write` |
| Kunde      | DELETE  | `addresses/{entryId}`, `routes/{entryId}`, `masquerades/{entryId}`               | `network:write` |
| Kunde      | PUT     | `forwarding` (`family`, `enabled`), `interfaces/{name}/state` (`up` oder `down`) | `network:write` |
| Kunde      | POST    | `bonds`, `vlans`                                                                 | `network:write` |
| Kunde      | PATCH   | `bonds/{entryId}`, `vlans/{entryId}` (nur Decabill-Bonds und -VLANs)             | `network:write` |
| Kunde      | DELETE  | `bonds/{entryId}`, `vlans/{entryId}` (abgelehnt, solange in Verwendung)          | `network:write` |
| Admin      | gleich  | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/network-manager/…` | `network:admin` |

`firewall.rulesBackend` der Übersicht nennt die Firewall, deren Regeln aufgeführt und verwaltet werden (auch wenn `firewall.active` null ist); jede Regel trägt `inEffect`, `chain` (`input` oder `forward`), `inInterface`, `outInterface`, `destination` und `owner` (`{ module, label }` bei Einträgen eines anderen Add-ons, sonst null). Schnittstellen, Adressen, Routen und NAT-Regeln tragen ebenfalls `owner`, `forwardingOwners` nennt je Familie das Add-on, das die Weiterleitung braucht. Kundenregeln akzeptieren `inInterface` (genauer Name einer erkannten Schnittstelle) und `destination`; Forward-Kette, ausgehende Schnittstellen und Platzhalter sind Add-ons vorbehalten. Änderungen antworten mit `{ changeId, status }` und `applied`, `rollback_pending` oder `rolled_back`; eine auf dem Server fehlgeschlagene Änderung antwortet `409` mit dem Grund, den der Server nennt (eine Zeile; nicht bei Änderungen mit Geheimnissen). Schreibzugriffe sind auf 30 pro Minute begrenzt. Ein Server ohne Werkzeuge beantwortet Änderungen mit `409` und `code: NETWORK_TOOLING_MISSING`. Die Service-Details enthalten `addonSummaries['network-manager']` (`toolingInstalled`, `firewallBackend`, `ruleCount`, `interfaceCount`, `lastCollectedAt`).

`network.conf` enthält einen geprüften Eintrag pro Zeile, angewendet in dieser Reihenfolge beim Start (`decabill-network.service`) und nach jeder Änderung:

| Zeile                                                                             | Beispiel                                            |
| --------------------------------------------------------------------------------- | --------------------------------------------------- |
| `bond <name> <mode> <miimon> <primary> <lacp-rate> <hash-policy> <mtu> <members>` | `bond bond1 active-backup 100 eth1 - - - eth1,eth2` |
| `vlan <name> <parent> <id> <mtu>`                                                 | `vlan bond1.10 bond1 10 -`                          |
| `addr <interface> <address>`, `route …`, `forward …`, `masq …`                    | `addr bond1.10 10.10.0.1/24`                        |

Das Anwendungsprogramm ist idempotent: es entfernt die von ihm angelegten Bonds und VLANs (aufgeführt in `/etc/decabill/network/links`), die `network.conf` nicht mehr enthält, legt fehlende an, aktualisiert geänderte Optionen, gibt Mitglieder frei und nimmt sie auf und wendet danach Adressen, Routen, Weiterleitung und NAT an. Schnittstellen, die es nicht angelegt hat, ändert es nie (ein Namenskonflikt oder ein Mitglied eines System-Bonds lässt den Lauf stattdessen fehlschlagen). Ein VLAN ohne vorhandene übergeordnete Schnittstelle wird samt Adressen und Routen übersprungen, ohne den Lauf scheitern zu lassen; `decabill-network-apply --links` wendet nur Bonds und VLANs mit ihren Adressen und Routen erneut an (andere Add-ons rufen es auf, sobald ihre Tunnel stehen). Bond- und VLAN-Änderungen bringen das Anwendungsprogramm älterer Installationen zuerst auf den aktuellen Stand. Die Übersicht enthält `bonds[]` und `vlans[]` (`origin`, `entryId`, `status`: `present`, `missing`, bei VLANs auch `waiting_parent` (übergeordnete Schnittstelle noch nicht da) und `parent_unsupported` (sie existiert, ist aber Layer 3, etwa ein auf WireGuard umgestellter Tunnel; das VLAN kehrt zurück, sobald sie wieder Ethernet-artig ist)) und je Schnittstelle `kind`, `origin`, `master`, `vlanId`, `parent`.

## Interne Modul-API

Andere Add-on-Module ändern Firewall und `network.conf` nie selbst. Sie importieren `NetworkManagerContributorModule` und injizieren `NetworkManagerModuleApi`:

| Methode                                 | Zweck                                                                                                                                                                                                                                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readiness(subscriptionId, itemId)`     | `ready`, sobald die Werkzeuge installiert sind, `pending` während der Installation (eine verlorene Installation wird neu gestartet), `failed` nach einer fehlgeschlagenen Installation. Zugleich der generische `readiness`-Hook des Moduls: Abhängige Module (`requiredModules`) warten darauf, ohne zu blockieren |
| `peekReadiness(subscriptionId, itemId)` | Wie `readiness`, aber ohne Nebenwirkungen für Lesepfade (GET-Endpunkte): keine Live-Erkennung und nie ein Installationsstart; unbekannter Zustand ist `pending`                                                                                                                                                     |
| `ensureTooling(target)`                 | Startet die Installation, wenn die Werkzeuge fehlen und keine läuft (Wiederholung nach `failed`)                                                                                                                                                                                                                    |
| `applyOwnedChange(target, owner, plan)` | Fügt Regeln und Einträge im Besitz von `owner.module` hinzu (Referenz je Eintrag, sonst `owner.ref`), entfernt die Einträge des Moduls zu den angegebenen Referenzen, schreibt die Dateien des Moduls (unter `/etc/decabill` oder `/etc/frr`, nie Dateien des Add-ons Netzwerk) und führt seine Befehle aus         |
| `removeOwned(target, module, ref?)`     | Entfernt die Einträge des Moduls (alle oder eine Referenz) über dieselbe Pipeline (Deaktivierung)                                                                                                                                                                                                                   |
| `deleteOwnedRows(target, module)`       | Entfernt die Einträge nur aus der Datenbank (Abo-Ende: der Server wird direkt danach gelöscht)                                                                                                                                                                                                                      |
| `listOwned(target, module)`             | Die Einträge des Moduls auf einem Service                                                                                                                                                                                                                                                                           |
| `detect(target)`                        | Lesender Zustand des Servers: Schnittstellen, Adressen, Routen, Firewall, Weiterleitung sowie `privateNetworks`                                                                                                                                                                                                     |
| `bindableAddresses(target)`             | Adressen, an die Dienste binden können: globale Adressen der eigenen Schnittstellen des Servers (ohne Loopback, Link-Local und Container-Bridges) mit Schnittstelle, Art, `private` und `primary`                                                                                                                   |

Eine solche Änderung durchläuft dieselbe Pipeline wie eine Kundenänderung: Sperre je Service, Sperre auf dem Server, Commit-Confirm mit automatischer Rücknahme (das `apply` des Moduls läuft nach den Befehlen des Add-ons Netzwerk, sein `rollback` davor), Änderungsverlauf (mit der Art des Moduls, z. B. `interconnect.member.join`), Audit-Eintrag `network_manager.owned_change.apply` / `.remove` und die üblichen Webhooks. Sie überspringt die Prüfungen auf Eigentum, Kundenzugriff und Sperrung (das aufrufende Modul berechtigt seine Nutzer selbst), der Service muss aber aktiv, das Add-on Netzwerk aktiv und seine Werkzeuge installiert sein; Regeln, die SSH oder den Node-Agenten sperren würden, werden abgelehnt, und bereits vorhandene Einträge machen die Änderung wirkungslos. Schnittstellen eines Moduls werden über ein Namenspräfix markiert (`registerNetworkInterfaceOwner('dic-', 'interconnect', 'Interconnect')`) und bei der Erkennung privater Netze ausgelassen.

`privateNetworks` listet die privaten Subnetze, an denen der Server hängt (Adressen aus RFC 1918, 100.64.0.0/10 und IPv6-ULA auf anderen als der primären Schnittstelle, ohne Container-, Bridge-, Tunnel- und Modul-Schnittstellen): Das Subnetz stammt aus der Route der Schnittstelle, die die Adresse abdeckt (Hetzner setzt eine /32 auf die Schnittstelle und leitet das Netz über ein Gateway), weitere private Routen der Schnittstelle erscheinen mit `source: route`, und die private IP des Providers (`serverInfoSnapshot.privateIp`) ist mit `providerMatch` markiert. Es wird keine Provider-API aufgerufen.

## Regelmäßige Abfrage

Der Contributor-Job `collect-network` aktualisiert die Zusammenfassung, vermerkt vom Server selbst zurückgenommene Änderungen und löscht alten Verlauf.

| Einstellung                                     | Standard | Bedeutung                                                                                                             |
| ----------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------- |
| `BILLING_NETWORK_MANAGER_COLLECT_INTERVAL`      | `900000` | Intervall in ms (Neustart erforderlich)                                                                               |
| `BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY`   | `3`      | Parallel abgefragte Server                                                                                            |
| `BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS` | `90`     | Aufbewahrung des Änderungsverlaufs in Tagen (der ganze Mandant, auch Services ohne Add-on; offene Änderungen bleiben) |

Die Einstellungen stehen unter **Administration → Einstellungen → Add-ons → Netzwerk**.

## Node-Agent

Mit verbundenem [Node-Agenten](./node-agent.md) laufen alle Befehle über den Agenten statt über SSH (Zwecke `network-manager` und `network-manager-setup` im Aktionsverlauf). Die Bestätigung einer Änderung ist eine neue Agent-Anfrage; da die Agent-Verbindung bereits bestehen kann, sorgen die geschützten Ports dafür, dass neue Verbindungen möglich bleiben.

## Sicherheit

- Kundenrouten setzen voraus, dass das Abonnement dem Kunden gehört (sonst 404), lebt und der Service aktiv bereitgestellt ist; sie antworten 403, solange der Service gesperrt ist oder das Katalog-Add-on für Kunden nur lesend ist
- Jeder Wert, der den Server erreicht, wird vorher geprüft: Adressen und Netze (`node:net`, Netze ohne Host-Bits), Ports 1 bis 65535, Schnittstellennamen, Regelkommentare (Buchstaben, Ziffern und wenige Satzzeichen, 64 Zeichen); erzeugte Dateien werden base64-kodiert übertragen
- Jede Änderung schreibt einen Audit-Eintrag `network_manager.<type>.<action>` (mit Änderungs-ID und Ergebnis) und sendet `addon.action_performed`
- Einträge anderer Add-ons lassen sich über die API nicht entfernen; die Modul-API prüft Regeln, Einträge und Dateipfade eines Moduls wie Kundeneingaben und lässt nie zu, dass SSH oder der Node-Agent gesperrt werden
- Webhooks und Verlauf enthalten nur IDs, Arten und Netze, nie Befehlsausgaben

## Benachrichtigungen

| Ereignis                     | Kanal                | Wann                                                                   |
| ---------------------------- | -------------------- | ---------------------------------------------------------------------- |
| `firewall_rule.created`      | Webhook (keine Mail) | Eine Regel wurde hinzugefügt und bestätigt (`ruleId`, `backend`)       |
| `firewall_rule.deleted`      | Webhook (keine Mail) | Eine Regel wurde entfernt (`ruleId`, `backend`)                        |
| `network_change.applied`     | Webhook (keine Mail) | Eine Änderung wurde bestätigt (`changeId`, `kind`)                     |
| `network_change.rolled_back` | Webhook (keine Mail) | Der Server hat den vorherigen Zustand hergestellt (`changeId`, `kind`) |
| `addon.action_performed`     | Webhook (keine Mail) | Jede Änderung und die Installation der Werkzeuge                       |
| `addon.collection_failed`    | Webhook (keine Mail) | Lesen der Einrichtung oder Installation der Werkzeuge fehlgeschlagen   |

Alle enthalten `subscriptionId` und `itemId`. Siehe [Webhooks](./webhooks.md).

## Verwandte Themen

- [Add-ons](./addons.md)
- [Servicedetails](./service-details.md)
- [Container](./container-manager.md)
- [Node-Agent](./node-agent.md)
