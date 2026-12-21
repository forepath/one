<!-- nav: Network Manager -->

# Network Manager

Eigenes Decabill-Add-on-Modul, das auf der Seite [Servicedetails](./service-details.md) Firewall, Schnittstellen, Adressen, Routen, Weiterleitung und NAT des Servers eines Service verwaltet. Jede Änderung wird mit **automatischer Rücknahme** angewendet: Erreicht Decabill den Server danach nicht wieder, stellt der Server den vorherigen Zustand selbst wieder her.

Network Manager ist ein **in sich geschlossener eigener Contributor**:

- **Backend** (`contributors/network-manager`): Nest-Modul mit Controllern, Services, Entities, Repositories, Einstellungen und der Definition des Add-on-Moduls. Der Rest von Decabill kennt nur die allgemeinen Hooks der Add-on-Module (Service-Tabs, Jobs, Einstellungen, `getServiceSummary`).
- **Konsole** (`contributors/network-manager`): das Modul `networkManagerContributorUi` mit Service-Tab, NgRx-Store, HTTP-Service, Typen und den Bezeichnungen seiner Einstellungen.

## Übersicht

| Aspekt           | Details                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------- |
| Katalogschlüssel | `network-manager`                                                                                             |
| Modulschlüssel   | `network-manager`                                                                                             |
| Typ              | `module` (eigener Contributor)                                                                                |
| Service-Tab      | `id: network-manager`, Bezeichnung `Network Manager`, `order: 140`                                            |
| Bereitstellung   | Die Aktivierung installiert die Werkzeuge im Hintergrund; die Deaktivierung lässt Firewall, Regeln und Routen |
| Betriebssystem   | Ubuntu ab 22.04, Debian ab 12, Rocky Linux, AlmaLinux und CentOS Stream ab 9                                  |
| Preise           | Mit Preis `0` angelegt; vom Admin wie jedes andere Add-on konfigurierbar                                      |

Network Manager ist wie der [Container Manager](./container-manager.md) und der [DNS Manager](./dns-manager.md) ein **integriertes Add-on**: Decabill hält sein Katalog-Add-on in jedem Mandanten vor (immer aktiv, nicht löschbar; Schlüssel, Implementierungstyp und Modulschlüssel sind fest). Admins hängen es wie jedes andere Add-on an Tarife (siehe [Add-ons: Integrierte Add-ons](./addons.md#integrierte-add-ons)).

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

Eine Regel erlaubt, verwirft oder lehnt eingehenden Verkehr ab: Protokoll (TCP, UDP, ICMP oder alle), ein Port oder Bereich (nur TCP und UDP), optional eine Quelladresse oder ein Quellnetz, die Familie (IPv4, IPv6 oder beide) und ein Kommentar. Decabill übersetzt sie für die aktive Firewall: eine `ufw`-Regel (mit `decabill:<id>` im Kommentar), eine firewalld-Rich-Rule oder eine Anweisung der Decabill-Tabelle `inet decabill`. ufw kann keine ICMP-Regeln abbilden.

Entfernen lassen sich hier nur Regeln, die über Decabill angelegt wurden. Auf dem Server eingerichtete Regeln (andere ufw-Regeln, firewalld-Dienste, -Ports und -Rich-Rules) werden nur angezeigt: Ändern Sie sie auf dem Server. Eine Decabill-Regel, die auf dem Server fehlt, wird als fehlend markiert.

#### Bei ausgeschalteter Firewall

Regeln lassen sich auch hinzufügen und entfernen, solange keine Firewall aktiv ist. Sie werden gespeichert und wirken, sobald die Firewall eingeschaltet wird; der Tab weist über den Regeln darauf hin und markiert sie mit **Wirkt, sobald die Firewall eingeschaltet ist**. Die Regeln gehören zur Firewall, die bereits Decabill-Regeln enthält, sonst zur Firewall der Distribution:

| Firewall  | Gespeichert mit                                                                                                |
| --------- | -------------------------------------------------------------------------------------------------------------- |
| ufw       | Denselben `ufw`-Befehlen (ufw behält Regeln auch inaktiv); aufgeführt aus `ufw show added`                     |
| firewalld | `firewall-offline-cmd` (dauerhafte Konfiguration, nichts wird neu geladen); aufgeführt aus dessen `--list-all` |
| nftables  | Die Decabill-Datei `firewall.nft` wird neu geschrieben, aber nicht geladen                                     |

Diese Änderungen berühren die Erreichbarkeit nicht und laufen daher ohne Rücknahme-Timer und Bestätigung (weiterhin mit der Sperre auf dem Server, im Verlauf als angewendet vermerkt, mit den üblichen Audit-Einträgen und Webhooks). Regeln, die SSH oder den Node-Agenten sperren würden, werden auch hier abgelehnt. **Firewall einschalten** behält die gespeicherten Regeln und ergänzt die geschützten Ports und die gewählten Ports, die noch keine gespeicherte Regel abdeckt; **Firewall ausschalten** behält alle Regeln.

## Aussperrschutz

| Schutz                 | Details                                                                                                                                                                                                                                                              |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Geschützte Ports       | Die SSH-Ports (`sshd -T`) und der Port des Node-Agenten (`BILLING_NODE_AGENT_LISTEN_PORT`, Standard 17443) lassen sich nie sperren. Beim Einschalten der Firewall sind sie immer erlaubt; ihre Erlauben-Regeln sind nicht entfernbar                                 |
| Automatische Rücknahme | Jede Änderung sichert, was sie überschreibt, plant eine Rücknahme auf dem Server (`systemd-run --on-active`) und wendet erst dann an. Decabill bestätigt über eine **neue** Verbindung; ohne Bestätigung nimmt der Server zurück                                     |
| Primäre Schnittstelle  | Die Schnittstelle der Standardroute lässt sich nicht deaktivieren, ihre erste Adresse nicht entfernen                                                                                                                                                                |
| Eine Änderung zur Zeit | Je Service läuft nur eine Änderung: in der API und auf dem Server (`flock` auf `/run/decabill-network-change.lock`, auch mehrere API-Instanzen überschneiden sich nie); eine Änderung, die auf ihre Rücknahme wartet, sperrt weitere Änderungen, bis sie geklärt ist |
| Neustart               | Der Rücknahme-Timer überlebt keinen Neustart. `decabill-network-recover.service` läuft beim Start nach den Firewalls und dem Netzwerkzustand und nimmt jede nie bestätigte Änderung zurück (`/etc/decabill/network/pending/*.pending`)                               |

Eine Änderung, die nicht bestätigt werden konnte, zeigt **Nicht bestätigt**, und der Server stellt innerhalb der eingestellten Zeit den vorherigen Zustand her; die nächste Abfrage vermerkt **Zurückgenommen** und sendet `network_change.rolled_back` (einmal, auch wenn mehrere API-Instanzen und der Abfrage-Job gleichzeitig abgleichen). Eine unbestätigte Änderung ohne Rücknahme-Timer (Neustart, nie gelaufener Timer) wird zurückgenommen, sobald Decabill den Server wieder liest. Eine Änderung, die nach einem Neustart der API zwischen Anwenden und Bestätigen `pending` blieb, übernimmt nach 15 Minuten das Ergebnis vom Server: bestätigt (`<changeId>.confirmed`), zurückgenommen oder fehlgeschlagen, wenn der Server keine Spur davon hat. Eine Änderung, die auf dem Server fehlschlägt, wird sofort zurückgenommen und mit einem Fehler beantwortet.

## Docker

Docker veröffentlicht Container-Ports über eigene iptables-Regeln, die ufw und firewalld umgehen. Ist Docker installiert, zeigt der Tab einen Hinweis: Binden Sie solche Ports an `127.0.0.1` oder filtern Sie sie in der Kette `DOCKER-USER`.

## Was auf dem Server bleibt

| Bestandteil                                                                    | Zweck                                                                                         |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `/usr/local/sbin/decabill-network-apply`                                       | Wendet Adressen, Routen, Weiterleitung und NAT aus `/etc/decabill/network/network.conf` an    |
| `decabill-network.service`                                                     | Führt das Programm nach jedem Start aus (Änderungen über Decabill bleiben erhalten)           |
| `decabill-firewall.service`, `firewall.nft`                                    | Lädt die nftables-Tabelle von Decabill beim Start (nur bei nftables-Firewall)                 |
| `decabill-network-recover.service`, `/usr/local/sbin/decabill-network-recover` | Nimmt unbestätigte Änderungen beim Start zurück                                               |
| `/etc/decabill/network/pending`                                                | Rücknahme-Skripte und Markierungen von Änderungen (`<changeId>.pending`, solange unbestätigt) |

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
| Admin      | gleich  | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/network-manager/…` | `network:admin` |

`firewall.rulesBackend` der Übersicht nennt die Firewall, deren Regeln aufgeführt und verwaltet werden (auch wenn `firewall.active` null ist); jede Regel trägt `inEffect`. Änderungen antworten mit `{ changeId, status }` und `applied`, `rollback_pending` oder `rolled_back`; eine auf dem Server fehlgeschlagene Änderung antwortet `409`. Schreibzugriffe sind auf 30 pro Minute begrenzt. Ein Server ohne Werkzeuge beantwortet Änderungen mit `409` und `code: NETWORK_TOOLING_MISSING`. Die Service-Details enthalten `addonSummaries['network-manager']` (`toolingInstalled`, `firewallBackend`, `ruleCount`, `interfaceCount`, `lastCollectedAt`).

## Regelmäßige Abfrage

Der Contributor-Job `collect-network` aktualisiert die Zusammenfassung, vermerkt vom Server selbst zurückgenommene Änderungen und löscht alten Verlauf.

| Einstellung                                     | Standard | Bedeutung                                                                                                             |
| ----------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------- |
| `BILLING_NETWORK_MANAGER_COLLECT_INTERVAL`      | `900000` | Intervall in ms (Neustart erforderlich)                                                                               |
| `BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY`   | `3`      | Parallel abgefragte Server                                                                                            |
| `BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS` | `90`     | Aufbewahrung des Änderungsverlaufs in Tagen (der ganze Mandant, auch Services ohne Add-on; offene Änderungen bleiben) |

Die Einstellungen stehen unter **Administration → Einstellungen → Anbieter → Add-ons → Network Manager**.

## Node-Agent

Mit verbundenem [Node-Agenten](./node-agent.md) laufen alle Befehle über den Agenten statt über SSH (Zwecke `network-manager` und `network-manager-setup` im Aktionsverlauf). Die Bestätigung einer Änderung ist eine neue Agent-Anfrage; da die Agent-Verbindung bereits bestehen kann, sorgen die geschützten Ports dafür, dass neue Verbindungen möglich bleiben.

## Sicherheit

- Kundenrouten setzen voraus, dass das Abonnement dem Kunden gehört (sonst 404), lebt und der Service aktiv bereitgestellt ist; sie antworten 403, solange der Service gesperrt ist oder das Katalog-Add-on für Kunden nur lesend ist
- Jeder Wert, der den Server erreicht, wird vorher geprüft: Adressen und Netze (`node:net`, Netze ohne Host-Bits), Ports 1 bis 65535, Schnittstellennamen, Regelkommentare (Buchstaben, Ziffern und wenige Satzzeichen, 64 Zeichen); erzeugte Dateien werden base64-kodiert übertragen
- Jede Änderung schreibt einen Audit-Eintrag `network_manager.<type>.<action>` (mit Änderungs-ID und Ergebnis) und sendet `addon.action_performed`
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
- [Container Manager](./container-manager.md)
- [Node-Agent](./node-agent.md)
