<!-- nav: Sicherheitsscans in der CI -->

# Sicherheitsscans in der CI (Trivy)

Das Monorepo setzt [Trivy](https://trivy.dev/) in GitHub Actions ein, um Schwachstellen, Secrets und Fehlkonfigurationen in **allen Produkten einschließlich Decabill** automatisiert zu erkennen. Die Standardeinstellungen sind in `trivy.yaml` im Stammverzeichnis des Repositorys festgelegt.

## Was gescannt wird

| Scan                 | Zeitpunkt              | Umfang                                                                                                                                                                         |
| -------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Dateisystem**      | Bei jedem Pull Request | Abhängigkeiten (Lockfiles), Secrets, IaC und Fehlkonfigurationen im Repository                                                                                                 |
| **Konfiguration**    | Bei jedem Pull Request | Dockerfiles, Compose, GitHub Actions und zugehörige IaC                                                                                                                        |
| **Container-Images** | Pull-Request-CI        | `ghcr.io/forepath/*`-Images einschließlich **decabill-billing-api**, **decabill-billing-console-server** und **decabill-docs-server**, sofern sie auf dem Runner gebaut werden |

Für Dateisystem-Scans aktivierte Scanner: **vuln**, **secret**, **misconfig**.

## Workflows

| Workflow                                    | Jobs                                                                                                                         |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `.github/workflows/pull-request-checks.yml` | `trivy-filesystem`, `trivy-config` sowie Image-Scans nach jedem Container-Build-Job                                          |
| `.github/workflows/pull-request-checks.yml` | `secret-scan` (gitleaks auf den Commits des PR, `.gitleaks.toml`), `workflow-security` (zizmor bei Änderungen in `.github/`) |
| `.github/workflows/codeql.yml`              | `analyze` (CodeQL `security-extended`, JavaScript/TypeScript; Pull Requests, Pushes auf `main`, wöchentlich)                 |

Der Workflow `.github/workflows/release.yml` führt **keine** Trivy-Schwachstellenscans aus; die Scans bei Pull Requests bilden das CI-Gate vor dem Merge. Releases veröffentlichen **Nx-Service-SBOMs** und **Trivy-CycloneDX-SBOMs der Container-Images** in Dependency Track und im Decabill-R2-Bucket.

## Richtlinie zu Schweregraden

| Einstellung            | Wert                                                                                                                                                                                                                          |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pipeline scheitert** | HIGH, CRITICAL                                                                                                                                                                                                                |
| **Nur Bericht**        | MEDIUM, LOW (in SARIF sichtbar, sofern hochgeladen)                                                                                                                                                                           |
| **CVEs ohne Fix**      | Werden ignoriert (`vulnerability.ignore-unfixed: true`). Befunde ohne Fixed Version lassen das Gate nicht scheitern; siehe **[DR-005](./accepted-risks.md#dr-005-ci-lokales-trivy-schwachstellen-ohne-fix-blockieren-nicht)** |

## Ergebnisse einsehen

1. **GitHub Security → Code scanning alerts**, wenn Code Scanning für das Repository aktiviert ist.
2. **Artefakte des Workflow-Laufs**: SARIF-Dateien, die hochgeladen werden, wenn der Upload ins Code Scanning nicht verfügbar ist (Artefakte `trivy-sarif-*`).

Bei Pull Requests gibt es die SARIF-Kategorien `trivy-fs`, `trivy-config` und `trivy-images-*`.

## Bewertung und Ausnahmen

1. **Beheben hat Vorrang**: Aktualisieren Sie Abhängigkeiten, Basis-Images oder die Konfiguration.
2. **Dokumentiertes Ignorieren**: Öffnen Sie einen PR, der einen eingegrenzten Eintrag in `.trivyignore.yaml` ergänzt (`paths` oder `purls`, ein `statement` mit der Begründung und ein Prüfdatum `expired_at` höchstens sechs Monate in der Zukunft), verweisen Sie auf einen Eintrag unter **[Akzeptierte Risiken](./accepted-risks.md)** (oder dokumentieren Sie einen False Positive) und nennen Sie in der PR-Beschreibung ein **Prüf- bzw. Ablaufdatum**.
3. Schwächen Sie `trivy.yaml` **nicht** für einzelne Ausnahmen ab.

Bewusste Abweichungen auf Produktebene, darunter **[DR-005](./accepted-risks.md#dr-005-ci-lokales-trivy-schwachstellen-ohne-fix-blockieren-nicht)**, finden Sie unter **[Akzeptierte Risiken](./accepted-risks.md)**.

## Lokal nachvollziehen

**Pre-Commit (Dateisystem + Konfiguration, dasselbe Gate für HIGH und CRITICAL wie in der CI):**

```bash
./tools/ci/trivy-pre-commit.sh
```

Das Skript läuft über `.husky/pre-commit` automatisch bei jedem Commit. Installieren Sie [Trivy](https://trivy.dev/latest/docs/installation/) vor Ihrem ersten Commit auf einem Rechner.

**Manuelle vollständige Scans:**

```bash
trivy fs . --config trivy.yaml --quiet
trivy config . --config trivy.yaml --quiet
trivy image ghcr.io/forepath/decabill-billing-api:latest --config trivy.yaml --quiet
```

Nach dem lokalen Bauen der Decabill-Images:

```bash
./tools/ci/trivy-scan-local-images.sh
./tools/ci/trivy-generate-image-sboms.sh
```

| Scan-Typ                       | Pre-Commit | Pull-Request-CI |
| ------------------------------ | ---------- | --------------- |
| Dateisystem (`trivy fs`)       | Ja         | Ja              |
| Konfiguration (`trivy config`) | Ja         | Ja              |
| Container-Images               | Nein       | Ja (pro Build)  |

## Zusammenhang mit SBOM und Dependency Track

- **CycloneDX-SBOMs der Services** erzeugt Nx (Target `sbom`) für die Decabill-Projekte (`decabill-*.cdx.json`).
- **CycloneDX-SBOMs der Container-Images** erzeugt Trivy (`container-decabill-*.cdx.json`).
- **Pull Requests** laden die SBOM-Dateien als Artefakt `sbom-artifacts` hoch.
- **Releases** veröffentlichen in Dependency Track und kopieren die Dateien unter `dist/sboms/` in den **Decabill-R2-Bucket**. Siehe **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md#software-bill-of-materials-sbom)**.
- Die **Trivy**-Schwachstellenscans (PR) bilden das **CI-Gate**; die SBOM-Erzeugung nutzt die CycloneDX-Ausgabe von Trivy unabhängig von den SARIF-Scans.

## Weiterführende Dokumentation

- **[Sicherheitsübersicht](./README.md)**: Index der Sicherheitsdokumentation
- **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md)**: Offenlegungsprozess und SBOM-Pfade
- **[Sicherheit der Container-Images](./container-images.md)**: Namen und Härtung der Decabill-Images
