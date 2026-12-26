<!-- nav: Node-Agent -->

# Node-Agent

Der Decabill Node-Agent ist ein kleiner Dienst auf bereitgestellten Servern. Er verbindet sich ausgehend mit der
Billing-API, empfängt die für seinen Server eingeplanten Vorgänge (Bereitstellungsskripte, Add-on-Skripte,
Stack-Updates, Container-Manager-Abfragen, Metrik-Skripte), führt sie aus und meldet die Ergebnisse. Er ist der dritte
Weg, auf dem Skripte einen Server erreichen, neben den beiden cloud-init-Varianten:

| Auslieferung | Was der Anbieter erhält                         | Wer das Skript ausführt             | Spätere Vorgänge            |
| ------------ | ----------------------------------------------- | ----------------------------------- | --------------------------- |
| Inline       | Das vollständige Skript als User Data           | cloud-init                          | SSH                         |
| Remote       | Ein Bootstrap-Stub, der das Skript abruft       | cloud-init (Stub)                   | SSH                         |
| Agent        | Der Agent-Installer (selbst inline oder remote) | Der Agent, als eingeplanter Vorgang | Agent (SSH als Rückfallweg) |

Mit dem Agent installiert cloud-init nur noch Node.js und den Agent. Alles Weitere kommt über die Verbindung des
Agents, sodass später auch Anbieter ohne cloud-init (nur vorgefertigte Images) mit denselben Skripten angebunden werden
können.

## Wann der Agent genutzt wird

Die Agent-Auslieferung wird wie die Remote-Auslieferung automatisch gewählt:

1. `BILLING_NODE_AGENT_DELIVERY` ist aktiv (Standard; Administration → Einstellungen → Bereitstellung).
2. Der Anbieter ist mit `supportsNodeAgent` gekennzeichnet (alle eingebauten Provider; dynamische Anbieter-Plugins können
   es setzen).
3. `BILLING_PUBLIC_API_URL` ist eine von den Servern erreichbare `https`-URL, und die API liefert das Agent-Bundle mit.
4. Das erzeugte Skript ist ausführbar (`#!…`). `#cloud-config`-User-Data bleibt bei cloud-init.

Ist eine Bedingung nicht erfüllt, erhält der Server wie bisher die Inline- oder Remote-Auslieferung über cloud-init.
Keiner der drei Wege wurde entfernt.

Bestehende Server können den Agent nachträglich erhalten: Administratoren nutzen **Agent installieren** in den
Servicedetails (Installation über SSH).

## Installation

Der Installer (`node-agent-installer.utils.ts`) läuft als root über cloud-init (oder SSH):

- installiert Node.js aus dem offiziellen Tarball in einer festen Version, geprüft gegen im Code hinterlegte Prüfsummen;
- lädt das Agent-Bundle über `GET /api/public/node-agent/bundle` und prüft die im Installer eingebettete SHA-256;
- schreibt `/etc/decabill-node-agent/agent.json` (Modus 0600) mit API-URL, Mandant, einmaligem Enrollment-Token, der
  zugehörigen Node-ID sowie dem Node-Agent-Signaturschlüssel des Mandanten und dessen Fingerabdruck (beide gepinnt);
- installiert die systemd-Unit `decabill-node-agent` (Neustart immer, außer bei Exit-Code 78 = widerrufen / nicht
  registrierbar).

Ablage: `/opt/decabill-node-agent` (Node.js und `agent.cjs`), `/etc/decabill-node-agent` (Konfiguration),
`/var/lib/decabill-node-agent` (Identität, Listener-Zertifikat), `/run/decabill-node-agent` (Vorgangsskripte, tmpfs).

## Registrierung, Authentifizierung und Verschlüsselung

1. **Registrierung** (`POST /api/public/node-agent/enroll`): Der Agent erzeugt seinen Ed25519-Identitätsschlüssel auf
   dem Server (der private Schlüssel verlässt ihn nie) und löst das Einmal-Token (Header `x-decabill-enrollment-token`)
   zusammen mit einer Signatur ein, die den Besitz des neuen Schlüssels belegt. Decabill speichert nur den Hash des
   Tokens und den öffentlichen Schlüssel; das Token ist einmalig nutzbar und läuft ab
   (`BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES`, Standard 120). Die Antwort muss die Node-ID und den
   Signaturschlüssel aus der Installer-Konfiguration bestätigen; der Agent speichert nur diese lokalen Werte, nie die
   Antwort.
2. **Verbindung** (`socket/node-agents`): Jeder Verbindungsaufbau wird mit dem Identitätsschlüssel signiert (Zeitstempel
   innerhalb von 60 s, einmalige Nonce). Benutzersitzungen, persönliche Zugriffstoken und API-Schlüssel werden in diesem
   Namespace nicht akzeptiert.
3. **Sitzung**: Beide Seiten tauschen neue X25519-Schlüssel aus, der Server signiert seinen Teil mit dem
   Signaturschlüssel des Mandanten, und beide leiten je Richtung einen AES-256-GCM-Schlüssel ab. Jede Nachricht reist
   verschlüsselt in `frame`-Ereignissen mit streng steigendem Zähler. TLS-terminierende Proxys, Load Balancer und
   Log-Pipelines sehen nur Chiffretext. Wiederholte, umsortierte oder veränderte Frames beenden die Verbindung;
   Sitzungen werden alle 12 Stunden erneuert.
4. **Schlüsselrotation**: Der Agent rotiert seinen Identitätsschlüssel alle `BILLING_NODE_AGENT_KEY_ROTATION_DAYS`
   (Standard 7) Tage. Der neue Schlüssel signiert seine eigene Registrierung innerhalb der authentifizierten Sitzung; der
   vorherige bleibt gültig, bis sich der Agent einmal mit dem neuen verbunden hat (absturzsicher).
5. **Widerruf**: Administratoren widerrufen einen Agent in den Servicedetails. Er wird ab dann abgewiesen, offene
   Vorgänge werden abgebrochen, ein verbundener Agent beendet sich. Das Abbauen eines Service widerruft seinen Agent.

## Agent-Listener (Port 17443)

Der Agent betreibt zusätzlich einen eigenen TLS-Listener, standardmäßig auf TCP **17443**
(`BILLING_NODE_AGENT_LISTEN_PORT`). Der Port liegt abseits gängiger Web-, Spiele-, Voice- und Orchestrierungs-Ports und
unterhalb des flüchtigen Portbereichs von Linux. Eine öffentliche CA ist nicht beteiligt: Der Agent erzeugt ein
selbstsigniertes Zertifikat und registriert es samt Fingerabdruck über die authentifizierte, verschlüsselte Sitzung.
Decabill prüft mit vollständiger TLS-Validierung: Das registrierte Zertifikat ist die einzige vertrauenswürdige CA und
sein Fingerabdruck ist gepinnt, die Zertifikatsprüfung wird also nie abgeschaltet. Das Zertifikat wird alle 30 Tage und bei jeder Schlüsselrotation erneuert. Derzeit beantwortet der
Listener nur eine mit dem Signaturschlüssel des Mandanten signierte Prüfung (**Listener prüfen** in den
Servicedetails); jede andere Anfrage erhält ein leeres `404`.

Öffnen Sie den Port in Anbieter-Firewalls nur, wenn Sie die Prüfung nutzen.

## Vorgänge

Vorgänge sind Zeilen in `billing_node_actions` (Skript und Ausgabe verschlüsselt gespeichert). Der API-Prozess mit der
Verbindung des Agents stellt sie sofort zu (Valkey/Redis Pub/Sub zwischen API, Worker und Scheduler; Datenbankabfrage
als Rückfall).

| Modus         | Verwendet für                                                            | Aufbewahrung                                  |
| ------------- | ------------------------------------------------------------------------ | --------------------------------------------- |
| `durable`     | Bereitstellungsskript, Add-on-Bereitstellung / -Abbau, Stack-Updates     | Nach Neuverbindung erneut zugestellt; Verlauf |
| `interactive` | Container-Manager-Listen und -Aktionen, Metrik-Skripte, Docker-Prüfungen | Eine Stunde nach Abschluss gelöscht           |

Eine Vorgangs-ID läuft auf dem Server höchstens einmal. Eingeplante Vorgänge verfallen nach
`BILLING_NODE_AGENT_ACTION_TTL_HOURS` (Standard 24); laufende Vorgänge enden nach ihrem eigenen Timeout. Jeder Vorgang,
der bisher SSH nutzte (`NodeExecutionService`), nutzt jetzt den Agent, wenn er verbunden ist, und sonst SSH. Services
funktionieren also weiter, während ein Agent offline oder nicht installiert ist.

Kunden sehen den Agent-Status und den Vorgangsverlauf (Status, Zweck, Exit-Code) ihrer eigenen Services
(`nodes:read`). Skriptausgaben und Fehlertexte sehen nur Administratoren (`nodes:admin`), da Betreiberskripte Geheimnisse
enthalten können.

## Monitoring

Verbundene Agents melden alle `BILLING_NODE_AGENT_METRICS_SECONDS` (Standard 300) Host-Metriken: CPU, Arbeitsspeicher,
Belegung von `/`, Load Average und Netzwerkdurchsatz. Sie erscheinen als Quelle **Node-Agent** im Monitoring der
Servicedetails ([Service-Metriken](./service-metrics.md)); Messwerte werden
`BILLING_NODE_AGENT_METRICS_RETENTION_DAYS` (Standard 30) Tage aufbewahrt.

## Updates

Das Agent-Bundle ist Teil des Billing-API-Images; Agents und API teilen sich also ein Release. **Agent aktualisieren** in
den Servicedetails plant ein Selbst-Update ein: Der Agent lädt das Bundle von der API, bei der er registriert ist (mit `curl` wie
der Installer: nur https, keine Weiterleitungen, begrenzte Größe und Laufzeit), in eine temporäre Datei, prüft die über
die verschlüsselte Sitzung angekündigte Prüfsumme, ersetzt erst dann das installierte Bundle und startet neu.

## Webhooks

`node_agent.enrolled`, `node_agent.online`, `node_agent.offline`, `node_agent.key_rotated`, `node_agent.revoked` und
`node_action.failed` (nur `durable`-Vorgänge). Die Nutzdaten enthalten IDs und den Hostnamen, nie Schlüssel, Token oder
Skriptinhalte. Siehe [Webhooks](./webhooks.md).

## API

| Methode und Pfad                                                                      | Scope             |
| ------------------------------------------------------------------------------------- | ----------------- |
| `POST /public/node-agent/enroll`                                                      | öffentlich, Token |
| `GET /public/node-agent/bundle`                                                       | öffentlich        |
| `GET /subscriptions/{subscriptionId}/items/{itemId}/node-agent`                       | `nodes:read`      |
| `GET /subscriptions/{subscriptionId}/items/{itemId}/node-agent/actions`               | `nodes:read`      |
| `GET /admin/billing/node-agents`                                                      | `nodes:admin`     |
| `GET /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/node-agent`         | `nodes:admin`     |
| `GET /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/node-agent/actions` | `nodes:admin`     |
| `POST /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/node-agent/*`      | `nodes:admin`     |

Die Admin-Aktionen sind `revoke`, `install`, `probe` und `update`.

## Einstellungen

| Einstellung                                 | Standard             | Bedeutung                                                       |
| ------------------------------------------- | -------------------- | --------------------------------------------------------------- |
| `BILLING_NODE_AGENT_DELIVERY`               | `true`               | Agent für neue Server unterstützender Anbieter verwenden        |
| `BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES` | `120`                | Gültigkeit des einmaligen Enrollment-Tokens                     |
| `BILLING_NODE_AGENT_KEY_ROTATION_DAYS`      | `7`                  | Intervall der Schlüsselrotation                                 |
| `BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS`  | `90`                 | Stille, nach der ein Agent als offline gilt                     |
| `BILLING_NODE_AGENT_HEARTBEAT_SECONDS`      | `30`                 | Heartbeat-Intervall                                             |
| `BILLING_NODE_AGENT_METRICS_SECONDS`        | `300`                | Intervall der Host-Metriken                                     |
| `BILLING_NODE_AGENT_METRICS_RETENTION_DAYS` | `30`                 | Aufbewahrung der Host-Metriken                                  |
| `BILLING_NODE_AGENT_ACTION_TTL_HOURS`       | `24`                 | Verfall eingeplanter, nie zugestellter Vorgänge                 |
| `BILLING_NODE_AGENT_LISTEN_PORT`            | `17443`              | Port des TLS-Listeners des Agents                               |
| `BILLING_NODE_AGENT_SOCKET_URL`             | abgeleitet           | Socket-URL für Agents (Standard: Ursprung der öffentlichen API) |
| `NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL` | `60000`              | Intervall des Wartungsjobs (ms)                                 |
| `BILLING_NODE_AGENT_BUNDLE_PATH`            | Image-Layout         | Ablage von `agent.cjs` (nur Entwicklung)                        |
| `NODE_AGENT_WEBSOCKET_NAMESPACE`            | `socket/node-agents` | Socket.IO-Namespace                                             |

## Sicherheitshinweise

Der Agent läuft als root, wie zuvor cloud-init und der SSH-Executor (siehe DR-008 in
[Akzeptierte Risiken](../security/accepted-risks.md)). Er führt nur freigegebene Vorgangsarten aus, die innerhalb einer
authentifizierten, verschlüsselten Sitzung vom Server mit dem festgepinnten Schlüssel kommen; er öffnet keine API für
andere Clients. Skripte laufen mit minimaler Umgebung (ohne Agent-Geheimnisse), ihre Ausgabe ist begrenzt, und die
Prozessgruppe wird beim Timeout beendet. Jeder Vorgang läuft höchstens einmal, auch über Neustarts und Reboots hinweg
(ein persistentes Journal meldet unterbrochene Vorgänge, statt sie erneut auszuführen).

Bei Anbietern ohne Remote-Auslieferung liegen der Installer und sein einmaliges Enrollment-Token in den User-Data des
Servers, bis sich der Agent registriert hat (meist binnen Minuten, bevor Workloads laufen). Das Token ist einmalig
nutzbar und läuft ab; bevorzugen Sie Anbieter mit `supportsRemoteUserData`.
