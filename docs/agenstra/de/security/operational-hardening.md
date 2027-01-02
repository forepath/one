<!-- nav: Betriebliche Härtung -->

# Betriebliche Härtung

Diese Seite beschreibt **umgesetzte** Sicherheitsmaßnahmen, die Betreiber und Sicherheitsprüfer kennen sollten. **Namen und Standardwerte der Umgebungsvariablen** finden Sie unter **[Umgebungskonfiguration](../deployment/environment-configuration.md)**.

## Container-Images (Docker)

Die eigenen Images sind für den Produktivbetrieb gehärtet. Alle Details (Bind-Mounts, Entrypoints, Rechteabgabe): **[Sicherheit der Container-Images](./container-images.md)**.

| Vorgehen                             | Details                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Laufzeit ohne Root**               | Debian-basierte Backends und Worker-Images laufen als **`agenstra`** (standardmäßig UID/GID **10001**); Alpine-basierte Frontend-Server laufen als **`node`** (**1000**). Entrypoints dürfen nur für Startschritte als Root laufen und geben die Rechte dann über **`runuser`** ab.                                              |
| **Keine eingebauten Secrets**        | Datenbank, IdP (OIDC / SAML) und API-Schlüssel haben im Image-`ENV` **keine** Standardwerte; Betreiber übergeben sie bei der Bereitstellung.                                                                                                                                                                                     |
| **Keine sudoers**                    | Die Images installieren **weder** `sudo` noch Erlaubnislisten unter `/etc/sudoers.d`. Privilegierte Startschritte (`chown` des Workspace, Abgleich der GID des Docker-Sockets) laufen im Root-Entrypoint; Nest nutzt nach dem Start Docker-**`exec` mit UID 0**, um Eigentümer im Worker zu korrigieren.                         |
| **Eigentümer der Workspace-Mounts**  | Worker-Entrypoints übertragen per `chown` die Agent-Daten aus dem Bind-Mount an `APP_UID`/`APP_GID`, wenn das Host-Verzeichnis Root gehört, und wechseln dann zu `agenstra`.                                                                                                                                                     |
| **Minimale Rechte am Socket**        | Die API-Images von Manager und Controller binden den Docker-Socket des Hosts nur ein, wenn es nötig ist. Der Entrypoint (als Root) gleicht die GID der `docker`-Gruppe im Container an die GID des Sockets an (Build-Argument `DOCKER_GID`, Standard **995**) und startet Node dann als **`agenstra`** mit **`sg docker`**.      |
| **Pfade für Zugangsdaten im Worker** | Beim Klonen privater Git-Repositorys schreibt der Manager `.netrc` und SSH-Schlüssel in das **`$HOME`** des Workers (`/home/agenstra`), nicht nach `/root`.                                                                                                                                                                      |
| **Grenzen für Worker**               | Worker laufen mit `no-new-privileges` und einem `PidsLimit` (Standard 4096); Grenzen für Arbeitsspeicher und CPU sind optional. Workspace-weite Git-Zugangsdaten erreichen nur Worker, deren Repository auf dem konfigurierten Git-Host liegt. Siehe [Härtung der Agent-Worker](./container-images.md#härtung-der-agent-worker). |
| **Vertrauensdomäne des Managers**    | Alle Agenten eines Agent-Managers können über den schreibgeschützten Mount `/opt/workspace` jede Umgebung dieses Managers lesen (bewusst so gestaltet). Trennen Sie Mandanten oder Vertraulichkeitsstufen auf getrennte Manager. Siehe [Vertrauensdomäne](./container-images.md#vertrauensdomäne-ein-agent-manager).             |
| **Image-Scans**                      | `trivy.yaml` im Repository konfiguriert Scans von Dateisystem, Konfiguration und Images; die CI schlägt bei HIGH- und CRITICAL-Befunden fehl (alle Schweregrade sind in SARIF sichtbar).                                                                                                                                         |

Stellen Sie **Manager-API- und Worker-Images aus demselben Release** bereit, wenn sich Pfade oder Benutzer ändern. Siehe **[Docker-Bereitstellung](../deployment/docker-deployment.md)** und **[Backend Agent Manager](../applications/backend-agent-manager.md)**.

## Authentifizierungsmodus (Backends)

Die Auflösung ist in **`getAuthenticationMethod`** implementiert (`libs/domains/identity/backend/util-auth/src/lib/authentication-method.ts`):

- Ist **`AUTHENTICATION_METHOD`** auf **`api-key`**, **`users`**, **`oidc`** oder **`saml`** gesetzt, wird dieser Wert verwendet. Jeder andere Wert (auch das entfernte **`keycloak`**) führt beim Start zu einem Fehler.
- Ist **`AUTHENTICATION_METHOD`** **nicht gesetzt**:
  - Ist **`STATIC_API_KEY`** gesetzt → wirksamer Modus **`api-key`** (Abwärtskompatibilität).
  - Andernfalls → wirksamer Modus **`oidc`**.

**`api-key`** ohne **`STATIC_API_KEY`** schlägt zur Laufzeit mit einem Fehler fehl. Die Modi **OIDC**, **SAML** und **users** stützen sich nach **`HybridAuthGuard`** auf ihre jeweiligen Guards. Die Health-Endpunkte **`/api/health`** und **`/health`** bleiben bewusst ohne Authentifizierung.

**Hinweis für Betreiber:** Setzen Sie **`AUTHENTICATION_METHOD`** explizit, wenn Ihre Sicherheitsrichtlinie eine eindeutige Konfiguration verlangt. Der implizite Modus **oidc**, wenn weder ein expliziter Modus noch **`STATIC_API_KEY`** gesetzt ist, ist ein **akzeptiertes Risiko**. Siehe **AR-003** unter **[Akzeptierte Risiken](./accepted-risks.md)**.

## Agent Controller (entfernte Client-Endpunkte, SSRF)

Vom Kunden konfigurierte Werte für **`client.endpoint`** steuern den HTTP- und WebSocket-Verkehr vom Controller zu entfernten Agent-Managern.

| Maßnahme                                      | Zweck                                                                                                                                                                                                                            |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`CLIENT_ENDPOINT_ALLOWED_HOSTS`**           | Kommagetrennte Erlaubnisliste von Hostnamen. Der Literalwert **`*`** erlaubt ausdrücklich **jeden Host**. **Im Produktivbetrieb erforderlich**. Der Controller **beendet** sich beim Start, wenn die Variable nicht gesetzt ist. |
| **`CLIENT_ENDPOINT_ALLOW_INSECURE_HTTP`**     | Nur auf `true` setzen, wenn `http:`-Endpunkte erlaubt sein müssen (nicht empfohlen).                                                                                                                                             |
| **`CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED`** | Standardmäßig ist die TLS-Prüfung aktiv. **`false` ist im Produktivbetrieb verboten.**                                                                                                                                           |
| **`CLIENT_ENDPOINT_SKIP_DNS_CHECK`**          | Überspringt den Schutz per DNS-Auflösung (Rebinding auf private/Loopback-Adressen). Nur in kontrollierten Testszenarien verwenden.                                                                                               |

Mit **`*`** für **`CLIENT_ENDPOINT_ALLOWED_HOSTS`** **erweitern** Sie bewusst die Menge der erreichbaren Hosts. Verwenden Sie nach Möglichkeit **eng gefasste** Hostnamen und kombinieren Sie dies mit Egress-Kontrollen und Monitoring.

Die DNS-Prüfung löst den Hostnamen des Endpunkts auf und weist Adressen im privaten oder Loopback-Bereich ab (sofern nicht wie oben beschrieben übersprungen). Private IP-Adressen als Literal werden bereits bei der URL-Prüfung abgewiesen.

Code: `libs/domains/agenstra/areas/workspaces/controller/src/utils/client-endpoint-security.utils.ts`.

**Zugangsdaten folgen dem Ziel.** Wer `endpoint`, `authenticationType` oder (bei OIDC) `oidcIssuer` eines Workspace ändert,
muss im selben Request die Zugangsdaten des wirksamen Authentifizierungstyps mitsenden (API-Schlüssel; OIDC-Client-ID und
Secret; mTLS-Zertifikat und Schlüssel), sonst antwortet der Server mit **400**. Gespeicherte Zugangsdaten werden nie an einen geänderten Endpunkt oder
Issuer gesendet. Ein Workspace-Manager kann sie daher nicht auf einen Host umleiten, den er kontrolliert. Zugriffsprüfungen verweigern im Zweifel den Zugriff: Außerhalb der Authentifizierung
per API-Schlüssel wird ein Request ohne Benutzer-Principal mit **403** abgewiesen.

## Agent Controller (Integrations-URLs, SSRF)

Von Administratoren konfigurierte Integrationen (CI/CD-Deployment-Verbindungen für GitHub, GitLab und Jenkins; Atlassian-Site-Verbindungen)
werden vor **jedem** Request geprüft: nur `http(s)`, keine Zugangsdaten in der URL und keine privaten oder
Loopback-Ziele (IP-Literale, `localhost`, `*.local` oder Hostnamen, die auf solche Adressen auflösen), es sei denn, der Host ist
in **`INTEGRATION_ALLOWED_INTERNAL_HOSTS`** aufgeführt (kommagetrennt oder `*`). Weiterleitungen werden nie implizit verfolgt
(ein `3xx` gilt als Fehler); Downloads von Job-Logs aus GitHub / GitLab folgen höchstens 3 Weiterleitungen, die jeweils erneut geprüft werden, und entfernen
`Authorization` / `PRIVATE-TOKEN`, wenn sich der Origin ändert. Fehlerantworten geben nur eine kurze, bereinigte Meldung des Providers weiter
(JSON-Felder `message` / `error`); Text- und HTML-Bodys werden nie zurückgegeben. Die DNS-Prüfung erfolgt nach dem Prinzip
„erst auflösen, dann verbinden“ (nicht wie bei den Proxys des Agent-Managers an die Verbindung gebunden). Ein Hostname, dessen DNS-Antwort
sich zwischen Prüfung und Verbindungsaufbau ändert, wird daher erst beim nächsten Request erkannt.

Code: `libs/domains/agenstra/backend/util-contributor-host/src/lib/network/outbound-integration-url.utils.ts`.

## Agent Controller (Request-Grenzen)

- **Paginierung:** Jedes vom Client übergebene `limit`, das eine Abfrage erreicht, wird auf **500** begrenzt (negative Offsets werden zu 0).
- **Uploads:** Multipart-Uploads (Anhänge an Tickets, Wissensseiten und im Chat) begrenzt multer auf
  `AGENSTRA_ATTACHMENT_MAX_BYTES` (Standard 25 MiB, eine Datei); größere Bodys werden mit **413** abgebrochen, bevor sie
  gepuffert werden.
- **Rate Limits pro Route** (pro Client-IP, zusätzlich zum globalen `RATE_LIMIT_*`-Fenster): Server-Bereitstellung 5/min,
  OpenAI-kompatible Completions und Responses 60/min, Atlassian-Verbindungstests und Importläufe 10/min, Uploads für Wissen und
  Anhänge 30/min, Deployment-Auslöser und Workflow-Synchronisierungen 20/min, Neuindizierung der Workspace-Suche 5/min. Bei Überschreitung
  antwortet der Server mit **429**.
- **Workspace-Layer-Dateien** (OpenCode-Layer-VFS auf Workspace-Ebene, von Workspace-Managern bearbeitbar) dürfen nur Pfade
  relativ zum Agent-Workspace oder absolute Pfade unterhalb von `/app`, `/home/agenstra/.config/opencode` oder `/opt/skills` verwenden.
  Beliebige absolute Pfade bleiben der globalen Ebene vorbehalten, die nur Admins bearbeiten können; früher gespeicherte Workspace-Einträge außerhalb dieser
  Stammverzeichnisse werden nicht mehr installiert (Synchronisierungsstatus `failed`).

## HTTP-Proxy zum entfernten Agent-Manager (Header)

Ausgehende weitergeleitete HTTP-Requests **verwerfen** vom Aufrufer übergebene, zugangsdatenähnliche Header (`Authorization`, Cookies, `x-api-key` und ähnliche) und fügen nur den **vom Dienst berechneten** `Authorization`-Header für die **Client-Entität** hinzu (gespeicherter API-Schlüssel oder Token). So wird das JWT des **Portal-Benutzers** auf HTTP-Proxy-Pfaden nicht weitergegeben.

Code: `libs/domains/agenstra/areas/workspaces/controller/src/utils/client-proxy-request-headers.utils.ts` (verwendet von `AgentManagerClient` und den zugehörigen `client-*-proxy`-Diensten).

WebSocket-Verbindungen zu **`/socket/agents`** nutzen **`getAuthHeader(clientId)`** aus denselben Client-Zugangsdaten und nicht allein das Token aus dem Browser-Handshake.

## Logging und Korrelation

- Die **Correlation-ID-Middleware** läuft auf den Backends **als Erstes**: Sie übernimmt oder erzeugt `X-Correlation-Id` / `X-Request-Id`, bindet AsyncLocalStorage, setzt den Antwort-Header und protokolliert **eine Zugriffszeile pro Request** mit **nur dem Pfad** (ohne Query-String) und **`redactSecretsInString`** (Bearer-, Basic- und ApiKey-artige Fragmente, E-Mail-Muster).
- **`CorrelationAwareConsoleLogger`** ergänzt `[corr=…]` (Text) bzw. `correlationId` (JSON) in den Logs des Nest-Frameworks innerhalb des asynchronen Request-Kontexts.

Code: `libs/domains/shared/backend/util-http-context/`.

Strukturierte Fehler-Payloads, die von den Proxys des Agent-Controllers protokolliert werden, können **`redactSensitive`** durchlaufen: `libs/domains/agenstra/backend/feature-agent-controller/src/lib/utils/redact-sensitive.ts`. Fehlgeschlagene Requests an den Agent-Manager werden mit geschwärzter URL, HTTP-Status und einer einzeiligen, auf 200 Zeichen gekürzten Meldung protokolliert; Antwort-Bodys werden nie protokolliert (`libs/domains/agenstra/areas/workspaces/controller/src/utils/upstream-error-log.utils.ts`).

## Laufzeitkonfiguration der Frontends (`GET /config`)

Zeigt **`CONFIG`** auf eine entfernte JSON-URL, prüfen die Express-Server die Abrufe mit **`@forepath/shared/frontend/util-runtime-config-server`**:

- Produktivbetrieb: **HTTPS**, sofern nicht **`CONFIG_ALLOW_INSECURE_HTTP=true`** gesetzt ist; **`CONFIG_ALLOWED_HOSTS`** ist erforderlich, wenn `CONFIG` gesetzt ist.
- Timeout, maximale Größe, Struktur als JSON-Objekt, Content-Type, Blockieren von Weiterleitungen, optionale Grenzen für Anzahl und Tiefe der Schlüssel.
- DNS-Prüfung gegen Auflösung auf private/Loopback-Adressen (in Ausnahmefällen über **`CONFIG_SKIP_DNS_CHECK`** abschaltbar).
- Antwort-Header **`Cache-Control`**: im Produktivbetrieb bei Erfolg zum Beispiel `public, max-age=60, stale-while-revalidate=300` (gilt pro Bereitstellung, nicht pro Benutzer); `no-store` bei Proxy-Fehlern. Pfade ohne cachebare Dateiendung (wie `/config`) benötigen ggf. trotzdem eine Cache Rule im CDN, um am Edge gecacht werden zu können.
- Die SPA-Shells der Konsolen fügen die vorgeladene CONFIG außerdem **inline** in `index.html` ein (`#runtime-config`), sodass der Start nicht auf `GET /config` warten muss. Die ETag-Revalidierung des HTML verwirft veraltete eingefügte Werte; leeren Sie nach Änderungen an CONFIG den Cache für das HTML und/oder `/config`, wenn das CDN eine veraltete Shell vorhält.
- Die Express-Pfade für Landingpages und Dokumentation (statische Prerender-Auslieferung aus dem Speicher, delegierendes Frontend und CommonEngine-SSR) nutzen dieselbe Inline-Einfügung, sodass alle Nutzer von CONFIG denselben Startpfad verwenden.

**`CONFIG_ALLOWED_HOSTS`** unterstützt **`*`**, um ausdrücklich **jeden Host** zu erlauben. Das erhöht das Risiko, falls **`CONFIG`** auf einen von Angreifern kontrollierten Origin zeigt; verwenden Sie im Produktivbetrieb bevorzugt explizite Host-Erlaubnislisten.

Variablennamen finden Sie unter **[Umgebungskonfiguration (Frontend, alle `frontend-*`-Apps)](../deployment/environment-configuration.md)**.

## Content Security Policy (Frontend-Express)

- Die CSP wird **standardmäßig durchgesetzt** (`CSP_ENFORCE=false` sendet während der Analyse nur Report-only). Jeder Frontend-Server sendet sie, auch für vorgerenderte Dateien des delegierenden Frontends.
- **`script-src`** verwendet eine **Nonce pro Antwort**, die in jedes `<script>` des ausgelieferten HTML eingefügt wird (und als `ngCspNonce` an `<app-root>`); kein `'unsafe-inline'` und kein `'unsafe-eval'` (Monaco und Mermaid benötigen keines von beiden; `CSP_ALLOW_UNSAFE_EVAL=true` ist eine optionale Ausnahme für Tags von Drittanbietern).
- **`style-src`** behält `'unsafe-inline'` für Angular-Komponentenstyles und Bootstrap.
- **`connect-src`** erlaubt nur `'self'`, die Origins der URLs aus der Laufzeit-`CONFIG` (API, WebSocket, OIDC-Issuer), Skript-Hosts von Drittanbietern und `CSP_CONNECT_SRC_EXTRA`; tragen Sie dort API-Origins ein, die nicht in `CONFIG` stehen.
- Frontend-Server deaktivieren `X-Powered-By`, beantworten Fehler als reinen Text ohne Stacktraces, und die Konsolen binden an `HOST` (Standard `127.0.0.1`; die Images setzen `0.0.0.0`).
- Die Fallbacks für statische Dateien der Konsolen lösen Request-Pfade streng innerhalb des Build-Verzeichnisses auf (kein `..`, keine Backslashes, kein NUL und keine kodierten Traversal-Zeichen).

Akzeptiertes Risiko: **AR-002** unter **[Akzeptierte Risiken](./accepted-risks.md)**.

## WebSocket-CORS (Agent Controller / Agent Manager)

- Der CORS-Origin für Socket.IO wird in der Reihenfolge **`WEBSOCKET_CORS_ORIGIN` → `CORS_ORIGIN` → `*`** aufgelöst (leer bzw. nur Leerzeichen gilt als nicht gesetzt).
- Setzen Sie im Produktivbetrieb bevorzugt **`WEBSOCKET_CORS_ORIGIN`** (oder zumindest **`CORS_ORIGIN`**) auf die Origins Ihrer Frontends, statt sich auf `*` zu verlassen.

## Virtueller Desktop des Agenten (VNC)

- Das Worker-Image betreibt TigerVNC (nur Loopback) und einen authentifizierten websockify-Edge auf Container-Port **6080** (nicht auf dem Host veröffentlicht, wenn `AGENT_DOCKER_NETWORK` gesetzt ist; gleiche Richtlinie wie für OpenCode :4096). Der Edge verlangt HTTP-Basic-Authentifizierung mit den OpenCode-Zugangsdaten des Workers (nur dem Manager bekannt). Der Entrypoint **bricht sicher ab**, wenn TigerVNC nicht innerhalb des Timeouts bindet.
- Der Browser kommuniziert nie direkt mit dem Worker. Ablauf: authentifizierte REST-Ausstellung (`agent_vnc:write` + `ensureClientAccess`) → kurzlebiges Ticket → reiner WebSocket auf dem HTTP-**`PORT`** des Controllers, Pfad **`/socket/vnc`** (Standard **3100**) → HTTP-**`PORT`** des Managers, Pfad **`/socket/vnc`** (Standard **3000**) → authentifizierter Worker-Edge.
- Tickets sind nur einmal verwendbar und an Client, Agent und Aufrufer gebunden. Sie werden in **`Sec-WebSocket-Protocol`** (`agenstra.vnc.<ticket>`) übertragen, nicht in Query-Strings der URL. URLs von Manager und Worker werden nie an den Browser zurückgegeben.
- Upgrades auf `/socket/vnc` im Controller nutzen dieselbe Erlaubnisliste **`WEBSOCKET_CORS_ORIGIN` → `CORS_ORIGIN`** wie Socket.IO, aber **ohne** Rückfall auf `*`: Sind im Produktivbetrieb beide nicht gesetzt, werden Browser-`Origin`s abgewiesen (im Zweifel kein Zugriff). `/socket/vnc` im Manager wendet dieselbe Prüfung an.
- Controller-Tickets werden in **Valkey** gespeichert (mit prozessinternem Fallback), sodass REST-Ausstellung und WebSocket-Einlösung über mehrere Controller-Replikate hinweg funktionieren. Manager-Tickets sind **prozesslokal**: Betreiben Sie pro Client-Endpunkt **ein einziges Agent-Manager-Replikat** (oder Sticky Sessions).
- Die Agent-Konsole verbindet sich über `controller.vncWebsocketUrl` oder leitet `ws(s)://…/socket/vnc` aus `controller.websocketUrl` ab (gleicher Host/Port wie Socket.IO).
- Die Desktop-Sitzung startet als nicht privilegierter Benutzer **`agenstra`** (ohne Anmeldebildschirm). Das Worker-Image ist wegen XFCE und Chromium größer.

## Egress-Schutz für Agenten (Webverkehr)

- Jede Agent-Umgebung kann hinter einen **Egress-Guard**-Sidecar pro Agent gestellt werden, dem der Netzwerk-Namespace des Agenten gehört (`NetworkMode: container:<guard>`). Nur der Guard besitzt `CAP_NET_ADMIN` und `CAP_NET_RAW` (Letzteres für ipset-Abfragen der Git-over-SSH-Freigabe; Agenten in einem Guard-Namespace verlieren zusätzlich `NET_ADMIN` / `NET_RAW`). Git über SSH wird nur zu Adressen akzeptiert, die der Guard selbst für kuratierte Git-Hosts aufgelöst hat. Netfilter nimmt nur die **markierten** Upstream-Verbindungen von Squid (eine Markierung lässt sich ohne `CAP_NET_ADMIN` nicht setzen) und die DNS-Anfragen von dnsmasq an die konfigurierten Resolver aus, niemals eine bloße UID.
- Im Zweifel kein Zugriff: Sperrregeln werden vor jeder Richtlinie installiert, ungültige Richtlinienpakete ersetzen nie das letzte als gültig bekannte, QUIC, DNS over TLS und nicht deklarierte Protokolle werden abgelehnt, durchgesetzte Richtlinien werden bei `AGENT_EGRESS_GUARD_ENABLED=false` nicht stillschweigend übersprungen, und Agenten, deren erforderlicher Guard nicht bereitgestellt werden kann, werden gestoppt, statt ungefiltert zu laufen.
- Untergeordnete Konfigurationsebenen können eine geerbte Erlaubnisliste einschränken, aber nie erweitern; URL-Muster und Nachrichtenfilter weisen reguläre Ausdrücke mit Risiko für katastrophales Backtracking ab.
- HTTPS wird anhand von SNI ohne Entschlüsselung gefiltert. `host_verify_strict` verhindert Verbindungen zu einer anderen IP als der, die DNS für den Namen auflöst, **Domain Fronting über gemeinsam genutzte CDNs wird jedoch nicht verhindert**. Details und Einschränkungen: [Egress-Filterung](../features/egress-filtering.md).

## Container-Isolationsstufen (gVisor)

- Umgebungen laufen entweder auf Dockers Standard-Runtime **`runc`** (standard, teilt den Host-Kernel) oder auf vorbereiteten Hosts auf **gVisor** (`runsc-systrap`, sandboxed). Dort bedient der Anwendungskernel von gVisor im Userspace (Sentry) die Systemaufrufe, und ein eigener Netzwerk-Stack ersetzt den des Host-Kernels. Hosts mit `/dev/kvm` können zusätzlich **gVisor auf KVM** anbieten (`runsc-kvm`, sandboxed-kvm). Dabei läuft die Sentry in einem hardwarevirtualisierten Adressraum, und Systemaufrufe gelangen über VM-Exits statt über seccomp zu ihr. gVisor verkleinert die Angriffsfläche des Host-Kernels, ist aber auch auf KVM **keine** vollständige VM-Grenze. Hosts mit `/dev/kvm` können außerdem **microVMs** anbieten (microvm): Die Workload läuft mit eigenem Gast-Kernel in einer virtuellen KVM-Maschine; QEMU läuft ohne Rechte in einem gehärteten `runc`-Launcher-Container (nur `/dev/kvm`, eingeschränkte Capabilities ohne `NET_ADMIN` / `NET_RAW` / `SYS_ADMIN`, `no-new-privileges`, Standard-seccomp / AppArmor; virtiofsd ist durch seine chroot-Sandbox auf `/guest` beschränkt), der Gast sieht die Dateien des Launchers nie (das Worker-Dateisystem liegt unterhalb von `/guest`), und der Launcher verweigert den Start, wenn ein Volume oder Bind-Mount außerhalb von `/guest` eingebunden ist.
- Stufen werden erst angeboten, wenn **echte Runtime-Prüfungen** auf dem Host erfolgreich waren (Worker-Image, Dateisystem, Exec, Logs, gemeinsamer Egress-Namespace); einem Eintrag in `daemon.json` oder einer Binärdatei allein wird nie vertraut. Die Prüfung läuft regelmäßig erneut sowie nach wiederholten Runtime-Fehlern einer gVisor- oder microVM-Stufe. Die microvm-Prüfung startet eine echte microVM und prüft im Gast den Worker-Vertrag und die Guard-Topologie; das microVM-Image muss das Label für das Bridge-Protokoll dieses Managers tragen. Bei sandboxed-kvm werden zusätzlich die registrierten Runtime-Argumente geprüft (`E_RUNTIME_MISCONFIGURED`), sodass einer Runtime namens `runsc-kvm`, die mit einer anderen Plattform registriert ist, nicht vertraut wird.
- **Kein stillschweigendes Herabstufen**: Eine ausdrücklich angeforderte Stufe wird nie ersetzt, veraltete Capability-Revisionen werden abgewiesen (`409`), ein gVisor-Container, der nicht startet, wird nie auf einer schwächeren Stufe erneut versucht, und jede Neuerstellung legt die gespeicherte Runtime fest. Die Wahl einer schwächeren als der empfohlenen Stufe erfordert eine Bestätigung, wird mit dem auswählenden Benutzer gespeichert und veröffentlicht `agent.isolation_overridden`.
- Der Auswahl-Datensatz wird serverseitig (Controller und Manager) abgeleitet; Clients können die Quelle der Auswahl nicht fälschen. `AGENT_SANDBOX_RUNTIME` und `AGENT_SANDBOX_KVM_RUNTIME` sind auf einen konservativen Zeichensatz beschränkt, sodass sie keine Docker-Optionen einschleusen können.
- Die Host-Vorbereitung installiert ein **fest versioniertes, per Prüfsumme verifiziertes** gVisor-Release, belässt `runc` als Standard-Runtime von Docker und rollt bei Fehlern zurück (ein KVM-Fehler rollt nur die KVM-Runtimes zurück). Auf dem Host wird weder libvirt / QEMU noch ein anderer Hypervisor-Stack installiert; die KVM-Plattform benötigt nur `/dev/kvm`, und die Stufe microvm liefert libvirt / QEMU in ihrem Container-Image mit. Der Egress-Guard-Sidecar bleibt auf `runc`. Details und Einschränkungen: [Container-Isolationsstufen](../features/container-isolation.md).

## Origin-Erlaubnisliste (unsichere HTTP-Methoden)

**Zustandsändernde** Requests aus dem Browser können auf den Backends per Origin-Erlaubnislisten-Middleware eingeschränkt werden (siehe `origin-allowlist.middleware.ts` in identity util-auth). Konfigurieren Sie dies entsprechend den Anforderungen Ihrer Bereitstellung.

## Electron-Shell (neue Fenster)

**`native-agent-console`** darf für `window.open` / `target=_blank` neue Fenster mit **allow**-Semantik öffnen. Siehe **AR-004** unter **[Akzeptierte Risiken](./accepted-risks.md)**.

## Weiterführende Dokumentation

- **[Akzeptierte Risiken](./accepted-risks.md)**: AR-001 bis AR-005
- **[Umgebungskonfiguration](../deployment/environment-configuration.md)**: Sicherheitsrelevante Umgebungsvariablen
- **[Produktions-Checkliste](../deployment/production-checklist.md)**: Prüfungen vor dem Produktivstart
- **[Anwendung Backend Agent Controller](../applications/backend-agent-controller.md)**: WebSocket und Ports
- **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md)**: Offenlegung und Reaktionszusagen

---

_Zusammenfassungen für Betreiber zu SSH bei der Bereitstellung, Desktop-Integrität und CSP finden Sie unter **[Akzeptierte Risiken](./accepted-risks.md)** und **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md)**._
