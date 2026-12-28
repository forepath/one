<!-- nav: Compliance und Standards -->

# Compliance und Standards (EU CRA und BSI IT-Grundschutz)

Diese Seite erläutert, welche **dokumentierten** Cybersicherheitsnachweise der **EU Cyber Resilience Act (CRA)** und der **BSI IT-Grundschutz** typischerweise erwarten und wie die öffentliche Dokumentation von **Decabill** **Transparenz** und die **Sorgfaltspflichten von Betreibern** unterstützen soll. Sie dient **nur zur Information** und ist keine Rechtsberatung. Konformität, CE-Kennzeichnung, organisatorische Zertifizierung und Prüfungsumfang müssen Sie für Ihre Rolle (Hersteller, Einführer, Betreiber oder Integrator) und Ihre Rechtsordnung mit qualifizierten Beratern klären.

## EU Cyber Resilience Act (CRA)

**Rechtsakt:** [Verordnung (EU) 2024/2847](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32024R2847) (CRA). Offizielle Zusammenfassung und FAQ: [Cyber Resilience Act](https://digital-strategy.ec.europa.eu/en/policies/cyber-resilience-act) (Europäische Kommission).

### Geltungsbereich und Open Source (Überblick)

Der CRA gilt für **Produkte mit digitalen Elementen**, wenn sie im Rahmen einer **Geschäftstätigkeit** **auf dem Unionsmarkt bereitgestellt** werden. Ob Decabill oder ein bestimmtes Derivat für Sie in den Geltungsbereich fällt, hängt von **Ihrem** Vertriebsmodell ab und nicht allein von dieser Dokumentation.

### Dokumentations- und Transparenzpflichten (Themen)

| Thema                                            | Was die Verordnung grundsätzlich erwartet                                                                                                                                                                                                               | Rolle der Decabill Dokumentation                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Risikobewertung**                              | Cybersicherheitsrisiken im Hinblick auf die bestimmungsgemäße und vernünftigerweise vorhersehbare Verwendung ermitteln und bewerten.                                                                                                                    | **[Betriebliche Härtung](./operational-hardening.md)** und **[Architektur](../architecture/README.md)** beschreiben Vertrauensgrenzen und Schutzmaßnahmen. **[Akzeptierte Risiken](./accepted-risks.md)** dokumentiert bewusst getragene Restrisiken und kompensierende Maßnahmen.                                                                           |
| **Technische Dokumentation**                     | Die Risikobewertung und die gewählten Mittel zur Erfüllung der **grundlegenden Cybersicherheitsanforderungen** (Anhang I) dokumentieren.                                                                                                                | Dieser Sicherheitsabschnitt, die Dokumentation zu Bereitstellung und Umgebung sowie das Risikoregister bilden die **öffentliche** technische Darstellung. Build-Pipelines und interne Aufzeichnungen können weitere Nachweise enthalten.                                                                                                                     |
| **Security by Design und by Default**            | Die Anforderungen aus Anhang I umsetzen (Härtung, Vertraulichkeit und Integrität von Daten, begrenzte Angriffsfläche).                                                                                                                                  | **[Betriebliche Härtung](./operational-hardening.md)**, **[Sicherheit der Container-Images](./container-images.md)**, die **[Produktions-Checkliste](../deployment/production-checklist.md)** und die **[Umgebungskonfiguration](../deployment/environment-configuration.md)** beschreiben die Schutzmaßnahmen für den Produktivbetrieb.                     |
| **Umgang mit Schwachstellen**                    | Prozesse einrichten, um Schwachstellen zu erkennen und **unverzüglich** zu beheben; **Sicherheitsupdates** bereitstellen.                                                                                                                               | **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md)** beschreibt die koordinierte Offenlegung, unterstützte Versionen und zugesagte Reaktionszeiten. Maßgebliche öffentliche CVD-Richtlinie: [forepath.io/legal/vulnerability-disclosure](https://forepath.io/legal/vulnerability-disclosure).                               |
| **Koordinierte Offenlegung von Schwachstellen**  | Eine CVD-Richtlinie einführen und durchsetzen. Eine Kontaktadresse für Meldungen angeben (Anhang I Teil II Nr. 5 und 6). Aktiv ausgenutzte Schwachstellen und schwerwiegende Vorfälle nach Artikel 14 melden.                                           | Öffentliche VDP und Meldeformular. `security.txt` auf decabill.com. E-Mail an soc@forepath.io. Meldungen nach Artikel 14 laufen über ein internes Runbook des Herstellers und werden hier nicht veröffentlicht.                                                                                                                                              |
| **Supportzeitraum und Aufbewahrung von Updates** | Einen Supportzeitraum angeben (wo vorgeschrieben mindestens fünf Jahre) und Sicherheitsupdates mindestens zehn Jahre oder für die Dauer des Supportzeitraums verfügbar halten, je nachdem, welcher Zeitraum länger ist (Anhang I Teil I und Anhang II). | Angegeben unter **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md#unterstützte-versionen-und-sicherheitsupdates)**. Die Versionslinie 6.x wird bis **Dezember 2031** unterstützt, also 5 Jahre ab `v6.0.0` (veröffentlicht im Dezember 2026). Der Support für 2.x bis 5.x endete mit diesem Release als einmalige Ausnahme. |
| **Informationen für den Nutzer (Anhang II)**     | Anleitungen bereitstellen, mit denen Nutzer das Produkt sicher **installieren, betreiben und warten** können.                                                                                                                                           | **[Erste Schritte](../getting-started.md)**, **[Bereitstellung](../deployment/README.md)**, **[Umgebungskonfiguration](../deployment/environment-configuration.md)** und **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md)** unterstützen das Verständnis der Betreiber.                                                   |
| **Konformitätsbewertung**                        | Vor dem Inverkehrbringen die anwendbare **Konformitätsbewertung** abschließen, sofern das Produkt in den Geltungsbereich fällt.                                                                                                                         | Wird hier nicht zugesichert. Betreiber integrieren Decabill in ihre eigenen Systeme; **Ihre** Konformitätsstrategie kann dieses Produkt mit Infrastruktur und Diensten kombinieren.                                                                                                                                                                          |

### Zeitplan der Anwendung (CRA)

Der CRA ist am 10. Dezember 2024 **in Kraft getreten**. Viele operative Bestimmungen gelten **vollständig ab dem 11. Dezember 2027**. Die für Ihre Rolle maßgeblichen Termine entnehmen Sie dem Text im Amtsblatt und den Leitlinien der Kommission.

## BSI IT-Grundschutz

**Kontext:** Der [IT-Grundschutz](https://www.bsi.bund.de/EN/Themen/Unternehmen-und-Organisationen/Standards-und-Zertifizierung/IT-Grundschutz/it-grundschutz_node.html) des Bundesamts für Sicherheit in der Informationstechnik (BSI) bietet eine strukturierte Methode für das **Informationssicherheitsmanagement** in Organisationen. **Die Decabill Dokumentation ersetzt kein** organisatorisches **Sicherheitskonzept** und keine **IT-Grundschutz-Prüfung** für Ihr Unternehmen.

### Erwartungen an die Dokumentation (Themen)

| Thema                                      | Typische Erwartung                                                                                 | Wie die Decabill Dokumentation dies unterstützt                                                                                                                                                          |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sicherheitskonzept und Geltungsbereich** | Schutzgegenstand, Grenzen und Rollen beschreiben.                                                  | **[Systemübersicht](../architecture/system-overview.md)** und **[Architektur](../architecture/README.md)**.                                                                                              |
| **Schutzbedarf und Risikobehandlung**      | Den Schutzbedarf einstufen; Risiken mit Begründung und Verantwortlichen behandeln.                 | **[Akzeptierte Risiken](./accepted-risks.md)** enthält **ausdrückliche Akzeptanz**, **Verantwortliche**, **Daten**, **Prüfintervalle** und **kompensierende Maßnahmen**.                                 |
| **Erfüllung der Anforderungen**            | Die Erfüllung festhalten und Abweichungen begründen.                                               | Die Einträge zu akzeptierten Risiken dokumentieren **Abweichungen** mit **Gegenmaßnahmen** und **Prüfterminen**. **[Betriebliche Härtung](./operational-hardening.md)** nennt die umgesetzten Maßnahmen. |
| **Betriebliche Maßnahmen**                 | Logging, Konfigurationsmanagement, Behandlung von Sicherheitsvorfällen und Lieferantenbeziehungen. | **[Betriebliche Härtung](./operational-hardening.md)**, **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md)**, Bereitstellungsanleitungen.                               |

Eine formale IT-Grundschutz-Zertifizierung erfordert **organisatorische** Prozesse; diese **offene**, ursprünglich englischsprachige Dokumentation zielt auf **weltweite** Transparenz und die Sorgfaltspflichten gegenüber **Lieferanten** ab.

## Vertrauensgrenzen (Zusammenfassung)

1. **Browser** zum **Express-Frontend** (Billing Console oder Dokumentation) zur **Billing-Manager-API** (`/api`).
2. **Browser** zum **Billing-WebSocket** (Namespace `/billing`) für den Dashboard-Status (nur bei interaktiver Authentifizierung; Clients mit API-Schlüssel erhalten keine Dashboard-Streams).
3. **Billing Manager** zu **Stripe** für Zahlungen und Webhooks.
4. **Billing Manager** zu den **APIs der Cloud-Provider** (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) und per **SSH** für die Bereitstellung (siehe **DR-001** unter **[Akzeptierte Risiken](./accepted-risks.md)**).
5. **Worker-Prozesse** zu **Valkey**, **Postgres**, **SMTP** und externen APIs während der Hintergrund-Jobs.

Details: **[Sicherheit der Container-Images](./container-images.md)**, **[Betriebliche Härtung](./operational-hardening.md)**.

## Weiterführende Dokumentation

- **[Akzeptierte Risiken](./accepted-risks.md)**: Dokumentierte Restrisiken und Gegenmaßnahmen
- **[Betriebliche Härtung](./operational-hardening.md)**: Umgesetzte Maßnahmen und Hinweise für Betreiber
- **[Sicherheit der Container-Images](./container-images.md)**: Benutzer ohne Root-Rechte, Bind-Mounts und sudo-Richtlinie
- **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md)**: Offenlegungsprozess und SBOM-Pfade
- **[Umgebungskonfiguration](../deployment/environment-configuration.md)**: Sicherheitsrelevante Umgebungsvariablen

---

_Für die Auslegung regulatorischer Vorgaben und Konformitätsentscheidungen wenden Sie sich an qualifizierte Rechts- und Compliance-Berater._
