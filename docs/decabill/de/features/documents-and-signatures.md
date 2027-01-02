<!-- nav: Dokumente und E-Signaturen -->

# Dokumente und E-Signaturen

Mit Decabill verfassen Admins und Manager Verträge und andere zu unterzeichnende Dokumente (oder laden vorhandene PDFs hoch), senden sie Mitarbeitern, Kunden und externen Personen zur Unterschrift und archivieren das abgeschlossene Dokument als versiegeltes PDF mit eingebetteten Signaturen und einem Protokoll (Abschlusszertifikat). Wiederverwendbare **Bausteine** und **Vorlagen** halten wiederkehrende Texte einheitlich; jedes ausgestellte Dokument liegt in genau einer Sprache vor (siehe [Dokumentsprachen](./document-languages.md)).

## Begriffe

- **Baustein** (`BLK-nnnnnn`): ein wiederverwendbarer, versionierter Textbaustein (Klausel, Bedingungen, Unterschriftenpassage) mit eigenen Rollenplatzhaltern. Das Veröffentlichen erzeugt eine unveränderliche Version.
- **Vorlage** (`TPL-nnnnnn`): ein versionierter Dokumentbauplan mit Rollen, Blöcken und Voreinstellungen. Eine veröffentlichte Version (`TPL-000012 v3`) hat eine Variante je deklarierter Sprache und je Sprache ein archiviertes Muster-PDF.
- **Dokument** (`DOC-{year}-{nnnnn}`): ein konkretes Dokument mit seinen Parteien. Es wird als Entwurf bearbeitet, dann **gesendet** (eingefroren und eingeladen), unterzeichnet und schließlich **abgeschlossen**.
- **Partei**: ein Mitarbeiter, ein Kunde oder eine externe Person. Eine Partei **unterzeichnet** (mit Rolle und Signaturreihenfolge) oder erhält eine **Kopie** (`cc`, nur das fertige Dokument).
- **Rolle**: die Funktion eines Unterzeichners im Dokument (`client`, `contractor`, ...). Felder und Unterschriftsblöcke gehören zu einer Rolle; jede von einem Feld verwendete Rolle hat genau eine unterzeichnende Partei.
- **Inhalts-PDF**: das eingefrorene Dokument, das alle Unterzeichner unterschreiben; es wird beim Senden archiviert.
- **Endgültiges PDF**: das Inhalts-PDF mit allen eingestempelten Unterschriften, angehängten Protokollseiten, einer eingebetteten Signatur je Unterzeichner und dem Plattformsiegel.

## Lebenszyklus

| Status        | Bedeutung                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `draft`       | In Bearbeitung; kann geändert und gelöscht werden                                                                                          |
| `in_progress` | Gesendet und eingefroren; die Unterzeichner der aktuellen Stufe sind eingeladen                                                            |
| `completing`  | Alle Unterzeichner haben unterschrieben; das endgültige PDF wird erzeugt (nach einem Fehler wiederholt ein Hintergrund-Job diesen Schritt) |
| `completed`   | Endgültiges PDF mit Protokollseiten archiviert und versiegelt                                                                              |
| `declined`    | Ein Unterzeichner hat abgelehnt (Endzustand)                                                                                               |
| `voided`      | Der Absender hat es zurückgezogen (Endzustand)                                                                                             |
| `expired`     | Nicht vor Ablauf abgeschlossen (Endzustand)                                                                                                |

Nur Entwürfe lassen sich ändern oder löschen. In jedem Endzustand funktionieren die Signaturlinks, Codes und Bestätigungen des Dokuments nicht mehr.

## Gleichzeitiges Arbeiten

- **Live-Aktualisierung:** Listen und geöffnete Dokumente laden im Hintergrund neu, wenn jemand ein Dokument ändert, versendet oder unterzeichnet. Kunden sehen das bei ihren eigenen Dokumenten. Externe Unterzeichner sehen den aktuellen Stand, wenn sie ihren Link erneut öffnen.
- **Editoren** für Entwürfe, Vorlagen und Bausteine ersetzen nie, was Sie eingegeben haben. Hat jemand anderes denselben Eintrag geändert, erscheint über dem Editor ein Hinweis. **Vergleichen** zeigt beide Stände, und Sie wählen für jeden Unterschied, welcher gelten soll.
- **API-Clients** finden die Version im Feld `entryVersion` eines Dokuments, einer Vorlage oder eines Bausteins und senden sie im Header `X-Entry-Version` zurück. Hat sich der Eintrag inzwischen geändert, wird nichts gespeichert und die Antwort ist 409 mit dem gespeicherten Eintrag. Ohne den Header gilt die letzte Änderung. Die veröffentlichten Versionen von Vorlagen und Bausteinen (`v1`, `v2`) sind etwas anderes und funktionieren wie bisher.

## Rollen und Berechtigungen

| Wer                           | Darf                                                                                                                                                                                                                        |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admins                        | Alles Folgende sowie Vorlagen und Bausteine veröffentlichen und die Signaturschlüssel verwalten (auflisten, Plattformschlüssel rotieren, Stammzertifikate herunterladen)                                                    |
| Manager                       | Entwürfe, Vorlagen und Bausteine (ohne Veröffentlichen), Parteien und Verknüpfungen verwalten; senden, zurückziehen, erneut senden, ersetzen; Papierunterschriften erfassen; abgeschlossene Dokumente zustellen und drucken |
| Mitarbeiter (Admins, Manager) | Ihre eigenen Mitarbeiter-Parteien in der Administration unterzeichnen                                                                                                                                                       |
| Kunden                        | Ihre Dokumente sehen (als eingeladene Unterzeichner, als Kopieempfänger eines abgeschlossenen Dokuments oder für sie freigegeben), ihre Kunden-Parteien unterzeichnen oder ablehnen, die PDFs herunterladen                 |
| Externe Unterzeichner         | Den per E-Mail erhaltenen Link öffnen, mit einem per E-Mail gesendeten Code bestätigen, unterzeichnen oder ablehnen; kein Konto nötig                                                                                       |

Persönliche Zugriffstoken verwenden die Scopes `documents:read` (eigene Dokumente), `documents:write` (eigene Dokumente unterzeichnen und ablehnen) und `documents:admin` (Administration, Vorlagen, Bausteine, Signaturschlüssel). Veröffentlichen und die Signaturschlüssel bleiben unabhängig von den Scopes Admins vorbehalten; siehe [Authentifizierung](./authentication.md#scope-modell).

## Bausteine

**Administration → Dokumente → Bausteine** listet die Bausteine des Mandanten (Nummer, Name, Kategorie, neueste Version). Ein Baustein hat:

- einen **Namen**, eine optionale **Kategorie** und das Kennzeichen **gesperrt** (standardmäßig an),
- je Sprache einen **Titel** und einen **Markdown**-Text, der Inline-Felder und Variablen enthalten kann,
- eigene **Rollenplatzhalter** (mit einer Bezeichnung je Sprache), die dort, wo der Baustein verwendet wird, den Rollen des Dokuments zugeordnet werden.

Jede Sprachvariante muss dieselben Felder und Rollen haben. **Veröffentlichen** (nur Admins) prüft den Entwurf und speichert eine unveränderliche Version (Webhook `version_published`); spätere Änderungen betreffen den Entwurf bis zur nächsten Veröffentlichung. Bausteine lassen sich archivieren und wiederherstellen; archivierte Bausteine können nicht veröffentlicht werden.

Entwürfe und Vorlagen folgen immer der **neuesten veröffentlichten Version** eines verwendeten Bausteins (der Editor zeigt einen Hinweis, wenn es eine neuere Version gibt). Das Senden eines Dokuments friert die genaue Version ein. Ein **gesperrter** Baustein wird unverändert verwendet; ein nicht gesperrter Baustein lässt sich im Editor **lösen**: Er wird dann zu einem gewöhnlichen Textblock des Dokuments, der neuen Versionen nicht mehr folgt.

## Vorlagen und Versionen

**Administration → Dokumente → Vorlagen** enthält die Baupläne. Eine Vorlage deklariert ihre **Sprachen**, ihre **Rollen** (Schlüssel plus Bezeichnung je Sprache) und ihre Blöcke (Text, Bausteinverweise, Seitenumbrüche, Unterschriftsblöcke, Vertragsparteien-Blöcke, hochgeladene PDFs) in einer Variante je Sprache mit identischer Feld- und Rollenstruktur.

- **Vorschau** rendert den Entwurf als Muster-PDF in einer Sprache: Variablen erscheinen als Platzhalter (`[customer.company]`), Felder werden mit ihrer Rolle umrandet.
- **Veröffentlichen** (nur Admins) prüft die Vorlage, löst die neuesten Bausteinversionen auf und erzeugt die Version `TPL-nnnnnn vN`. Für jede Sprache werden die Definition (JSON) und ein Muster-PDF im Datei-Explorer-Bereich `documents/templates` archiviert (`{tenant}/{number}/v{n}/{number}-v{n}-{lang}.pdf|.json`); das Muster ist versiegelt und trägt seine gedruckte Dokument-ID. Webhook `document_template.version_published`.
- Veröffentlichte Versionen sind unveränderlich; Muster lassen sich je Version und Sprache herunterladen.
- Vorlagen lassen sich archivieren und wiederherstellen.

## Dokumente erstellen

**Administration → Dokumente → Dokumente** listet alle Dokumente mit Status, Sprache und Kunde. Ein neues Dokument entsteht:

- **aus einer veröffentlichten Vorlagenversion** (in der Dokumentsprache instanziiert),
- **leer**, im Editor verfasst,
- **aus einem hochgeladenen PDF** oder
- aus dem Abschnitt **Dokumente** eines verknüpften Objekts (Angebot, Abonnement, Artikelbestellung, Projekt, Kunden-, Lieferanten- oder Mitarbeiterprofil): Verknüpfung und passende Parteien sind vorausgefüllt.

Die Dokumentnummer (`DOC-{year}-{nnnnn}`) wird beim Anlegen des Entwurfs vergeben.

### Inhaltsblöcke

Der Editor setzt eine geordnete Liste von Blöcken zusammen:

| Block            | Inhalt                                                                                                                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Text             | Markdown mit Inline-Feldern und Variablen (rohes HTML wird nie gerendert; Links nur `http(s)` und `mailto`)                                                                |
| Baustein         | Verweis auf einen Baustein, dessen Rollenplatzhalter den Dokumentrollen zugeordnet sind                                                                                    |
| Seitenumbruch    | Beginnt eine neue Seite                                                                                                                                                    |
| Unterschrift     | Eine Unterschriftenzeile mit einem Unterschriftsfeld (und Platz für den Stempel) je aufgeführter Rolle, mit Rollenbezeichnung und Namen des Unterzeichners unter der Linie |
| Vertragsparteien | Name, Firma und Adresse jeder Vertragspartei, siehe unten                                                                                                                  |
| PDF              | Die Seiten eines hochgeladenen PDFs mit darauf gezeichneten Feldern                                                                                                        |

**Inline-Felder** werden für eine Rolle in den Text gesetzt: Unterschrift, Initialen, Datum, Ort, Name, Text und Kontrollkästchen. Felder sind Pflichtfelder, sofern sie nicht als optional markiert sind. Beim Senden rendert der Server das PDF und misst, wo jedes Feld gelandet ist; Signaturseite und endgültige Stempel verwenden genau diese Bereiche.

### Vertragsparteien-Block

Der Vertragsparteien-Block druckt die Angaben der Vertragsparteien, je Partei einen Eintrag mit einer darüber gedruckten Bezeichnung („Auftraggeber“, „Auftragnehmer“). Die Quelle eines Eintrags ist:

- **eine Unterzeichnerrolle**: Name, Firma und Adresse der Partei, die die Rolle ausfüllt (Kundenprofil, Mitarbeiterprofil oder die für eine externe Partei eingegebenen Angaben),
- **der Aussteller**: das Unternehmen der Instanz aus den Ausstellereinstellungen (Name, Adresszeilen, USt-IdNr.),
- **benutzerdefiniert**: eingegebene Angaben (Name, Firma, Adresszeilen, E-Mail und eine freie Zusatzzeile, etwa für eine Registernummer).

Die Angaben werden beim Rendern des PDFs aufgelöst; eine vor dem Senden ersetzte Partei erscheint also mit ihren eigenen Daten.

### Hochgeladene PDFs

`POST /admin/billing/document-sources` nimmt ein PDF entgegen (Multipart-Feld `document`, höchstens 15 MiB, anhand des Inhalts geprüft und vor der Annahme geparst). Es wird im Datei-Explorer-Bereich `documents/sources` gespeichert. Der Editor zeigt seine Seiten; Felder werden aus einer Palette auf die Seiten gezeichnet (eine Farbe je Rolle), im PDF bereits vorhandene Signaturfelder werden vorgeschlagen. Hochgeladene PDFs lassen sich in einem Dokument mit Editor-Blöcken kombinieren (Quelle `mixed`) und in Vorlagen verwenden.

### Variablen

Texte können Variablen aus einer festen Liste enthalten. Sie werden aus den Verknüpfungen des Dokuments, seinen Parteien und dem Aussteller aufgelöst und in der Dokumentsprache formatiert:

`document.number`, `document.title`, `document.date`, `issuer.name`, `issuer.address`, `issuer.vatId`, `issuer.email`, `customer.name`, `customer.company`, `customer.number`, `customer.address`, `customer.email`, `customer.vatId`, `offer.number`, `offer.date`, `offer.total`, `subscription.number`, `subscription.plan`, `subscription.startDate`, `order.number`, `order.date`, `project.name`, `project.number`, `invoice.number`, `invoice.date`, `invoice.total`, `supplier.name`, `supplier.number`, `employee.name`, `employee.number`, `vehicle.licensePlate`, `reference.value`

Werte werden als reiner Text (maskiert) eingesetzt und können daher nie Formatierungen oder Links hinzufügen. Ein Dokument lässt sich nicht senden, solange eine verwendete Variable keinen Wert hat; verknüpfen Sie zuerst das passende Objekt.

### Verknüpfungen

Ein Dokument lässt sich mit Kunden-, Lieferanten- und Mitarbeiterprofilen, Angeboten, Abonnements, Artikelbestellungen, Sendungen, Rechnungen, Projekten, Projekt-Tickets, Lieferantenverträgen, Kundenreferenzen, Fahrzeugen und Lagerausleihen verknüpfen (höchstens 50 Verknüpfungen). Verknüpfungen werden gegen den Mandanten geprüft und müssen auf einen vorhandenen Datensatz zeigen. Sie liefern Variablen und den Kunden des Dokuments, und der Abschnitt **Dokumente** des verknüpften Objekts listet das Dokument.

### Parteien und Einstellungen

| Einstellung            | Bedeutung                                                                                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Parteien               | Mitarbeiter (Admin- oder Manager-Konto), Kunde (Konto mit Kundenprofil) oder extern (Name und E-Mail); Rolle, Signaturreihenfolge, unterzeichnen oder Kopie |
| Sprache                | Die eine Sprache des Dokuments; Standard: die Profilsprache der ersten Kunden- oder Mitarbeiter-Partei, sonst die Standardsprache des Mandanten             |
| Nachricht              | Optionale persönliche Nachricht in den Einladungs-E-Mails (bis zu 2.000 Zeichen)                                                                            |
| Ablauf                 | Frist für die Unterzeichnung; Standard beim Senden: jetzt plus `DOCUMENT_DEFAULT_EXPIRY_DAYS`                                                               |
| Erinnerungen           | Tage bis zur ersten Erinnerung und zwischen den Erinnerungen (Standardwerte aus den Einstellungen; leer = keine Erinnerungen)                               |
| Papier erlaubt         | Unterzeichner dürfen auf Papier unterschreiben und den Scan hochladen (Standard `DOCUMENT_ALLOW_PAPER_DEFAULT`)                                             |
| Für Kunden freigegeben | Der Kunde des Dokuments sieht es in seinem Konto, auch wenn er keine Partei ist                                                                             |

Unterzeichner mit derselben Signaturreihenfolge bilden eine **Stufe**; die Stufen werden nacheinander eingeladen. Ein Dokument hat höchstens 20 Parteien.

## Zur Unterschrift senden

**Senden** (`POST /admin/billing/documents/{id}/send`) führt zuerst alle Prüfungen aus (die Entwurfsdetails zeigen dieselbe Liste): Inhalt vorhanden, Felder und Rollen stimmig, eine unterzeichnende Partei je Rolle, Bausteine veröffentlicht und in der Dokumentsprache vorhanden, Variablen aufgelöst, hochgeladene PDFs vorhanden, Ablauf in der Zukunft. Danach:

1. friert es die Definition ein (genaue Bausteinversionen, Variablen ersetzt),
2. rendert es das Inhalts-PDF, versiegelt es mit dem Plattformschlüssel und archiviert es in `documents/signed` (`{tenant}/{number}/{number}-content.pdf`, gedruckte Dokument-ID, SHA-256 erfasst),
3. speichert es die gemessenen Feldbereiche und setzt `in_progress`, den Ablauf und den Erinnerungsplan,
4. lädt es die erste Stufe ein.

Einladungen: **Mitarbeiter** erhalten eine E-Mail und eine Aufgabe in der Aufgabenzentrale und unterzeichnen in der Administration; **Kunden** erhalten eine E-Mail (über die Benachrichtigungsgruppe `documents` weitergeleitet) und unterzeichnen in ihrem Konto unter **Dokumente**; **externe Unterzeichner** erhalten eine E-Mail mit einem persönlichen Signaturlink (`/sign/{token}`). Das Link-Token hat 256 Bit, gespeichert wird nur sein SHA-256, und es gilt bis zum Ablauf des Dokuments.

## Unterzeichnen

Alle Unterzeichner verwenden dieselbe Signaturseite: das Inhalts-PDF mit den eigenen Feldern hervorgehoben und den Werten früherer Unterzeichner schreibgeschützt. Die Unterschrift wird gezeichnet, getippt oder hochgeladen (PNG, höchstens 512 KiB und 2.000 px) und für die nächste Unterschrift derselben Identität gemerkt. Der Ort ist mit dem Ort aus dem Profil vorausgefüllt, das Datum wird automatisch gesetzt (in der Dokumentsprache und der Zeitzone des Unterzeichners), und der Unterzeichner bestätigt den Einwilligungstext (`DOCUMENT_SIGNING_CONSENT_TEXT` in der Dokumentsprache, über seinen Hash versioniert).

### Bestätigung

Bevor der Schlüssel eines Unterzeichners verwendet wird, bestätigt der Unterzeichner:

| Unterzeichner                            | Bestätigung                                                          |
| ---------------------------------------- | -------------------------------------------------------------------- |
| Konto mit lokalem Passwort (Modus users) | Step-up: aktuelles Passwort plus zweiter Faktor, sofern eingerichtet |
| Konto ohne lokales Passwort (OIDC, SAML) | Einmalcode an die Login-E-Mail-Adresse                               |
| Externer Unterzeichner                   | Einmalcode an die E-Mail-Adresse der Partei                          |

Codes haben 6 Zeichen, werden verschlüsselt gespeichert, laufen nach `DOCUMENT_SIGNING_CODE_TTL_MINUTES` (Standard 15) ab und erlauben 5 Versuche. Eine erfolgreiche Bestätigung stellt ein einmaliges Bestätigungstoken aus (als SHA-256 gespeichert, 30 Minuten gültig), das die Unterschrift, der Papier-Upload oder die Ablehnung durch einen externen Unterzeichner verbraucht. Codes und Token werden nie protokolliert.

### Was beim Unterzeichnen geschieht

In einer Transaktion wird das Unterschriftsbild archiviert (`documents/signatures`), der Signaturschlüssel der Partei erzeugt oder erneuert, und der Schlüssel signiert den SHA-256 des eingefrorenen Inhalts-PDFs zusammen mit den Feldwerten der Partei (abgesetzte Signatur). Der Nachweisdatensatz erfasst Schlüssel, Zertifikatsseriennummer und Fingerabdruck, den signierten Hash, Bild, Ort, Zeitzone, IP-Adresse, Browser, Bestätigungsmethode sowie den Einwilligungstext mit seiner Version. Danach ist die Partei `signed` (Webhook `document.party.signed`) und die nächste Stufe wird eingeladen, oder das Dokument wird abgeschlossen, sobald alle Unterzeichner unterschrieben haben.

### Papierunterschriften

Ist Papier erlaubt, kann ein Unterzeichner die Druckfassung (das Inhalts-PDF) herunterladen, handschriftlich unterschreiben und den Scan (PDF, JPEG oder PNG, höchstens 15 MiB) hochladen, nachdem er wie bei einer elektronischen Unterschrift bestätigt hat. Auch ein Mitarbeiter (`documents:admin`) kann den Scan im Namen des Unterzeichners hochladen; der Hochladende wird erfasst, und die Bestätigungsmethode lautet „von einem Mitarbeiter hochgeladen“. Der Browser zeigt den Scan, platziert Zuschneiderahmen auf den bekannten Feldbereichen vor, lässt sie anpassen und schneidet die Unterschrift aus (Hintergrund entfernt). Der Scan wird in `documents/paper` archiviert; der Signaturschlüssel des Unterzeichners signiert den Nachweis trotzdem.

### Ablehnen, zurückziehen, ersetzen und erneut senden

- **Ablehnen**: Ein Unterzeichner lehnt mit einer Begründung ab; das Dokument wird `declined` (Endzustand). Unterzeichner mit Konto lehnen direkt ab; externe Unterzeichner bestätigen zuerst mit ihrem Code, damit ein weitergeleiteter Link nicht genügt.
- **Zurückziehen**: Der Absender zieht ein laufendes Dokument mit einer Begründung zurück (`voided`, Endzustand).
- **Ersetzen**: Ein Unterzeichner, der noch nicht unterschrieben oder abgelehnt hat, lässt sich durch eine andere Partei mit derselben Rolle und Reihenfolge ersetzen; Link und Codes der alten Partei funktionieren nicht mehr, und die neue Partei wird eingeladen, sobald ihre Stufe aktiv ist.
- **Erneut senden**: sendet die Einladung eines eingeladenen Unterzeichners noch einmal (externe Unterzeichner erhalten einen neuen Link; der bisherige funktioniert nicht mehr).

Hinweise zu Ablehnung, Zurückziehen und Ablauf gehen an die bereits eingeladenen Unterzeichner; Kopieempfänger erhalten nur das fertige Dokument.

### Erinnerungen und Ablauf

Eingeladene Unterzeichner, die noch nicht unterschrieben haben, werden nach der Frist für die erste Erinnerung und danach im Erinnerungsintervall erinnert, solange das Dokument läuft und nicht abgelaufen ist. Ist der Ablauf erreicht, wird das Dokument `expired` und alle eingeladenen Unterzeichner werden benachrichtigt. Beides läuft als Hintergrund-Job (`document-reminders.*`, `document-expiration.*`, siehe [Hintergrund-Jobs](../deployment/background-jobs.md)).

## Abschluss und Protokollseiten

Unterschreibt der letzte Unterzeichner, geht das Dokument von `in_progress` über `completing` zu `completed`:

1. Das Inhalts-PDF wird gegen seinen erfassten SHA-256 geprüft.
2. Unterschriften und Feldwerte werden in das Inhalts-PDF gestempelt. Unter jedem Unterschriftsbild zeigt ein Stempel „Elektronisch unterschrieben von {Name}“ bzw. „Auf Papier unterschrieben von {Name}“, Datum und Uhrzeit mit der Zeitzone des Unterzeichners, Ort, Signatur-ID (erste 8 Zeichen) und den kurzen Schlüssel-Fingerabdruck.
3. Protokollseiten in der Dokumentsprache werden angehängt: Titel, Nummer, Dokument-ID der endgültigen Datei, Sprache, SHA-256 und Seitenzahl des Inhalts, Vorlagenversion (`TPL-nnnnnn vN`) und Bausteinversionen, Sende- und Abschlusszeit; je Unterzeichner Rolle, Art der Partei (mit Kunden- oder Mitarbeiternummer), E-Mail, Unterschriftszeit mit Zeitzone, Ort, Methode (elektronisch oder Papier mit archiviertem Scan), Bestätigungsmethode (Passwort und zweiter Faktor, Einmalcode per E-Mail oder von einem Mitarbeiter hochgeladenes Papier mit dem Hochladenden), IP-Adresse, Browser, Signatur-ID, Schlüssel-Fingerabdruck, Zertifikatsseriennummer und Version der Einwilligung; die Kopieempfänger; das vollständige Ereignisprotokoll; ein QR-Code und der Prüflink `<console>/verify?documentId=<Dokument-ID>`.
4. Der Schlüssel jedes Unterzeichners (der Schlüssel, der den Nachweis signiert hat) fügt in Signaturreihenfolge eine eingebettete PAdES-Signatur hinzu; das Plattformsiegel des Mandanten kommt zuletzt.
5. Das endgültige PDF wird in `documents/signed` als `{tenant}/{number}/{number}-signed.pdf` archiviert.

Schlägt ein Schritt fehl, bleibt das Dokument `completing`. Der Job `document-completion.coordinator` (Intervall `DOCUMENT_COMPLETION_RETRY_INTERVAL`, Standard 5 Minuten) wiederholt Abschlüsse, deren Beanspruchung älter als 10 Minuten ist. Nur ein Lauf kann ein Dokument abschließen.

## Prüfung

Die öffentliche Seite **`/verify`** der Billing-Console prüft vom Mandanten ausgestellte Dokumente ohne Anmeldung:

- **Datei hochladen** (`POST /public/documents/verify`, Multipart `document`, höchstens 15 MiB, nie gespeichert): Die Datei wird mit der signierten Dateiregistrierung abgeglichen (Hashes und Registrierungssignatur), ihre eingebetteten Signaturen werden gegen die Stammzertifikate des Mandanten geprüft (einschließlich ausgemusterter Schlüssel), und Änderungen nach der letzten Signatur werden erkannt. Ergebnisse: `authentic`, `modified`, `invalid`, `unknown`. Die Antwort listet die eingebetteten Signaturen (gültig, Art, Name des Unterzeichners, Zeit, Grund, Ort) so, wie sie in der Datei selbst stehen.
- **Dokument-ID nachschlagen** (`GET /public/documents/verify/document-id?documentId=`): bestätigt, ob die gedruckte Dokument-ID existiert, wann sie registriert wurde und ob ihr Registereintrag signiert ist. Datei, Titel oder Namen werden nicht zurückgegeben; mehrdeutige kurze IDs gelten als „nicht gefunden“.

Beide Endpunkte sind gedrosselt (10 Anfragen pro Minute und Client) und antworten mit `Cache-Control: no-store`.

## Zustellung und Druck

Beim Abschluss wird das endgültige PDF automatisch per E-Mail an alle Parteien gesendet (siehe unten). Kunden, die Briefe bevorzugen, erhalten das unterschriebene Dokument zusätzlich als ergänzenden Brief.

Admins können ein abgeschlossenes Dokument zusätzlich über den [Spooler](./spooler.md) an seinen Kunden **senden** (die Kunden-Partei, sonst den verknüpften Kunden): `POST /admin/billing/documents/{id}/deliver` mit `{ "channel": "email" | "letter" }` legt einen `document.send`-Job vom Typ `signed_document` an. Das Dokument wird einmalig beansprucht (`deliveredAt` / `deliveredVia`); ein fehlgeschlagener oder abgebrochener Job hebt die Beanspruchung auf. Briefe gehen mit dem Deckblatttitel „Unterschriebenes Dokument“ über den Postdienstleister und erfordern für Token `letters:admin`. Webhook `document.delivered` (mit `channel`).

**Drucken** (`POST /admin/billing/documents/{id}/pdf/spool` mit `{ "document": "final" | "content" }`, Scopes `documents:admin` und `spooler:admin`) legt einen `print.signed_document`-Job an; die Datei wird nach Abschluss des Jobs aus dem Spooler heruntergeladen.

## E-Mails und Weiterleitung

Alle Dokument-E-Mails werden in der Dokumentsprache gesendet:

| Vorlage                        | Gesendet, wenn                                                                            | Anhang                                        |
| ------------------------------ | ----------------------------------------------------------------------------------------- | --------------------------------------------- |
| `document-signature-requested` | Die Stufe eines Unterzeichners eingeladen (oder die Einladung erneut gesendet) wird       | Nein                                          |
| `document-signature-reminder`  | Erinnerung an einen eingeladenen Unterzeichner                                            | Nein                                          |
| `document-signing-code`        | Ein Unterzeichner einen Bestätigungscode anfordert                                        | Nein                                          |
| `document-completed`           | Abgeschlossen (an alle Parteien) oder die endgültige Kopie über den Spooler gesendet wird | Endgültiges PDF, mit Dokument-ID und Prüflink |
| `document-declined`            | Ein Unterzeichner abgelehnt hat                                                           | Nein                                          |
| `document-voided`              | Das Dokument zurückgezogen wurde                                                          | Nein                                          |
| `document-expired`             | Das Dokument abgelaufen ist                                                               | Nein                                          |

Kunden-Parteien erhalten ihre E-Mails über die Benachrichtigungsgruppe **`documents`** ihres Kundenprofils (sonst an die E-Mail der Partei, sonst an die Profil- oder Login-E-Mail), einschließlich der Kopien der Weiterleitung. Signaturcodes (`document.signing_code`) werden nie weitergeleitet. Mitarbeiter und externe Unterzeichner erhalten ihre E-Mails immer an die Adresse der Partei. Eine Änderung der Weiterleitung `documents` löst den üblichen Sicherheitshinweis zur geänderten Weiterleitung aus. Siehe [E-Mail-Benachrichtigungen](./email-notifications.md#empfänger-und-individuelle-benachrichtigungsweiterleitung).

## Webhooks

| Event                                                                                                 | Wann                                                              |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `document.created`, `document.updated`, `document.deleted`                                            | Entwurf angelegt, geändert oder gelöscht                          |
| `document.sent`                                                                                       | Zur Unterschrift gesendet                                         |
| `document.completed`                                                                                  | Endgültiges PDF archiviert (zusätzlich `documentIdShort`)         |
| `document.declined`, `document.voided`, `document.expired`                                            | Endzustände                                                       |
| `document.delivered`                                                                                  | Endgültige Kopie über den Spooler gesendet (zusätzlich `channel`) |
| `document.party.invited`, `document.party.viewed`, `document.party.signed`, `document.party.declined` | Ereignisse einer Partei                                           |
| `document_template.version_published`                                                                 | Vorlagenversion veröffentlicht                                    |
| `document_building_block.version_published`                                                           | Bausteinversion veröffentlicht                                    |

Dokument-Payloads enthalten `documentId`, `number`, `status`, `language`, `source`, `templateId`, `templateVersionId`, `customerUserId`, `sentAt`, `expiresAt`, `completedAt` und, wo zutreffend, `counts` (`signers`, `signed`, `copyRecipients`), `documentIdShort` und `channel`. Partei-Events ergänzen `partyId`, `roleKey`, `kind`, `action`, `partyStatus`, `signingOrder`, `userId` und `method`. Versions-Events enthalten die ID der Vorlage bzw. des Bausteins, `number`, `version`, `versionId` und `languages`. Titel, Namen, E-Mail-Adressen, Feldwerte, Begründungen und Nachweise sind nie enthalten. Siehe [Webhooks](./webhooks.md#dokumente-und-e-signaturen).

## Aufgabenzentrale

| Typ                                     | Bedingung                                                                                          |
| --------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `decabill.documents.awaiting_signature` | Zur Unterschrift eingeladene Mitarbeiter (jeder Eintrag ist nur für seinen Unterzeichner sichtbar) |
| `decabill.documents.expiring`           | Laufende Dokumente, die innerhalb von 3 Tagen ablaufen                                             |
| `decabill.documents.declined`           | In den letzten 14 Tagen abgelehnte Dokumente                                                       |

Token benötigen `documents:admin`, um sie zu sehen. Siehe [Aufgabenzentrale](./action-center.md).

## Suche

Dokumente (`number`, `title`, `status`, `language`, `customerUserId`), Vorlagen (`number`, `name`) und Bausteine (`number`, `name`, `category`) werden in OpenSearch indiziert, mit dem üblichen SQL-Fallback. Siehe [Suchindizes](./search-indexes.md).

## Einstellungen

**Administration → Einstellungen → Dokumente**:

| Einstellung                           | Standard  | Bedeutung                                                                                                                                |
| ------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `DOCUMENT_DEFAULT_EXPIRY_DAYS`        | `30`      | Frist für die Unterzeichnung neuer Dokumente (1 bis 365 Tage)                                                                            |
| `DOCUMENT_REMINDER_FIRST_DAYS`        | `3`       | Tage bis zur ersten Erinnerung (1 bis 90)                                                                                                |
| `DOCUMENT_REMINDER_INTERVAL_DAYS`     | `5`       | Tage zwischen weiteren Erinnerungen (1 bis 90)                                                                                           |
| `DOCUMENT_ALLOW_PAPER_DEFAULT`        | `false`   | Papierunterschriften bei neuen Dokumenten erlaubt                                                                                        |
| `DOCUMENT_SIGNING_CONSENT_TEXT`       | eingebaut | Einwilligungstext auf der Signaturseite; Sprachvarianten `_EN`, `_DE` (siehe [Dokumentsprachen](./document-languages.md#mandantentexte)) |
| `DOCUMENT_SIGNING_CODE_TTL_MINUTES`   | `15`      | Gültigkeit der Signaturcodes (5 bis 60 Minuten)                                                                                          |
| `DOCUMENT_PLATFORM_KEY_ROTATION_DAYS` | `365`     | Automatische Rotation des Plattformsiegel-Schlüssels (30 bis 3650 Tage)                                                                  |
| `DOCUMENT_SIGNER_KEY_VALIDITY_DAYS`   | `730`     | Gültigkeit der Unterzeichnerschlüssel; Erneuerung bei der nächsten Unterschrift nach Ablauf (30 bis 3650 Tage)                           |

## Schlüssel und rechtliche Einordnung

Jeder Mandant hat eine eigene Signatur-PKI (`billing_signing_keys`, private Schlüssel mit AES-256-GCM verschlüsselt, von der API nie zurückgegeben):

- **Stammzertifikat des Mandanten** (`tenant_ca`): bei der ersten Verwendung erzeugt, 20 Jahre gültig; stellt alle anderen Zertifikate aus.
- **Plattformsiegel** (`platform_seal`): ECDSA-P-256-Schlüssel, der erzeugte PDFs versiegelt (Rechnungen, Gutschriften, Angebote, Auftragsbestätigungen, Mahnungen, Aufwandsberichte, Lagerbewegungsbelege, Vorlagenmuster, Inhalts- und endgültige PDFs von Dokumenten). Er rotiert nach `DOCUMENT_PLATFORM_KEY_ROTATION_DAYS` oder manuell: `POST /admin/billing/signing-keys/platform/rotate` (nur Admins). Die Liste der Schlüssel zeigt neue und ausgemusterte Schlüssel ohne Aktualisieren.
- **Unterzeichnerschlüssel** (`signer`): ein P-256-Schlüssel je unterzeichnender Identität (Benutzerkonto oder externer Unterzeichner, identifiziert über die E-Mail), Zertifikat von der Mandanten-CA (Name, E-Mail). Erneuerung nach `DOCUMENT_SIGNER_KEY_VALIDITY_DAYS` bei der nächsten Unterschrift.
- Ausgemusterte Schlüssel und Zertifikate bleiben erhalten, damit ältere Dokumente prüfbar bleiben.

| Signatur                        | Einordnung (dokumentiert)                                                                                                                                                         |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unterzeichner mit Konto         | Vergleichbar mit einer fortgeschrittenen elektronischen Signatur: eigener Schlüssel je Konto, bestätigt per Passwort und zweitem Faktor oder E-Mail-Code; keine Identitätsprüfung |
| Externe (anonyme) Unterzeichner | Einfache elektronische Signatur mit vollständigem Nachweis (E-Mail-Code, IP, Browser, Zeit, Einwilligung, Ereignisprotokoll)                                                      |
| Plattformsiegel                 | Fortgeschrittenes elektronisches Siegel des Mandanten                                                                                                                             |

Das Stammzertifikat erzeugt Decabill selbst; PDF-Reader wie Adobe Acrobat zeigen die Signaturen daher als „Gültigkeit unbekannt“, bis dem Stammzertifikat vertraut wird. Admins laden die Stammzertifikate herunter (`GET /admin/billing/signing-keys/root-certificates`, PEM, aktive und ausgemusterte) und importieren sie bei Bedarf als vertrauenswürdige Zertifikate. Die [Prüfseite](#prüfung) funktioniert auch ohne diesen Schritt.

## API

| Bereich                     | Endpunkte                                                                                                                                                                                                                                                                                                 | Zugriff                                                |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Dokumente (Admin)           | `GET`/`POST /admin/billing/documents`, `GET`/`PUT`/`DELETE …/{id}`, `POST …/{id}/preview`, `POST …/{id}/send`, `POST …/{id}/void`, `POST …/{id}/parties/{partyId}/replace`, `POST …/{id}/resend/{partyId}`, `GET …/{id}/content`, `GET …/{id}/final`, `POST …/{id}/links`, `DELETE …/{id}/links/{linkId}` | Admins, Manager; `documents:admin`                     |
| Zustellung und Druck        | `POST /admin/billing/documents/{id}/deliver`, `POST /admin/billing/documents/{id}/pdf/spool`                                                                                                                                                                                                              | `documents:admin` (+ `letters:admin`, `spooler:admin`) |
| Hochgeladene PDFs           | `POST /admin/billing/document-sources`, `GET /admin/billing/document-sources/{storedFileId}`                                                                                                                                                                                                              | Admins, Manager; `documents:admin`                     |
| Vorlagen                    | `GET`/`POST /admin/billing/document-templates`, `GET`/`PUT …/{id}`, `POST …/{id}/publish` (Admins), `POST …/{id}/archive`, `POST …/{id}/unarchive`, `POST …/{id}/preview`, `GET …/{id}/versions`, `GET …/{id}/versions/{versionId}`, `GET …/{id}/versions/{versionId}/specimen?language=`                 | Admins, Manager; `documents:admin`                     |
| Bausteine                   | `GET`/`POST /admin/billing/document-building-blocks`, `GET`/`PUT …/{id}`, `POST …/{id}/publish` (Admins), `POST …/{id}/archive`, `POST …/{id}/unarchive`, `GET …/{id}/versions`, `GET …/{id}/versions/{versionId}`                                                                                        | Admins, Manager; `documents:admin`                     |
| Unterzeichnen (Mitarbeiter) | `GET /admin/billing/documents/{id}/signing`, `GET …/signing/content`, `POST …/signing/request-code`, `POST …/signing/confirm`, `POST …/signing/sign`, `POST …/signing/decline`, `POST …/signing/paper`; `POST /admin/billing/documents/{id}/parties/{partyId}/paper` (Upload im Namen, `documents:admin`) | Admins, Manager; `documents:read` / `documents:write`  |
| Kunden                      | `GET /documents`, `GET /documents/{id}`, `GET …/{id}/content`, `GET …/{id}/final`, `GET`/`POST /documents/{id}/signing…` (dieselben Signaturrouten wie für Mitarbeiter)                                                                                                                                   | `documents:read` / `documents:write`                   |
| Externe Unterzeichner       | `GET /public/documents/sign/{token}`, `GET …/{token}/content`, `POST …/{token}/request-code`, `POST …/{token}/verify-code`, `POST …/{token}/sign`, `POST …/{token}/decline`, `POST …/{token}/paper`                                                                                                       | Öffentlich, gedrosselt                                 |
| Prüfung                     | `POST /public/documents/verify`, `GET /public/documents/verify/document-id`                                                                                                                                                                                                                               | Öffentlich, gedrosselt                                 |
| Signaturschlüssel           | `GET /admin/billing/signing-keys`, `POST /admin/billing/signing-keys/platform/rotate`, `GET /admin/billing/signing-keys/root-certificates`                                                                                                                                                                | Nur Admins; `documents:admin`                          |

Vollständige Schemas: [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml).

## Weiterführende Dokumentation

- **[Dokumentsprachen](./document-languages.md)** Sprache von Dokumenten, E-Mails und Vorlagen
- **[Spooler](./spooler.md)** Abgeschlossene Dokumente senden und drucken
- **[E-Mail-Benachrichtigungen](./email-notifications.md)** Dokument-E-Mails und die Weiterleitungsgruppe `documents`
- **[Webhooks](./webhooks.md)** Dokument-Events
- **[Datei-Explorer](./file-explorer.md)** Bereiche `documents/*` und Dokument-IDs
- **[Nummernkreise](./numbering.md)** Nummern `DOC`, `TPL` und `BLK`
- **[Authentifizierung](./authentication.md)** Scopes `documents:*`
- **[Aufgabenzentrale](./action-center.md)** Signatur-Aufgaben
