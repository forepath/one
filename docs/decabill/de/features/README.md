<!-- nav: Funktionen -->

# Dokumentation der Funktionen

Dieser Abschnitt dokumentiert ausführlich alle Funktionen des Abrechnungsprodukts Decabill.

## Übersicht

Decabill bietet alle Funktionen für Abonnementabrechnung, Rechnungsstellung, Zahlungen und optional die Bereitstellung von Infrastruktur:

- **Authentifizierung** OIDC, SAML 2.0, integrierte Benutzerkonten mit JWT oder statischer API-Schlüssel
- **Mandantenfähigkeit** Daten pro Mandant über den Header `X-Tenant` und konfigurierbare Mandanten-Frontends
- **Nummernkreise** Gemeinsame oder mandantenbezogene Nummernkreise für Rechnungen, Abonnements und DATEV-Debitorennummern
- **Abonnements** Tarife bestellen, kündigen und fortsetzen, optional mit Cloud-Bereitstellung
- **Nutzungszähler** Zählerkatalog pro Mandant, der Tarifen und Add-ons zugeordnet werden kann, mit nutzungsbasierter Abrechnung je Zuordnung
- **Vorauszahlung und jährliches Intervall** Im Voraus berechnete Periodenentgelte und das Abrechnungsintervall `year`
- **Rechnungen** ZUGFeRD-PDFs, offene Posten, Sammlung bis zum Abrechnungstag und Stripe Checkout
- **Angebote** Angebotsentwürfe durch Admins, Annahme bzw. Ablehnung durch Kunden, Umsetzung in Abonnements, Projekte und Rechnungen
- **Servicetypen und Tarife** Von Admins gepflegter Katalog mit Provider-Schemas und Preisen
- **Abrechnungsverwaltung** Manuelle Rechnungen, Kundenprofile, Kennzahlen, „Jetzt abrechnen“ und Datei-Explorer für Admins
- **[Admin-Übersicht](./admin-overview.md)** Dashboard mit den wichtigsten Kennzahlen eines Mandanten, bei Mandanten mit globaler Ansicht auch mit anderen Mandanten und zusammengefassten Werten
- **[Postversand](./postal-delivery.md)** Rechnungen, Gutschriften und Angebote als physische Briefe über Pingen (oder einen Plugin-Provider) versenden, mit Webhooks zum Briefstatus
- **[Spooler](./spooler.md)** Dokumentversand und Ausdrucke im Hintergrund mit Wiederholungsversuchen, erneutem Ausführen / Abbrechen und Datei-Downloads
- **[Dokumente und E-Signaturen](./documents-and-signatures.md)** Verträge und andere Dokumente aus versionierten Vorlagen und Bausteinen oder hochgeladenen PDFs, unterzeichnet von Mitarbeitern, Kunden und externen Unterzeichnern, versiegelt mit Protokollseiten und öffentlich prüfbar
- **[Dokumentsprachen](./document-languages.md)** Jedes PDF und jede E-Mail in der Sprache des Empfängers (Englisch, Deutsch), bei jedem ausgestellten Datensatz eingefroren
- **[Mahnwesen und Inkasso](./dunning.md)** Nummerierte Mahnungen mit gesetzlichen Verzugszinsen, Übergabe an ein Inkassounternehmen, Bestellsperre und Sperrung von Leistungen
- **[Aufgabenzentrale](./action-center.md)** Live-Seitenleiste mit Aufgaben für Admins und Manager: nicht versendete Dokumente, überfällige Posten, unvollständige Profile, Buchungen und Einrichtungsvorschläge, mit Stummschaltung
- **[Benachrichtigungen](./notifications.md)** Toasts für jedes Ergebnis und Live-Ereignis, eine Benachrichtigungszentrale hinter der Glocke (nur im Tab), optionale Desktop-Benachrichtigungen und Kundenereignisse für das Personal
- **[MCP-Server](./mcp-server.md)** Eingebauter MCP-Server: KI-Clients wie Claude oder Cursor arbeiten mit den Rechten eines Zugriffstokens, mit Zugriffsregeln und Aktivitätsliste für Administratoren
- **[Schnellsuche](./quick-search.md)** Eine Suche in der oberen Leiste für Seiten, Dienste und Einträge, im Kundenbereich und in der Administration
- **Kundenprofile** Abrechnungsdaten, die Kunden selbst oder Admins pflegen und die für Bestellungen erforderlich sind
- **[Mitarbeiterprofile](./employee-profiles.md)** Nur für Admins sichtbare Personaldaten von Admins und Managern mit `EMP-`-Nummern, im Admin-Modus in der oberen Leiste angezeigt, mit einer Detailseite zu den Datensätzen und dem Konto des Mitarbeiters
- **Umsatzsteuerliche Behandlung** EU-Modi für den Leistungsort, Prüfung der USt-IdNr. über VIES, OSS-Schwelle, Reverse Charge
- **[Profil-Vertrauensscore](./customer-trust-score.md)** Nur für Admins sichtbare Ampelbewertung des Vertrauens in Kunden-, Lieferanten- und Mitarbeiterprofilen
- **Dashboard und Serversteuerung** Übersicht der Abonnements mit Aktionen zum Starten, Stoppen und Neustarten
- **Echtzeitstatus** WebSocket-Stream im Dashboard für den Status bereitgestellter Server
- **Nachbestellungen** Anfragen in die Warteschlange stellen und erneut versuchen, wenn der Provider keine Kapazität hat
- **Öffentlicher Widerruf** Gesetzlicher Widerruf ohne Anmeldung unter `/withdrawal`
- **Zahlungsabwicklung** Stripe Checkout und Zahlungsstatus über Webhooks
- **Dynamische Provider-Plugins** Zahlungsanbieter und Provider-Metadaten der Abrechnungsoberfläche zur Laufzeit erweitern
- **Server-Bereitstellung** Bereitstellung gebündelter Produkt-Stacks per Cloud-init für geeignete Tarife
- **[Betriebssystemwahl durch Kunden](./customer-os-image-selection.md)** Betriebssystem-Image je Bestellung: Standard im Tarif, Kundenwahl aus erlaubten Images, Kompatibilität von Skripten, Add-ons und Stacks
- **[DNS](./dns-manager.md)** DNS-Zonen über austauschbare DNS-Provider, die Hostnamen-Zone der Services und das Add-on DNS für Einträge der Kunden
- **[Domains](./domains.md)** Domains über OpenSRS, Dynadot, ResellerInterface und Cloudflare Registrar: registrieren, übertragen, verbinden, verlängern, mit einem Abonnement je Domain
- **[Container](./container-manager.md)** Docker-Ressourcen, Compose-Projekte, Limits, Logs und Aktionen eines Services; Docker-Swarms über mehrere Server
- **[Antivirus](./antivirus.md)** ClamAV auf dem Server: Signaturdatenbank, Scans auf Abruf und nach Zeitplan, Quarantäne
- **[Updates](./update-manager.md)** Paketverwaltungen des Servers: ausstehende Updates, Upgrades, Sperren, automatische Updates und Neustarts
- **[Netzwerk](./network-manager.md)** Firewall-Regeln, IDS / IPS (Fail2Ban), Vorlagen für mehrere Dienste, Schnittstellen, Adressen, Routen und NAT des Servers mit automatischem Zurücksetzen
- **[Interconnect](./interconnect.md)** Private Netze über die Server und Geräte eines Kunden: WireGuard-Mesh oder Hub and Spoke, dynamisches Routing, Peering zwischen Kunden
- **[Application Store](./application-store.md)** Fertige Anwendungen aus signierten Vorlagen-Repositories: erzeugte Geheimnisse, Hostnamen, Ports, Abhängigkeiten, Updates mit Wiederherstellung
- **[Backups](./backups.md)** Verschlüsselte nächtliche Backups auf eigenen Speicher des Kunden (S3, SFTP, FTPS, FTP, WebDAV) mit Wiederherstellung
- **[Alarme](./alerts.md)** Alarme auf Serverwerte, Verbrauch und Zustände von Add-ons per E-Mail, Webhook, Slack, Discord und Microsoft Teams
- **[Service-Metriken](./service-metrics.md)** Standarddiagramme von Providern und Add-ons im Abschnitt Monitoring eines Services
- **[Node-Agent](./node-agent.md)** Agent auf bereitgestellten Servern: Skripte und spätere Vorgänge über eine ausgehende, Ende-zu-Ende verschlüsselte Verbindung statt cloud-init und SSH
- **Skripte** Von Admins gepflegte Docker-Vorlagen für die Serviceart „custom“
- **Projekte** Arbeitsverfolgung für zugeordnete Kunden mit CRUD für Admins und abrechenbarer Zeit
- **Projekt-Board** Live-Ticket-Board mit Swimlanes und WebSocket-Updates
- **[Buchhaltung](./accounting.md)** Doppelte Buchführung nach nationalem Standard, Import und Abgleich von Bank- und Zahlungsanbieter-Auszügen, Umsatzsteuer-Voranmeldungen, Abschlüsse, Anlagen, Exporte für DATEV / GoBD / FEC / SAF-T
- **[Fahrzeuge und Fahrtenbuch](./vehicles.md)** Fuhrpark-Stammdaten, steuerkonformes Fahrtenbuch mit OpenStreetMap-Routen, GPX / Telematik, abrechenbare Projektfahrten („Aufwand abrechnen“), Tank- und Ladebuchungen, Wartung, Führerscheinkontrollen und Unfallmanagement mit Fotos
- **[Kostenrechnung](./cost-accounting.md)** Kostenstellen mit Hierarchie, Vorgabekette, Budgets, Umbuchungen und Umlageschlüsseln; nur intern, Export an DATEV als KOST1
- **[Mehrwährungsfähigkeit](./multi-currency.md)** Abrechnungswährung des Kunden, explizite oder aus EZB-Kursen abgeleitete Preise pro Währung, festgeschriebene Abonnementpreise, Rechnungen pro Währung, umgerechnete Berichte, Wechselkurse und ein Währungsumschalter auf den Landingpages (standardmäßig EUR)
- **[E-Rechnungsformate](./e-invoice-formats.md)** Factur-X-Profile, XRechnung (CII/UBL), Peppol BIS 3.0 und UBL EN 16931 als Standard des Rechnungsstellers oder pro Kunde
- **[Lager](./inventory.md)** Lager, Lagerfächer, Artikel mit Barcodes, signierte Bewegungsbelege und Entnahmeanforderungen aus Angeboten, Rechnungen und Abonnements
- **[Shop und Bestellungen](./shop-and-orders.md)** Einmalige Tarife, Shop-Artikel mit Bildern, Artikelbestellungen, Lieferadressen, Bestandsreservierungen mit Mindestbestand, Leihanfragen und Auftragsbestätigung
- **[Warenkorb und Kasse](./cart-and-checkout.md)** Kontogebundener Warenkorb für Artikel und Tarife, ein Checkout mit einer einzigen rechtlichen Zustimmung, Aktionscodes pro Position, feste Nachbestellungsregel, Teilerfolg
- **[Versandkosten](./shipping-costs.md)** Versandzonen mit Gewichtsstaffeln und Schwellen für kostenlosen Versand, berechnet auf Warenbestellungen und Tarife mit Warenversand (die Umsatzsteuer folgt der Ware), eigenes Erlöskonto, Erstattung bei Widerruf, Frachtkosten pro Sendung für die Kostenrechnung
- **[Sendungen](./shipments.md)** Einfache Sendungsverfolgung: entnommene Artikel gruppiert nach Kunde und Ziel, Versanddienstleister und Sendungsnummer, Kundenansicht mit Tracking-Links
- **[Ticket-Anhänge](./ticket-attachments.md)** Hochladen, Auflisten, Herunterladen und Einbindung in den Datei-Explorer für Dateien an Projekttickets
- **OpenTelemetry** Optionale Prometheus-Metriken und OTLP-Export (standardmäßig deaktiviert)

## Funktionen

### [Authentifizierung](./authentication.md)

Mehrere Authentifizierungsmethoden mit konfigurierbarer Benutzerregistrierung. Unterstützt API-Schlüssel, OIDC, SAML 2.0 und integrierte Benutzerkonten mit JWT.

**Wichtigste Funktionen**:

- Statischer API-Schlüssel für Automatisierung und Bereitstellungen mit nur einem Betreiber
- OIDC (beliebiger Provider, z. B. Keycloak) oder SAML 2.0 für Enterprise-SSO
- Integrierte Benutzerregistrierung mit E-Mail-Bestätigung
- Zurücksetzen des Passworts mit 6-stelligen alphanumerischen Codes
- Benutzerverwaltung für Admins und optional deaktivierbare Registrierung

### [Mandantenfähigkeit](./multi-tenancy.md)

Trennen Sie Abrechnungsdaten pro Mandant, während sich alle Mandanten eine Billing-Manager-Bereitstellung teilen. Dieselbe E-Mail-Adresse kann sich in jedem Mandanten separat registrieren.

**Wichtigste Funktionen**:

- Header `X-Tenant` bei HTTP- und WebSocket-Requests
- Erlaubnisliste über die Umgebungsvariable `TENANTS`
- `TENANTS_ALLOW_DEFAULT=false`, um den impliziten Mandanten `default` auszuschließen
- Stripe-Rücksprung-URLs pro Mandant über `TENANT_FRONTEND_URLS`
- Optional `STATIC_API_KEY_TENANT_ID`, um die Authentifizierung per API-Schlüssel an einen Mandanten zu binden

### [Nummernkreise](./numbering.md)

Gemeinsame (Standard) oder mandantenbezogene Nummernkreise für Rechnungs-, Abonnement-, Kunden- und DATEV-Debitorennummern über `TENANTS_SHARED_NUMBERS`. Hostnamen bleiben global eindeutig.

**Wichtigste Funktionen**:

- Standardmäßig gemeinsame Nummernkreise für eine einfachere Eindeutigkeit gegenüber Behörden
- `TENANTS_SHARED_NUMBERS=false` für getrennte Nummern pro Mandant
- Webhook `datev.debtor_range_exhausted`, wenn DATEV-Debitorenbereiche erschöpft sind

### [Abonnements](./subscriptions.md)

Bestellen Sie Tarife, verwalten Sie den Lebenszyklus (Kündigen, Fortsetzen) und stellen Sie Cloud-Instanzen bereit, wenn der Tarif Infrastruktur enthält. Optionale Aktionscodes lassen sich beim Checkout prüfen und für das neue Abonnement einlösen.

**Wichtigste Funktionen**:

- Anlegen von Abonnements mit Verfügbarkeitsprüfung und Validierung der Provider-Konfiguration
- Optionaler `promotionCode` bei der Bestellung (wird vor dem Absenden geprüft)
- Kündigen und Fortsetzen mit Wirksamkeitsdatum (`cancel_scheduled` im Unterschied zur endgültigen Kündigung)
- [Konfigurationsänderung](./subscription-config-change.md) während der Laufzeit (Up- und Downgrade des Servertyps sowie Hinzufügen und Entfernen von Add-ons)
- Abonnementpositionen mit Bereitstellungsstatus und Reservierung des Hostnamens
- Nutzungsdatensätze für nutzungsbasierte Preise (nur nachträglich abgerechnete Tarife)

### [Nutzungszähler](./usage-meters.md)

Wiederverwendbare Zähler pro Mandant, die Tarifen und Add-ons zugeordnet werden, optional mit abweichendem Stückpreis und abweichender Inklusivnutzung. Die Nutzung wird pro Zuordnung erfasst und in separaten Rechnungspositionen abgerechnet.

**Wichtigste Funktionen**:

- CRUD für den Zählerkatalog (Aggregatoren `max` / `min` / `avg` / `first` / `last`)
- Zuordnungen zu Tarifen und Add-ons mit zusammengeführten Preisen (Coalesce) und Inklusivnutzung
- Erfassung pro Zuordnung und CRUD für Zählereinträge durch Admins
- Separate Rechnungspositionen pro Tarif- bzw. Add-on-Zuordnung; Rückfall auf den bisherigen Payload, wenn keine Zähler vorhanden sind

### [Konfigurationsänderung von Abonnements](./subscription-config-change.md)

Ändern Sie die Konfiguration eines aktiven Abonnements: Größenänderung des Servertyps im laufenden Betrieb sowie Hinzufügen und Entfernen von Add-ons, mit anteiliger Abrechnung und asynchroner Verarbeitung über BullMQ.

### [Automatische tägliche Preisneuberechnung](./automatic-price-recalculation.md)

Optionale nächtliche Aktualisierung der Katalogpreise von Tarifen beim Provider, mit anteiliger Abrechnung der Abonnements, Neustart der gesetzlichen Widerrufsfrist und einer zusammengefassten E-Mail an den Kunden.

### [Vorauszahlung und jährliches Intervall](./advance-billing-and-yearly-interval.md)

Tarif-Flag `billInAdvance` für im Voraus berechnete Periodenentgelte, Abrechnungsintervall `year`, Behandlung nicht abgerechneter und bereits in Rechnung gestellter Vorauszahlungen beim Widerruf sowie zugehörige Webhook- und E-Mail-Ereignisse.

### [Aktionen](./promotions.md)

Aktionscodes pro Mandant mit festen Rabatten, kostenlosen Tagen oder kostenlosen Abrechnungsperioden. Kunden prüfen und lösen die Codes unter `/promotions` oder beim Checkout eines Abonnements ein; die Vorteile werden bei der Rechnungserstellung automatisch angewendet.

### [Kundenangebote](./offers.md)

Von Admins erstellte Angebotsentwürfe mit Standard-, Projektvorlagen- und Tarifvorlagenpositionen. Beim Archivieren erhält der Kunde ein nummeriertes PDF; bei Annahme entstehen Abonnements, Projekte und Rechnungen gemäß den Regeln der jeweiligen Position.

**Wichtigste Funktionen**:

- CRUD für Entwürfe, Archivieren, Zurückziehen und Pipeline-Statistik in der Admin-Console
- Bereiche für offene Angebote und Verlauf beim Kunden mit Annahme, Ablehnung und PDF-Download
- Listensuche über OpenSearch mit PostgreSQL als Rückfallebene
- Webhooks und E-Mails beim Archivieren und bei der Annahme; Ablauf und geplante Umsetzung über BullMQ

### [Zahlungs- und Lieferbedingungen](./document-terms.md)

Zahlungsbedingungen (zahlbar innerhalb von N Tagen) und Lieferbedingungen (Incoterms® 2020 oder freier Text) pro Tarif, Angebot und manueller Rechnung, mit einem Standardwert aus der Umgebung. Sie werden bei Ausstellung bzw. Archivierung festgeschrieben, auf den PDFs gedruckt und in das XML der E-Rechnung eingebettet.

### [Dokumentnotizen](./document-notes.md)

Optionale Freitextnotizen auf manuellen Rechnungen und Projektrechnungen, Gutschriften und Angeboten. Sie werden auf den PDFs gedruckt und als Rechnungshinweis nach EN 16931 (BT-22) eingebettet.

### [Kunden-Cloud-Konten](./customer-cloud-accounts.md)

Kunden betreiben Dienste in ihren eigenen Cloud-Anbieter-Konten (zum Beispiel im eigenen Hetzner-Projekt): nur schreibbare, geprüfte Zugangsdaten je Konto und Diensttyp, Tarifmodi verboten, optional oder Pflicht, ein Kunden-Cloud-Preisset für Tarife, Add-ons und Zähler in jeder Währung, Kontowahl bei Bestellungen und Angeboten, strikte Zugangsdaten für jeden Anbieteraufruf.

### [Kundenreferenzen](./customer-references.md)

Die eigenen Referenzen des Kunden (Bestellung, Vertrag, Projekt, Käuferreferenz) vom Angebot oder Checkout über Auftragsbestätigungen, Abonnements, Projekte und Rechnungen bis in die PDFs und die E-Rechnung (BT-13 / BT-12 / BT-11 / BT-10), mit wiederverwendbarem Register und archivierten Referenzdokumenten wie der unterschriebenen Bestellung.

### [Dokument-Branding](./document-branding.md)

Logo und Markenfarbe auf erzeugten PDFs (Rechnungen, Gutschriften, Angebote, Aufwandsberichte, Lagerbewegungsbelege), festgelegt pro Mandant, für alle Mandanten oder über die Umgebung.

### [Dokumente und E-Signaturen](./documents-and-signatures.md)

Zu unterzeichnende Dokumente mit Parteien, Rollen und Signaturreihenfolge, im Editor aus versionierten Bausteinen und Vorlagen verfasst oder als PDF hochgeladen. Unterzeichner bestätigen per Step-up oder per E-Mail gesendetem Code; der Abschluss stempelt die Unterschriften ein, hängt Protokollseiten an und bettet je Unterzeichner eine PAdES-Signatur sowie das Plattformsiegel des Mandanten ein.

**Wichtigste Funktionen**:

- Bausteine und Vorlagen mit unveränderlichen veröffentlichten Versionen, einer Variante je Sprache und archivierten Mustern
- Mitarbeiter, Kunden (Weiterleitungsgruppe `documents`) und externe Unterzeichner über Link und Code; elektronische oder Papierunterschriften
- Erinnerungen, Ablauf, Ablehnen, Zurückziehen, Ersetzen; öffentliche Seite `/verify`; Zustellung und Druck über den Spooler; Webhooks und Aufgaben in der Aufgabenzentrale

### [Dokumentsprachen](./document-languages.md)

An Empfänger gerichtete PDFs und E-Mails auf Englisch oder Deutsch: Profilsprache, sonst die Standardsprache des Mandanten `BILLING_DEFAULT_LANGUAGE`, sonst Englisch. Die Sprache wird bei jedem ausgestellten Datensatz eingefroren; Vorlagen und Bausteine sind die einzigen mehrsprachigen Artefakte.

### [Rechnungen](./invoices.md)

Rechnungen ausstellen, in der Vorschau anzeigen, herunterladen, stornieren und bezahlen. Offene Posten sammeln sich bis zum Abrechnungstag des jeweiligen Benutzers.

**Wichtigste Funktionen**:

- PDFs im ZUGFeRD-Stil mit eingebettetem EN-16931-XML
- Offene Posten und Scheduler für den Abrechnungstag
- Start von Stripe Checkout und Abgleich über Webhooks
- Ablauf für manuelle Rechnungen durch Admins: Entwurf, Bearbeitung, Ausstellung
- Zustellung per E-Mail, als physischer Brief oder als außerhalb von Decabill versendet markiert
- Mahnstufe und Mahnstatus pro Rechnung (siehe [Mahnwesen und Inkasso](./dunning.md))

### [Mahnwesen und Inkasso](./dunning.md)

Erinnern Sie Kunden mit nummerierten Mahnungen an überfällige Rechnungen und übergeben Sie weiterhin unbezahlte Forderungen an ein Inkassounternehmen.

**Wichtigste Funktionen**:

- Mahnstufen pro Mandant (integriert: Zahlungserinnerung, Mahnung, letzte Mahnung), ausgestellt als PDFs `DUN-{year}-{nnnnn}` per E-Mail oder Brief
- Vorschlags- oder Automatikmodus (Job `dunning.coordinator`); Pausieren, Fortsetzen, Erlassen von Gebühren und Ausschließen von Kunden
- Nur gesetzliche Gebühren: Verzugszinsen (§ 288 BGB, EU-Zahlungsverzugsrichtlinie oder fester Zinssatz), die Pauschale von 40 EUR für gewerbliche Schuldner und belegte Kosten; Buchung als Ertrag bei Zahlungseingang
- Übergabe an das Inkasso (`COL-{year}-{nnnnn}`) mit Fallakte für beliebige Inkassounternehmen oder Plugin-Provider mit signierten Webhooks; Auszahlungen, Provision und Ergebnisse
- Optionale Bestellsperre und Sperrung von Leistungen ab einer konfigurierten Mahnstufe; PAT-Scopes `dunning:admin`, `collection:admin`

### [Postversand](./postal-delivery.md)

Versenden Sie Rechnungen, Gutschriften, Angebote und Mahnungen als physische Briefe über einen Postdienstleister (integriert: Pingen).

**Wichtigste Funktionen**:

- Zugangsdaten des Providers, Versandprodukt und Druckoptionen pro Mandant in den Einstellungen der Console
- Deckblatt mit der Empfängeradresse im Sichtfenster des Umschlags (DIN 5008 links oder Schweizer Fenster rechts)
- Signierte Status-Webhooks: Briefe, die der Provider nicht verarbeiten kann, geben das Dokument wieder frei; Probleme erscheinen in der Aufgabenzentrale
- PAT-Scope `letters:admin` zusätzlich zum Scope des Dokuments erforderlich

### [Spooler](./spooler.md)

Dokumentversand und Ausdrucke durch Admins laufen als nachverfolgte Hintergrund-Jobs statt innerhalb des Console-Requests.

**Wichtigste Funktionen**:

- Dokumentversand (E-Mail und Brief, einschließlich Mahnungen), Lageretiketten, Lagerbewegungsbelege und Aufwandsberichte für Projekte
- 3 Versuche mit exponentiellem Backoff; fehlgeschlagene Jobs auf der Seite **Spooler** erneut ausführen und wartende Jobs abbrechen
- Dateien bleiben bis `BILLING_SPOOLER_RETENTION_DAYS` zum Download verfügbar; PAT-Scope `spooler:admin`

### [Servicetypen und Tarife](./service-types-and-plans.md)

Von Admins gepflegter Katalog aus Servicetypen, Bereitstellungs-Providern und Tarifen mit Preisen.

**Wichtigste Funktionen**:

- Provider-Registry mit Konfigurationsschemas und Preisen pro Servertyp
- Öffentliche Tarifangebote ohne Authentifizierung für Marketingseiten
- Auswahl des Standorts durch den Kunden, sofern das Provider-Schema dies unterstützt
- Preisvorschau vor der Bestellung

### [Abrechnungsverwaltung](./billing-administration.md)

Funktionen nur für Admins: manuelle Rechnungen, Kundenprofile, Betriebs-Dashboards, „Jetzt abrechnen“ und Datei-Explorer.

**Wichtigste Funktionen**:

- Manuelle Rechnungen entwerfen, bearbeiten, ausstellen und stornieren
- CRUD für Kundenprofile
- Abrechnungsübersicht, Statistiken sowie Listen offener und überfälliger Rechnungen
- „Jetzt abrechnen“, um die Rechnungserstellung außerhalb des Schedulers zu erzwingen
- Schreibgeschützter [Datei-Explorer](./file-explorer.md) für Downloads aus dem verwalteten Speicher

### [Admin-Übersicht](./admin-overview.md)

Admin-Dashboard mit den wichtigsten Kennzahlen eines Mandanten zu Kunden, Forderungen, Verbindlichkeiten, Angeboten, Projekten und Lager, aufgebaut wie die Audit-Übersicht von Agenstra.

**Wichtigste Funktionen**:

- Übersichtsleiste, Umsatz- und Ausgabendiagramm sowie Kennzahlen pro Bereich für einen wählbaren Zeitraum
- Mandantenumschalter und eine Ansicht „Alle Mandanten“ mit zusammengefassten Werten und einem Vergleich pro Mandant (`TENANTS_ALLOW_GLOBAL_VIEWS`)
- Abfragen jeweils pro Mandant; Admin-Rolle und Scope `billing:admin` erforderlich

### [Kostenrechnung](./cost-accounting.md)

Internes Controlling mit Kostenstellen: Erträge und Aufwendungen aus Kundenrechnungen, Lieferantenrechnungen, Wareneinsatz, Inkassoprovision und Buchhaltungsbuchungen werden in einem eigenen Ledger auf Kostenstellen gebucht.

**Wichtigste Funktionen**:

- Vorgabekette: explizite Position, Fahrzeug, Projekt, Add-on, Tarif, Lagerartikel, Lieferant, Mandanten-Standard (Auflösung zum Buchungszeitpunkt; ein Neuaufbau löst einen Zeitraum erneut auf)
- Hierarchie mit aufsummierten Gesamtwerten, Jahresbudgets (in der Statistik anteilig), Journal mit CSV-Export und Statistik
- Manuelle Umbuchungen und Umlageschlüssel (Stufenleiterverfahren, monatliche Läufe mit Vorschau, umkehrbar, optional automatischer Lauf)
- Mandantenumschalter und schreibgeschützte Ansicht „Alle Mandanten“ (`TENANTS_ALLOW_GLOBAL_VIEWS`); nie auf Kundendokumenten; DATEV KOST1; PAT-Scope `cost_centers:admin`

### [Mehrwährungsfähigkeit](./multi-currency.md)

Verkaufen, abrechnen und berichten Sie in mehreren Währungen; EUR bleibt überall der Standard, wo keine Währung gesetzt ist, sodass reine EUR-Installationen unverändert bleiben.

**Wichtigste Funktionen**:

- Nur bekannte Währungen (aktive ISO-4217-Währungen mit Untereinheiten) in allen Eingaben und APIs
- Abrechnungswährung im Kundenprofil (Mandanten-Standard für neue Profile), nur änderbar, solange nichts offen ist
- Explizite Preise pro Währung für Tarife, Add-ons, Zähler und feste Aktionen, andernfalls zum EZB-Kurs aus EUR abgeleitet
- Abonnementpreise zum Bestellzeitpunkt festgeschrieben, Rechnungen pro Währung, Stripe-Untereinheiten und Mindestbeträge pro Währung
- Berichte, Dashboards und Buchhaltung in die funktionale Währung umgerechnet (fehlende Kurse werden benannt, nie geschätzt); eine funktionale Währung pro Buchungskreis; Umsatzsteuer-Voranmeldungen in der Umsatzsteuerwährung
- Ansicht **Wechselkurse** (EZB + manuell) und ein Währungsumschalter für Besucher auf den Landingpages (Footer; alle Preise umgerechnet)

### [Aufgabenzentrale](./action-center.md)

Live-Aufgabenliste des Mandanten in einer Seitenleiste rechts, geöffnet über die Glühbirne in der oberen Leiste (Admins und Manager, beide Console-Modi).

**Wichtigste Funktionen**:

- Vorgeschlagene Einrichtungsschritte oben, darunter Aufgaben pro Bereich als Kartenstapel mit Deep Links (der Console-Modus wird bei Bedarf umgeschaltet)
- Funktionsabhängige Einträge (Buchhaltung, DATEV) und Mandantenbezug einschließlich `TENANTS_ALLOW_GLOBAL_VIEWS`
- Live über Socket.IO (HTTP-Änderungen, Worker-Ereignisse, Valkey-Revisionen); Stummschaltung für sich selbst oder (durch Admins) für alle; PAT-Scope `action_center:admin`

### [MCP-Server](./mcp-server.md)

Verbinden Sie KI-Clients über das Model Context Protocol, begrenzt durch die Scopes eines persönlichen Zugriffstokens.

**Wichtige Funktionen**:

- Alle Operationen der API über wenige Tools, dazu Live-Ereignisse
- Eigener Token-Scope `mcp:write`, der nie automatisch vergeben wird
- Verwaltungsseite mit Ausschalter, Zugriffsregeln und Aktivitätsliste

### [Benachrichtigungen](./notifications.md)

Toasts für Ergebnisse und Live-Ereignisse, aufbewahrt in einer Benachrichtigungszentrale hinter der Glocke in der oberen Leiste (alle angemeldeten Personen, nur im aktuellen Browser-Tab).

**Wichtigste Funktionen**:

- Live-Kunden- und Betriebsereignisse über Socket.IO `socket/notifications`, Empfänger werden auf dem Server bestimmt
- Kundenereignisse für Admins und Manager (pro Person schaltbar), optionale Desktop-Benachrichtigungen
- Add-ons und Plugin-Module senden Hinweise (`addon.notice`), ohne Empfänger zu wählen

### [Datei-Explorer](./file-explorer.md)

Schreibgeschützter virtueller Verzeichnisbaum für Admins mit Rechnungs-, Lieferanten- und DATEV-Dateien, mit Ansichten pro Mandant und mandantenübergreifend, gesteuert über `TENANTS_ALLOW_GLOBAL_VIEWS`.

### [Pakete](./packages.md)

Prüfen Sie zusätzliche Pakete, bevor sie innerhalb der Anwendung laufen, und bestätigen Sie solche ohne vertrauenswürdige Signatur.

### [Pakete entwickeln](./building-packages.md)

Wie Entwickler ein Paket schreiben: eine Beschreibung, die Regeln und wie das Paket erstellt wird.

### [Warteschlangen](./queues.md)

Zustand von Hintergrundjobs, Zeitplänen und Diensten (Administratoren)

### [Webhooks](./webhooks.md)

Ausgehende Webhook-Endpunkte pro Mandant für Ereignisse im Abrechnungslebenszyklus mit signierten HTTPS-Zustellungen.

### [E-Mail-Benachrichtigungen](./email-notifications.md)

Transaktions-E-Mails in der Warteschlange (Rechnungen, Zahlungen, Authentifizierung, Widerruf) über BullMQ und Handlebars-Vorlagen.

### [Kundenprofile](./customer-profiles.md)

Abrechnungsdaten, die vor Bestellungen von Abonnements und für eine ordnungsgemäße Rechnungsstellung erforderlich sind.

**Wichtigste Funktionen**:

- Selbstverwaltung über `GET/POST /customer-profile`
- CRUD für Admins unter `/admin/billing/customer-profiles`
- Stripe-Kunden-ID wird im Profil gespeichert, sobald Zahlungen eingeleitet werden
- Vollständigkeitsprüfung vor `POST /subscriptions`
- Kundentyp, USt-IdNr. und VIES-Prüfstatus für die Anwendbarkeit von Reverse Charge
- Admin-Detailseite mit den Datensätzen, dem Vertrauensscore und den Kontoaktionen des Kunden

### [Umsatzsteuer und steuerliche Behandlung](./vat-and-tax-treatment.md)

EU-Steuermodi nach Leistungsort (Inland, Reverse Charge, OSS, Drittland), Tabelle der Umsatzsteuersätze pro Land, Rechnungs-Snapshots, Übereinstimmung von E-Rechnung und DATEV sowie die OSS-Schwelle von 10.000 €.

### [Profil-Vertrauensscore](./customer-trust-score.md)

Nur für Admins sichtbarer Vertrauensscore auf einer gemeinsamen Skala für Kunden-, Lieferanten- und Mitarbeiterprofile: Kunden nach ihrer Historie zu Abonnements, Rechnungen, Zahlungen, automatischer Abrechnung, Mahnungen, Inkasso, Widerrufen und Nachbestellungen, Lieferanten nach ihren Daten und gebuchten Rechnungen, Mitarbeiter nach Zeiterfassung und Fuhrpark; Kunden und Mitarbeiter außerdem nach dem Sicherheitszustand ihres Kontos.

### [Dashboard und Serversteuerung](./dashboard-and-server-control.md)

Kundenübersicht der aktiven Abonnements mit Live-Serverstatus und Aktionen zur Stromsteuerung.

**Wichtigste Funktionen**:

- Übersichtsseite mit Abonnementkarten und Serverinformationen
- Bereitgestellte Server starten, stoppen und neu starten
- REST als Rückfallebene, wenn kein WebSocket konfiguriert ist
- Links zu Rechnungen und Abonnementdetails

### [Echtzeitstatus](./real-time-status.md)

Statusstream des Dashboards über Socket.IO für bereitgestellte Abonnementpositionen.

**Wichtigste Funktionen**:

- `subscribeDashboardStatus` mit konfigurierbarem Abfrageintervall
- Auswahl der Abonnements des jeweiligen Benutzers bei jedem Durchlauf
- Authentifizierung beim Handshake per JWT (users / SAML) oder OIDC (API-Schlüssel werden abgelehnt)
- Ereignisse `dashboardStatusUpdate` mit derselben Struktur wie die Serverinformationen der REST-API

### [Nachbestellungen](./backorders.md)

Stellen Sie Abonnementanfragen in eine Warteschlange, wenn beim Provider keine Kapazität verfügbar ist, und wiederholen Sie sie automatisch oder bei Bedarf.

**Wichtigste Funktionen**:

- Automatisches Anlegen einer Nachbestellung bei Bestellungen mit `autoBackorder`
- Geplante Verarbeitung für ausstehende und erneut versuchte Nachbestellungen
- Manuelles erneutes Ausführen und Abbrechen über die API
- Verschlüsselt gespeicherter Snapshot der angeforderten Konfiguration

### [Öffentlicher gesetzlicher Widerruf](./public-withdrawal.md)

Öffentliche Seite `/withdrawal` für Kunden, die nicht angemeldet sind. Gleicht Kundenprofil und Abonnementdaten ab, prüft die E-Mail-Adresse mit einem zeitlich begrenzten Code und führt denselben Widerrufsablauf aus wie die authentifizierte API.

**Wichtigste Funktionen**:

- Keine Anmeldung erforderlich; Fortsetzen der Sitzung innerhalb der TTL ohne doppelte E-Mail
- Abgleich mit dem Kundenprofil (nicht mit der Anmelde-E-Mail)
- Mit GCM verschlüsselt gespeicherte Bestätigungscodes
- Anzeige des Verkäufers als Empfänger aus `BILLING_ISSUER_*`

### [Zahlungsabwicklung](./payment-processing.md)

Stripe-Checkout-Sitzungen und Abgleich von Zahlungen über Webhooks.

**Wichtigste Funktionen**:

- `POST .../pay` startet Stripe Checkout
- mandantenabhängige Weiterleitungs-URLs für Erfolg und Abbruch
- Idempotente Verarbeitung von Stripe-Webhooks
- Standard-Zahlungsanbieter über `BILLING_DEFAULT_PAYMENT_PROCESSOR` konfigurierbar

### [Dynamische Provider-Plugins](./dynamic-provider-plugins.md)

Erweitern Sie die Billing-Backends um zusätzliche Zahlungsanbieter und Provider-Metadaten für die Abrechnungsoberfläche, ohne das Image zu forken.

**Wichtigste Funktionen**:

- `DYNAMIC_PAYMENT_PROCESSORS` für Zahlungs-Backends
- `DYNAMIC_BILLING_PROVIDER_METADATA` für Registry-Einträge der Admin-Oberfläche
- `DYNAMIC_POSTAL_PROVIDERS`, `DYNAMIC_COLLECTION_PROVIDERS` und `DYNAMIC_DNS_PROVIDERS` für Brief-, Inkasso- und DNS-Provider
- Von Providern deklarierte Einstellungen unter **Einstellungen → Anbieter**
- Plugins fest im Image oder nachträglich geladen über die gemeinsame Registry für dynamische Provider
- Sofortiger Abbruch bei Fehlern in kritischen Registries in der Produktion

### [Server-Bereitstellung](./server-provisioning.md)

Automatische Bereitstellung von Cloud-Servern per Cloud-init, wenn Tarife Infrastruktur enthalten.

**Wichtigste Funktionen**:

- Eingebaute Provider Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure und dataforest
- Nur Provider mit vollständigen Zugangsdaten werden angeboten
- Preise je Provider, Region und Servertyp bei Tarifen mit täglicher Neuberechnung
- Docker-Stack mit PostgreSQL, Backend-API und Frontend-Console hinter Nginx
- TLS über Let's Encrypt mit dem DNS-A-Eintrag in der Hostnamen-Zone des Mandanten
- Scheduler für Updates von Abonnementpositionen per SSH

### [Betriebssystemwahl durch Kunden](./customer-os-image-selection.md)

Betriebssystem-Image je bereitgestelltem Server, ermittelt bei der Bestellung.

**Wichtigste Funktionen**:

- Providerneutrale Image-IDs (`ubuntu-26.04`) mit Live-Katalogen der Provider (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest; `getOsImages` für Plugins)
- Standard-Image im Tarif, optionale Kundenwahl aus erlaubten Images (`allowCustomerOsImageSelection`, `allowedOsImages`)
- `compatibleOsImages` an Skripten, Add-ons und integrierten Stacks (IDs, Globs, Versionsvergleiche); inkompatible Bestellungen werden abgelehnt
- Image nach der Bestellung fest; Add-ons bei Konfigurationsänderungen berücksichtigen es; Webhook `service_plan.allowed_os_images_changed`

### [Domains](./domains.md)

Domains, die über Tarife verkauft und von einem Registrar geliefert werden.

**Wichtige Funktionen**:

- Registrare OpenSRS, Dynadot, ResellerInterface und Cloudflare Registrar, im Konto des Betreibers oder im eigenen Konto des Kunden
- Einrichtungsgebühr, Erstpreis und Verlängerungspreis; der Verlängerungspreis steht immer neben einem abweichenden Erstpreis
- Kontakte, Transfersperre, WHOIS-Datenschutz, DNSSEC, Nameserver und Transfercode, je nach Registrar und Endung
- DNS-Zone zu jeder Domain, Verlängerung vor dem Ablauf; PAT-Scopes `domains:*` und `domain_contacts:*`; Webhooks `domain.*`

### [DNS](./dns-manager.md)

DNS-Zonen des Betreibers und von Kunden, verwaltet über einen DNS-Provider (eingebaut: Cloudflare).

**Wichtigste Funktionen**:

- Zonen per Referenz übernehmen, per Name suchen oder beim Provider anlegen; eine Hostnamen-Zone pro Mandant
- Tarife bieten Subdomains von Plattformzonen an (generiert oder vom Kunden gewählt)
- Add-on DNS: Service-Tab für Einträge von Subdomains und eigenen Domains, mit Lese- / Schreibzugriff pro Freigabe
- PAT-Scopes `dns:read`, `dns:write`, `dns:admin`; `dns_zone.*`-Webhooks ohne Inhalt der Einträge

### [Container](./container-manager.md)

Einblick in den Docker-Host eines Services.

**Wichtigste Funktionen**:

- Compose-Projekte, Container, Images, Volumes und Netzwerke mit Nutzungsverlauf und Logs
- Container starten, stoppen und neu starten, ungenutzte Images, Volumes und Netzwerke entfernen; Compose-Deployments
- Limits für CPU, Arbeitsspeicher und Prozesse je Container und Compose-Service
- Docker-Swarms über die Server eines Interconnect-Netzes: festlegen, beitreten, verlassen, Nodes, Stacks und Services
- Installiert Docker, wenn es fehlt; integriertes Add-on (`container-manager`)

### [Antivirus](./antivirus.md)

ClamAV auf dem Server des Services.

**Wichtigste Funktionen**:

- Status und Aktualisierung der Signaturdatenbank (optional eigener Mirror), residenter Scanner oder Scans auf Abruf
- Scans auf Abruf und nach Zeitplan mit Funden; Quarantäne, Wiederherstellen und Löschen
- Webhooks `antivirus_scan.*` und `antivirus_threat.detected` sowie eine E-Mail bei Funden; Scopes `antivirus:*`

### [Updates](./update-manager.md)

Paketverwaltung des Servers eines Services.

**Wichtigste Funktionen**:

- Erkennt apt, dnf, snap, Flatpak und Homebrew; ausstehende und Sicherheitsupdates, gesperrte Pakete, nötiger Neustart
- Alles, nur Sicherheitsupdates oder ausgewählte Pakete aktualisieren; installieren, entfernen (geschützte Pakete), sperren; automatische Updates
- Webhooks `system_update.*`; Scopes `system_updates:*`

### [Netzwerk](./network-manager.md)

Firewall- und Netzwerkverwaltung des Servers eines Services.

**Wichtigste Funktionen**:

- Erkennt ufw, firewalld, nftables und iptables sowie den Netzwerk-Stack; einheitliche Firewall-Regeln
- Schnittstellen, zusätzliche Adressen, statische Routen, IP-Weiterleitung und NAT
- Jede Änderung wird automatisch zurückgesetzt, wenn Decabill den Server danach nicht erreicht; SSH- und Agent-Port sind geschützt
- Webhooks `firewall_rule.*` und `network_change.*`; Scopes `network:*`

### [Interconnect](./interconnect.md)

Private Netze über mehrere Services eines Kunden, in einem eigenen Bereich **Netzwerke** der Seitenleiste.

**Wichtigste Funktionen**:

- WireGuard als volles Mesh oder Hub and Spoke, optional GRE-, gretap- oder VXLAN-Verbindungen (als unverschlüsselt markiert); private Netze des Providers werden automatisch genutzt
- Externe Geräte mit im Browser erzeugten Schlüsseln (Konfiguration als Download und QR-Code), Pre-Shared Keys nur auf der Durchreise
- Geordnete Mesh-Richtlinie, angekündigte Subnetze, dynamisches Routing mit FRR (OSPF, BGP, BFD) und Peering zwischen Kunden per Einmal-Einladung
- Setzt das Add-on Netzwerk voraus (`requiredModules`, nicht blockierender Beitritt); Webhooks `interconnect_network.*`, `interconnect_member.*`, `interconnect_link.*` und `interconnect_peering.*`; Scopes `interconnect:*`

### [Application Store](./application-store.md)

Fertige Anwendungen aus signierten Vorlagen-Repositories, als Docker-Compose-Projekte auf den Diensten eines Kunden installiert.

**Wichtigste Funktionen**:

- Store und Installationsassistent: Einstellungen mit erzeugten Geheimnissen, Hostnamen (Hostname des Dienstes, zufällige Adresse, DNS oder eigener), Ports (privat, dieser Server, eine der Adressen des Servers, öffentlich), Abhängigkeiten zwischen Anwendungen und die Docker-Netzwerke des Servers
- Gemeinsamer Traefik-Ingress pro Dienst mit Let's-Encrypt-Zertifikaten; Updates mit Update-Schritten und automatischer Wiederherstellung
- Vorlagen pro Ordner versioniert, geprüft über einen mit Ed25519 signierten Index und eine Richtlinienprüfung; der erweiterte Modus öffnet den Editor des Add-ons Container vorausgefüllt
- Benötigt das Add-on Container; die angelegten Projekte, DNS-Einträge und Firewall-Freigaben sind dort schreibgeschützt; Webhooks `app_installation.*` und `app_repository.*`; Scopes `applications:*`

### [Backups](./backups.md)

Verschlüsselte Backups von Servern, Ordnern, Compose-Projekten, Volumes und Anwendungen auf Speicher, den der Kunde mitbringt.

**Wichtige Funktionen**:

- Backup-Ziele je Kunde (S3, SFTP, FTPS, FTP, WebDAV) mit Standardziel; nächtlicher Plan beim Aktivieren
- Mehrere Pläne je Service: inkrementell oder vollständig, Zeitplan, Aufbewahrung, Datenbankexporte im laufenden Betrieb
- Wiederherstellung von Dateien, Volumes, Projekten oder des gesamten Servers auf denselben oder einen anderen Service, vorher mit Sicherheits-Backup
- Funktioniert bei jedem Provider; Wiederherstellungspaket, um Backups ohne Decabill zu öffnen; Webhooks `backup.*`, `backup_restore.*` und `backup_target.*`; Scopes `backups:*`

### [Alarme](./alerts.md)

Alarme auf die Werte und Zustände eines Services.

**Wichtigste Funktionen**:

- Alarme auf Monitoring-Diagramme, Container und Verbrauch mit Schwelle, Dauer, Schweregrad und Erinnerungen; vordefinierte Alarme von Providern und Add-ons
- Kanäle: E-Mail, signierter Webhook, Slack, Discord und Microsoft Teams, jeweils mit Testnachricht
- Vorlagen für mehrere Services, von Administratoren bereitgestellt oder von Kunden angelegt
- Webhooks `alert.triggered` und `alert.resolved`; Scopes `alerts:*`

### [Service-Metriken](./service-metrics.md)

Standarddiagramme eines Services im Abschnitt Monitoring des Tabs Details.

**Wichtigste Funktionen**:

- Provider-Hook `getServerMetrics` mit einem Standardsatz für die eingebauten Provider
- Add-on-Diagramme aus Modul-Add-ons (`getMetrics`) und aus Metrikskripten per SSH
- Zeiträume 1 Stunde, 24 Stunden, 7 Tage und 30 Tage; Werte standardmäßig 30 Tage aufbewahrt

### [Node-Agent](./node-agent.md)

Ein kleiner Decabill-Dienst auf bereitgestellten Servern, der Skripte und Node-Vorgänge von der Billing-API erhält.

**Wichtigste Funktionen**:

- Dritter Auslieferungsweg neben Inline- und Remote-cloud-init, automatisch gewählt (`BILLING_NODE_AGENT_DELIVERY`, Anbieter mit `supportsNodeAgent`)
- Einmalige Registrierung, signierte Verbindungen, Ende-zu-Ende verschlüsselte Sitzungen, Schlüsselrotation und Widerruf
- Container, Add-on-Skripte, Metrik-Skripte und Stack-Updates nutzen den Agent, wenn er verbunden ist, sonst SSH
- Host-Metriken im Monitoring; Scopes `nodes:read` / `nodes:admin`; Webhooks `node_agent.*` und `node_action.failed`

### [Skripte](./scripts.md)

Von Admins gepflegte Docker-Bereitstellungsvorlagen für die Serviceart `custom` bei Bereitstellungstarifen.

**Wichtigste Funktionen**:

- Wiederverwendbare Skript-Vorlagen mit Docker-Image, Ports und Arbeitsverzeichnis
- Metadaten pro Variable und verschlüsselte Standardwerte durch Admins
- Felder im Bestellformular für Kunden, gesteuert über `showInOrderForm`
- Compose-Bereitstellung eines einzelnen Dienstes ohne Nginx oder Let's Encrypt in v1

### [Projekte](./projects.md)

Projektverfolgung für zugeordnete Kunden mit CRUD für Admins, Zeiteinträgen, Kennzahlen und Abrechnung des Aufwands (Zeit und Projektfahrten).

**Wichtigste Funktionen**:

- Ein Projekt pro zugeordnetem Kundenbenutzer (`userId`)
- CRUD für Admins unter `/admin/billing/projects`
- Schreibgeschützte Liste und Detailansicht für Kunden unter `/projects`
- `POST .../bill-effort` stellt eine Rechnung aus nicht abgerechneten Zeiteinträgen und abrechenbaren Geschäftsreisen in einem Datums- und Zeitbereich aus (unabhängig von der Board-Sperre; `bill-time` bleibt als Alias erhalten)
- `GET .../unbilled-effort-bounds` liefert die Standardwerte für Von/Bis im Dialog „Aufwand abrechnen“ (`unbilled-time-bounds` bleibt als Alias erhalten)
- Kennzahlenübersicht mit erfassten, nicht abgerechneten und abgerechneten Beträgen

### [Projekt-Board](./project-board.md)

Live-Kanban-Board für Projekttickets mit Socket.IO im Namespace **`socket/projects`**.

**Wichtigste Funktionen**:

- Swimlanes für die Status Entwurf, Zu erledigen, In Bearbeitung und Prototyp
- CRUD für Tickets und Meilensteine durch Admins; einseitige Sperre, um den Lieferumfang einzufrieren
- Kommentare von Kunden; Broadcasts pro Raum nach REST-Änderungen
- Handshake `setProject`, um `project:{projectId}` beizutreten

### [OpenTelemetry](./opentelemetry.md)

Optionaler Prometheus-Metrik-Scrape und OTLP-Export für den Billing Manager. Standardmäßig deaktiviert; erfordert `OTEL_ENABLED=true` und Zugangsdaten für Basic Auth.

**Wichtigste Funktionen**:

- Hauptschalter über `OTEL_ENABLED`
- Prometheus-Ausgabe unter `/otel/metrics` (außerhalb von `/api`)
- HTTP Basic Auth für Scraper
- Gauges für BullMQ-Jobs der Billing-Queue
- Host- und Runtime-Metriken

## Zusammenhänge der Funktionen

```mermaid
graph TB
    AUTH[Authentifizierung]
    MT["Mandantenfähigkeit"]
    ST[Servicetypen und Tarife]
    SUB[Abonnements]
    CP[Kundenprofile]
    INV[Rechnungen]
    PP[Zahlungsabwicklung]
    BA[Abrechnungsverwaltung]
    BO["Nachbestellungen"]
    SP[Server-Bereitstellung]
    CIC[Skripte]
    DASH[Dashboard und Serversteuerung]
    RT[Echtzeitstatus]
    DP[Dynamische Provider-Plugins]
    PRJ[Projekte]
    PB[Projekt-Board]
    DUN[Mahnwesen und Inkasso]

    AUTH --> MT
    MT --> SUB
    MT --> INV
    MT --> BA
    ST --> SUB
    ST --> CIC
    CIC --> SUB
    CP --> SUB
    CP --> INV
    CP --> BA
    CP --> PRJ
    CP --> CTS[Profil-Vertrauensscore]
    BA --> CTS
    SUB --> SP
    SUB --> BO
    SUB --> DASH
    SP --> DASH
    DASH --> RT
    INV --> PP
    BA --> INV
    BA --> CP
    DP --> PP
    DP --> ST
    SUB --> INV
    BA --> PRJ
    PRJ --> PB
    PRJ --> INV
    INV --> DUN
    DUN --> SUB
    DP --> DUN
```

## Weiterführende Dokumentation

- **[Erste Schritte](../getting-started.md)** Schnelleinstieg
- **[Architektur](../architecture/README.md)** Systemarchitektur
- **[Anwendungen](../applications/README.md)** Dokumentation der Anwendungen
- **[Bereitstellung](../deployment/README.md)** Anleitungen zur Bereitstellung
- **[API-Referenz](../api-reference/README.md)** OpenAPI- und AsyncAPI-Spezifikationen

---

_Ausführliche Informationen zu den einzelnen Funktionen finden Sie auf den jeweiligen Seiten der Funktionsdokumentation._
