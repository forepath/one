<!-- nav: Container-Images -->

# Sicherheit der Container-Images

Diese Seite dokumentiert die **eigenen Docker-Images**: Laufzeitbenutzer, Bind-Mounts und Entrypoints, die Rechte abgeben. Sie ergänzt **[Betriebliche Härtung](./operational-hardening.md)** und **[Docker-Bereitstellung](../deployment/docker-deployment.md)**.

Build-Targets und Registry-Namen der Images finden Sie unter **[Backend Agent Manager](../applications/backend-agent-manager.md)** (`project.json` / `Dockerfile.*`).

## Laufzeitbenutzer

| Image-Familie                                                          | Benutzer   | Standard-UID/GID | Hinweise                                 |
| ---------------------------------------------------------------------- | ---------- | ---------------- | ---------------------------------------- |
| **API** von Manager/Controller, **Worker**                             | `agenstra` | **10001**        | `ARG APP_UID` / `APP_GID` zur Build-Zeit |
| **Server**-Images der Frontends (Agent-Konsole, Portal, Dokumentation) | `node`     | **1000**         | Alpine-basierte SSR-Images               |

Anwendungsprozesse laufen **nicht** als Root. Entrypoints dürfen nur so lange als Root laufen, wie für privilegierte Startschritte nötig ist (`chown`, Abgleich der GID des Docker-Sockets). Danach geben **`runuser`** / **`sg`** die Rechte an `agenstra` ab, bevor Node oder OpenCode startet. Die Images installieren **weder** `sudo` noch sudoers-Erlaubnislisten.

## Bind-Mounts für Agent-Workloads

Wenn der Agent-Manager einen Agenten anlegt, bindet er Host-Pfade per Bind-Mount in die untergeordneten Container ein (`AgentsService`):

| Host-Pfad            | Container-Pfad                             | Zugriff         | Verwendet von       |
| -------------------- | ------------------------------------------ | --------------- | ------------------- |
| `/opt/agents/{uuid}` | **`basePath`** des Providers (siehe unten) | Lesen/Schreiben | Primärer Worker     |
| `/opt/agents`        | `/opt/workspace`                           | **Nur Lesen**   | Alle oben genannten |

Innerhalb eines Workers erscheint das Arbeitsverzeichnis jeder Umgebung daher als `/opt/workspace/<mount id>` (der Name des
Host-Verzeichnisses, nicht die ID der Umgebung). Agenten ordnen Mount-IDs mit dem Tool
`agenstra_context_mounts` den Umgebungen ihres Workspace zu ([Agent Context MCP](../ai-agents/context-mcp.md#workspace-mounts)); Verzeichnisse von
Agenten außerhalb des Workspace werden nie beschrieben.

### Vertrauensdomäne: ein Agent-Manager

**Ein Agent-Manager ist eine Vertrauensdomäne.** Der schreibgeschützte Mount `/opt/workspace` umfasst den gesamten Host-Baum `/opt/agents`.
Jeder Agent kann daher die Arbeitsverzeichnisse **aller** Umgebungen lesen, die derselbe Manager betreibt, auch
Umgebungen anderer Workspaces (nur ihre Beschreibung ist auf den eigenen Workspace des Agenten beschränkt). Dies ist eine
bewusste Designentscheidung (umgebungsübergreifender Kontext für Agenten); der Mount bleibt schreibgeschützt, sodass Agenten
andere Umgebungen nicht verändern können. Folgen für Betreiber:

- Betreiben Sie Umgebungen unterschiedlicher Mandanten, Teams oder Vertraulichkeitsstufen auf **getrennten Agent-Managern** (oder getrennten
  Hosts). Workspaces auf einem Manager müssen den Code und die Dateien der jeweils anderen lesen dürfen.
- Legen Sie keine Secrets in Arbeitsverzeichnissen von Umgebungen ab (`.env`-Dateien, in einen Klon eingecheckte Zugangsdaten): Jeder
  Agent des Managers kann sie über `/opt/workspace` lesen.
- Agentenspezifische Secrets, die der Manager an den Agenten übergibt (API-Schlüssel von Providern, MCP-`secretEnv`, Git-Zugangsdaten
  dieses Agenten, Proxy-Einstellungen), sind **für diesen Agenten bewusst lesbar**: Der Agent benötigt sie für seine Arbeit und kann
  seine eigene Prozessumgebung ausgeben. Andere Agenten können sie nicht lesen (sie liegen in der Prozessumgebung des Agenten und
  seinem privaten `$HOME`, nicht unter `/opt/agents`). Verwenden Sie dafür eingeschränkte, widerrufbare Token.
- Workspace-weite Git-Zugangsdaten (`GIT_TOKEN` / `GIT_PASSWORD` / `GIT_PRIVATE_KEY`) erreichen nur Worker, deren
  Repository auf dem Host von `GIT_REPOSITORY_URL` liegt; siehe [Umgebungskonfiguration](../deployment/environment-configuration.md#konfiguration-des-git-repositorys).

**Warnung in der Konsole bei gemeinsam genutzten Managern.** Workspaces, deren Endpunkte auf denselben Agent-Manager zeigen (normalisiert
verglichen: Schema und Host in Kleinbuchstaben, Standardport und abschließende Schrägstriche ignoriert), teilen sich eine Vertrauensdomäne. Der
Agent-Controller liefert Administratoren (Sitzungen globaler Admins / Manager sowie Authentifizierung per API-Schlüssel) in der
Workspace-Antwort `sharedManagerWorkspaceCount` (Anzahl der **anderen** Workspaces auf demselben Manager); die Konsole zeigt
im Dialog **Workspace bearbeiten** eine Warnung an, wenn der Wert größer als 0 ist. Normale Benutzer erhalten das Feld nie.

**Agenten anderer Workspaces sind nicht adressierbar.** Auch wenn sich mehrere Workspaces einen Manager teilen, leitet der Controller
Socket-Events, Statistiken und Chat-Webhooks nur für Agenten weiter, die der ausgewählte Workspace angelegt hat (seine gespeicherten
Agent-Zugangsdaten); ein `forward`, das einen anderen Agenten nennt, wird abgewiesen, bevor etwas aufgezeichnet oder weitergeleitet wird.

### Härtung der Agent-Worker

Der Manager erstellt Worker-Container mit:

- **`no-new-privileges`**: setuid-Binärdateien und Datei-Capabilities können im Worker keine Rechte erhöhen. Der
  Entrypoint ist davon nicht betroffen (er startet als Root und gibt Rechte nur mit `runuser` ab). Eigene Images, deren Agenten
  auf `sudo` angewiesen sind, können dies mit `AGENT_CONTAINER_NO_NEW_PRIVILEGES=false` abschalten.
- **`PidsLimit`** `AGENT_CONTAINER_PIDS_LIMIT` (Standard `4096`) gegen Fork-Bomben.
- Optionale Grenzen für **Arbeitsspeicher** (`AGENT_CONTAINER_MEMORY_BYTES`) und **CPU** (`AGENT_CONTAINER_NANO_CPUS`); ohne Angabe gilt
  keine Begrenzung, sodass bestehende Installationen ihr Verhalten beibehalten.

Bestehende Worker erhalten fehlende Einstellungen bei ihrer nächsten Neuerstellung. MicroVM-Launcher behalten ihre eigene feste Host-Konfiguration
(einschließlich `no-new-privileges`). Auch Befehle, die der Manager in Workern ausführt (`docker exec`), sind begrenzt:
Ihre Ausgabe ist gedeckelt (`AGENT_EXEC_MAX_OUTPUT_BYTES`, Standard 16 MiB), sie haben einen Timeout (`AGENT_EXEC_TIMEOUT_MS`,
Standard 15 Minuten; Git-Klone und Netzwerkoperationen nutzen längere Grenzen), und der Manager protokolliert nie ihre Argumente
(nur die ausführbare Datei und die Anzahl der Argumente). Geheimes Material wie SSH-Schlüssel, `.netrc`-Inhalte und CA-Zertifikate
wird dem Container über stdin übergeben, nie in argv.

Terminal-Sitzungen, die über den WebSocket des Managers geöffnet werden, sind auf den Socket beschränkt, der sie erstellt hat: Die Sitzungs-ID, die
ein Client wählt, ist nur pro Socket eindeutig. Ein Client kann daher das Terminal eines anderen Clients weder adressieren noch ersetzen oder schließen.

**`basePath` des Providers:**

| Agententyp | Primäres Image            | `basePath` | Ziel des Git-Klons |
| ---------- | ------------------------- | ---------- | ------------------ |
| `opencode` | `agenstra-manager-worker` | `/app`     | `/app`             |

Der **Egress-Guard**-Sidecar pro Agent nutzt ein eigenes Image (`agenstra-manager-egress-guard`, gebaut vom Target `egress-guard-container-image`); er ist kein Agententyp.

Worker-Container von Umgebungen mit **sandboxed** und **sandboxed-kvm** führen dasselbe Worker-Image auf der gVisor-Runtime aus (`runsc-systrap` oder `runsc-kvm` bzw. deren `-hostnet`-Varianten) statt auf `runc`; Images, Benutzer und Bind-Mounts bleiben unverändert. **microvm**-Umgebungen führen stattdessen `agenstra-manager-worker-microvm` aus: ein Debian-Launcher-Root (libvirt, QEMU, virtiofsd, ein fest versionierter Debian-Cloud-Kernel) mit dem unveränderten Worker-Image unterhalb von `/guest` (im selben Release aus demselben Worker-Image gebaut, `Dockerfile.worker-microvm`). Der Launcher läuft als Root mit eingeschränkten Capabilities; der VMM läuft als nicht privilegierter Benutzer `agenstra-vmm` (UID 10930). Die Isolationsprüfung des Managers verwendet ebenfalls das Worker-Image (überschreibbar mit `AGENT_ISOLATION_PROBE_IMAGE`) und prüft auf jeder Runtime Dateioperationen auf Volumes und `exec` ohne Root-Rechte. Siehe [Container-Isolationsstufen](../features/container-isolation.md).

Jeder Agent-Worker bindet sein Host-Verzeichnis unter dem **`basePath`** des Providers ein (in der Regel `/app`).

### Eigentümer der Host-Verzeichnisse

Docker legt fehlende Quellen von Bind-Mounts auf dem Host unter Umständen als Verzeichnisse **im Besitz von Root** an. Der Entrypoint des Workers läuft als Root, führt **`chown -R ${APP_UID}:${APP_GID} /app`** aus und wechselt dann für `opencode serve` zu `agenstra`. Nach dem Start angelegte Konfigurationsverzeichnisse des Providers korrigiert die Manager-API (`AgentsService`) per Docker-**`exec` mit UID 0**, nicht über `sudo` im Container. Betreiber sollten **`/opt/agents`** im Produktivbetrieb trotzdem mit passenden Host-Berechtigungen bereitstellen (zum Beispiel Eigentümer **10001:10001** oder eine eigene Gruppe).

### Entrypoints außerhalb überdeckter Pfade

Entrypoint-Skripte liegen unter **`/usr/local/bin/docker-entrypoint.sh`** und nicht unter per Bind-Mount eingebundenen Workspace-Pfaden (zum Beispiel `/app`). So kann ein Workspace-Mount das Startskript des Containers nicht verdecken.

### Verwaltetes Umgebungs-Volume

Worker-Images mit dem Label `io.agenstra.environment-mount="1"` erhalten ihre Umgebung aus einem Docker-**Named Volume** pro Agent (`agenstra-env-<id>`), das unter **`/etc/agenstra/environment`** eingebunden wird. Umgebungsdateien werden nie im gemeinsam genutzten, schreibgeschützten Baum `/opt/agents` abgelegt.

- Das Image legt den Mount-Punkt als **`root:root` `0700`** an. Der Manager schreibt `environment` als **`root` `0600`**, sodass der Benutzer `agenstra` die Datei nicht lesen kann (er sieht nur seine eigene Prozessumgebung).
- Der Entrypoint (Root) lädt die Datei nur, wenn sie eine reguläre Datei und kein Symlink ist, und akzeptiert nur Einträge, deren Name `^[A-Za-z_][A-Za-z0-9_.-]*$` entspricht (der Manager erzwingt dieselbe Regel). Damit werden optionsähnliche Einträge und exportierte Bash-Funktionen (`BASH_FUNC_name%%`) abgewiesen.
- Vom Agenten kontrollierte Einträge werden **nie in die Root-Phase exportiert**. Der Entrypoint führt seine Root-Befehle mit einem festen System-`PATH` aus (`/usr/sbin:/usr/bin:/sbin:/bin`). Binärdateien, die in vom Agenten beschreibbaren `PATH`-Verzeichnissen abgelegt wurden, oder Variablen wie `BASH_ENV`, `LD_PRELOAD` oder `PATH` können daher keinen Code als Root ausführen. Die Einträge werden erst nach der Rechteabgabe an `runuser … -- /usr/bin/env -- PATH=<image PATH> NAME=value …` übergeben. Nur eine feste Erlaubnisliste von Entrypoint-Einstellungen (`APP_UID`, `APP_GID`, `OPENCODE_SERVER_*`, `VNC_*`) wird in nicht exportierte Shell-Variablen eingelesen.
- Secrets erscheinen bei solchen Containern nicht mehr in `docker inspect` (`Config.Env`). Befehle, die der Manager per `docker exec` ausführt, erhalten die Umgebung über das Feld `Env` der Exec-API, nicht über argv.
- Der Manager entfernt nur Volumes mit dem Präfix `agenstra-env-` und begrenzt die Größe der Datei, die er zurückliest (4 MiB).

Eigene Worker-Images müssen denselben Vertrag erfüllen, um dies zu nutzen: das Label, das nur für Root zugängliche Verzeichnis und einen Entrypoint-Loader, der dem in `apps/agenstra/backend-agent-manager/worker-desktop/docker-entrypoint.sh` entspricht. Images ohne das Label behalten das bisherige Verhalten (Docker-`Env`, Neuerstellung bei Änderungen).

## Rechtemodell (kein sudo)

Backend-Images folgen demselben Muster wie die Billing-API von Decabill:

1. **Entrypoint als Root**: Startschritte ausführen, die Rechte erfordern.
2. **Rechte abgeben**: `runuser -u agenstra` (und `sg docker`, wenn der Docker-Socket eingebunden ist), bevor die Anwendung startet.

| Image                               | Start als Root                                                            | Anwendungsbenutzer                  |
| ----------------------------------- | ------------------------------------------------------------------------- | ----------------------------------- |
| **Worker**                          | `chown` auf den Bind-Mount `/app`                                         | `agenstra` (OpenCode)               |
| **Manager-API**, **Controller-API** | GID der `docker`-Gruppe im Container an `/var/run/docker.sock` angleichen | `agenstra` + Gruppe `docker` (Node) |

**Absolute Pfade im Layer-VFS** (zum Beispiel `/opt/skills/…`): Der Agent-Manager installiert sie vom API-Host aus per Docker-**`exec` mit UID 0**, belässt sie **im Besitz von Root** und setzt den Modus **`u=rwX,go=rX`**, sodass OpenCode (`agenstra`) sie **lesen**, eingefügten Kontext aber nicht überschreiben kann. Workspace-relative Pfade unter `/app` bleiben im Besitz des Laufzeitbenutzers. Diese Root-Installationen sind nur über die Controller-interne API **`/api/agents/:agentId/system-files`** des Managers erreichbar (genutzt für OpenCode-Layer-Dateien und Anhänge unter `/opt/agenstra/context`). Systempfade dürfen keinen Symlinks folgen (race-sicher geprüft beim Durchlaufen der übergeordneten Verzeichnisse mit `cd -P`; Dateien werden vor `mv -fT` in einem privaten, Root gehörenden Verzeichnis mit `0700` bereitgestellt), geschützte Systembäume wie `/etc`, `/usr` oder `/root` werden abgewiesen, und Root-Execs laufen über `/usr/bin/env -i` mit festem System-`PATH` und geleerten Loader-/libc-Hooks (`LD_PRELOAD`, `LD_DEBUG_OUTPUT`, `GLIBC_TUNABLES`, …). Root schreibt daher nie über einen vom Agenten angelegten Link und führt nie eine vom Agenten abgelegte Binärdatei aus. Eingefügte Einträge sind für den Agenten nur dort unveränderlich, wo alle übergeordneten Verzeichnisse Root gehören (zum Beispiel `/opt/agenstra/context`); unter Verzeichnissen im Besitz des Agenten wie `~/.config/opencode` kann der Agent sie weiterhin löschen oder ersetzen (eine Grenze der Integrität, keine Rechteausweitung).

**Benutzer-Datei-API** (`/api/agents/:agentId/files`, weitergeleitet als `/api/clients/:id/agents/:agentId/files`): auf den Agent-Workspace beschränkt. Pfade werden zunächst lexikalisch aufgelöst (absolute Pfade nur innerhalb von `/app`, kein `..`) und dann kanonisch im Container (`realpath`); Symlinks auf übergeordnete Verzeichnisse oder Ziele, die den Workspace verlassen, werden abgewiesen. Jeder Befehl, auch Lesevorgänge, die `cat` statt `docker cp`/`getArchive` (Daemon-Rechte) verwenden, läuft als **`agenstra`**. Nur für Root zugängliche Dateien wie `/etc/agenstra/environment` und Root gehörende eingefügte Konfiguration lassen sich darüber daher weder lesen noch ändern oder löschen.

**Prüfung durch Betreiber** (nach dem Neubau):

```bash
docker exec -u agenstra <worker-or-api> which sudo   # expect: empty / not found
docker exec <worker> id -u                           # expect: 0 only for the entrypoint PID briefly; app is agenstra
# Confirm OpenCode/Node runs as agenstra (e.g. ps inside a ready container)
```

## API-Images von Manager und Controller

- Das **Egress-Guard**-Image (`agenstra-manager-egress-guard`, Alpine) betreibt einen Root-Supervisor (tini) mit Squid unter UID `10901` und dnsmasq unter UID `10902`. Der Manager erstellt es ohne alle Capabilities außer `NET_ADMIN`, `NET_BIND_SERVICE` (erlaubt Squid, `NET_ADMIN` zum Markieren seiner Upstream-Sockets zu behalten), `SETUID`/`SETGID`, `CHOWN`, `DAC_OVERRIDE`, `FOWNER` und `KILL`, mit `no-new-privileges`, deaktiviertem IPv6 und ohne Host-Ports außer den weitergeleiteten Ports des Agenten. Siehe [Egress-Filterung](../features/egress-filtering.md).
- Binden Sie **`/var/run/docker.sock`** nur ein, wenn der Dienst Agent-Container auf dem Host erstellen muss.
- Das Build-Argument **`DOCKER_GID`** (Standard **995**) sollte der `docker`-Gruppe des Hosts entsprechen, sofern diese zur Build-Zeit bekannt ist:
  `stat -c '%g' /var/run/docker.sock`
- Entrypoint (als Root): Ist der Socket vorhanden, gleicht er die GID der `docker`-Gruppe ab, fügt `agenstra` der Gruppe `docker` hinzu und startet Node dann über **`runuser`** + **`sg docker`**. So ist der Socket-Zugriff wirksam, ohne dass Node als Root läuft.
- Secrets (Datenbank, OIDC / SAML, `STATIC_API_KEY` usw.) werden **zum Zeitpunkt der Bereitstellung** übergeben, nicht als Standard-`ENV` im Image.
- **`VERSION`** wird zur Build-Zeit des Images fest eingebaut (`ARG`/`ENV`, `--build-arg VERSION=$VERSION`). Das Release setzt den Wert aus semantic-release (`release.yml` nach `needs: publish`). `VERSION` / `APP_VERSION` zur Laufzeit können ihn überschreiben.
- Debian-basierte Images (`Dockerfile.api`, Worker) führen nach `apt-get update` ein `apt-get upgrade` aus, sodass Betriebssystempakete wie `perl-base` Debian-Sicherheitsfixes erhalten, die neuer als der veröffentlichte Basis-Tag sind.
- Für die Eigentümerschaft in Images werden bevorzugt **`APP_UID` / `APP_GID`** für `COPY --chown` und `chown` zur Build-Zeit verwendet; der Anmeldename bleibt **`agenstra`**.

## Image-Tags

Jedes Release pusht jedes Image unter zwei Tags:

| Tag               | Verweist auf                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| `:<x.y.z>`        | Dieses stabile Release (unveränderlich)                                                           |
| `:latest`         | Das neueste **stabile** Release                                                                   |
| `:<x.y.z>-rc.<n>` | Diesen Release Candidate (unveränderlich)                                                         |
| `:rc`             | Den neuesten **Release Candidate** (aus dem Branch `rc` veröffentlicht; verschiebt `:latest` nie) |

Release Candidates sind GitHub-Prereleases (`v<x.y.z>-rc.<n>`). Die Update-Prüfung im Produkt bietet sie stabilen Installationen daher nie an. Legen Sie Produktivbereitstellungen auf `:<x.y.z>` fest (oder auf dessen Digest aus dem signierten Release-Manifest) statt auf `:latest`.

## Koordinierte Upgrades

Stellen Sie die Images für **Manager-API und Worker** aus **demselben Release-Tag** bereit, wenn sich Benutzer-IDs, Home-Pfade oder Mount-Layouts ändern. Abweichende Tags können gemeinsam genutzte Volumes beschädigen.

## Weiterführende Dokumentation

- **[Betriebliche Härtung](./operational-hardening.md)**: Übersichtstabelle und Querverweise
- **[Container-Isolationsstufen](../features/container-isolation.md)**: gVisor- und microVM-Runtimes für stärkere Isolation
- **[Docker-Bereitstellung](../deployment/docker-deployment.md#container-sicherheit-images)**: Compose und `DOCKER_GID`
- **[Produktions-Checkliste](../deployment/production-checklist.md)**: Prüfungen vor dem Start
- **[Umgebungskonfiguration](../deployment/environment-configuration.md)**: Image-Umgebungsvariablen pro Provider
