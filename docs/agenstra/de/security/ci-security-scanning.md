<!-- nav: Sicherheitsscans in der CI -->

# Sicherheitsscans in der CI (Trivy)

Agenstra nutzt [Trivy](https://trivy.dev/) in GitHub Actions, um Schwachstellen, Secrets und Fehlkonfigurationen automatisch zu erkennen. Die Standardeinstellungen sind in `trivy.yaml` im Stammverzeichnis des Repositorys festgelegt.

## Was gescannt wird

| Scan                 | Wann                   | Umfang                                                                                |
| -------------------- | ---------------------- | ------------------------------------------------------------------------------------- |
| **Dateisystem**      | Bei jedem Pull Request | Abhängigkeiten (Lockfiles), IaC/Fehlkonfigurationen und Secrets im Repository         |
| **Konfiguration**    | Bei jedem Pull Request | Dockerfiles, Compose, GitHub Actions und zugehörige IaC                               |
| **Container-Images** | CI für Pull Requests   | Images `ghcr.io/forepath/*` und `registry.forenet.internal/forepath/*` auf dem Runner |

Für Dateisystemscans aktivierte Scanner: **vuln**, **secret**, **misconfig**.

**Images mit verschachteltem Root-Dateisystem.** Das microVM-Worker-Image (`agenstra-manager-worker-microvm`) enthält das vollständige Root-Dateisystem des Gastsystems unterhalb von `/guest`. Trivy liest nur die Paketdatenbanken des Root-Dateisystems des Images selbst. Es würde daher alle Debian-Pakete des Gastsystems übersehen und Dateien dieser Pakete (zum Beispiel Debians `python3-certifi`) als eigenständige Sprachpakete melden. Images kennzeichnen ein solches Verzeichnis mit dem Label `io.forepath.scan.nested-rootfs` (hier `/guest`). `tools/ci/trivy-scan-local-images.sh` scannt dann das Image ohne dieses Verzeichnis und das extrahierte Verzeichnis separat mit `trivy rootfs`, beide mit demselben Abbruchkriterium für HIGH und CRITICAL. `tools/ci/trivy-generate-image-sboms.sh` schreibt dafür eine eigene SBOM (`container-agenstra-manager-worker-microvm-guest.cdx.json`, ein eigenes Dependency-Track-Projekt). Die Hilfsfunktionen liegen in `tools/ci/trivy-nested-rootfs.sh`.

## Workflows

| Workflow                                    | Jobs                                                                                                                     |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `.github/workflows/pull-request-checks.yml` | `trivy-filesystem`, `trivy-config` sowie Image-Scans nach jedem Container-Build-Job                                      |
| `.github/workflows/pull-request-checks.yml` | `secret-scan` (gitleaks auf den PR-Commits, `.gitleaks.toml`), `workflow-security` (zizmor bei Änderungen an `.github/`) |
| `.github/workflows/codeql.yml`              | `analyze` (CodeQL `security-extended`, JavaScript/TypeScript; Pull Requests, Pushes auf `main`, wöchentlich)             |

Der Workflow `.github/workflows/release.yml` führt **keine** Trivy-Schwachstellenscans aus; die Scans bei Pull Requests sind das CI-Gate vor dem Merge. Releases veröffentlichen **Nx-SBOMs der Dienste** und **Trivy-CycloneDX-SBOMs der Container-Images** (sofern Images gebaut werden) in Dependency Track und R2.

## Richtlinie für Schweregrade

| Einstellung               | Wert                                                                                                                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pipeline schlägt fehl** | HIGH, CRITICAL                                                                                                                                                                                                            |
| **Nur Bericht**           | MEDIUM, LOW (in SARIF sichtbar, sofern hochgeladen)                                                                                                                                                                       |
| **CVEs ohne Fix**         | Ignoriert (`vulnerability.ignore-unfixed: true`). Befunde ohne Fixed Version lassen das Gate nicht fehlschlagen. Siehe **[AR-005](./accepted-risks.md#ar-005-ci-lokales-trivy-schwachstellen-ohne-fix-blockieren-nicht)** |

## Ergebnisse ansehen

1. **GitHub Security → Code scanning alerts**, wenn [Code Scanning](https://docs.github.com/en/code-security/code-scanning/introduction-to-code-scanning/about-code-scanning) für das Repository aktiviert ist.
2. **Artefakte des Workflow-Laufs**: SARIF-Dateien, die hochgeladen werden, wenn der Upload in Code Scanning nicht verfügbar ist (Artefakte `trivy-sarif-*`).

Zu den SARIF-Kategorien bei Pull Requests gehören `trivy-fs`, `trivy-config` und `trivy-images-*`.

## Bewertung und Ausnahmen

1. **Bevorzugt beheben**: Aktualisieren Sie Abhängigkeiten, Basis-Images oder die Konfiguration.
2. **Dokumentiert ignorieren**: Öffnen Sie einen PR, der einen eingegrenzten Eintrag in `.trivyignore.yaml` ergänzt (`paths` oder `purls`, ein `statement` mit der Begründung und ein `expired_at`-Prüfdatum höchstens sechs Monate in der Zukunft). Verweisen Sie auf einen Eintrag unter **[Akzeptierte Risiken](./accepted-risks.md)** (oder dokumentieren Sie einen Fehlalarm) und nennen Sie ein **Prüf- bzw. Ablaufdatum** in der PR-Beschreibung.
3. Schwächen Sie `trivy.yaml` **nicht** für einmalige Ausnahmen ab.

Bewusste Abweichungen auf Produktebene (getrennt von ignorierten CVEs) finden Sie unter **[Akzeptierte Risiken](./accepted-risks.md)**, darunter **[AR-005](./accepted-risks.md#ar-005-ci-lokales-trivy-schwachstellen-ohne-fix-blockieren-nicht)** (Schwachstellen ohne Fix blockieren die Pipeline nicht).

## Lokal nachvollziehen

**Pre-Commit (Dateisystem + Konfiguration, gleiches Abbruchkriterium für HIGH und CRITICAL wie in der CI):**

```bash
./tools/ci/trivy-pre-commit.sh
```

Dies läuft automatisch über `.husky/pre-commit` bei jedem Commit. Installieren Sie [Trivy](https://trivy.dev/latest/docs/installation/) vor Ihrem ersten Commit auf einem Rechner; Commits schlagen fehl, wenn `trivy` nicht im `PATH` liegt. Um alle Husky-Hooks für einen einzelnen Commit zu überspringen (sparsam verwenden): `git commit --no-verify`.

**Manuelle vollständige Scans:**

```bash
trivy fs . --config trivy.yaml --quiet
trivy config . --config trivy.yaml --quiet
trivy image ghcr.io/forepath/agenstra-manager-api:latest --config trivy.yaml --quiet
```

Nach dem lokalen Bauen der Images:

```bash
./tools/ci/trivy-scan-local-images.sh
./tools/ci/trivy-generate-image-sboms.sh
```

| Scan-Typ                       | Pre-Commit | CI für Pull Requests |
| ------------------------------ | ---------- | -------------------- |
| Dateisystem (`trivy fs`)       | Ja         | Ja                   |
| Konfiguration (`trivy config`) | Ja         | Ja                   |
| Container-Images               | Nein       | Ja (pro Build)       |

## Zusammenhang mit SBOM und Dependency Track

- **CycloneDX-SBOMs der Dienste** werden von Nx erzeugt (Target `sbom`).
- **CycloneDX-SBOMs der Container-Images** erzeugt Trivy nach dem Bauen der Images (`tools/ci/trivy-generate-image-sboms.sh`).
- **Pull Requests** laden die SBOM-Dateien der Dienste und Container als Artefakt `sbom-artifacts` hoch (eigene CycloneDX-Dateien pro Projekt bzw. Image, sofern gebaut).
- **Releases** veröffentlichen die SBOMs der Dienste und jede SBOM eines Container-Images einzeln in Dependency Track (`forepath/gh-upload-sbom@v2`) und kopieren alle Dateien unter `dist/sboms/` nach R2, siehe **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md#software-bill-of-materials-sbom)**.
- **Trivy**-Schwachstellenscans (PR) bilden das **CI-Gate** und sorgen für Sichtbarkeit in GitHub Security; die SBOM-Erzeugung nutzt die CycloneDX-Ausgabe von Trivy unabhängig von den SARIF-Scans.

## Weiterführende Dokumentation

- **[Sicherheitsübersicht](./README.md)**: Index der Sicherheitsdokumentation
- **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md)**: Offenlegungsprozess und SBOM-Pfade
