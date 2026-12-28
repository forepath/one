<!-- nav: Container-Isolation -->

# Container-Isolationsstufen

Agenstra kann Agent-Umgebungen mit **stärkerer Container-Isolation** als dem Docker-Standard ausführen. Jeder Agent-Manager-Host bietet die Stufe **standard** (Dockers `runc`) an. Ist der Host entsprechend vorbereitet, kommt die Stufe **sandboxed** hinzu: Sie führt den Worker-Container der Umgebung auf **gVisor** (`runsc`) aus statt direkt auf dem Host-Kernel. Hosts mit Hardwarevirtualisierung (`/dev/kvm`) können zusätzlich **sandboxed-kvm** anbieten, das gVisor auf seiner KVM-Plattform ausführt, sowie **microvm**, das die Umgebung als echte KVM-VM mit eigenem Gast-Kernel ausführt. Die Stufe wird pro Umgebung beim Anlegen gewählt, gegen das geprüft, was der Host **tatsächlich** ausführen kann (echte Runtime-Probes, nie nur die Konfiguration), und nie stillschweigend herabgestuft.

## Stufen

| Stufe           | Rang | Docker-Runtime                      | Kernel-Grenze                                                                                               | Verfügbarkeit                                                                                                   |
| --------------- | ---- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `standard`      | 1    | `runc` (Docker-Standard)            | Teilt sich den Host-Kernel (Namespaces, cgroups, seccomp, Capabilities)                                     | Verpflichtende Untergrenze jedes Hosts; die Konfiguration, die jeder Manager schon bisher unterstützt hat       |
| `sandboxed`     | 2    | `runsc-systrap` (gVisor, `systrap`) | gVisor-Anwendungskernel **Sentry** im Userspace zwischen Anwendung und Host                                 | Nur wenn die gVisor-Runtime bei Docker registriert ist **und** die Probe besteht                                |
| `sandboxed-kvm` | 3    | `runsc-kvm` (gVisor, `kvm`)         | gVisor-Sentry in einem hardwarevirtualisierten Adressraum; Systemaufrufe gelangen per VM-Exit (KVM) dorthin | Nur wenn der Host `/dev/kvm` bereitstellt, die KVM-Runtime bei Docker registriert ist **und** die Probe besteht |
| `microvm`       | 4    | `runc` (Launcher-Container)         | Eigener Gast-Kernel in einer KVM-VM (libvirt / QEMU); der VMM läuft in einem gehärteten Container           | Nur wenn der Host `/dev/kvm` bereitstellt **und** eine Probe-MicroVM aus dem MicroVM-Image bootet und besteht   |

- **Ein höherer Rang bedeutet stärkere Isolation.** Die empfohlene (vorausgewählte) Stufe eines Hosts ist seine stärkste **einsatzbereite** Stufe.
- **gVisor ist keine VM.** Die Sentry implementiert die Linux-Systemaufrufschnittstelle im Userspace und nutzt selbst nur eine kleine, gefilterte Menge an Host-Systemaufrufen. Das Netzwerk übernimmt gVisors eigener Userspace-Netzwerkstack (**Netstack**), Dateizugriffe laufen über gVisors Datei-Proxy. Ein Kernel-Exploit im Workload muss daher zuerst die Sentry überwinden, statt direkt den Host-Kernel zu treffen.
- **Plattform `systrap`** Die sandboxed-Runtime ist mit `--platform=systrap` registriert. Sie fängt Systemaufrufe mit seccomp ab und braucht **kein KVM und keine verschachtelte Virtualisierung**. Sie funktioniert auf gewöhnlichen Cloud-VMs.
- **Plattform `kvm`** Die sandboxed-kvm-Runtime ist mit `--platform=kvm` registriert. Die Sentry läuft in einem hardwarevirtualisierten Adressraum, und Systemaufrufe der Anwendung gelangen über die Virtualisierungserweiterungen der CPU (VM-Exits) statt über seccomp zu ihr. Dafür braucht der Host `/dev/kvm` (Bare Metal oder eine VM mit verschachtelter Virtualisierung). Es bleibt gVisor und ist **keine vollständige VM** (es gibt keinen Gast-Kernel eines Hypervisors).
- **`microvm`** Der Worker läuft als virtuelle Maschine mit **eigenem Linux-Kernel**. Der Container der Umgebung wird zu einem gehärteten **Launcher**: Er führt libvirt (Session-Modus), QEMU/KVM und virtiofsd aus und bootet das Worker-Dateisystem als VM. Ein Exploit des Gast-Kernels landet in der VM; um aus ihr auszubrechen, müsste das Gerätemodell von QEMU überwunden werden, das ohne Rechte in einem Container ohne Netzwerk- oder Systemverwaltungs-Capabilities läuft. Siehe [Stufe MicroVM](#stufe-microvm).
- **Stufen werden unabhängig voneinander geprüft.** `sandboxed-kvm` kann einsatzbereit sein, während `sandboxed` es nicht ist, und umgekehrt; `microvm` hängt überhaupt nicht von gVisor ab.
- **Standard ist die Untergrenze.** Schlägt die Standard-Probe fehl, kann der Host gar keine Umgebungen ausführen: Es wird keine Stufe empfohlen, und das Anlegen schlägt mit `503` fehl, selbst wenn gVisor an sich funktionieren würde.
- Umgebungen, die vor Einführung der Isolationsstufen angelegt wurden, haben die Stufe `standard` und laufen genau wie bisher weiter.

## Auswahl

### Automatische Auswahl

Wird eine Umgebung ohne explizite Stufe angelegt, wird die stärkste einsatzbereite Stufe des Hosts verwendet (`selectionSource: automatic`). Auf einem Host mit KVM, dessen MicroVM-Probe bestanden wurde, ist das `microvm`, auf einem vorbereiteten Host mit KVM sonst `sandboxed-kvm`, auf einem vorbereiteten Host ohne KVM `sandboxed`; auf jedem anderen Host ist es `standard`.

### Explizite Wahl und Übersteuerung

Der Dialog **Umgebung anlegen** zeigt die Stufen als Optionsgruppe (**MicroVM (KVM)**, **Sandboxed (gVisor auf KVM)**, **Sandboxed (gVisor)**, **Standard-Docker**) mit vorausgewählter Empfehlung. Die Optionen für KVM und MicroVM erscheinen nur, wenn der Workspace-Host die Stufe meldet. Nicht verfügbare Stufen sind deaktiviert und zeigen den vom Host gemeldeten Grund.

- Wählen Sie die empfohlene (oder eine stärkere) Stufe, wird das als `user-confirmed` erfasst.
- Wählen Sie eine **schwächere** Stufe als die Empfehlung (zum Beispiel `standard` auf einem Host, auf dem `sandboxed` einsatzbereit ist, `sandboxed` / `standard` auf einem Host, auf dem `sandboxed-kvm` einsatzbereit ist, oder eine beliebige andere Stufe auf einem Host, auf dem `microvm` einsatzbereit ist), ist das eine **Übersteuerung**. Die Konsole fragt vor dem Absenden nach einer Bestätigung, die Auswahl wird zusammen mit dem auswählenden Benutzer als `user-override` erfasst, und der Controller veröffentlicht eine Benachrichtigung `agent.isolation_overridden`.
- Eine explizit gewählte Stufe wird **nie durch eine andere ersetzt**. Ist sie nicht (mehr) einsatzbereit, wird das Anlegen mit `409 Conflict` abgelehnt.

### Revision der Fähigkeiten (veraltete Formulare)

Jeder Fähigkeitsdatensatz trägt eine **Revision** (`sha256:`-Inhaltshash über Docker- und Kernel-Version, registrierte Runtimes, die ID des Probe-Images und den Zustand pro Stufe). Die Konsole sendet die angezeigte Revision als `capabilityRevision` mit. Haben sich die Fähigkeiten des Hosts geändert, während das Formular geöffnet war (zum Beispiel wurde gVisor unverfügbar), wird der Request mit `409 Conflict` abgelehnt, und der Benutzer muss die Auswahl erneut prüfen. Requests ohne Revision werden nur gegen den aktuellen Zustand validiert.

### Validierungskette

1. Der **Controller** validiert den Request gegen die aktuellen Fähigkeiten des Hosts (`invalid-level` -> `400`, `host-not-runnable` -> `503`, `level-unavailable` / `stale-revision` -> `409`) und leitet nur `isolationLevel`, die aktuelle `capabilityRevision` und die ID des auswählenden Benutzers weiter. Ein vom Client gesendetes `isolationSelection` wird ignoriert.
2. Der **Agent-Manager** validiert unmittelbar vor der Bereitstellung erneut nach denselben Regeln (bevor der Egress-Guard oder irgendein Container angelegt wird) und leitet den gespeicherten Auswahldatensatz selbst ab; nur `selectedBy` übernimmt er vom Controller.
3. Die Stufe wird an der Umgebung gespeichert (`isolation_level`, `isolation_selection`). Jedes spätere Neuanlegen (Migration von Umgebungsvariablen, Konfigurationssynchronisierung, Neustartpfade) behält dieselbe Stufe bei. Eine sandboxed-, sandboxed-kvm- oder microvm-Umgebung kommt also nie auf einer schwächeren Runtime zurück (MicroVM-Launcher werden immer aus dem MicroVM-Image, auf `runc`, mit `/dev/kvm` und dem Capability-Satz des Launchers neu angelegt).

### Auswahldatensatz

```json
{
  "level": "standard",
  "runtime": "runc",
  "selection": {
    "automaticSelection": "sandboxed",
    "effectiveSelection": "standard",
    "selectionSource": "user-override",
    "selectedBy": "user-uuid",
    "selectedAt": "2026-10-15T09:12:00.000Z",
    "capabilityRevision": "sha256:4f1c..."
  }
}
```

Wird in Agent-Antworten als `isolation` zurückgegeben. Für Umgebungen, die vor Einführung der Isolationsstufen angelegt wurden, ist `selection` gleich `null`.

## Verhalten bei Fehlern

- **Keine stillschweigende Herabstufung.** Lässt sich ein gVisor-Worker-Container (`sandboxed` oder `sandboxed-kvm`) oder eine MicroVM (`microvm`) nicht anlegen oder starten oder wird er nie gesund, wird die Umgebung **nicht angelegt**, und der Request schlägt mit `400` fehl. Ein fehlgeschlagener Start wird nie auf einer schwächeren Stufe wiederholt; die Entscheidung trifft der Benutzer.
- Der `400`-Body enthält einen maschinenlesbaren Code und die Stufe (der Controller reicht beides durch):

  ```json
  {
    "statusCode": 400,
    "error": "Bad Request",
    "message": "The sandboxed-kvm (gVisor on KVM) container could not be started: ... The environment was not created; retry or explicitly choose the standard isolation level.",
    "code": "E_ISOLATION_RUNTIME_FAILED",
    "isolationLevel": "sandboxed-kvm"
  }
  ```

  Für die Stufe sandboxed lautet die Meldung `The sandboxed (gVisor) container could not be started: ...`, für die Stufe microvm `The microvm (KVM microVM) container could not be started: ...`.

- Bei solchen Runtime-Fehlern (nicht bei Validierungsfehlern wie einem doppelten Namen) veröffentlicht der Controller `agent.sandbox_creation_failed` und aktualisiert den Fähigkeits-Snapshot des Workspace.
- **Erneute Probe nach wiederholten Fehlern.** Der Manager zählt aufeinanderfolgende Runtime-Fehler **pro gVisor- oder MicroVM-Stufe**. Nach `AGENT_ISOLATION_FAILURE_THRESHOLD` (Standard `3`) Fehlern einer Stufe prüft er erneut; eine defekte Runtime wechselt dann zu `probe-failed` und wird nicht mehr angeboten. Ein erfolgreicher Start auf dieser Stufe setzt ihren Zähler zurück.
- Eine nicht erreichbare Registry oder ein anderer vorübergehender Fehler der **Standard**-Probe macht einen Host nicht bis zur nächsten geplanten Probe unbrauchbar: Ist die Untergrenze nicht einsatzbereit, prüft das Anlegen erneut.

## Ermittlung der Fähigkeiten

Der Agent-Manager prüft, welche Stufen er ausführen kann:

- beim **Start** (verwaiste Probe-Container und -Volumes eines unterbrochenen Prozesses werden zuerst entfernt; das Anlegen von Umgebungen wartet auf die erste Probe),
- **regelmäßig** alle `AGENT_ISOLATION_PROBE_INTERVAL_MS` (Standard 6 h, ±10 % Jitter, mindestens 1 min; abschaltbar mit `AGENT_ISOLATION_PROBE_ENABLED=false`),
- **auf Anforderung** (`POST /api/isolation/probe`; schließt sich einer laufenden Probe an und verwendet Ergebnisse wieder, die jünger als 30 s sind),
- nach **wiederholten Runtime-Fehlern** einer gVisor- oder MicroVM-Stufe (siehe oben).

Gleichzeitige Requests teilen sich eine laufende Probe. Der aktuelle Datensatz wird aus dem Speicher ausgeliefert; `probing: true` zeigt an, dass eine Probe läuft und die Zustände noch die vorherige widerspiegeln.

### Was eine Probe prüft

Jede Stufe wird mit kurzlebigen Containern (Label `io.agenstra.isolation-probe=1`, Namenspräfix `agenstra-isolation-probe-`) auf der Runtime der Stufe geprüft, und zwar mit dem **echten Worker-Image** (`AGENT_ISOLATION_PROBE_IMAGE`, sonst das konfigurierte Worker-Image). Das Herunterladen des Images zählt nicht zum Timeout der Probe.

1. Docker-Daemon erreichbar (`docker info`), Runtime bei Docker registriert (nur gVisor-Stufen)
2. Container startet und läuft tatsächlich auf der angeforderten Runtime (`HostConfig.Runtime`)
3. Dateioperationen auf Volumes (Schreiben, `sync`, Umbenennen, Zurücklesen, Löschen)
4. Exit-Codes von `docker exec` werden weitergegeben, und Exec als Nicht-Root-Benutzer funktioniert
5. stdout und stderr landen in den Container-Logs
6. **Gemeinsamer Netzwerk-Namespace** (nur gVisor-Stufen, bei aktiviertem Egress-Guard): Ein `runc`-Container besitzt den Namespace, und ein Container auf der hostnet-Runtime der Stufe (`runsc-systrap-hostnet` / `runsc-kvm-hostnet`) tritt ihm mit `NetworkMode: container:<owner>` bei, genau so, wie ein gVisor-Worker seinem Egress-Guard beitritt
7. Alles wird innerhalb von `AGENT_ISOLATION_PROBE_TIMEOUT_MS` (Standard 90 s) abgeschlossen

Jede gVisor-Stufe wird in dieser Reihenfolge geprüft; der erste fehlschlagende Schritt bestimmt ihren Zustand:

1. Per Konfiguration deaktiviert (`disabled-by-admin`)
2. Runtime bei Docker registriert (`unsupported`)
3. Probe-Image verfügbar (`probe-failed`)
4. hostnet-Runtime registriert, wenn der Egress-Guard aktiviert ist (`unsupported`)
5. Runtime-Argumente passen zur Stufe (`probe-failed` mit `E_RUNTIME_MISCONFIGURED`). Auf jeder gVisor-Stufe muss die Guard-Runtime `--network=host` verwenden. `sandboxed-kvm` braucht zusätzlich `--platform=kvm` und Runtime-Namen, die keine andere Stufe verwendet.
6. Standard-Untergrenze einsatzbereit (`probe-failed`)
7. Vollständige Probe (Schritte oben)

gVisor-Stufen werden nur auf Basis einer gesunden Standard-Untergrenze geprüft. Das bloße Vorhandensein der Binärdatei `runsc` oder eines Eintrags in `daemon.json` macht eine Stufe nie einsatzbereit.

Die Stufe **microvm** wird in dieser Reihenfolge geprüft:

1. Per Konfiguration deaktiviert (`AGENT_ISOLATION_MICROVM_ENABLED=false`, `disabled-by-admin`)
2. Standard-Untergrenze einsatzbereit (`probe-failed`, `E_RUNC_PROBE_FAILED`)
3. MicroVM-Image verfügbar (`AGENT_MICROVM_IMAGE`, außerhalb des Timeouts heruntergeladen; `probe-failed` mit `E_PROBE_IMAGE_UNAVAILABLE`) und mit dem Bridge-Protokoll-Label `io.agenstra.microvm.protocol` dieses Managers versehen (`unsupported` mit `E_MICROVM_IMAGE_UNSUPPORTED`)
4. Eine Probe-MicroVM bootet (`unsupported` mit `E_KVM_UNAVAILABLE`, wenn Docker `/dev/kvm` nicht durchreichen oder der Launcher es nicht öffnen kann, sonst `probe-failed` mit `E_MICROVM_BOOT_FAILED`)
5. Der Worker-Vertrag **im Gast**: Dateioperationen auf Volumes, Schreibvorgänge des Gasts sichtbar über die Archiv-API von Docker, Exec-Exit-Codes, Exec als Nicht-Root-Benutzer und stdout/stderr-Logs
6. Die Guard-Topologie: Der Launcher tritt dem Netzwerk-Namespace eines `runc`-Besitzers bei; der Gast erreicht den Dienst des Besitzers auf `127.0.0.1` über das Loopback-Relay, löst den Namen des Besitzers über Dockers eingebetteten DNS (Agent-Netzwerk) auf, und der Besitzer behält seine Schnittstelle
7. Alles wird innerhalb von `AGENT_ISOLATION_MICROVM_PROBE_TIMEOUT_MS` abgeschlossen (Standard 4 min; ein VM-Boot dauert länger als ein Container-Start, besonders verschachtelt)

Eine einzige Probe-MicroVM deckt alle Prüfungen ab (512 MiB Gast, 1 vCPU), die Probe bootet also nur eine VM. MicroVM-Launcher laufen ohne Dockers Init (`Init: false`; tini ist der Entrypoint). Bevor das MicroVM-Image heruntergeladen wird, prüft ein winziger Container aus dem Probe-Image, ob Docker `/dev/kvm` an Container weitergeben kann. Hosts ohne KVM laden das MicroVM-Image deshalb nie herunter.

Die MicroVM-Probe läuft **nachdem** die übrigen Stufen übernommen wurden, im Hintergrund: Das Anlegen von Umgebungen und die API warten nie auf einen Image-Download oder einen VM-Boot. Bis sie abgeschlossen ist, behält die Stufe ihren letzten bekannten Zustand (`E_PROBE_PENDING` direkt nach dem Start eines Managers, sodass in den ersten Minuten `sandboxed-kvm` oder `sandboxed` empfohlen wird); ihr Ergebnis wird als neue Revision der Fähigkeiten übernommen. Während sie läuft, ist `probing` gleich `true`.

### Zustände

| Zustand               | Bedeutung                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `ready`               | Die Probe wurde bestanden; die Stufe kann gewählt werden                                                                        |
| `unsupported`         | Die Runtime ist auf diesem Host nicht bei Docker registriert (Host nicht vorbereitet oder kein KVM)                             |
| `installation-failed` | Reserviert für eine Host-Vorbereitung, bei der die Installation der Runtime fehlgeschlagen ist                                  |
| `probe-failed`        | Die Runtime ist registriert, aber ein Probe-Schritt ist fehlgeschlagen (oder die Probe ist noch nicht abgeschlossen)            |
| `disabled-by-admin`   | `AGENT_ISOLATION_SANDBOX_ENABLED=false` / `AGENT_ISOLATION_SANDBOX_KVM_ENABLED=false` / `AGENT_ISOLATION_MICROVM_ENABLED=false` |

### Ursachencodes

| Code                                    | Bedeutung                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `E_RUNTIME_NOT_REGISTERED`              | `AGENT_SANDBOX_RUNTIME` / `AGENT_SANDBOX_KVM_RUNTIME` ist keine registrierte Docker-Runtime                                                                                                                                                                                                                                                                                                                                                       |
| `E_RUNTIME_MISCONFIGURED`               | Unter dem erwarteten Namen ist eine Runtime registriert, die laut den von Docker gemeldeten `runtimeArgs` der Stufe widerspricht. Auf jeder gVisor-Stufe fehlt der Guard-Runtime `--network=host`. Bei `sandboxed-kvm` ist die Plattform nicht `kvm`, oder ein Runtime-Name wird von einer anderen Stufe wiederverwendet. Docker-Versionen ohne `runtimeArgs` und als containerd-Shim registrierte Runtimes werden nur anhand des Namens geprüft. |
| `E_KVM_UNAVAILABLE`                     | Die KVM-Plattform kann `/dev/kvm` nicht öffnen (Startfehler der Probe `opening device file for platform "kvm"...`), oder Docker kann `/dev/kvm` nicht an den MicroVM-Launcher weitergeben. Bei `microvm` ist der Zustand `unsupported`                                                                                                                                                                                                            |
| `E_MICROVM_IMAGE_UNSUPPORTED`           | Das konfigurierte MicroVM-Image (`AGENT_MICROVM_IMAGE`) trägt nicht `io.agenstra.microvm.protocol` mit der Bridge-Protokollversion dieses Managers (Zustand `unsupported`)                                                                                                                                                                                                                                                                        |
| `E_MICROVM_BOOT_FAILED`                 | Die Probe-MicroVM hat nicht gebootet oder den Worker-Vertrag nicht erfüllt; der Grund enthält die letzten Log-Zeilen des Launchers                                                                                                                                                                                                                                                                                                                |
| `E_DOCKER_BASELINE_UNAVAILABLE`         | Docker-Daemon nicht erreichbar                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `E_RUNC_PROBE_FAILED`                   | Standard-Probe fehlgeschlagen (wird auch für gVisor-Stufen gemeldet, die deshalb übersprungen wurden)                                                                                                                                                                                                                                                                                                                                             |
| `E_PROBE_PENDING`                       | Seit dem Start des Managers wurde noch keine Probe abgeschlossen                                                                                                                                                                                                                                                                                                                                                                                  |
| `E_PROBE_IMAGE_UNAVAILABLE`             | Das Probe-Image (Worker-Image) konnte nicht heruntergeladen werden. Die Stufe standard bleibt `ready` (mit diesem Code gemeldet, die Docker-Basis selbst ist erreichbar); gVisor-Stufen werden zurückgehalten, weil sie sich nicht verifizieren lassen                                                                                                                                                                                            |
| `E_PROBE_START_FAILED`                  | Der Probe-Container konnte nicht angelegt oder gestartet werden                                                                                                                                                                                                                                                                                                                                                                                   |
| `E_PROBE_EXEC_FAILED`                   | Exec-Exit-Codes oder Exec als Nicht-Root-Benutzer sind fehlgeschlagen                                                                                                                                                                                                                                                                                                                                                                             |
| `E_PROBE_FILESYSTEM_FAILED`             | Dateioperationen auf Volumes sind fehlgeschlagen                                                                                                                                                                                                                                                                                                                                                                                                  |
| `E_PROBE_LOGS_FAILED`                   | Container-Logs wurden nicht erfasst                                                                                                                                                                                                                                                                                                                                                                                                               |
| `E_PROBE_RUNTIME_MISMATCH`              | Der Container lief nicht auf der angeforderten Runtime                                                                                                                                                                                                                                                                                                                                                                                            |
| `E_PROBE_TIMEOUT`                       | Die Probe hat `AGENT_ISOLATION_PROBE_TIMEOUT_MS` überschritten                                                                                                                                                                                                                                                                                                                                                                                    |
| `E_SHARED_NETNS_FAILED`                 | Die Prüfung der Guard-Topologie ist fehlgeschlagen (Loopback-Proxy nicht erreichbar oder der Besitzer hat seine Schnittstellen verloren)                                                                                                                                                                                                                                                                                                          |
| `E_SHARED_NETNS_RUNTIME_NOT_REGISTERED` | `AGENT_SANDBOX_SHARED_NETNS_RUNTIME` / `AGENT_SANDBOX_KVM_SHARED_NETNS_RUNTIME` ist nicht registriert (Egress-Guard aktiviert)                                                                                                                                                                                                                                                                                                                    |
| `E_REPEATED_RUNTIME_FAILURES`           | Reserviert für Runtime-Fehler, die den Fehlerschwellenwert überschritten haben                                                                                                                                                                                                                                                                                                                                                                    |
| `E_DISABLED_BY_ADMIN`                   | gVisor-Stufe per Konfiguration deaktiviert                                                                                                                                                                                                                                                                                                                                                                                                        |
| `E_MANAGER_UNSUPPORTED`                 | Nur Controller: Der Agent-Manager des Workspace ist älter als die Isolationsstufen oder meldet diese Stufe nicht (ein älterer Manager ohne `sandboxed-kvm` oder `microvm`; fehlende Stufen werden als `unsupported` ergänzt)                                                                                                                                                                                                                      |

Die Gründe sind kurze Texte für Betreiber und enthalten nie Secrets oder Workspace-Inhalte.

## Stufe MicroVM

Die Stufe microvm führt den Workload der Umgebung als KVM-VM aus, **ohne Docker zu verlassen**: Die Umgebung ist weiterhin ein einzelner Container, der wie jeder andere Worker über die Docker-API angelegt, neu angelegt, gestoppt und entfernt wird. Nur was darin läuft, ist anders.

### Aufbau des Images

Das MicroVM-Worker-Image (`agenstra-manager-worker-microvm`, Nx-Target `worker-microvm-container-image`, gebaut aus `Dockerfile.worker-microvm`) ist ein zweiteiliges Image, das auf dem regulären Worker-Image aufbaut:

- **Container-Root = der Launcher**: ein sauberer Debian-Baum mit libvirt (Session-Modus), QEMU, virtiofsd, Node.js, einem festgelegten Debian-Cloud-Kernel, einem Initramfs und dem Bridge-Daemon. Der Gast sieht diesen Baum nie.
- **`/guest` = der Worker**: das unveränderte Dateisystem von `agenstra-manager-worker` (`COPY --from=<worker image> / /guest/`) plus eine Node.js-Runtime im Besitz von root für den Gast-Agenten. Es ist das Root-Dateisystem der VM.

Die Trennung der beiden Teile ist eine Sicherheitsanforderung: Die Dateifreigabe des Gasts reicht nur bis `/guest`. Nichts, was ein kompromittierter Gast schreibt (auch als Gast-root), kann daher Programme, Bibliotheken oder Konfiguration des Launchers ersetzen. Der Launcher verweigert außerdem den Start, wenn ein Volume oder Bind außerhalb von `/guest` landet (zum Beispiel, nachdem der Gast ein Verzeichnis von `/guest` durch einen Symlink ersetzt hat). Archivoperationen des Managers (die Umgebungsdatei) folgen Pfaden unterhalb von `/guest`, die der Gast während der Laufzeit umstellen kann; sie zielen nie auf ein vorhandenes Launcher-Verzeichnis, bilden aber keine eigene Sicherheitsgrenze. Daraus folgt: **Volumes, die verwaltete Umgebungsdatei und Archivpfade von MicroVM-Workern liegen unterhalb von `/guest`** (der Manager bildet sie automatisch um; verwenden Sie `/guest/...` für manuelles `docker cp`). Das Image ist etwa so groß wie das Worker-Image plus Launcher (es teilt keine Layer mit dem Worker-Image). Es wird wie das Worker-Image erst bei Bedarf heruntergeladen: von der Fähigkeits-Probe und beim Anlegen einer Umgebung, nie von cloud-init.

Eigene Worker-Images erhalten die Stufe, indem Sie `Dockerfile.worker-microvm` mit `--build-arg WORKER_IMAGE=<custom image>` bauen. Der Gast braucht einen Debian-kompatiblen Paketmanager (der Build installiert `nodejs`, `tini`, `python3` und `util-linux` darin) und den Entrypoint des Workloads unter `/usr/local/bin/docker-entrypoint.sh` (oder `AGENSTRA_MICROVM_ENTRYPOINT`). Images ohne das Bridge-Label werden abgelehnt (`E_MICROVM_IMAGE_UNSUPPORTED`).

### Launcher

- **Container:** `runc` (QEMU braucht das KVM des Host-Kernels, nie gVisor), nur `--device /dev/kvm`, `CapDrop: ALL` plus `CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `FSETID`, `SETUID`, `SETGID`, `MKNOD`, `KILL`, `SETPCAP`, `SYS_CHROOT` (eine strikte Teilmenge der Docker-Standards; nie `NET_ADMIN`, `NET_RAW` oder `SYS_ADMIN`), `no-new-privileges`, die Standardprofile von Docker für seccomp und AppArmor.
- **Prozesse:** Das Launcher-Skript und virtiofsd laufen als Container-root mit dem reduzierten Satz (virtiofsd behält nur, was für den Dateibesitz des Gast-Roots nötig ist, verwirft `SETFCAP` und beschränkt sich mit seiner chroot-Sandbox auf `/guest`). libvirtd, QEMU und der Bridge-Daemon laufen als unprivilegierter Benutzer `agenstra-vmm` (uid `10930`, nie die ausgenommene uid des Egress-Guards) mit der Gruppe kvm und ohne Capabilities.
- **VM:** q35 (virt auf arm64), Durchreichen der Host-CPU, direkter Kernel-Boot mit Initramfs, ein einzelnes virtio-fs-Gerät für `/guest`, ein virtio-Netzwerkgerät (QEMU-User-Networking), ein virtio-serial-Kanal für die Bridge, ein virtio-RNG; kein USB, kein Display, kein Balloon. Der Arbeitsspeicher richtet sich nach dem Speicherlimit des Containers abzüglich 384 MiB Launcher-Overhead (2 GiB ohne Limit; `AGENSTRA_MICROVM_MEMORY_MB`), die vCPUs nach der CPU-Quota des Containers (sonst alle Host-CPUs; `AGENSTRA_MICROVM_VCPUS`).
- **Lebenszyklus:** `docker stop` fordert den Gast auf, den Workload zu beenden (SIGTERM, SIGKILL nach 8 s), die VM schaltet sich ab, und der Container endet mit dem Exit-Status des Workloads. `docker logs` zeigt stdout/stderr des Workloads; Meldungen der Gast-Konsole erscheinen auf stderr mit dem Präfix `agenstra-microvm console:` (gestreamt, nie auf der Festplatte gepuffert).
- **Root-Dateisystem des Gasts:** Vor dem Boot lehnt der Launcher Kernel-Dateisysteme (proc, sysfs, ...) ab, die unterhalb von `/guest` eingehängt sind, damit der Gast nie über virtio-fs an das eigene `/proc` des Containers gelangt. Ebenso lehnt er jedes Volume und jeden Bind ab, die außerhalb von `/guest` eingehängt sind (Docker löst Mount-Ziele innerhalb des Containers auf; ein Gast, der ein Verzeichnis von `/guest` durch einen Symlink ersetzt hat, könnte einen Mount sonst beim nächsten Start in den Launcher-Baum umleiten).

### Exec, Ports und Dateien

- **Exec-Bridge.** `docker exec` würde im Launcher landen. Deshalb schreibt der Manager jedes Exec eines MicroVM-Workers auf `/usr/lib/agenstra-microvm/vm-exec` um (ausgeführt als `agenstra-vmm`). Der Client leitet argv, Benutzer, Arbeitsverzeichnis, die Exec-spezifische Umgebung (Werte bleiben im Exec-`Env`, nie in argv), TTY und Größenänderungen über ein gemultiplextes Protokoll mit Flusskontrolle auf dem virtio-serial-Kanal an den Gast-Agenten weiter. Dieser führt den Befehl mit der Exec-Semantik von Docker aus (Auflösung von Benutzer und Gruppe, `HOME`, Exit-Status `128 + signal`, `127` für fehlende Befehle). `vm-exec` wartet nach einem Container-Start auf den Exec-Socket des Launchers (bis zu 3 min). Steuernachrichten, die größer als ein Frame sind (große verwaltete Umgebungen), werden in Fortsetzungs-Frames aufgeteilt (bis zu 8 MiB); eine Gegenstelle, die die Flusskontrolle ignoriert, wird getrennt. TTY-Sitzungen laufen im Gast auf einem echten Pseudoterminal.
- **Ports.** Die Ports des Workloads (`AGENSTRA_MICROVM_FORWARD_PORTS`, Standard `4096,6080`) stellt der Bridge-Daemon im Netzwerk-Namespace des Containers bereit und tunnelt sie in den Gast. Veröffentlichte Ports, das Agent-Netzwerk und die Guard-Topologie funktionieren deshalb unverändert.
- **Dateien.** Das Gast-Root ist der Baum `/guest` des Containers über virtio-fs: `docker cp`, die Archiv-API und Volumes sehen die Dateien des Gasts und umgekehrt, jeweils mit dem Dateibesitz des Gasts.

### Netzwerk

QEMU-User-Networking (libslirp) macht aus jeder Verbindung des Gasts einen gewöhnlichen Socket im **Netzwerk-Namespace des Launchers**, der `agenstra-vmm` gehört. Der Gast erhält `10.0.2.15/24` mit dem Gateway `10.0.2.2`; DNS `10.0.2.3` wird an den Resolver des Containers weitergeleitet (Dockers eingebetteter `127.0.0.11` im Agent-Netzwerk). Hostname, `/etc/hosts` sowie Suchdomänen und Optionen des Resolvers übernimmt der Gast vom Container. Der Launcher legt nie Netzwerkschnittstellen an (kein tap, keine Bridge) und braucht daher keine Netzwerk-Capability. (passt wurde geprüft und verworfen: Es sperrt sich immer selbst in einen User-Namespace, was das Standard-seccomp-Profil von Docker und die AppArmor-userns-Einschränkung von Ubuntu 24.04 blockieren.)

## Zusammenspiel mit dem Egress-Guard

Der Sidecar des [Egress-Guards](./egress-filtering.md) läuft immer auf der Standard-Runtime von Docker (**`runc`**; er braucht netfilter und `CAP_NET_ADMIN` in seinem Netzwerk-Namespace). sandboxed- und sandboxed-kvm-Worker hinter einem Guard treten dem Netzwerk-Namespace des Guards wie Standard-Worker bei.

gVisors eigener Netzwerkstack (Netstack) lässt sich in dieser Topologie nicht verwenden: Er übernimmt die Schnittstellen des Namespace (der Guard verliert seine Adresse) und umgeht die netfilter-Regeln und den Loopback-Proxy des Guards. sandboxed-Worker, die sich den Namespace eines Guards teilen, laufen daher auf einer zweiten gVisor-Runtime, **`runsc-systrap-hostnet`** (`--platform=systrap --network=host`, `AGENT_SANDBOX_SHARED_NETNS_RUNTIME`): Die Sandbox vermittelt weiterhin jeden Systemaufruf in der Sentry, Socket-Operationen nutzen aber den Kernel-Netzwerkstack des Guard-Namespace (nicht den des Hosts), sodass Regeln und Proxy des Guards unverändert greifen. Dieselbe Variante wird für sandboxed-Worker verwendet, die an ein benutzerdefiniertes Docker-Netzwerk angebunden sind (`AGENT_DOCKER_NETWORK`, der Standard im mitgelieferten Compose-Setup): Dockers eingebetteter DNS (`127.0.0.11`) ist mit netfilter-Regeln im Container-Namespace umgesetzt, die Netstack umgeht; Netstack-Worker könnten dort also keinen Namen auflösen. Nur sandboxed-Worker auf der Standard-Bridge (kein Guard, kein Agent-Netzwerk) verwenden Netstack (`runsc-systrap`). Der Agent-Manager wählt die Variante bei jedem Anlegen und Neuanlegen automatisch (zum Beispiel, wenn eine Umgebung später einem Guard beitritt).

Die Stufe **sandboxed-kvm** folgt genau denselben Regeln mit ihrem eigenen Runtime-Paar: **`runsc-kvm-hostnet`** (`--platform=kvm --network=host`, `AGENT_SANDBOX_KVM_SHARED_NETNS_RUNTIME`) hinter einem Guard oder im Agent-Netzwerk, **`runsc-kvm`** (Netstack) nur auf der Standard-Bridge. Guard-Modi (`off` / `monitor` / `enforce` / `offline`), Squid, dnsmasq, iptables und die Plattform-Erlaubnisliste funktionieren unverändert, weil sie vom Netzwerkmodus abhängen, nicht von der gVisor-Plattform.

Auf Hosts mit aktiviertem Guard ist eine gVisor-Stufe nur dann `ready`, wenn beide Runtimes registriert sind und die Probe die Guard-Topologie mit der hostnet-Runtime verifiziert hat: Ein Container auf der Standard-Runtime stellt in seinem Namespace einen Dienst auf `127.0.0.1` bereit, das gVisor-Mitglied muss ihn dort erreichen, der Besitzer muss seine Schnittstellen behalten, und Dockers eingebetteter DNS muss im Agent-Netzwerk auflösen.

**MicroVM-Worker** hinter einem Guard treten dem Namespace des Guards wie jeder andere Worker bei (der Launcher ist ein `runc`-Container). Weil der Verkehr des Gasts als eigene Sockets des Launchers in diesem Namespace hinausgeht, greifen die NAT-Umleitungen des Guards zu Squid / dnsmasq, seine Ablehnungen und seine uid- / Mark-Ausnahmen genau wie bei `runc`-Workern; ein Gast kann die Ausnahmemarkierung des Guards nicht auf die Sockets des Launchers setzen. Worker hinter einem Guard erreichen den expliziten Proxy des Guards unter `127.0.0.1:3128`: Der Gast-Agent leitet `127.0.0.1:3128` des Gasts (`AGENSTRA_MICROVM_LOOPBACK_PORTS`) an das Loopback des Namespace weiter. Der Launcher übernimmt nie die Schnittstellen des Guards (kein Netstack, keine taps).

## Ältere Agent-Manager

Agent-Manager, die älter als die Isolationsstufen sind, haben keinen Endpunkt `/api/isolation` und führen jede Umgebung auf `runc` aus. Der Controller behandelt sie als **nur Standard**: Die Workspace-Zusammenfassung meldet `supported: false` sowie `sandboxed`, `sandboxed-kvm` und `microvm` als `unsupported` (`E_MANAGER_UNSUPPORTED`), ein expliziter Request für eine andere Stufe als `standard` wird mit `409` abgelehnt, und Umgebungen werden wie bisher auf `runc` angelegt. Manager, die Isolationsstufen unterstützen, aber älter als `sandboxed-kvm` oder `microvm` sind, melden diese Stufen nicht; der Controller ergänzt sie als `unsupported` (`E_MANAGER_UNSUPPORTED`). Aktualisieren Sie den Manager (und bereiten Sie den Host vor), um die stärkeren Stufen anzubieten.

### Umstieg auf die Stufe sandboxed-kvm

- **Reihenfolge des Rollouts:** Aktualisieren Sie Agent-Konsole und Agent-Controller gemeinsam und danach die Agent-Manager. Eine ältere Konsole kennt `sandboxed-kvm` nicht. Zeigt sie die Fähigkeiten eines Managers an, der `sandboxed-kvm` empfiehlt, wählt sie keine Stufe vor und fragt vor der Wahl einer schwächeren Stufe nicht nach einer Bestätigung. Der Server erfasst eine solche Wahl trotzdem als `user-override` und veröffentlicht `agent.isolation_overridden`.
- **Geöffnete Formulare:** Die Revision der Fähigkeiten jedes aktualisierten Managers ändert sich einmal, weil der Datensatz nun die Stufe `sandboxed-kvm` enthält. Bereits geöffnete Dialoge **Umgebung anlegen** werden einmal mit `409` (veraltete Revision) abgelehnt und müssen erneut geprüft werden.
- **Host-Vorbereitung:** Führen Sie `agenstra-gvisor.sh install` auf einem vorhandenen Host erneut aus, kommen die KVM-Runtimes hinzu, sofern der Host Hardwarevirtualisierung bereitstellt. Die systrap-Runtimes und laufende Umgebungen sind davon nicht betroffen.

### Umstieg auf die Stufe microvm

- **Reihenfolge des Rollouts:** wie bei `sandboxed-kvm`: zuerst Konsole und Controller, dann die Agent-Manager. Konsolen ohne diese Stufe wählen `microvm` nicht vor und lassen eine schwächere Wahl nicht bestätigen; der Server erfasst sie trotzdem als `user-override`.
- **Geöffnete Formulare:** Die Revision der Fähigkeiten jedes aktualisierten Managers ändert sich einmal (die neue Stufe und die ID des MicroVM-Images fließen ein).
- **Hosts:** keine neuen Host-Pakete. Hosts, die bereits `sandboxed-kvm` anbieten, haben `/dev/kvm`; der Manager lädt das MicroVM-Image (`AGENT_MICROVM_IMAGE`) bei seiner ersten Probe herunter. Release-Builds veröffentlichen `ghcr.io/forepath/agenstra-manager-worker-microvm` neben dem Worker-Image.
- **Datenbank:** Die Controller-Migration `1793100000000_AddClientIsolationSnapshotMicrovmState` fügt die nullable Snapshot-Spalte `microvm_state` hinzu.

## API

### Agent-Manager

- `GET /api/isolation` – Aktueller Fähigkeitsdatensatz (`HostIsolationCapabilitiesDto`)
- `POST /api/isolation/probe` – Sofort erneut prüfen (schließt sich einer laufenden Probe an; Ergebnisse, die jünger als 30 s sind, werden wiederverwendet)
- `GET /api/config` – Enthält `isolation` (denselben Datensatz)
- `POST /api/agents` – Akzeptiert `isolationLevel`, `capabilityRevision`, `isolationSelection` (nur `selectedBy` wird verwendet); `400` bei ungültiger Stufe oder fehlgeschlagenem Start von gVisor / MicroVM (`code: E_ISOLATION_RUNTIME_FAILED`), `409` bei nicht verfügbarer Stufe oder veralteter Revision, `503`, wenn der Host keine Umgebungen ausführen kann
- `GET /api/agents`, `GET /api/agents/:id` – Enthalten `isolation` (`level`, `runtime`, `selection`); `level` kann `sandboxed-kvm` mit `runtime` `runsc-kvm` oder `runsc-kvm-hostnet` sein oder `microvm` mit `runtime` `runc` (der Launcher-Container)

`HostIsolationCapabilitiesDto` (`levels` enthält immer `standard`, `sandboxed`, `sandboxed-kvm` und `microvm`):

```json
{
  "revision": "sha256:4f1c...",
  "probedAt": "2026-10-15T09:00:00.000Z",
  "probing": false,
  "levels": {
    "standard": { "rank": 1, "runtime": "runc", "state": "ready" },
    "sandboxed": { "rank": 2, "runtime": "runsc-systrap", "state": "ready" },
    "sandboxed-kvm": { "rank": 3, "runtime": "runsc-kvm", "state": "ready" },
    "microvm": { "rank": 4, "runtime": "runc", "state": "ready" }
  },
  "recommendedLevel": "microvm",
  "availableLevels": ["microvm", "sandboxed-kvm", "sandboxed", "standard"]
}
```

### Agent-Controller

- `GET /api/clients/:id/isolation` – Isolationszusammenfassung des Workspace (`clients:read` und Workspace-Zugriff); greift auf den zuletzt gespeicherten Snapshot zurück (`stale: true`), wenn der Manager nicht erreichbar ist
- `POST /api/clients/:id/isolation/probe` – Workspace-Host erneut prüfen (`clients:write` und Verwaltungszugriff auf den Workspace)
- `GET /api/clients`, `GET /api/clients/:id` – Enthalten `isolation` (Zusammenfassung) neben `config`
- `POST /api/clients/:id/agents` – Akzeptiert `isolationLevel` und `capabilityRevision`; dieselben Statuscodes wie der Manager

`ClientIsolationSummaryDto` enthält den Datensatz des Managers (`levels`, `recommendedLevel`, `availableLevels`, `revision`, `probedAt`, `probing`) sowie `supported` (`false` für ältere Manager; `revision` ist dann `null`) und `stale`. Die vollständigen Schemas finden Sie in den OpenAPI-Spezifikationen.

## Benachrichtigungen

Der Controller speichert pro Workspace den zuletzt beobachteten Fähigkeitsdatensatz (`client_isolation_snapshots`) und veröffentlicht **Zustandswechsel** als [Webhook](./webhooks.md)-Events. Snapshots werden aktualisiert, sobald Fähigkeiten abgerufen werden (Workspace-Antworten, die Isolations-Endpunkte `GET`/`POST`, fehlgeschlagene gVisor-Anlagen), sowie durch den Hintergrund-Job **`isolation-capabilities`** (Koordinator + Unit-Job pro Workspace, älteste Snapshots zuerst). Nur abgeschlossene Probes werden erfasst; ein bedingtes Update stellt sicher, dass jeder Zustandswechsel auch bei mehreren Controller-Instanzen nur einmal veröffentlicht wird. Die Zustände von sandboxed-kvm und microvm werden in eigenen Spalten gespeichert (`sandboxed_kvm_state`, `microvm_state`; nullable für Snapshots, die vor Einführung einer Stufe erstellt wurden).

| Event                               | Wann                                                                                                                                    |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `isolation.sandbox_available`       | Die Stufe sandboxed eines Workspace-Hosts ist `ready` geworden                                                                          |
| `isolation.sandbox_unavailable`     | Die Stufe sandboxed war `ready` und ist es nicht mehr                                                                                   |
| `isolation.sandbox_kvm_available`   | Die Stufe sandboxed-kvm eines Workspace-Hosts ist `ready` geworden                                                                      |
| `isolation.sandbox_kvm_unavailable` | Die Stufe sandboxed-kvm war `ready` und ist es nicht mehr                                                                               |
| `isolation.microvm_available`       | Die Stufe microvm eines Workspace-Hosts ist `ready` geworden                                                                            |
| `isolation.microvm_unavailable`     | Die Stufe microvm war `ready` und ist es nicht mehr                                                                                     |
| `isolation.baseline_failed`         | Die Standard-Untergrenze ist nicht `ready` (der Host kann keine Umgebungen ausführen); einmal pro neuem Zustand                         |
| `agent.isolation_overridden`        | Eine Umgebung wurde mit einer schwächeren als der empfohlenen Stufe angelegt                                                            |
| `agent.sandbox_creation_failed`     | Eine sandboxed-, sandboxed-kvm- oder microvm-Umgebung konnte nicht gestartet werden (kein erneuter Versuch auf einer schwächeren Stufe) |

## Host-Vorbereitung

Die Stufe sandboxed braucht die gVisor-Runtimes, registriert bei Docker auf dem Agent-Manager-Host; die Stufe sandboxed-kvm braucht zusätzlich `/dev/kvm` und die KVM-Runtimes. Die **Standard-Runtime von Docker bleibt `runc`**; gVisor kommt als zusätzliche Runtimes hinzu, die nur der Agent-Manager pro Container explizit auswählt. Die Host-Vorbereitung teilen sich das cloud-init-Skript und das eigenständige Skript (`libs/domains/shared/backend/util-container-runtime`; das eigenständige Skript wird mit `nx run shared-backend-util-container-runtime:generate-host-script` erzeugt).

### Bereitgestellte Server

Von Agenstra bereitgestellte Server (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) und von Decabill bereitgestellte Hosts bereiten die Container-Isolation in ihrem cloud-init-Skript vor, nachdem Docker installiert ist:

1. Zuerst und unabhängig von gVisor **KVM** vorbereiten (`/dev/kvm`, siehe unten): Die Stufe microvm braucht nur `/dev/kvm`, deshalb halten weder eine fehlgeschlagene gVisor-Installation noch `GVISOR_KVM=0` sie zurück
2. Ein **festgelegtes** gVisor-Release (`GVISOR_RELEASE`) herunterladen und seine **Prüfsummen** verifizieren
3. Die Runtimes `runsc-systrap` (`--platform=systrap`) und `runsc-systrap-hostnet` (`--platform=systrap --network=host`) mit `runsc install` registrieren (wird in `/etc/docker/daemon.json` eingefügt; die Standard-Runtime bleibt unverändert) und Docker neu laden
4. Die Runtimes mit einem Testcontainer verifizieren
5. Bei jedem Fehler die gVisor-Installation und die Runtime-Registrierung **zurückrollen**
6. Nur wenn die systrap-Runtimes erfolgreich waren: die **gVisor-KVM-Runtimes** registrieren (siehe unten)

Die Host-Vorbereitung lässt die Bereitstellung nie fehlschlagen: Die Untergrenze `runc` bleibt immer erhalten, und der Manager meldet die gVisor-Stufen einfach als `unsupported` oder `probe-failed`.

**Updates:** Von Decabill bereitgestellte Agent-Manager-Hosts frischen diese Vorbereitung außerdem bei jedem geplanten Update auf. Das Auffrischen lädt Docker nur neu und lässt das Update nie fehlschlagen. Hosts, die vor Einführung einer Stufe bereitgestellt wurden, erhalten sie so ohne erneute Bereitstellung. Der Manager übernimmt neue Runtimes beim Start, also direkt nach einem Update, das ihn neu angelegt hat. Hat das Update kein Image geändert, übernimmt er sie bei seiner nächsten geplanten Probe. Um sie sofort zu sehen, verwenden Sie **Isolation erneut prüfen** (oder `POST /api/isolation/probe`).

**Größe der User-Data:** Die Vorbereitung vergrößert die cloud-init-User-Data, deren Größe die Anbieter begrenzen. Hetzner nimmt einen übermittelten `user_data`-String mit bis zu 32768 Zeichen an, DigitalOcean 64 KiB, AWS 16 KiB, Akamai (Linode) und Azure 65535 base64-kodierte Byte, dataforest 32 KiB. User-Data über der Grenze werden komprimiert übermittelt, falls nötig als selbstentpackendes Skript (bei dataforest immer); sind sie auch dann zu groß, wird der Server nicht angelegt.

### KVM-Plattform

Vor allem anderen erkennt die Vorbereitung die Hardwarevirtualisierung: das CPU-Flag `vmx` / `svm` (x86_64; auf aarch64 ist das Vorhandensein von `/dev/kvm` das Signal), `/dev/kvm`, geladene Module, den Zustand der verschachtelten Virtualisierung und das CPU-Flag `hypervisor` (der Host ist selbst eine VM).

1. Fehlt `/dev/kvm`, unterstützt die CPU aber Virtualisierung, werden `kvm` und `kvm_intel` / `kvm_amd` mit `modprobe` geladen; nur wenn das auf apt-basierten Systemen fehlschlägt, wird `linux-modules-extra-$(uname -r)` installiert und der Vorgang wiederholt. Die Module werden in `/etc/modules-load.d/agenstra-kvm.conf` dauerhaft hinterlegt.
2. Nachdem die systrap-Runtimes installiert sind, und nur wenn `/dev/kvm` nutzbar ist, werden `runsc-kvm` (`--platform=kvm`) und `runsc-kvm-hostnet` (`--platform=kvm --network=host`) registriert und beide einem Smoke-Test unterzogen (`hello-world`, `--network=none`).
3. Bei einem Fehler werden **nur** die KVM-Runtimes zurückgerollt (eigenes Backup `/etc/docker/daemon.json.agenstra-gvisor-kvm.bak`); die systrap-Runtimes und `runc` bleiben unberührt. Veraltete KVM-Runtimes werden abgemeldet, wenn KVM nicht mehr verfügbar ist.

Die KVM-Schritte sind nie fatal. `GVISOR_KVM=0` überspringt nur die gVisor-KVM-Runtimes (Generator-Option `kvm: false`); `AGENSTRA_KVM=0` überspringt zusätzlich die KVM-Vorbereitung des Hosts. `uninstall` entfernt die Runtime-Registrierungen, behält aber die dauerhaft hinterlegten KVM-Module, die die Stufe microvm ohne gVisor braucht. **Auf dem Host** wird weder libvirt noch QEMU noch ein anderer Hypervisor-Stack installiert: gVisors KVM-Plattform braucht nur `/dev/kvm`, und die Stufe microvm bringt libvirt / QEMU in ihrem Container-Image mit. Ein libvirt-Daemon auf dem Host wurde verworfen, weil er einen privilegierten Daemon, eigene Bridge- / NAT-Regeln neben denen von Docker und des Egress-Guards, zusätzliche Angriffsfläche und Patch-Aufwand mitbringt und seine VMs die Topologie des Egress-Guards umgehen würden.

**Stufe MicroVM:** Sie braucht nichts außer `/dev/kvm` aus dem KVM-Schritt, auch auf Hosts, auf denen sich gVisor nicht installieren lässt (nicht unterstützter Kernel oder nicht unterstützte Architektur, fehlgeschlagener Download): `install` und cloud-init bereiten KVM zuerst vor. Der Launcher-Container erhält `/dev/kvm` von Docker; das MicroVM-Image lädt der Manager herunter.

Server bei Hetzner oder DigitalOcean stellen `/dev/kvm` normalerweise **nicht** bereit, deshalb melden `sandboxed-kvm` und `microvm` dort meist `unsupported`. Bei den anderen Providern hängt es vom Servertyp ab. Dedizierte Hosts bzw. Bare-Metal-Hosts oder VMs mit verschachtelter Virtualisierung können sie anbieten.

### Vorhandene Hosts

Verwenden Sie das eigenständige Skript `apps/agenstra/backend-agent-manager/host/agenstra-gvisor.sh` (als root auf dem Docker-Host ausführen):

```bash
sudo ./agenstra-gvisor.sh check            # report Docker baseline, runtime registration and KVM facts
sudo ./agenstra-gvisor.sh install          # install pinned gVisor, register the systrap (and, with KVM, the KVM) runtimes; rolls back on failure
sudo ./agenstra-gvisor.sh uninstall        # remove the runtime registrations (binaries stay under /usr/local/lib/agenstra-gvisor)
sudo ./agenstra-gvisor.sh check --json     # machine-readable output
sudo GVISOR_KVM=0 ./agenstra-gvisor.sh install   # skip the gVisor KVM runtimes (/dev/kvm is still prepared)
sudo AGENSTRA_KVM=0 GVISOR_KVM=0 ./agenstra-gvisor.sh install   # skip every KVM step
```

Beim eigenständigen Skript überschreibt `GVISOR_RELEASE` das festgelegte Release und erfordert dann `GVISOR_SHA512` (die Prüfsumme des Archivs für die Host-Architektur); cloud-init installiert immer das festgelegte Release. Lösen Sie nach der Installation **Isolation erneut prüfen** aus (Dialog „Workspace bearbeiten“) (oder `POST /api/isolation/probe`), statt auf die nächste geplante Probe zu warten. Das Skript registriert beide systrap-Runtimes (`runsc-systrap` und `runsc-systrap-hostnet`) und, wenn KVM nutzbar ist, beide KVM-Runtimes (`runsc-kvm` und `runsc-kvm-hostnet`). Registrieren Sie sie unter anderen Namen, setzen Sie `AGENT_SANDBOX_RUNTIME` / `AGENT_SANDBOX_SHARED_NETNS_RUNTIME` / `AGENT_SANDBOX_KVM_RUNTIME` / `AGENT_SANDBOX_KVM_SHARED_NETNS_RUNTIME` entsprechend. Das eigenständige Skript lädt Docker nur neu (Runtimes lassen sich neu laden); es startet einen laufenden Host nie neu.

`check` und `install` geben `Sandboxed KVM (runsc-kvm, runsc-kvm-hostnet): <state>` und `KVM: cpu=.. device=.. module=.. nested=.. hypervisor=..` aus. Mit `--json` enthält die Ausgabe zusätzlich `kvmRuntime`, `kvmSharedNetnsRuntime`, `sandboxedKvm` (`registered`, `ready`, `not-registered`, wenn `/dev/kvm` vorhanden ist, aber die Runtimes fehlen, `unsupported` ohne `/dev/kvm`) und `kvm` (`cpu`: `yes` / `no` / `unknown`, `device`: `present` / `absent`, `module`: `loaded` / `absent`, `nested`: `yes` / `no` / `unknown`, `hypervisor`: `yes` / `no`). Die Exit-Codes bleiben unverändert und spiegeln nur die systrap-Runtimes wider.

Host-Anforderungen für die Stufe sandboxed: Linux-Kernel **5.6 oder neuer**, **x86_64** oder **arm64**, cgroup v2 empfohlen. Die Stufen sandboxed-kvm und microvm brauchen zusätzlich Hardwarevirtualisierung, die dem Host zur Verfügung steht (`/dev/kvm`; Intel VT-x / AMD-V oder verschachtelte Virtualisierung in einer VM). Siehe [Systemanforderungen](../deployment/system-requirements.md).

## Konfiguration

### Agent-Manager

| Variable                                   | Standard                                                  | Beschreibung                                                                                                                    |
| ------------------------------------------ | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `AGENT_SANDBOX_RUNTIME`                    | `runsc-systrap`                                           | Name der Docker-Runtime der Stufe sandboxed (`[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}`; ungültige Werte fallen auf den Standard zurück) |
| `AGENT_SANDBOX_SHARED_NETNS_RUNTIME`       | `runsc-systrap-hostnet`                                   | gVisor-Runtime (`--network=host`) für sandboxed-Worker, die sich den Netzwerk-Namespace ihres Egress-Guards teilen              |
| `AGENT_ISOLATION_SANDBOX_ENABLED`          | `true`                                                    | `false` deaktiviert die Stufe sandboxed (`disabled-by-admin`)                                                                   |
| `AGENT_SANDBOX_KVM_RUNTIME`                | `runsc-kvm`                                               | Name der Docker-Runtime der Stufe sandboxed-kvm (gleiche Zeichensatzprüfung wie bei `AGENT_SANDBOX_RUNTIME`)                    |
| `AGENT_SANDBOX_KVM_SHARED_NETNS_RUNTIME`   | `runsc-kvm-hostnet`                                       | gVisor-KVM-Runtime (`--network=host`) für sandboxed-kvm-Worker hinter einem Egress-Guard oder im Agent-Netzwerk                 |
| `AGENT_ISOLATION_SANDBOX_KVM_ENABLED`      | `true`                                                    | `false` deaktiviert die Stufe sandboxed-kvm (`disabled-by-admin`)                                                               |
| `AGENT_ISOLATION_MICROVM_ENABLED`          | `true`                                                    | `false` deaktiviert die Stufe microvm (`disabled-by-admin`)                                                                     |
| `AGENT_MICROVM_IMAGE`                      | `ghcr.io/forepath/agenstra-manager-worker-microvm:latest` | Image der MicroVM-Worker (wird statt des Worker-Images des Agent-Providers verwendet) und der MicroVM-Probe                     |
| `AGENT_ISOLATION_MICROVM_PROBE_TIMEOUT_MS` | `240000`                                                  | Obergrenze der MicroVM-Probe einschließlich VM-Boot (mindestens `30000`)                                                        |
| `AGENT_ISOLATION_PROBE_ENABLED`            | `true`                                                    | `false` deaktiviert die regelmäßige erneute Probe (Probes beim Start, auf Anforderung und nach Fehlern laufen weiterhin)        |
| `AGENT_ISOLATION_PROBE_INTERVAL_MS`        | `21600000` (6 h)                                          | Intervall der regelmäßigen erneuten Probe (mindestens `60000`)                                                                  |
| `AGENT_ISOLATION_PROBE_TIMEOUT_MS`         | `90000`                                                   | Obergrenze einer einzelnen Stufen-Probe (mindestens `5000`)                                                                     |
| `AGENT_ISOLATION_PROBE_IMAGE`              | Worker-Image                                              | Probe-Image; leer bedeutet `OPENCODE_AGENT_DOCKER_IMAGE` / `AGENT_DEFAULT_IMAGE`                                                |
| `AGENT_ISOLATION_FAILURE_THRESHOLD`        | `3`                                                       | Aufeinanderfolgende Runtime-Fehler einer gVisor- oder MicroVM-Stufe, die eine erneute Probe auslösen (pro Stufe gezählt)        |

Der Manager braucht den Docker-Socket (wie für Agent-Container). Zugriff auf `daemon.json`, die Binärdatei `runsc` oder `/dev/kvm` braucht er nicht; die Host-Vorbereitung findet außerhalb des Manager-Containers statt.

Das MicroVM-Image liest diese Launcher-Einstellungen aus seiner Umgebung (Image-Standards; sie werden nicht an den Gast weitergegeben): `AGENSTRA_MICROVM_ENTRYPOINT` (`/usr/local/bin/docker-entrypoint.sh`), `AGENSTRA_MICROVM_USER` (Benutzer des Workloads, Standard root), `AGENSTRA_MICROVM_FORWARD_PORTS` (`4096,6080`), `AGENSTRA_MICROVM_LOOPBACK_PORTS` (`3128`), `AGENSTRA_MICROVM_MEMORY_MB`, `AGENSTRA_MICROVM_VCPUS` und `AGENSTRA_MICROVM_STOP_GRACE` (`8`).

### Agent-Controller

| Variable                             | Standard | Beschreibung                                         |
| ------------------------------------ | -------- | ---------------------------------------------------- |
| `ISOLATION_CAPABILITIES_INTERVAL_MS` | `900000` | Intervall des Koordinators (`0` deaktiviert den Job) |
| `ISOLATION_CAPABILITIES_BATCH_SIZE`  | `25`     | Pro Koordinator-Lauf aktualisierte Workspaces        |

Siehe [Hintergrund-Jobs](../deployment/background-jobs.md).

## Einschränkungen und Performance

- **Kompatibilität** gVisor implementiert den Großteil, aber nicht alle Linux-Systemaufrufe. Bekannte Lücken, die für Agent-Workloads relevant sind: kein `io_uring`, keine `iptables`- / netfilter-Konfiguration innerhalb der Sandbox, kein KVM (keine verschachtelten VMs oder Emulatoren, die `/dev/kvm` brauchen), eingeschränkte FUSE-Unterstützung; **Docker-in-Docker** oder andere Container-Runtimes innerhalb der Umgebung werden nicht unterstützt. Werkzeuge, die rohe Kernel-Funktionen brauchen (eBPF, Kernel-Module, `perf`), funktionieren nicht. Diese Einschränkungen gelten auch für `sandboxed-kvm` (gVisor auf KVM stellt `/dev/kvm` innerhalb der Sandbox ebenfalls nicht bereit). Verwenden Sie für solche Umgebungen die Stufe `standard` (eine explizite, bestätigte Übersteuerung).
- **Performance** CPU-lastige Arbeit läuft nahezu mit nativer Geschwindigkeit. Arbeit mit vielen Systemaufrufen ist langsamer: **Metadaten**-Operationen im Dateisystem (`npm install`, `git status` auf großen Bäumen, Builds mit vielen kleinen Dateien) und der **Netzwerk**-Durchsatz über Netstack zeigen spürbaren Overhead. Rechnen Sie mit langsameren Abhängigkeitsinstallationen und Builds als auf `runc`.
- **Performance der KVM-Plattform** `sandboxed-kvm` ist auf Bare Metal am schnellsten. Unter verschachtelter Virtualisierung ist jeder VM-Exit teuer, sodass es bei Arbeit mit vielen Systemaufrufen und viel Netzwerkverkehr langsamer sein kann als systrap (mit den hostnet-Runtimes ist jeder Socket-Systemaufruf ein Host-Systemaufruf aus der Sentry). Ist es einsatzbereit, wird es trotzdem automatisch empfohlen; wer systrap bevorzugt, wählt `sandboxed` (wird als Übersteuerung erfasst).
- **Arbeitsspeicher** Die Prozesse Sentry und Gofer verursachen pro Umgebung etwas zusätzlichen Speicherbedarf.
- **Keine VM-Grenze** gVisor verkleinert die Angriffsfläche des Host-Kernels erheblich, ist aber keine vollständige VM, auch nicht auf der KVM-Plattform (kein Gast-Kernel eines Hypervisors). Es ergänzt Workloads ohne root-Rechte, den Egress-Guard und die Härtung des Hosts, ersetzt sie aber nicht. Verwenden Sie `microvm`, wo eine VM-Grenze erforderlich ist.
- **Boot und Overhead der MicroVM** Eine MicroVM-Umgebung bootet einen Kernel, bevor der Workload startet (etwa 2 bis 5 s auf Bare Metal oder bei einer Verschachtelungsebene, länger bei tieferer Verschachtelung). Der Launcher belegt zusätzlich zum Gast-Speicher etwa 384 MiB, und jedes `docker exec` kostet rund 0,2 s für den Bridge-Client. Aktualisierungen einer Umgebung, die einen Worker an Ort und Stelle neu starten (zum Beispiel die Konfigurationssynchronisierung direkt nach dem Anlegen), booten den Gast neu: Etwa 10 s lang sind Dateioperationen, Exec und Terminals dieser Umgebung nicht verfügbar, und gerade laufende Befehle werden beendet; ein Neustart unter `runc` dauert dagegen etwa eine Sekunde. Unter verschachtelter Virtualisierung (eine Cloud-VM, die `/dev/kvm` bereitstellt) sind VM-Exits teuer, und I/O-lastige Arbeit ist spürbar langsamer.
- **Kompatibilität der MicroVM** Der Gast führt einen vollständigen Linux-Kernel aus, daher funktionieren `io_uring`, eBPF, FUSE und `iptables` im Gast; verschachteltes KVM im Gast gibt es nicht. Pfade von Volumes und Archiven liegen unterhalb von `/guest` (siehe oben). Ports unter 1024 lassen sich nicht weiterleiten (der Bridge-Daemon läuft ohne Rechte). Checkpoint / Restore von MicroVM-Umgebungen wird nicht unterstützt.
- Der Sidecar des Egress-Guards läuft immer auf `runc`; nur der Worker-Container des Agents ist in der Sandbox. gVisor-Worker hinter einem Guard verwenden den Kernel-Netzwerkstack des Namespace (`runsc-systrap-hostnet` / `runsc-kvm-hostnet`) statt Netstack, sodass der Netzwerkteil der Sandbox schwächer ist als bei Workern ohne Guard (offengelegt wird der Namespace des Guards, nicht das Host-Netzwerk).
- Die Stufe wird beim Anlegen festgelegt. Um sie zu ändern, legen Sie eine neue Umgebung mit der gewünschten Stufe an.
- `installation-failed` und `E_REPEATED_RUNTIME_FAILURES` sind reservierte Werte; der aktuelle Manager meldet Probleme bei der Host-Vorbereitung als `unsupported` / `probe-failed`.

## Fehlerbehebung

| Symptom                                                        | Prüfung                                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stufe sandboxed zeigt `unsupported`                            | Host nicht vorbereitet oder Runtime unter einem anderen Namen registriert: Führen Sie `agenstra-gvisor.sh check` und `docker info --format '{{json .Runtimes}}'` aus und vergleichen Sie mit `AGENT_SANDBOX_RUNTIME`                                                                                                                   |
| `E_PROBE_IMAGE_UNAVAILABLE` (sandboxed zurückgehalten)         | Registry nicht erreichbar oder falsches `AGENT_ISOLATION_PROBE_IMAGE`; beheben Sie das Problem und verwenden Sie **Isolation erneut prüfen**                                                                                                                                                                                           |
| Stufe sandboxed-kvm zeigt `unsupported`                        | Kein `/dev/kvm` (typisch auf Cloud-VMs ohne verschachtelte Virtualisierung) oder KVM-Runtimes nicht registriert: Führen Sie `agenstra-gvisor.sh check` aus (Zeile `KVM:`) und vergleichen Sie die Runtimes aus `docker info` mit `AGENT_SANDBOX_KVM_RUNTIME`                                                                           |
| `probe-failed` mit `E_KVM_UNAVAILABLE`                         | Die KVM-Plattform kann `/dev/kvm` nicht öffnen: Prüfen Sie, ob das Gerät existiert und für Docker zugänglich ist, laden Sie `kvm` / `kvm_intel` / `kvm_amd`, und aktivieren Sie auf VMs die verschachtelte Virtualisierung                                                                                                             |
| `probe-failed` mit `E_RUNTIME_MISCONFIGURED`                   | Eine gVisor-Runtime ist mit falscher Plattform oder falschem Netzwerkmodus registriert (z. B. eine Guard-Runtime ohne `--network=host`), oder `sandboxed-kvm` verwendet den Runtime-Namen einer anderen Stufe. Führen Sie `agenstra-gvisor.sh install` erneut aus oder korrigieren Sie die `runtimeArgs` in `/etc/docker/daemon.json`. |
| `probe-failed` mit `E_SHARED_NETNS_FAILED`                     | gVisor-Release zu alt oder für gemeinsame Namespaces falsch konfiguriert; installieren Sie das festgelegte Release neu                                                                                                                                                                                                                 |
| `probe-failed` mit `E_PROBE_TIMEOUT`                           | Host überlastet oder langsamer Speicher; erhöhen Sie `AGENT_ISOLATION_PROBE_TIMEOUT_MS`                                                                                                                                                                                                                                                |
| Anlegen schlägt mit `409` fehl                                 | Die Fähigkeiten haben sich geändert, während der Dialog geöffnet war (veraltete Revision), oder die gewählte Stufe ist nicht mehr einsatzbereit; öffnen Sie den Dialog erneut und prüfen Sie die Auswahl                                                                                                                               |
| Anlegen schlägt mit `503` fehl                                 | Die Standard-Basis (`runc`) ist fehlgeschlagen: Prüfen Sie Docker auf dem Host (`E_DOCKER_BASELINE_UNAVAILABLE`, `E_RUNC_PROBE_FAILED`)                                                                                                                                                                                                |
| „sandboxed (gVisor) container could not be started“            | Workload nicht mit gVisor kompatibel oder Runtime defekt; prüfen Sie `docker logs` des Managers, versuchen Sie es erneut, oder legen Sie die Umgebung als `standard` an                                                                                                                                                                |
| „sandboxed-kvm (gVisor on KVM) container could not be started“ | Wie oben, oder KVM ist nicht mehr verfügbar; versuchen Sie es erneut, oder wählen Sie explizit `sandboxed` oder `standard`                                                                                                                                                                                                             |
| Stufe MicroVM zeigt `unsupported` (`E_KVM_UNAVAILABLE`)        | Kein `/dev/kvm` auf dem Host (siehe die KVM-Prüfungen oben); `docker run --rm --device /dev/kvm debian:trixie-slim ls -l /dev/kvm` muss auf dem Host funktionieren                                                                                                                                                                     |
| Stufe MicroVM zeigt `E_MICROVM_IMAGE_UNSUPPORTED`              | `AGENT_MICROVM_IMAGE` verweist auf ein Image ohne MicroVM-Bridge (zum Beispiel das reguläre Worker-Image) oder auf eines, das für ein anderes Manager-Release gebaut wurde; verwenden Sie das passende Tag von `agenstra-manager-worker-microvm`                                                                                       |
| `probe-failed` mit `E_MICROVM_BOOT_FAILED`                     | Der Grund zeigt die letzten Zeilen des Launchers. Prüfen Sie `docker logs` eines MicroVM-Workers (Zeilen `agenstra-microvm:` und die Gast-Konsole); erhöhen Sie bei tiefer Verschachtelung `AGENT_ISOLATION_MICROVM_PROBE_TIMEOUT_MS`                                                                                                  |
| „microvm (KVM microVM) container could not be started“         | Die VM hat nicht gebootet, oder der Workload ist nie gesund geworden; prüfen Sie `docker logs` des Workers, versuchen Sie es erneut, oder wählen Sie explizit eine schwächere Stufe                                                                                                                                                    |
| Zusammenfassung zeigt `stale: true`                            | Der Agent-Manager ist nicht erreichbar; angezeigt wird der zuletzt gespeicherte Snapshot                                                                                                                                                                                                                                               |
| Übrig gebliebene Container `agenstra-isolation-probe-*`        | Werden beim nächsten Start des Managers automatisch entfernt                                                                                                                                                                                                                                                                           |

## Validierung und Tests

- Die KVM-Plattform wurde mit gVisor `20261005.0` unter WSL2 / Docker Desktop mit `/dev/kvm` validiert (2026-10-22): Beide Runtimes starten, HTTP und DNS funktionieren, ein hostnet-Mitglied erreicht `127.0.0.1` eines `runc`-Besitzers, während der Besitzer `eth0` behält, und Dockers eingebetteter DNS funktioniert mit der hostnet-Runtime. Netstack im Namespace des Besitzers entfernt dessen Schnittstellen; deshalb ist die Zuordnung zu hostnet zwingend.
- Die registrierten Runtime-Argumente sind Teil der Probe, sofern Docker sie meldet. Eine `sandboxed-kvm`-Runtime muss `--platform=kvm` verwenden. Die hinter einem Egress-Guard verwendete Runtime muss auf jeder gVisor-Stufe `--network=host` verwenden. Der Runtime-Name von `sandboxed-kvm` darf nicht die Runtime einer anderen Stufe wiederverwenden. Andernfalls meldet die Stufe `E_RUNTIME_MISCONFIGURED`. Konfigurieren Sie eindeutige Runtime-Namen: Den Runtime-Variablen wird beim Neuanlegen einer Umgebung vertraut, das nicht durch eine Probe abgesichert ist.
- Die Stufe microvm wurde unter WSL2 / Docker Desktop 29.8 mit `/dev/kvm` validiert (2026-10-22, Debian trixie: libvirt 11.3, QEMU 10.0, virtiofsd 1.13, Kernel 6.12 cloud), und zwar mit dem gehärteten Launcher-Profil: root-Semantik im Gast (`useradd`, `chown`, `runuser`, `mknod`), ein eigenes `/proc`, kein `/dev/kvm` im Gast, HTTP des Gasts von der NAT-Umleitung eines `runc`-Besitzers erfasst und HTTPS von dessen Ablehnung, das Loopback des Besitzers erreichbar, während er seine Schnittstelle behält, Container-Namen über `127.0.0.11` aufgelöst und `docker cp` in beide Richtungen innerhalb von etwa einer Sekunde konsistent. Der Gast-Kernel war nach etwa 2,4 s hochgefahren.
- Ein End-to-End-**Isolationslabor** (QEMU/KVM-VMs in Docker-Containern) wird explizit mit `nx run agenstra-backend-feature-isolation-lab:isolation-lab` ausgeführt; siehe die [README des Isolationslabors](../../../../libs/domains/agenstra/backend/feature-isolation-lab/README.md). Seine MicroVM-Spec führt MicroVMs verschachtelt in einer Labor-VM aus.

## Weiterführende Dokumentation

- **[Agentenverwaltung](./agent-management.md)** Umgebungen anlegen
- **[Client-Verwaltung](./client-management.md)** Isolationszusammenfassung des Workspace
- **[Server-Bereitstellung](./server-provisioning.md)** gVisor-Vorbereitung des Hosts
- **[Egress-Filterung](./egress-filtering.md)** Sidecar des Egress-Guards
- **[Webhooks](./webhooks.md)** Benachrichtigungen zur Isolation
- **[Backend Agent Manager](../applications/backend-agent-manager.md)** `/isolation`, `/isolation/probe`

---

_Diagramm: `libs/domains/agenstra/backend/feature-agent-controller/docs/isolation-capabilities.mmd`._
