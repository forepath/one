<!-- nav: Sicherheit -->

# Sicherheitsdokumentation

Dieser Abschnitt bündelt Informationen zu **Sicherheit, compliance-orientierter Transparenz und Härtung** von Agenstra: die Zuordnung zu den Dokumentationsthemen des **EU Cyber Resilience Act (CRA)** und des **BSI IT-Grundschutz**, ein formales **Register akzeptierter Risiken**, die **Meldung von Schwachstellen**, Artefakte zu **SBOM** und **Desktop-Integrität** sowie Verweise auf **Umgebungsvariablen** für den Produktivbetrieb.

Informationen zu Offenlegung, unterstützten Versionen, SBOM-Pfaden und zugesagten Reaktionszeiten finden Sie unter **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md)**. Maßgebliche öffentliche CVD-Richtlinie und Meldeformular: **[Vulnerability Disclosure Policy](https://forepath.io/legal/vulnerability-disclosure)**. **Es gibt kein offizielles Bug-Bounty-Programm**; Belohnungen nach eigenem Ermessen kommen nur für gültige, manuell bestätigte Meldungen in Frage. Eine kompakte Übersichtstabelle der Risiken finden Sie unter **[Akzeptierte Risiken](./accepted-risks.md)**. Dieselbe Melderichtlinie ist außerdem im Stammverzeichnis des Repositorys als Datei `SECURITY.md` veröffentlicht (zum Beispiel im Security-Tab von GitHub).

## Übersicht

Agenstra umfasst Browser, mehrere NestJS-Backends, Express-Frontends, eine optionale Electron-Distribution und vom Kunden kontrollierte entfernte Endpunkte. Die Sicherheit wird durchgesetzt über Authentifizierungsmodi, SSRF-Schutzmechanismen, bereinigtes Logging, gezielt gewählte Content Security Policies, **gehärtete Container-Images** (Benutzer ohne Root-Rechte, keine Standard-Secrets in Images, Zugriff auf den Docker-Socket mit minimalen Rechten) sowie **dokumentierte** Restrisiken, wo Produkt- oder Bereitstellungsvorgaben dies erfordern.

## Aufbau der Dokumentation

### [Compliance und Standards](./compliance-and-standards.md)

Wie sich die öffentliche Dokumentation auf den **CRA** (Verordnung (EU) 2024/2847) und den **BSI IT-Grundschutz** bzw. die übliche **ISMS**-Praxis bezieht: erwartete Artefakte, Transparenzziele und eine grobe Zuordnung zum Produkt. **Nur zur Information**; für Konformität und Zertifizierung benötigen Sie eigene Rechts- und Prüfungsberater.

### [Akzeptierte Risiken (Register)](./accepted-risks.md)

Register **AR-001** bis **AR-005**: Signierung und Update-Verhalten der nativen Desktop-Anwendung, Frontend-CSP, Auflösung der Authentifizierungsmethode im Backend, Richtlinie für das Öffnen von Fenstern in Electron sowie Trivy-Gating für CVEs ohne Fix. Enthält Akzeptanzdaten, Prüfrhythmus, Gegenmaßnahmen und Wege zur Rücknahme.

### [Sicherheit der Container-Images](./container-images.md)

Laufzeitbenutzer (`agenstra` / `node`), Bind-Mounts der Agenten unter `/opt/agents` und Entrypoints, die Rechte abgeben (kein `sudo` / sudoers).

### [Betriebliche Härtung](./operational-hardening.md)

Umgesetzte Maßnahmen: **Härtung der Container-Images**, Korrelations-IDs und Zugriffslogs, Erlaubnislisten für Client-Endpunkte und DNS-Prüfungen, Verhalten des Laufzeit-Proxys für `/config`, Entfernen von Headern im HTTP-Proxy, CSP und `CSP_ENFORCE`, WebSocket-CORS sowie das Verhalten bei der Auflösung der Authentifizierung.

### [Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md)

Verantwortungsvolle Offenlegung (Kontakt und Ablauf, **kein Bug-Bounty**), Speicherort der CycloneDX-**SBOM** und **Integrität der Desktop-Releases** (`SHA256SUMS`, `integrity-manifest.json`).

### [Sicherheitsscans in der CI (Trivy)](./ci-security-scanning.md)

Automatisierte **Trivy**-Scans bei Pull Requests (Dateisystem, IaC/Konfiguration, Container-Images); Upload als SARIF in GitHub Security; Abbruch bei HIGH und CRITICAL (nur behebbare Befunde; siehe **[AR-005](./accepted-risks.md#ar-005-ci-lokales-trivy-schwachstellen-ohne-fix-blockieren-nicht)**). Der Pre-Commit-Hook führt Dateisystem- und Konfigurationsscans lokal aus.

## Konfigurationsreferenz

Einstellungen für die Bereitstellung Variable für Variable, darunter **`CLIENT_ENDPOINT_*`**, **`CONFIG_*`**, **`CSP_ENFORCE`** und die Authentifizierungsvariablen, finden Sie unter **[Umgebungskonfiguration](../deployment/environment-configuration.md)**, **[Produktions-Checkliste](../deployment/production-checklist.md)** und **[Betriebshandbuch](../deployment/operator-runbook.md)** (Checklisten zu Kapazität, laufendem Betrieb und Offenlegung).

## Weiterführende Dokumentation

- **[Architektur](../architecture/README.md)**: Vertrauensgrenzen und Rollen der Komponenten
- **[Funktion Authentifizierung](../features/authentication.md)**: Authentifizierungsabläufe für Benutzer
- **[Bereitstellung](../deployment/README.md)**: Anleitungen für Docker und den Produktivbetrieb
- **[Betriebshandbuch](../deployment/operator-runbook.md)**: Checklisten für Installation, Betrieb und Offenlegung

---

_Dieser Ordner wird zur öffentlichen Transparenz gepflegt. Ob der CRA und nationale Regelwerke anwendbar sind, hängt davon ab, wie die Software bereitgestellt und genutzt wird; siehe [Compliance und Standards](./compliance-and-standards.md)._
