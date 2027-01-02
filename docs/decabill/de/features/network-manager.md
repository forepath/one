<!-- nav: Netzwerk -->

# Netzwerk

Eigenes Decabill-Add-on-Modul, das auf der Seite [Servicedetails](./service-details.md) Firewall, Angriffserkennung (IDS / IPS), Schnittstellen, Adressen, Routen, Weiterleitung und NAT des Servers eines Service verwaltet. Jede Änderung wird mit **automatischer Rücknahme** angewendet: Erreicht Decabill den Server danach nicht wieder, stellt der Server den vorherigen Zustand selbst wieder her.

Das Add-on Netzwerk ist ein **in sich geschlossener eigener Contributor**:

- **Backend** (`libs/domains/decabill/contributors/network-manager/backend`): eine eigene Bibliothek mit Controllern, Services, Entities, Repositories, Einstellungen, Jobs und einer Stammdatei (`network-manager.contributor.ts`), die alles nennt, was sie beiträgt. Der Rest von Decabill kennt nur die allgemeinen Hooks der Add-on-Module (Service-Tabs, Jobs, Einstellungen, `getServiceSummary`).
- **Konsole** (`libs/domains/decabill/contributors/network-manager/console`): eine eigene Bibliothek mit der Stammdatei `network-manager.contributor-ui.ts`, dem Service-Tab, den Seiten für Firewall- und IDS-/IPS-Vorlagen, NgRx-Stores, HTTP-Services, Typen und den Bezeichnungen seiner Einstellungen.
- **API** (`libs/domains/decabill/contributors/network-manager/api`): die Schnittstellen und Typen, die andere Add-ons verwenden, siehe [Interne Modul-API](#interne-modul-api).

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

| Bereich       | Inhalt                                                                                                                                                                                                                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linke Spalte  | Eine Liste mit den Gruppen **Firewall** (Regeln, offene Ports), **IDS / IPS** (Angriffserkennung, gesperrte Adressen, erlaubte Adressen), **Schnittstellen**, **Routen** (Routing-Tabelle, Policy-Regeln), **Weiterleitung / NAT** und **Verlauf**; eine Suche über alle Gruppen; Aktualisieren |
| Firewall      | Aktive Firewall, Standard für eingehenden Verkehr, installierte Firewalls, geschützte Ports, Netzwerkkonfiguration und Betriebssystem; Regeltabelle; Firewall ein- oder ausschalten                                                                                                             |
| Schnittstelle | Status, MAC-Adresse, MTU, Datenverkehr; Adressen mit Herkunft (DHCP / SLAAC, Server, Decabill); Adressen hinzufügen und entfernen; eine weitere Schnittstelle aktivieren oder deaktivieren                                                                                                      |
| Bonds, VLANs  | Bonds und VLANs des Servers (System, nur lesend) und die über Decabill angelegten (anlegen, bearbeiten, entfernen); siehe [Bonds und VLANs](#bonds-und-vlans)                                                                                                                                   |
| Routen        | Routing-Tabelle (IPv4 und IPv6, Haupttabelle) mit Hinzufügen und Entfernen; Policy-Regeln (nur lesend)                                                                                                                                                                                          |
| Weiterleitung | Schalter für IPv4- und IPv6-Weiterleitung; NAT-Regeln (Masquerade) je Quellnetz und ausgehender Schnittstelle                                                                                                                                                                                   |
| Verlauf       | Die letzten Änderungen mit Ergebnis (angewendet, nicht bestätigt, zurückgenommen, fehlgeschlagen)                                                                                                                                                                                               |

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

### IDS / IPS

IDS / IPS achtet in den Protokollen des Servers auf Angriffe wie das Durchprobieren von Passwörtern und sperrt die Adressen, von denen sie kommen. Die Grundlage ist Fail2Ban. IDS / IPS ist **aus**, bis es für einen Service eingeschaltet wird (**IDS / IPS einschalten**). Decabill installiert dann Fail2Ban, falls es fehlt (unter Enterprise Linux aus EPEL), und richtet im Hintergrund eigene Regeln ein.

| Modus                | Wirkung                                                                                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nur erkennen         | Angriffe werden gezählt und angezeigt, nichts wird automatisch gesperrt (von Hand gesperrte Adressen bleiben gesperrt). Beim Einschalten vorausgewählt |
| Erkennen und sperren | Adressen mit zu vielen Fehlversuchen erreichen den Server nicht mehr, bis ihre Sperrzeit abgelaufen ist                                                |

Jeder Schutz hat eigene Grenzen: die Zahl der **Fehlversuche**, der Zeitraum, **innerhalb** dessen sie auftreten müssen, und wie lange eine Adresse **gesperrt** bleibt (leer: bis sie entsperrt wird).

| Schutz               | Überwacht                                                                 | Standard                         |
| -------------------- | ------------------------------------------------------------------------- | -------------------------------- |
| SSH-Anmeldungen      | OpenSSH                                                                   | An (5 in 10 Minuten, 1 Stunde)   |
| Wiederholungstäter   | Adressen, die immer wieder gesperrt wurden                                | An (5 an 1 Tag, 7 Tage)          |
| Mailversand          | Postfix, Exim                                                             | Aus                              |
| Postfach-Anmeldungen | Dovecot                                                                   | Aus                              |
| Web-Anmeldungen      | Anmeldungen, die nginx oder Apache selbst schützen (Basic Authentication) | Aus                              |
| Web-Scanner          | nginx oder Apache: Anfragen nach nicht vorhandenen Skripten und Dateien   | Aus (10 in 10 Minuten, 1 Stunde) |
| FTP-Anmeldungen      | vsftpd, ProFTPD, Pure-FTPd                                                | Aus                              |

Ein Schutz, dessen Software auf dem Server fehlt, hat keine Wirkung und ist in der Liste markiert. Überwacht wird nur Software, die direkt auf dem Server installiert ist: Protokolle in Containern werden nicht gelesen. Eigene Suchmuster lassen sich nicht eingeben.

**Gesperrte Adressen** werden live vom Server gelesen und nie in Decabill gespeichert; aufgeführt werden höchstens 500 je Schutz, die Anzahl ist immer vollständig. Adressen lassen sich dort entsperren, und einzelne Adressen lassen sich von Hand sperren (auch im Modus **Nur erkennen**; sie bleiben gesperrt, bis sie entsperrt werden).

**Erlaubte Adressen** werden nie gesperrt. Neben den eigenen Einträgen (bis zu 100 Adressen oder Netze) zeigt die Liste, was Decabill immer erlaubt: den Server selbst, die Adresse, von der aus Decabill den Server verwaltet, die eigenen Adressen und Gateways des Servers, seine privaten Netze, Containernetze und Interconnect-Netze. Eine Adresse aus dieser Liste lässt sich auch nicht von Hand sperren. Die Tunnel von Interconnect bleiben immer offen: Wird ein anderer Server des Kunden nach fehlgeschlagenen Anmeldungen gesperrt, bleiben seine Anmeldungen gesperrt, aber das private Netzwerk zwischen beiden funktioniert weiter.

Die Sperren stehen in einer eigenen nftables-Tabelle `inet decabill_ips`, unabhängig von der genutzten Firewall:

- Sie bleiben bestehen, wenn die Firewall ein- oder ausgeschaltet oder gewechselt wird, und werden nach einem Neustart wiederhergestellt
- Sie gelten auch für Ports, die Container veröffentlichen, denn Pakete werden geprüft, bevor Docker sie weiterleitet
- Sie gelten je Server: In einem [Docker Swarm](./container-manager.md) erreicht eine Adresse, die auf einem Server gesperrt ist, veröffentlichte Ports weiter über die anderen Server
- Gesperrt werden nur eingehende Verbindungen. Verbindungen, die der Server selbst aufbaut, etwa die des [Node-Agenten](./node-agent.md), funktionieren weiter

**Eine vorhandene Fail2Ban-Einrichtung** behält ihre eigenen Regeln: Decabill schreibt nur eigene Dateien, nennt die gefundenen Regeln und entfernt nur, was es selbst installiert hat. Decabill prüft die Einrichtung bei jeder regelmäßigen Erfassung, lädt eine fehlende Tabelle neu und startet ein gestopptes Fail2Ban; hilft das nicht, folgt der nächste Versuch nach 6 Stunden und der Service erhält einen Hinweis.

**IDS / IPS ausschalten** entfernt die Regeln von Decabill, alle Sperren und Fail2Ban, falls Decabill es installiert hat (die Paketquelle EPEL bleibt). Eine IDS-/IPS-Vorlage wird vom Service entfernt.

### Vorlagen

Vorlagen enthalten Firewall-Regeln oder IDS-/IPS-Einstellungen für mehrere Services. Sie haben eigene Seiten in der Seitenleiste, **Firewall-Vorlagen** und **IDS-/IPS-Vorlagen**, und lassen sich vorbereiten, bevor es einen passenden Service gibt. Ein Service kann mehrere Firewall-Vorlagen und eine IDS-/IPS-Vorlage haben.

| Vorlage                 | Wer sie ändern kann | Wer sie nutzen kann                                                                         |
| ----------------------- | ------------------- | ------------------------------------------------------------------------------------------- |
| Eigene Vorlage          | Der Kunde           | Der Kunde                                                                                   |
| Bereitgestellte Vorlage | Admins              | Alle Kunden (Admins legen eine Vorlage ohne Kunden an, um sie allen Kunden bereitzustellen) |

Eine Vorlage wird auf ihrer Seite (**Dienste**) oder im Tab Netzwerk angewendet (**Vorlage anwenden** über den Firewall-Regeln oder in der Ansicht IDS / IPS). Sie bleibt mit dem Service **verknüpft**:

- Ihre Regeln erscheinen mit Schloss und dem Namen der Vorlage und lassen sich nicht einzeln entfernen. Von Hand angelegte Regeln bleiben unverändert
- Einzelne Regeln oder Schutzfunktionen lassen sich für einen Service ein- oder ausschalten (**Regeln auf diesem Server**). Sie weichen dann nur auf diesem Service von der Vorlage ab
- **Vorlage entfernen** behält die Regeln oder Einstellungen als eigene auf dem Service. Solange auf dem Server eine Änderung läuft oder IDS / IPS eingerichtet wird, wird das Entfernen abgelehnt (`409`)

Wird eine Vorlage geändert, wird die Änderung von selbst auf ihre Services angewendet, nacheinander und jeweils mit automatischer Rücknahme. Ein Service mit umgeschalteten Regeln wird nicht ungefragt geändert: Er zeigt **Update verfügbar**, bis das Update dort angewendet wird; seine Umschaltungen bleiben erhalten. Schlägt ein Service fehl, **stoppt die Verteilung dort**, der Service erhält einen Hinweis, und die folgenden Services des Kunden warten, bis jemand sie fortsetzt (**Verteilung fortsetzen**).

Eine allen Kunden bereitgestellte Vorlage stoppt nur für den Kunden, dessen Service fehlgeschlagen ist; die Services anderer Kunden werden wie gewohnt aktualisiert. Kunden können die Verteilung auf ihre eigenen Services fortsetzen, obwohl sie die Vorlage nicht ändern können (Services mit nur lesendem Zugriff bleiben außen vor). Nach einem Fehlschlag müssen sie 15 Minuten warten, bis sich wieder ein Service für diese Vorlage einreihen lässt (`409` mit dem Code `NETWORK_PRESET_COOLDOWN` und `retryAfterSeconds`). Administratoren setzen sie jederzeit für alle Kunden auf einmal fort. Kunden sehen nur Status und Anzahl ihrer eigenen Services. Eine erneute Änderung der Vorlage startet die Verteilung für alle neu.

Bis zu vier Kunden werden gleichzeitig aktualisiert, mit je einem Server; zuerst kommt der Kunde, der am längsten nicht an der Reihe war. Ein langsamer oder nicht erreichbarer Server hält die Services anderer Kunden daher nicht auf.

Läuft auf einem Server gerade eine andere Änderung, versucht es die Verteilung jede Minute erneut; nach 15 Versuchen in Folge gilt der Service als fehlgeschlagen. Wird IDS / IPS dort noch eingerichtet, wartet sie einfach. Die Einrichtung von IDS / IPS über eine bereitgestellte Vorlage darf bis zu 15 Minuten je Server dauern. Eine Installation, die ihren API-Prozess verloren hat (zum Beispiel durch einen Neustart), wird nach fünf Minuten übernommen.

| Status               | Bedeutung                                                                                                            |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Aktuell              | Der Service hat die aktuelle Version der Vorlage                                                                     |
| Wartet auf Anwendung | Die Verteilung hat den Service noch nicht erreicht, oder der Service ist gesperrt oder beschäftigt                   |
| Update verfügbar     | Die Vorlage wurde geändert und der Service braucht eine Bestätigung (umgeschaltete Regeln oder nur lesender Zugriff) |
| Fehlgeschlagen       | Der letzte Versuch ist fehlgeschlagen; der Server hat seine bisherigen Regeln behalten                               |

Was auf einem Server keine Wirkung hat, wird dort gemeldet, statt die Vorlage scheitern zu lassen: Die gleiche Regel gibt es schon, die Firewall des Servers unterstützt sie nicht, sie würde SSH oder den Node-Agenten sperren, ihre Schnittstelle fehlt, die Software ist nicht installiert, oder der Server hat die höchste mögliche Zahl an Regeln.

Eine Vorlage lässt sich nur löschen, wenn kein Service sie nutzt. Verlässt das Add-on einen Service, werden dessen Vorlagen entfernt und die Regeln bleiben; auch IDS / IPS bleibt auf dem Server, außer `NETWORK_UNINSTALL_ON_DEACTIVATION` ist gesetzt.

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
| `/etc/decabill/ips`, `/usr/local/sbin/decabill-ips-apply`                      | Nur IDS / IPS: die Tabelle mit den Sperren und das Programm, das sie lädt                                |
| `decabill-ips.service`                                                         | Nur IDS / IPS: lädt die Tabelle beim Start, bevor Fail2Ban seine Sperren wiederherstellt                 |
| `/etc/fail2ban/jail.d/decabill.local`                                          | Nur IDS / IPS: eigene Regeln von Decabill (`decabill-*`), dazu je eine Aktions- und Filterdatei          |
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
| Kunde      | GET     | `ips`, `presets`                                                                 | `network:read`  |
| Kunde      | POST    | `ips/enable` (`mode`), `ips/disable` (im Hintergrund, 202)                       | `network:write` |
| Kunde      | PUT     | `ips/settings` (`mode`, `protections`, `allowlist`)                              | `network:write` |
| Kunde      | POST    | `ips/block`, `ips/unblock` (`address`)                                           | `network:write` |
| Kunde      | POST    | `presets` (`presetId`), `presets/{assignmentId}/update`                          | `network:write` |
| Kunde      | PUT     | `presets/{assignmentId}/overrides`                                               | `network:write` |
| Kunde      | DELETE  | `presets/{assignmentId}` (Regeln und Einstellungen bleiben)                      | `network:write` |
| Admin      | gleich  | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/network-manager/…` | `network:admin` |

Die Seiten für Vorlagen nutzen diese Routen (Admins: unter `/admin/billing`, Berechtigung `network:admin`):

| Methode          | Pfad (`/contributor/addon/network-manager/…`) | Zweck                                                                                                 |
| ---------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| GET              | `services`                                    | Services, auf die Vorlagen angewendet werden können (Admins: `userId` erforderlich)                   |
| GET, POST        | `presets` (`kind`: `firewall` oder `ips`)     | Auflisten und anlegen (Admins ohne `userId`: allen Kunden bereitgestellt)                             |
| GET, PUT, DELETE | `presets/{id}`                                | Eine Vorlage mit ihren Services; `PUT` braucht die `version`, auf der die Änderung beruht (sonst 409) |
| POST             | `presets/{id}/services`                       | Auf Services anwenden (im Hintergrund, 202)                                                           |
| POST             | `presets/{id}/rollout`                        | Eine gestoppte Verteilung fortsetzen (Kunden: eigene Services; Admins: alle)                          |

`firewall.rulesBackend` der Übersicht nennt die Firewall, deren Regeln aufgeführt und verwaltet werden (auch wenn `firewall.active` null ist); jede Regel trägt `inEffect`, `chain` (`input` oder `forward`), `inInterface`, `outInterface`, `destination` und `owner` (`{ module, label }` bei Einträgen eines anderen Add-ons, sonst null). Schnittstellen, Adressen, Routen und NAT-Regeln tragen ebenfalls `owner`, `forwardingOwners` nennt je Familie das Add-on, das die Weiterleitung braucht. Kundenregeln akzeptieren `inInterface` (genauer Name einer erkannten Schnittstelle) und `destination`; Forward-Kette, ausgehende Schnittstellen und Platzhalter sind Add-ons vorbehalten. Änderungen antworten mit `{ changeId, status }` und `applied`, `rollback_pending` oder `rolled_back`; eine auf dem Server fehlgeschlagene Änderung antwortet `409` mit dem Grund, den der Server nennt (eine Zeile; nicht bei Änderungen mit Geheimnissen). Schreibzugriffe sind auf 30 pro Minute begrenzt. Ein Server ohne Werkzeuge beantwortet Änderungen mit `409` und `code: NETWORK_TOOLING_MISSING`. Die Service-Details enthalten `addonSummaries['network-manager']` (`toolingInstalled`, `firewallBackend`, `ruleCount`, `interfaceCount`, `lastCollectedAt`).

`network.conf` enthält einen geprüften Eintrag pro Zeile, angewendet in dieser Reihenfolge beim Start (`decabill-network.service`) und nach jeder Änderung:

| Zeile                                                                             | Beispiel                                            |
| --------------------------------------------------------------------------------- | --------------------------------------------------- |
| `bond <name> <mode> <miimon> <primary> <lacp-rate> <hash-policy> <mtu> <members>` | `bond bond1 active-backup 100 eth1 - - - eth1,eth2` |
| `vlan <name> <parent> <id> <mtu>`                                                 | `vlan bond1.10 bond1 10 -`                          |
| `addr <interface> <address>`, `route …`, `forward …`, `masq …`                    | `addr bond1.10 10.10.0.1/24`                        |

Das Anwendungsprogramm ist idempotent: es entfernt die von ihm angelegten Bonds und VLANs (aufgeführt in `/etc/decabill/network/links`), die `network.conf` nicht mehr enthält, legt fehlende an, aktualisiert geänderte Optionen, gibt Mitglieder frei und nimmt sie auf und wendet danach Adressen, Routen, Weiterleitung und NAT an. Schnittstellen, die es nicht angelegt hat, ändert es nie (ein Namenskonflikt oder ein Mitglied eines System-Bonds lässt den Lauf stattdessen fehlschlagen). Ein VLAN ohne vorhandene übergeordnete Schnittstelle wird samt Adressen und Routen übersprungen, ohne den Lauf scheitern zu lassen; `decabill-network-apply --links` wendet nur Bonds und VLANs mit ihren Adressen und Routen erneut an (andere Add-ons rufen es auf, sobald ihre Tunnel stehen). Bond- und VLAN-Änderungen bringen das Anwendungsprogramm älterer Installationen zuerst auf den aktuellen Stand. Die Übersicht enthält `bonds[]` und `vlans[]` (`origin`, `entryId`, `status`: `present`, `missing`, bei VLANs auch `waiting_parent` (übergeordnete Schnittstelle noch nicht da) und `parent_unsupported` (sie existiert, ist aber Layer 3, etwa ein auf WireGuard umgestellter Tunnel; das VLAN kehrt zurück, sobald sie wieder Ethernet-artig ist)) und je Schnittstelle `kind`, `origin`, `master`, `vlanId`, `parent`.

## Interne Modul-API

Andere Add-on-Module ändern Firewall und `network.conf` nie selbst. Sie injizieren `NETWORK_MANAGER_API` aus `@decabill/network-manager-api` (Interface `NetworkManagerApi`):

| Methode                                    | Zweck                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getReadiness(target)`                     | `ready`, sobald die Werkzeuge installiert sind, `pending` während der Installation (eine verlorene Installation wird neu gestartet), `failed` nach einer fehlgeschlagenen Installation. Zugleich der generische `readiness`-Hook des Moduls: Abhängige Module (`requiredModules`) warten darauf, ohne zu blockieren |
| `peekReadiness(target)`                    | Wie `getReadiness`, aber ohne Nebenwirkungen für Lesepfade (GET-Endpunkte): keine Live-Erkennung und nie ein Installationsstart; unbekannter Zustand ist `pending`                                                                                                                                                  |
| `ensureTooling(target)`                    | Startet die Installation, wenn die Werkzeuge fehlen und keine läuft (Wiederholung nach `failed`)                                                                                                                                                                                                                    |
| `applyOwnedChange(target, owner, plan)`    | Fügt Regeln und Einträge im Besitz von `owner.module` hinzu (Referenz je Eintrag, sonst `owner.ref`), entfernt die Einträge des Moduls zu den angegebenen Referenzen, schreibt die Dateien des Moduls (unter `/etc/decabill` oder `/etc/frr`, nie Dateien des Add-ons Netzwerk) und führt seine Befehle aus         |
| `removeOwned(target, module, ref?, plan?)` | Entfernt die Einträge des Moduls (alle oder eine Referenz) über dieselbe Pipeline (Deaktivierung)                                                                                                                                                                                                                   |
| `deleteOwnedRows(target, module)`          | Entfernt die Einträge nur aus der Datenbank (Abo-Ende: der Server wird direkt danach gelöscht)                                                                                                                                                                                                                      |
| `listOwned(target, module)`                | Die Einträge des Moduls auf einem Service                                                                                                                                                                                                                                                                           |
| `detect(target)`                           | Lesender Zustand des Servers: Schnittstellen, Adressen, Routen, Firewall, Weiterleitung sowie `privateNetworks`                                                                                                                                                                                                     |
| `listBindableAddresses(target)`            | Adressen, an die Dienste binden können: globale Adressen der eigenen Schnittstellen des Servers (ohne Loopback, Link-Local und Container-Bridges) mit Schnittstelle, Art, `private` und `primary`                                                                                                                   |

Eine solche Änderung durchläuft dieselbe Pipeline wie eine Kundenänderung: Sperre je Service, Sperre auf dem Server, Commit-Confirm mit automatischer Rücknahme (das `apply` des Moduls läuft nach den Befehlen des Add-ons Netzwerk, sein `rollback` davor), Änderungsverlauf (mit der Art des Moduls, z. B. `interconnect.member.join`), Audit-Eintrag `network_manager.owned_change.apply` / `.remove` und die üblichen Webhooks. Sie überspringt die Prüfungen auf Eigentum, Kundenzugriff und Sperrung (das aufrufende Modul berechtigt seine Nutzer selbst), der Service muss aber aktiv, das Add-on Netzwerk aktiv und seine Werkzeuge installiert sein; Regeln, die SSH oder den Node-Agenten sperren würden, werden abgelehnt, und bereits vorhandene Einträge machen die Änderung wirkungslos. Schnittstellen eines Moduls werden über ein Namenspräfix markiert (`NETWORK_INTERFACE_OWNERS({ prefix: 'dic-', label: 'Interconnect' })`) und bei der Erkennung privater Netze ausgelassen.

`privateNetworks` listet die privaten Subnetze, an denen der Server hängt (Adressen aus RFC 1918, 100.64.0.0/10 und IPv6-ULA auf anderen als der primären Schnittstelle, ohne Container-, Bridge-, Tunnel- und Modul-Schnittstellen): Das Subnetz stammt aus der Route der Schnittstelle, die die Adresse abdeckt (Hetzner setzt eine /32 auf die Schnittstelle und leitet das Netz über ein Gateway), weitere private Routen der Schnittstelle erscheinen mit `source: route`, und die private IP des Providers (`serverInfoSnapshot.privateIp`) ist mit `providerMatch` markiert. Es wird keine Provider-API aufgerufen.

## Regelmäßige Abfrage

Der Contributor-Job `collect-network` aktualisiert die Zusammenfassung, vermerkt vom Server selbst zurückgenommene Änderungen, zählt Angriffe und Sperren von IDS / IPS für die Diagramme und löscht alten Verlauf. Der Job `preset-rollout` läuft jede Minute und setzt unterbrochene Verteilungen fort, zum Beispiel nach einem Neustart.

Services mit IDS / IPS haben im Bereich **Monitoring** zwei Diagramme: gesperrte Adressen sowie Angriffsversuche und neue Sperren. Gespeichert werden nur Anzahlen. Mit dem Add-on [Alarme](./alerts.md) können sie Alarme auslösen, ebenso ein gestopptes IDS / IPS und eine Vorlage, die nicht angewendet werden konnte.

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

| Ereignis                     | Kanal                | Wann                                                                                                                                                                                                       |
| ---------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall_rule.created`      | Webhook (keine Mail) | Eine Regel wurde hinzugefügt und bestätigt (`ruleId`, `backend`)                                                                                                                                           |
| `firewall_rule.deleted`      | Webhook (keine Mail) | Eine Regel wurde entfernt (`ruleId`, `backend`)                                                                                                                                                            |
| `network_change.applied`     | Webhook (keine Mail) | Eine Änderung wurde bestätigt (`changeId`, `kind`)                                                                                                                                                         |
| `network_change.rolled_back` | Webhook (keine Mail) | Der Server hat den vorherigen Zustand hergestellt (`changeId`, `kind`)                                                                                                                                     |
| `addon.action_performed`     | Webhook (keine Mail) | Jede Änderung und die Installation der Werkzeuge                                                                                                                                                           |
| `addon.notice`               | Webhook, Konsole     | IDS / IPS gestoppt oder nicht eingerichtet (`network_manager.ips_inactive`, `network_manager.ips_setup_failed`), eine Vorlage nicht angewendet (`network_manager.preset_failed`), und jeweils die Behebung |
| `addon.collection_failed`    | Webhook (keine Mail) | Lesen der Einrichtung oder Installation der Werkzeuge fehlgeschlagen                                                                                                                                       |

Alle enthalten `subscriptionId` und `itemId`. Siehe [Webhooks](./webhooks.md).

## Verwandte Themen

- [Add-ons](./addons.md)
- [Servicedetails](./service-details.md)
- [Container](./container-manager.md)
- [Node-Agent](./node-agent.md)
