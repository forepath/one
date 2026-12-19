<!-- nav: Sicherheit -->

# Sicherheitsdokumentation

Dieser Abschnitt bündelt Informationen zu **Sicherheit, Compliance-bezogener Transparenz und Härtung** von Decabill: die Zuordnung zu den Dokumentationsthemen des **EU Cyber Resilience Act (CRA)** und des **BSI IT-Grundschutzes**, ein formales **Register akzeptierter Risiken**, die **Meldung von Schwachstellen**, **SBOM**-Artefakte sowie Verweise auf die **Umgebungsvariablen** für den Produktivbetrieb.

Informationen zur Offenlegung, zu unterstützten Versionen, SBOM-Pfaden und zugesagten Reaktionszeiten finden Sie unter **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md)**. Die maßgebliche öffentliche CVD-Richtlinie und das Meldeformular finden Sie unter **[Vulnerability Disclosure Policy](https://forepath.io/legal/vulnerability-disclosure)**. **Es gibt kein offizielles Bug-Bounty-Programm**; Prämien nach eigenem Ermessen kommen nur für gültige, manuell verifizierte Meldungen in Betracht. Eine kompakte Übersichtstabelle der Risiken enthält **[Akzeptierte Risiken](./accepted-risks.md)**.

## Übersicht

Decabill umfasst Browser, eine NestJS-Billing-API, Express-SSR-Frontends (Billing Console und Dokumentation), Hintergrund-Jobs auf Basis von Valkey sowie optionale Cloud-Bereitstellung für gebündelte Produkt-Stacks. Die Sicherheit stützt sich auf Authentifizierungsmodi, Mandanten-Guards, bereinigtes Logging, gezielt gewählte Content Security Policies, **gehärtete Container-Images** (Benutzer ohne Root-Rechte, keine Standard-Secrets in Images), die Verifizierung von Stripe-Webhooks und **dokumentierte** Restrisiken dort, wo Produkt- oder Bereitstellungsvorgaben dies erfordern.

## Aufbau der Dokumentation

### [Compliance und Standards](./compliance-and-standards.md)

Wie sich die öffentliche Dokumentation auf den **CRA** (Verordnung (EU) 2024/2847) und den **BSI IT-Grundschutz** bzw. die übliche **ISMS**-Praxis bezieht: erwartete Artefakte, Transparenzziele und eine grobe Zuordnung zum Produkt. **Nur zur Information**; für Konformität und Zertifizierung benötigen Sie eigene rechtliche Berater und Auditoren.

### [Akzeptierte Risiken (Register)](./accepted-risks.md)

Register **DR-001** bis **DR-005**: SSH-Konfiguration bei der Bereitstellung, Geltungsbereich des API-Schlüssels bei mandantenfähiger Abrechnung, Frontend-CSP, Auflösung der Authentifizierungsmethode im Backend und Trivy-Gating für CVEs ohne Fix. Enthält Akzeptanzdaten, Prüfintervalle, Gegenmaßnahmen und Wege zur Rücknahme.

### [Sicherheit der Container-Images](./container-images.md)

Laufzeitbenutzer (`decabill` / `node`) für `decabill-billing-api`, `decabill-billing-console-server` und `decabill-docs-server`.

### [Betriebliche Härtung](./operational-hardening.md)

Umgesetzte Maßnahmen: Härtung der Container-Images, Korrelations-IDs und Zugriffsprotokolle, Mandanten-Guard, Verhalten des Laufzeit-Proxys `/config`, CSP und `CSP_ENFORCE`, WebSocket-CORS, das Verhalten bei der Auflösung der Authentifizierung sowie Dokumentsignaturen (Schlüssel, öffentliche Signatur- und Prüfendpunkte, Token und Codes).

### [Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md)

Verantwortungsvolle Offenlegung (**kein Bug-Bounty-Programm**), Ablageort der CycloneDX-**SBOM** auf Decabill R2 (`decabill-*.cdx.json`) und Downloads unter **downloads.decabill.com**.

### [Sicherheitsscans in der CI (Trivy)](./ci-security-scanning.md)

Automatisierte **Trivy**-Scans bei Pull Requests; Befunde der Stufen HIGH und CRITICAL lassen das Gate scheitern (nur behebbare Befunde; siehe **[DR-005](./accepted-risks.md#dr-005-ci-lokales-trivy-schwachstellen-ohne-fix-blockieren-nicht)**).

## Konfigurationsreferenz

Einstellungen für die Bereitstellung Variable für Variable, darunter **`CONFIG_*`**, **`CSP_ENFORCE`**, **`TENANTS`**, **`TENANTS_ALLOW_DEFAULT`**, **`STATIC_API_KEY_TENANT_ID`** und die Stripe-Variablen, finden Sie unter **[Umgebungskonfiguration](../deployment/environment-configuration.md)**, in der **[Produktions-Checkliste](../deployment/production-checklist.md)** und im **[Betriebshandbuch](../deployment/operator-runbook.md)** (Checklisten zu Kapazität, laufendem Betrieb und Offenlegung).

## Weiterführende Dokumentation

- **[Bereitstellung](../deployment/README.md)**: Anleitungen für Docker und den Produktivbetrieb
- **[Betriebshandbuch](../deployment/operator-runbook.md)**: Checklisten für Installation, Betrieb und Offenlegung
- **[Architektur](../architecture/README.md)**: Vertrauensgrenzen und Komponenten
- **[Funktionen](../features/README.md)**: Produktfunktionen einschließlich Mandantenfähigkeit und Zahlungen

---

_Dieser Ordner dient der öffentlichen Transparenz. Ob der CRA und nationale Regelwerke anwendbar sind, hängt davon ab, wie die Software bereitgestellt und genutzt wird; siehe [Compliance und Standards](./compliance-and-standards.md)._
