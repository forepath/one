<!-- nav: Sicherheit der Container-Images -->

# Sicherheit der Container-Images

Diese Seite dokumentiert die **eigenen Docker-Images von Decabill**: Laufzeitbenutzer, Umgang mit Secrets und Build-Konventionen. Sie ergänzt **[Betriebliche Härtung](./operational-hardening.md)** und **[Docker-Bereitstellung](../deployment/docker-deployment.md)**.

## Veröffentlichte Images

| Image                               | Anwendung                      | Registry-Referenz                                         |
| ----------------------------------- | ------------------------------ | --------------------------------------------------------- |
| **decabill-billing-api**            | Backend Billing Manager        | `ghcr.io/forepath/decabill-billing-api:latest`            |
| **decabill-billing-console-server** | Frontend Billing Console (SSR) | `ghcr.io/forepath/decabill-billing-console-server:latest` |
| **decabill-docs-server**            | Frontend-Dokumentation (SSR)   | `ghcr.io/forepath/decabill-docs-server:latest`            |

### Image-Tags

Jedes Release veröffentlicht jedes Image unter zwei Tags:

| Tag               | Verweist auf                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------ |
| `:<x.y.z>`        | Das jeweilige stabile Release (unveränderlich)                                                         |
| `:latest`         | Das neueste **stabile** Release                                                                        |
| `:<x.y.z>-rc.<n>` | Den jeweiligen Release Candidate (unveränderlich)                                                      |
| `:rc`             | Den neuesten **Release Candidate** (wird aus dem Branch `rc` veröffentlicht; verschiebt `:latest` nie) |

Release Candidates sind GitHub-Prereleases (`v<x.y.z>-rc.<n>`); die Update-Prüfung im Produkt bietet sie stabilen Installationen daher nie an. Pinnen Sie Produktivbereitstellungen auf `:<x.y.z>` (oder dessen Digest aus dem signierten Release-Manifest) statt auf `:latest`.

Build-Targets:

```bash
nx docker:api decabill-backend-billing-manager
nx docker:server decabill-frontend-billing-console
nx docker:server decabill-frontend-docs
```

## Laufzeitbenutzer

| Image-Familie              | Benutzer   | Standard-UID/GID | Hinweise                                                                |
| -------------------------- | ---------- | ---------------- | ----------------------------------------------------------------------- |
| **decabill-billing-api**   | `decabill` | **10001**        | `ARG APP_UID` / `APP_GID` beim Build; Home-Verzeichnis `/home/decabill` |
| **billing-console-server** | `node`     | **1000**         | SSR-Image auf Alpine-Basis                                              |
| **docs-server**            | `node`     | **1000**         | SSR-Image auf Alpine-Basis                                              |

Der Entrypoint startet ggf. als root, um per `chown` die Besitzrechte am Speicher zu setzen, und wechselt dann per **`runuser`** zu `decabill`, bevor Node startet. Anwendungsprozesse laufen **nicht** als root.

## Billing-API-Image (`decabill-billing-api`)

Quelle: `apps/decabill/backend-billing-manager/Dockerfile.api`

- Stellt **3200** bereit (HTTP-API, Socket.IO und Engine.IO auf einem Port)
- Health Check: `GET /api/health`
- **Kein Mount des Docker-Sockets** (die Abrechnung orchestriert keine Agent-Container auf dem Host)
- Secrets (Datenbank, Stripe, `ENCRYPTION_KEY`, `STATIC_API_KEY`, API-Token der Cloud-Provider) werden **bei der Bereitstellung** übergeben und nicht als Standard-`ENV` im Image hinterlegt
- **`VERSION`** wird beim Bauen des Images fest eingebettet (`ARG`/`ENV`, `--build-arg VERSION=$VERSION`). Das Release setzt den Wert aus semantic-release (`release.yml` nach `needs: publish`). `VERSION` / `APP_VERSION` zur Laufzeit können ihn überschreiben
- Debian-Basis-Images führen während des Builds `apt-get upgrade` aus (und erneut nach den Betriebssystemabhängigkeiten von Playwright), damit Pakete wie `perl-base` Debian-Sicherheitsfixes erhalten, die neuer als der veröffentlichte Snapshot `debian:trixie-slim` sind

### Volumes (typisches Compose)

| Mount                | Zweck                                                                        |
| -------------------- | ---------------------------------------------------------------------------- |
| `billing_file_data`  | Gemeinsame Dateien unter `/data` (`customer/`, `supplier/`, `export/datev/`) |
| `./provider-plugins` | Optionale dynamische Zahlungs- und Provider-Plugins                          |

### Build-Argumente

| Argument  | Zweck                                | Standard  |
| --------- | ------------------------------------ | --------- |
| `APP_UID` | UID des Laufzeitbenutzers `decabill` | **10001** |
| `APP_GID` | GID des Laufzeitbenutzers `decabill` | **10001** |

Anders als die API-Images für die Agent-Orchestrierung benötigt das Billing-API-Image **kein** `DOCKER_GID`, da es nicht auf `/var/run/docker.sock` zugreift.

## Billing-Console-Server-Image (`decabill-billing-console-server`)

Quelle: `apps/decabill/frontend-billing-console/Dockerfile.server`

- Standard: `PORT=4202`
- Läuft als **`node`** (UID **1000**)
- Die URL für die Laufzeitkonfiguration `CONFIG` und die CSP-Variablen sind unter **[Umgebungskonfiguration](../deployment/environment-configuration.md)** dokumentiert. Compose setzt häufig `CSP_CONNECT_SRC_EXTRA`, damit der Browser die Billing API erreicht

## Docs-Server-Image (`decabill-docs-server`)

Quelle: `apps/shared/frontend-docs/Dockerfile.server` (gleiches Muster wie bei der Billing Console)

- Standard: `PORT=4201`
- Läuft als **`node`** (UID **1000**)
- Statische Dokumentationsinhalte; in der Regel weniger Anforderungen an `connect-src` als bei der Billing Console

## Secrets und Konfiguration

- Verlassen Sie sich bei Datenbankpasswörtern, Stripe-Schlüsseln oder API-Schlüsseln nicht auf Standardwerte im Image
- Setzen Sie die Variablen in Compose, in Kubernetes-Secrets oder in Ihrem Orchestrator
- Im Produktivbetrieb muss `ENCRYPTION_KEY` für die verschlüsselten Felder von Abonnementpositionen gesetzt sein

## Image-Scans

In der CI gebaute Container-Images werden bei Pull Requests mit Trivy gescannt. Decabill-Images sind enthalten, sofern sie in der PR-Pipeline gebaut werden. Siehe **[Sicherheitsscans in der CI](./ci-security-scanning.md)** und **[DR-005](./accepted-risks.md#dr-005-ci-lokales-trivy-schwachstellen-ohne-fix-blockieren-nicht)**.

Das Release veröffentlicht CycloneDX-SBOMs für die Decabill-Images als `container-decabill-*.cdx.json`. Siehe **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md)**.

## Abgestimmte Upgrades

Stellen Sie die Container für **Billing API, Worker und Scheduler** aus **demselben Release-Tag** bereit, wenn sich Schemamigrationen oder die Verträge der Queue-Jobs ändern. Unterschiedliche Tags bei API und Workern können nach Bereitstellungen zu Fehlern bei der Job-Verarbeitung führen.

## Weiterführende Dokumentation

- **[Betriebliche Härtung](./operational-hardening.md)**: Übersichtstabelle und Querverweise
- **[Docker-Bereitstellung](../deployment/docker-deployment.md)**: Compose-Services
- **[Produktions-Checkliste](../deployment/production-checklist.md)**: Prüfungen vor dem Livegang
- **[Hintergrund-Jobs](../deployment/background-jobs.md)**: Worker- und Scheduler-Container nutzen dasselbe Billing-API-Image mit unterschiedlichem `QUEUE_ROLE`

---

_Zum akzeptierten Risiko beim Bereitstellungs-SSH auf bereitgestellten Instanzen siehe [DR-001](./accepted-risks.md#dr-001-bereitstellungs-ssh-cloud-init-templates)._
