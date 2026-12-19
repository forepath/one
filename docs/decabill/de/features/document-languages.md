<!-- nav: Dokumentsprachen -->

# Dokumentsprachen

Decabill erzeugt jedes an Empfänger gerichtete PDF und jede E-Mail in der Sprache des Empfängers. Unterstützt werden **Englisch (`en`)** und **Deutsch (`de`)**; weitere Sprachen lassen sich durch einen zusätzlichen Meldungskatalog ergänzen. Jedes ausgestellte Dokument liegt in genau **einer** Sprache vor: Eine archivierte Datei mischt nie Sprachen. Nur Vorlagen und Bausteine von [Dokumente und E-Signaturen](./documents-and-signatures.md) enthalten mehrere Sprachvarianten.

## Ermittlung der Sprache

Die Sprache einer Ausgabe wird in dieser Reihenfolge ermittelt:

1. die **Profilsprache** des Empfängers (Kundenprofil bei Kundenausgaben, Mitarbeiterprofil bei Ausgaben an einen Mitarbeiter),
2. die **Standardsprache des Mandanten** `BILLING_DEFAULT_LANGUAGE` (Einstellung unter **Administration → Einstellungen → Dokumente**: Wert des Mandanten, dann der Wert für alle Mandanten, dann die Umgebung),
3. **Englisch** (`en`).

Interne Ausgaben ohne Empfänger (Lageretiketten, interne Lagerbewegungsbelege, Fahrtenbücher und Unfallberichte, Inkasso-Fallakten für das Inkassobüro, erzeugte Buchungs- und Journaltexte) verwenden die Standardsprache des Mandanten.

## Profilsprache

Kunden- und Mitarbeiterprofile haben ein optionales Feld **Sprache** (`language`: `en`, `de` oder leer für die Standardsprache des Mandanten):

- Kunden setzen es in ihrem eigenen Profil, Admins und Manager in der Kundenverwaltung.
- Admins setzen es in Mitarbeiterprofilen.
- Die Console füllt es beim Anlegen eines Profils mit der aktuellen Console-Sprache vor.
- Eine Änderung wirkt sich nur auf danach erzeugte Dokumente aus; ausgestellte Dokumente behalten ihre Sprache.
- Die Webhooks `customer_profile.*` und `employee_profile.*` enthalten `language`.

Konto-E-Mails des Identitätsdienstes (E-Mail-Bestätigung, Passwort zurücksetzen, Anmeldecodes) verwenden die Sprache des Mitarbeiterprofils des Kontos, sonst die seines Kundenprofils, sonst die Standardsprache des Mandanten.

## Eingefrorene Sprache

Die ermittelte Sprache wird bei jedem ausgestellten Datensatz gespeichert: Rechnungen, Gutschriften und Stornobelege, Angebote und Auftragsbestätigungen, Mahnungen, Inkassofälle, Lagerbewegungen, Briefe und zu unterzeichnende Dokumente. Neu erzeugte PDFs, abgeleitete Gutschriften und Kopien verwenden die gespeicherte Sprache, sodass ein erneut heruntergeladenes PDF genau wie das Original aussieht. Vor der Mehrsprachigkeit ausgestellte Datensätze wurden auf Englisch erzeugt und sind mit `en` gekennzeichnet.

| Ausgabe                                                         | Sprache                                                                                          |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Rechnung, Rechnungs-E-Mail, Texte im E-Rechnungs-XML            | Kunde bei Ausstellung (eingefroren)                                                              |
| Gutschrift, Stornobeleg                                         | Sprache der Rechnung                                                                             |
| Angebot, Auftragsbestätigung, Angebots-E-Mails                  | Kunde beim Archivieren (eingefroren)                                                             |
| Mahnung und Mahn-E-Mail                                         | Kunde bei Ausstellung der Mahnung (eingefroren)                                                  |
| Inkasso-Fallakte                                                | Standardsprache des Mandanten (an das Inkassobüro gerichtet)                                     |
| Projekt-Aufwandsbericht                                         | Abgerechnet: Sprache der Rechnung; sonst die Sprache des Projektkunden                           |
| Belege zu Ausleihe und Rückgabe im Lager                        | Ausleihender (Kunden- oder Mitarbeiterprofil), sonst Standardsprache des Mandanten (eingefroren) |
| Einlagerungs-, Umlagerungs- und Entnahmebelege                  | Standardsprache des Mandanten (intern, eingefroren)                                              |
| Deckblatt für den Postversand                                   | Sprache des Briefs (eingefroren)                                                                 |
| Weitere Kunden-E-Mails (Abonnements, Zahlungen, Add-ons, ...)   | Kundenprofil                                                                                     |
| Zu unterzeichnendes Dokument, seine Protokollseiten und E-Mails | Je Dokument gewählt (siehe unten)                                                                |

PDFs tragen die Sprache in `<html lang>` und in den PDF-Metadaten; Titel und Anhangsbeschreibungen von Factur-X sind lokalisiert. Datumsangaben, Zahlen, Beträge, Entfernungen und Ländernamen werden für die Sprache formatiert. Spaltenüberschriften von Exporten (DATEV, CSV, GDPdU, SAF-T und ähnliche) folgen ihren Formatvorgaben und werden nicht übersetzt.

## Zu unterzeichnende Dokumente

Ein zu unterzeichnendes Dokument hat genau eine Sprache, die beim Anlegen des Entwurfs gewählt wird: standardmäßig die Profilsprache der ersten Kunden- oder Mitarbeiter-Partei, sonst die Standardsprache des Mandanten. Solange das Dokument ein Entwurf ist, lässt sie sich ändern. Inhalts-PDF, Protokollseiten, Stempel und alle Dokument-E-Mails (auch an externe Unterzeichner) verwenden diese Sprache. Das Senden wird abgelehnt, wenn ein im Dokument verwendeter Baustein keinen Text in dieser Sprache hat.

## Vorlagen und Bausteine

Vorlagen und Bausteine sind die einzigen mehrsprachigen Artefakte:

- Eine Version enthält eine Variante je Sprache mit identischer Struktur (dieselben Felder, Rollen und Blöcke); das Veröffentlichen erzwingt dies.
- Eine Vorlage deklariert ihre Sprachen; beim Veröffentlichen werden je Sprache ein Muster-PDF und eine Definition (JSON) archiviert.
- Der Editor hat eine Sprachumschaltung, um jede Variante zu bearbeiten.
- Ein aus einer Vorlage erstelltes Dokument verwendet die Variante der Dokumentsprache.

## Mandantentexte

Mandantentexte, die auf Dokumente gedruckt werden, haben Sprachvarianten mit dem Namen `<KEY>_<LANG>`. Ein Dokument verwendet die Variante seiner Sprache, sonst die einfache Einstellung:

| Einstellung                           | Varianten                                                                          |
| ------------------------------------- | ---------------------------------------------------------------------------------- |
| `BILLING_DEFAULT_DELIVERY_TERMS_TEXT` | `BILLING_DEFAULT_DELIVERY_TERMS_TEXT_EN`, `BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE` |
| `DOCUMENT_SIGNING_CONSENT_TEXT`       | `DOCUMENT_SIGNING_CONSENT_TEXT_EN`, `DOCUMENT_SIGNING_CONSENT_TEXT_DE`             |

- **Mahnstufen** haben je Sprache Name, Einleitung und Schlusstext (`translations`); die einfachen Felder sind die Texte der Standardsprache. Standardtexte gibt es auf Englisch und Deutsch.
- **Steuerhinweise** (Reverse Charge, Befreiungsgründe und ähnliche) werden in der Dokumentsprache gedruckt.
- **Dokumentnotizen** und andere auf einem Dokument eingegebene freie Texte werden so gedruckt, wie sie eingegeben wurden.

## Weiterführende Dokumentation

- **[Dokumente und E-Signaturen](./documents-and-signatures.md)**
- **[Kundenprofile](./customer-profiles.md)** und **[Mitarbeiterprofile](./employee-profiles.md)**
- **[E-Mail-Benachrichtigungen](./email-notifications.md)**
- **[Zahlungs- und Lieferbedingungen](./document-terms.md)**
- **[Mahnwesen und Inkasso](./dunning.md)**
- **[Umgebungskonfiguration](../deployment/environment-configuration.md)**
