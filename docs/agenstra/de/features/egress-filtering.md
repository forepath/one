<!-- nav: Egress-Filterung -->

# Egress-Filterung (Webverkehr)

Agenstra kann den **ausgehenden Netzwerkverkehr jeder Agent-Umgebung** filtern. Jede Umgebung erhält einen kleinen **Egress-Guard** als Sidecar-Container, dem der Netzwerk-Namespace des Agents gehört. Der gesamte ausgehende Verkehr wird durch den Guard gezwungen, gegen die mehrschichtige Richtlinie **Webverkehr** aus der [Agent-Konfiguration](./agent-configuration.md) geprüft und als Audit-Event erfasst.

## Architektur

```mermaid
flowchart TB
  Manager["Agent-Manager (Docker-API)"]
  Agent[Agent-Container]

  subgraph Guard["Egress-Guard (agenstra-egress-&lt;agentId&gt;, CAP_NET_ADMIN)"]
    Iptables["iptables<br/>DNS → dnsmasq, TCP/80 → Squid, TCP/443 → Squid"]
    Dnsmasq["dnsmasq<br/>DNS-Richtlinien-Proxy (127.0.0.1:5353)"]
    Squid["Squid 7<br/>expliziter Proxy 3128, HTTP-Abfangen 3129,<br/>TLS peek/splice/terminate 3130"]
  end

  Manager -->|"legt an / konfiguriert / liest Logs"| Guard
  Agent -->|"gemeinsamer Netzwerk-Namespace<br/>(NetworkMode: container:&lt;guard&gt;)"| Guard
```

- **Sidecar** Ein Guard-Container pro Agent (`agenstra-egress-<agentId>`, Labels `io.agenstra.egress-guard=1` und `io.agenstra.agent-id`; der Worker des Agents heißt `agenstra-worker-<agentId>`). Der Name steht ab dem Anlegen fest: Die Agent-ID wird vergeben, bevor der Guard bereitgestellt wird. Nur der Guard besitzt `CAP_NET_ADMIN`; der Agent hat keine solche Capability und kann die Regeln nicht ändern.
- **Gemeinsamer Netzwerk-Namespace** Der Agent-Container tritt mit `NetworkMode: container:<guard>` dem Namespace des Guards bei. Die veröffentlichten Ports des Agents (OpenCode serve `4096`, VNC-websockify `6080`) werden daher am Guard veröffentlicht.
- **Komponenten** `iptables` leitet den Verkehr um; **Squid 7** trifft die Web-Entscheidungen; **dnsmasq** setzt die DNS-Richtlinie durch. Squid läuft als UID `10901` und markiert seine Upstream-Verbindungen (`tcp_outgoing_mark`, wofür `CAP_NET_ADMIN` nötig ist); netfilter nimmt nur **markierten** Verkehr aus, sodass ein Prozess, der lediglich zur UID von Squid wechselt, nichts gewinnt. Squid löst Namen über dnsmasq auf. dnsmasq läuft als UID `10902` und darf nur die Upstream-Resolver aus der `resolv.conf` des Guards auf Port 53 erreichen.
- **Keine TLS-Entschlüsselung** HTTPS wird mit Squid `peek` / `splice` / `terminate` behandelt. Der Guard liest das TLS-SNI, entschlüsselt nie, und der Agent muss keiner CA vertrauen.

### Port-Belegung (Loopback, innerhalb des gemeinsamen Namespace)

| Port | Zweck                                                                  |
| ---- | ---------------------------------------------------------------------- |
| 3128 | Expliziter Forward-Proxy (`HTTP_PROXY` / `HTTPS_PROXY` zeigen hierher) |
| 3129 | Transparentes Abfangen von Klartext-HTTP                               |
| 3130 | Transparenter Listener für TLS peek / splice / terminate               |
| 5353 | DNS-Richtlinien-Proxy (dnsmasq)                                        |

Solange ein Guard durchsetzt, injiziert der Manager `HTTP_PROXY`, `HTTPS_PROXY` und `NO_PROXY` (`localhost,127.0.0.1,::1`) in die Agent-Umgebung. Das transparente Abfangen greift weiterhin bei Clients, die Proxy-Variablen ignorieren.

## Modi

| Modus     | Verhalten                                                                                                                                           |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `off`     | Keine Durchsetzung durch einen Guard (Standard). Agents ohne Guard behalten ihr bisheriges Netzwerk.                                                |
| `monitor` | Alles ist erlaubt; was blockiert würde, wird als `observed` erfasst, sodass sich eine Richtlinie vor dem Durchsetzen testen lässt.                  |
| `enforce` | Erlaubnis- und Sperrlisten gelten. **Sperren hat Vorrang** vor Erlauben; eine **leere Erlaubnisliste bedeutet keine Einschränkung**.                |
| `offline` | Jeder ausgehende Verkehr ist blockiert (Ausnahmen in `network_allow` werden ignoriert). Loopback und eingehender Verkehr vom Manager funktionieren. |

Ausnahme der Plattform: Ist das [Agent Context MCP](../ai-agents/context-mcp.md) aktiviert, erlaubt der Guard in jedem Modus,
auch in `offline`, immer TCP zur Kontext-API des Managers (`AGENT_CONTEXT_MCP_MANAGER_URL`, aufgelöst zu IP-Literalen). Die
Ausnahme umgeht das Web-Abfangen und zählt nicht als Richtlinienentscheidung.

## Richtlinienfelder

Gespeichert unter dem Wurzelschlüssel `egress` eines Ebenen-Overlays (**Sicherheit -> Webverkehr** im Editor).

| Feld                     | Art    | Beschreibung                                                                                                                          |
| ------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `mode`                   | Skalar | `off`, `monitor`, `enforce`, `offline`                                                                                                |
| `block_private_networks` | Skalar | Ziele im Stil von RFC 1918 / Loopback / Link-Local blockieren (Standard `true`)                                                       |
| `block_ip_literals`      | Skalar | Requests blockieren, die rohe IPs statt Hostnamen adressieren (Standard `false`)                                                      |
| `log_allowed`            | Skalar | Auch erlaubte Requests erfassen (Standard `true`)                                                                                     |
| `allow_hosts`            | Liste  | Hostnamen (`example.com` passt auf sich selbst und Subdomains; `*.example.com` wird akzeptiert), IPs oder CIDRs                       |
| `deny_hosts`             | Liste  | Gleiches Format; hat immer Vorrang                                                                                                    |
| `deny_url_patterns`      | Liste  | Erweiterte reguläre POSIX-Ausdrücke, die nur gegen **Klartext-HTTP**-URLs geprüft werden (HTTPS-URLs sind nicht sichtbar)             |
| `network_allow`          | Liste  | Ausnahmen für Nicht-Web-Verkehr auf L3/L4: `{ protocol: tcp\|udp, ports: "22" or "1000-2000", destinations: [IP/CIDR], description }` |

Grenzen: 5000 Host-Einträge, 500 URL-Muster (je 512 Zeichen), 100 Netzwerkregeln mit jeweils bis zu 64 Zielen. Explizite Erlaubnis-Einträge heben die Sperren für private Netze und IP-Literale für das passende Ziel auf.

Prüfreihenfolge: offline -> Sperrliste -> private Netze -> IP-Literale -> URL-Muster (Klartext-HTTP) -> Erlaubnisliste.

URL-Muster verwenden die **POSIX-extended**-Regex-Engine des Guards: Lookarounds, Rückverweise, `(?:…)` / benannte Gruppen, nicht gierige Quantoren (`*?`), JavaScript-Escape-Klassen (`\d`, `\w`, `\s`, …) und ein führendes `#` werden abgelehnt, ebenso Muster mit Gefahr von katastrophalem Backtracking (verschachtelte Quantoren wie `(a+)+` oder sich überschneidende wiederholte Alternativen wie `(a|aa)+`). Verwenden Sie stattdessen Klammerausdrücke (`[0-9]`, `[[:alnum:]]`).

### Vererbung und Sperren

Die Ebenen sind **global -> Workspace -> Umgebung**.

- **Skalare** (`mode`, `block_private_networks`, `block_ip_literals`, `log_allowed`) sind **durch ihr Vorhandensein gesperrt**: Die höchste Ebene, die einen Skalar setzt, gewinnt und sperrt ihn für niedrigere Ebenen.
- **Listen** (`allow_hosts`, `deny_hosts`, `deny_url_patterns`, `network_allow`) sind **additiv**: Niedrigere Ebenen dürfen Einträge anhängen, geerbte aber nie entfernen.
- **Erlaubnislisten sind durch höhere Ebenen begrenzt.** Sobald eine höhere Ebene `allow_hosts` deklariert, wirken die Erlaubnis-Einträge einer niedrigeren Ebene nur, wenn ein Eintrag der höheren Ebene sie abdeckt (z. B. `api.github.com` unter `github.com`, `10.1.0.0/16` unter `10.0.0.0/8`); nicht abgedeckte Einträge werden ignoriert. Dasselbe gilt für `network_allow` (gleiches Protokoll, Portbereich und Ziele innerhalb einer geerbten Regel). Niedrigere Ebenen können eine geerbte Erlaubnisliste also einengen, aber nie erweitern. Ohne Erlaubnisliste einer höheren Ebene dürfen niedrigere Ebenen eine einführen (die den Verkehr einschränkt). Um niedrigeren Ebenen jegliche Ausnahmen zu verbieten, sperren Sie den Reiter.
- Der gesamte Reiter lässt sich mit der expliziten Sperre `/tabs/egress` auf der globalen oder der Workspace-Ebene sperren.

Der Aufruf **Evaluate** (`POST /api/clients/{id}/agents/{agentId}/egress/evaluate`) prüft einen Hostnamen oder eine URL gegen die wirksame Richtlinie einer Umgebung, ohne Verkehr zu senden. Er und `GET /api/clients/{id}/agents/{agentId}/egress` legen Details der Richtlinie offen; deshalb erfordern sie `clients:read` plus Verwaltungszugriff auf den Workspace (wie die Endpunkte der Agent-Konfiguration).

## Was geprüft wird und was nicht

| Verkehr                | Sichtbarkeit                                                      |
| ---------------------- | ----------------------------------------------------------------- |
| Klartext-HTTP (TCP/80) | Vollständige URL, Methode und Status; `deny_url_patterns` greifen |
| HTTPS (TCP/443)        | Nur der Hostname aus dem TLS-**SNI**; kein Pfad, kein Inhalt      |
| DNS                    | Anfragen werden von dnsmasq gefiltert und protokolliert           |
| Sonstiges TCP/UDP      | Gesperrt, sofern nicht durch `network_allow` abgedeckt            |

## Wie blockierte Verbindungen für Clients aussehen

Blockierter Verkehr wird verworfen; der Guard ersetzt nie Inhalte (keine Squid-Fehlerseiten):

| Verkehr                                          | Was der Client sieht                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Klartext-HTTP (expliziter Proxy oder abgefangen) | TCP-Reset (`deny_info TCP_RESET`), z. B. Chrome `ERR_CONNECTION_RESET`, curl `Connection reset by peer` |
| HTTPS über den expliziten Proxy (`CONNECT`)      | Einfaches `403` auf den Tunnel-Request, z. B. Chrome `ERR_TUNNEL_CONNECTION_FAILED`                     |
| Abgefangenes HTTPS                               | Verbindung wird während des TLS-Handshakes geschlossen                                                  |
| DNS                                              | `NXDOMAIN`                                                                                              |
| Andere Protokolle                                | ICMP port unreachable / TCP-Reset                                                                       |

Ein Reset enthält keinen Grund; Clients können eine Sperre durch die Richtlinie also nicht von einem Netzwerkfehler unterscheiden. Werkzeuge, die bei Verbindungs-Resets erneut versuchen (manche Paketmanager, Browser bei wiederverwendeten Keep-alive-Verbindungen), versuchen es unter Umständen einige Male, bevor sie aufgeben, und jeder Versuch wird als eigene Sperrentscheidung erfasst. Warum ein Ziel blockiert wurde, sehen Sie im Audit-Log oder über den Aufruf **Evaluate**.

## Gesperrte Protokolle

- **QUIC / HTTP/3** (UDP/443) wird gesperrt, damit Clients auf TCP ausweichen, wo sich das SNI prüfen lässt.
- **DNS over TLS** (TCP/853) wird gesperrt, damit die DNS-Richtlinie nicht umgangen werden kann.
- **Nicht deklarierte Protokolle** (alles außer Web, DNS, Git über SSH oder `network_allow`) werden gesperrt.

## Git über SSH

Klonen und Pushen über SSH (TCP/22) muss hinter dem Guard funktionieren. Deshalb erlauben `enforce`-Richtlinien es immer zu einer kuratierten Liste von Git-Hosting-Anbietern: GitHub, GitLab, Bitbucket, Azure DevOps (`ssh.dev.azure.com`, `vs-ssh.visualstudio.com`), Codeberg, Gitea, sourcehut (`git.sr.ht`), Gitee, Framagit, Salsa (Debian), GNOME- / freedesktop.org-GitLab, KDE Invent, Launchpad, SourceForge und Google Cloud Source Repositories (einschließlich Subdomains, z. B. `ssh.github.com`).

- **Erst auflösen, dann erlauben** Der DNS-Proxy des Guards (dnsmasq) trägt die Adressen, die er für diese Hostnamen auflöst, in Kernel-ipsets ein (`agenstra_git_ssh4` / `agenstra_git_ssh6`; Einträge laufen nach einer Stunde ab und werden bei jeder Abfrage erneuert); netfilter akzeptiert TCP/22 nur zu Adressen in diesen Sets. Der Agent erreicht Port 22 daher ausschließlich auf Adressen, die der Guard selbst für einen Git-Host aufgelöst hat – nie auf einer beliebigen IP, einem anderswo aufgelösten Host oder einem anderen SSH-Server.
- **Vorrang der Richtlinie** Ein Git-Host auf der **Sperrliste** der Richtlinie ist ausgeschlossen (Sperren von Subdomains setzt DNS durch). Unter einer Erlaubnisliste werden Git-Hosts trotzdem aufgelöst, sodass SSH funktioniert; über HTTPS-Zugriffe auf sie entscheidet weiterhin die Erlaubnisliste. `offline` bleibt offline; `monitor` und `off` schränken SSH ohnehin nicht ein.
- **Selbst gehostete Server** Fügen Sie Hostnamen mit `AGENT_EGRESS_GIT_SSH_HOSTS` auf dem Agent-Manager hinzu (oder verwenden Sie `network_allow` mit IP-Bereichen). `AGENT_EGRESS_GIT_SSH_ENABLED=false` deaktiviert die Freigabe.
- **Audit** Akzeptierte Verbindungen werden gezählt und als `allowed`-Netzwerk-Events (`tcp/22`) gemeldet.
- **Voraussetzungen** Der Guard verwendet `ipset` (Kernel `ip_set` / `xt_set`, Standard in Linux-Distributionen) und besitzt deshalb neben `CAP_NET_ADMIN` auch `CAP_NET_RAW` (iptables fragt ipsets über einen Raw-Socket ab; Agents im Namespace verlieren trotzdem beide). Ohne ipset-Unterstützung im Kernel entfernt der Guard die Freigabe aus dem Bundle, statt fehlzuschlagen (TCP/22 bleibt gesperrt), und meldet `"gitSsh":"unavailable"` in `agenstra-egress status`.

## Verhalten im Fehlerfall (Fail-closed)

- Der Guard installiert vor allem anderen **Lockdown**-Regeln in netfilter: Ohne Richtlinie gibt es keinen ausgehenden Verkehr (ausgenommen Loopback und bestehende eingehende Verbindungen).
- Beim Anlegen eines Agents stellt der Manager den Guard bereit und wendet die Richtlinie an, **bevor** der Agent-Container existiert; bei einem Fehler wird der Guard entfernt, und das Anlegen schlägt fehl.
- Richtlinien-Bundles werden bereitgestellt, validiert (`squid -k parse`, `dnsmasq --test`, `iptables-restore --test`) und erst dann aktiviert. Ein **ungültiges Bundle ersetzt nie das letzte funktionierende**, und der Fehler wird gemeldet (`egress.policy_failed`).
- Squid und dnsmasq werden überwacht und neu gestartet, wenn sie beendet werden; nach einem Neustart wird das zuletzt angewendete Bundle erneut aktiviert.
- Verschwindet der Guard-Container, verliert der Agent seine Schnittstellen und hat keine Verbindung mehr, bis er neu gestartet wird und einem neuen Guard beitritt.
- Lässt sich eine Richtlinie, die einen Guard erfordert (`monitor`, `enforce`, `offline`), für einen Agent nicht bereitstellen, der sich noch **nicht** in einem Guard-Namespace befindet (z. B. beim Umstellen eines vorhandenen Agents von `off` auf `enforce`, während das Guard-Image nicht verfügbar ist), **stoppt der Manager den Agent** und verweigert dessen Start, bis der Guard existiert. Die nächste erfolgreiche Synchronisierung legt ihn neu an und startet ihn im Guard-Namespace. Agents, die bereits in einem Guard laufen, laufen mit dem letzten funktionierenden Bundle weiter.
- Ist `AGENT_EGRESS_GUARD_ENABLED=false` auf einem Manager gesetzt, schlägt die Bereitstellung durchsetzender Richtlinien fehl, statt sie stillschweigend zu überspringen.

## Verkettung mit einem Upstream-Proxy

Definieren die mehrschichtigen **Netzwerk**-Secrets `HTTPS_PROXY` / `HTTP_PROXY` (und optional `NO_PROXY`), verwendet Squid im Guard diesen als **Parent-Proxy** (nur einfache `http://`-Proxys; Zugangsdaten in der URL werden weitergegeben, sofern Squid sie abbilden kann). Der Agent selbst zeigt auf den Guard, nicht auf den Unternehmens-Proxy.

## Audit-Events und Benachrichtigungen

Der Event-Collector des Managers fragt die Zähler und Logs jedes Guards ab und speichert **aggregierte** Entscheidungen pro Agent (`allowed`, `blocked`, `observed`, `error`; Arten `web`, `dns`, `network`, `guard`; Regeln `offline`, `deny_host`, `private_network`, `ip_literal`, `deny_url`, `not_allowlisted`, `quic`, `dns_over_tls`, `undeclared_protocol`, `guard`).

Der Controller übernimmt sie mit dem BullMQ-Job **`egress-events-ingest`** (Koordinator + Unit-Job pro Workspace). Dieser ruft den Feed `GET /api/egress/events?afterSeq=` des Managers mit einem monotonen Cursor ab und schreibt `statistics_egress_events`.

- **Konsole** Die Seite **Audit** (`/audit`) zeigt Diagramme und eine Tabelle zum Webverkehr neben den verworfenen Filter-Nachrichten.
- **API** `GET /api/clients/{id}/statistics/egress-events` (und das globale `/api/statistics/egress-events`) mit den Filtern `agentId`, `kind`, `decision`, `from`, `to`, `search`, `limit`, `offset`; `GET /api/clients/{id}/agents/{agentId}/egress` für Status, Richtlinie und aktuelle Events.
- **Benachrichtigungen / Webhooks** `egress.blocked`, `egress.observed`, `egress.guard_failed`, `egress.policy_applied`, `egress.policy_failed` (siehe [Webhooks](./webhooks.md)). Benachrichtigungen zu blockierten / beobachteten Requests werden pro Ingest-Lauf zusammengefasst, um eine Flut zu vermeiden.

## Konfiguration

### Agent-Manager

| Variable                                | Standard                                                | Beschreibung                                                                |
| --------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------- |
| `AGENT_EGRESS_GUARD_ENABLED`            | `true`                                                  | Bereitstellung von Guards auf diesem Manager erlauben                       |
| `AGENT_EGRESS_GUARD_IMAGE`              | `ghcr.io/forepath/agenstra-manager-egress-guard:latest` | Guard-Image                                                                 |
| `AGENT_EGRESS_GUARD_MEMORY_MB`          | `256`                                                   | Speicherlimit pro Guard                                                     |
| `AGENT_EGRESS_EVENTS_COLLECTOR_ENABLED` | `true`                                                  | Events der Guards sammeln                                                   |
| `AGENT_EGRESS_EVENTS_POLL_INTERVAL_MS`  | `15000`                                                 | Abfrageintervall des Collectors                                             |
| `AGENT_EGRESS_EVENTS_RETENTION_HOURS`   | `72`                                                    | Aufbewahrung der Events auf dem Manager (der Controller behält seine Kopie) |
| `AGENT_EGRESS_GIT_SSH_ENABLED`          | `true`                                                  | Git über SSH (TCP/22) zu kuratierten Git-Hosts erlauben                     |
| `AGENT_EGRESS_GIT_SSH_HOSTS`            | _(leer)_                                                | Zusätzliche Git-SSH-Hostnamen (kommagetrennt, z. B. selbst gehostete)       |

Der Manager braucht Zugriff auf den Docker-Socket (wie für Agent-Container) und muss dem Guard `CAP_NET_ADMIN` und `CAP_NET_RAW` gewähren können.

### Agent-Controller

| Variable                           | Standard | Beschreibung                                               |
| ---------------------------------- | -------- | ---------------------------------------------------------- |
| `EGRESS_EVENTS_INGEST_INTERVAL_MS` | `30000`  | Intervall des Koordinators (`0` deaktiviert die Übernahme) |
| `EGRESS_EVENTS_INGEST_BATCH_SIZE`  | `10`     | Pro Koordinator-Lauf abgefragte Workspaces                 |

Siehe [Hintergrund-Jobs](../deployment/background-jobs.md).

## Guard-Image bauen

```bash
npx nx run agenstra-backend-agent-manager:egress-guard-container-image            # test tag, loaded locally
VERSION=<x.y.z> RELEASE_CHANNEL_TAG=latest \
  npx nx run agenstra-backend-agent-manager:egress-guard-container-image:release  # push :<x.y.z> and :latest (`rc` for release candidates)
```

Das Image wird aus `apps/agenstra/backend-agent-manager/Dockerfile.egress-guard` gebaut (Alpine, Squid 7, dnsmasq, iptables-nft). `start-containers` baut das Test-Image automatisch.

## Einschränkungen

- **Das Filtern von HTTPS nach Hostnamen beruht auf SNI / Host.** Squid läuft mit `host_verify_strict on`, sodass sich ein Client nicht mit einer anderen IP verbinden kann als der, die DNS für den angefragten Namen liefert. **Domain Fronting auf gemeinsam genutzten CDNs wird nicht verhindert**: Ein Client kann ein erlaubtes SNI vorweisen, während der verschlüsselte `Host`-Header auf eine andere Website im selben CDN zielt. Verwenden Sie `block_ip_literals`, enge Erlaubnislisten und den Modus `offline`, wo das eine Rolle spielt.
- Encrypted ClientHello (ECH) verbirgt das SNI; solche Verbindungen lassen sich nicht anhand des Namens zuordnen.
- **Umgehung der DNS-Richtlinie durch Agents mit root-Rechten.** Die Upstream-Anfragen von dnsmasq werden anhand seiner UID erkannt, die ein Prozess mit root-Rechten im Agent-Container annehmen kann. Ein solcher Prozess kann die Upstream-Resolver direkt abfragen (und damit die DNS-Erlaubnis- und -Sperrlisten umgehen sowie DNS-Tunneling betreiben), aber **keine** Web- oder sonstigen Ziele erreichen: Diese sind nur für die markierten Verbindungen von Squid ausgenommen. Führen Sie Agent-Workloads als Nicht-Root-Benutzer aus, wenn DNS-Exfiltration relevant ist.
- HTTPS-Pfade und -Inhalte werden nie geprüft; `deny_url_patterns` gelten nur für Klartext-HTTP.
- Nur IPv4/IPv6 mit TCP und UDP wird behandelt; der Guard ist kein vollständiges IDS.
- Ändern Sie den Modus eines Agents, der in einem bisherigen Netzwerk lief, wird der Agent-Container einmal neu angelegt, damit er dem Guard-Namespace beitreten kann.

## Fehlerbehebung

| Symptom                                              | Prüfung                                                                                                                                   |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Keine Verbindung nach dem Aktivieren                 | `GET /clients/{id}/agents/{agentId}/egress` auf `status` / letzten Fehler prüfen; `docker logs agenstra-egress-<agentId>` ausführen       |
| Umgebung lässt sich nicht anlegen                    | Guard-Image fehlt (`AGENT_EGRESS_GUARD_IMAGE`) oder Guard nicht innerhalb von 30 s bereit; Problem beheben und erneut versuchen           |
| Richtlinie nicht angewendet (`egress.policy_failed`) | Das letzte funktionierende Bundle bleibt aktiv; prüfen Sie den Fehler und korrigieren Sie die Regel, die Squid oder dnsmasq abgelehnt hat |
| Legitimer Host blockiert                             | **Evaluate** verwenden; beachten Sie, dass Sperren Vorrang hat und private Netze standardmäßig blockiert sind                             |
| Nichts auf der Audit-Seite                           | `AGENT_EGRESS_EVENTS_COLLECTOR_ENABLED`, `EGRESS_EVENTS_INGEST_INTERVAL_MS` und den Feed `/egress/events` des Managers prüfen             |
| Agent nach Entfernen des Guards offline              | Starten Sie die Umgebung neu, damit sie einem frischen Guard beitritt                                                                     |

## Weiterführende Dokumentation

- **[Agent-Konfiguration](./agent-configuration.md)** Ebenen, Reiter und Sperren
- **[Nachrichtenfilter](./message-filters.md)** Richtlinie für Chat-Nachrichten im selben Bereich Sicherheit
- **[Nutzungsstatistiken](./usage-statistics.md)** Egress-Statistiken
- **[Webhooks](./webhooks.md)** Egress-Benachrichtigungen
- **[Backend Agent Manager](../applications/backend-agent-manager.md)** `/egress/events`, `/agents/{id}/egress`

---

_Diagramm: `libs/domains/agenstra/backend/feature-agent-manager/docs/egress-guard.mmd`._
