<!-- nav: Dokument-Branding -->

# Dokument-Branding

Generierte PDFs tragen optional ein **Logo** und eine **Markenfarbe**. Das gilt für Rechnungen, Gutschriften (Storno- und Teilgutschriften), Angebote, Aufwandsberichte zu Projekten und Belege zu Lagerbewegungen. Kopien von Lieferantenrechnungen verwenden dieselbe Markenfarbe, zeigen aber nie das eigene Logo: Es handelt sich um Dokumente des Lieferanten, und das eigene Logo würde sie falsch zuordnen. Lageretiketten bleiben unverändert.

## Einstellungen

| Einstellung                    | Wert                                                                                               | Ohne Wert                 |
| ------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------- |
| `BILLING_DOCUMENT_LOGO`        | Base64-`data:`-URI eines PNG-, JPEG-, WebP- oder SVG-Bilds mit höchstens 65536 Zeichen (ca. 48 KB) | Kein Logo                 |
| `BILLING_DOCUMENT_BRAND_COLOR` | Hex-Farbe `#rrggbb` (`#rgb` wird erweitert)                                                        | `#32a852` (Decabill-Grün) |

Beide Einstellungen setzen Sie in der Billing Console unter **Administration → Einstellungen → Dokumente**. Sie werden wie jede Mandanteneinstellung aufgelöst: Überschreibung für den **Mandanten** → Überschreibung für **alle Mandanten** → Umgebungsvariable → Standardwert. Die Zeile für das Logo bietet eine Dateiauswahl mit Vorschau. **Bild entfernen** speichert einen leeren Wert; so kann ein Mandant (oder die Ebene „alle Mandanten“) ein Logo abschalten, das er sonst erben würde. Das Zurücksetzen entfernt die Überschreibung, und es gilt wieder die nächste Ebene.

API: `PUT` / `DELETE /admin/billing/settings/{settingKey}` (nur Rolle Administrator, PAT-Scope `settings:admin`).

## Layout

- Das Logo steht oben rechts im Dokumentkopf (56 px hoch, höchstens 200 px breit, Seitenverhältnis bleibt erhalten). Breite Logos mit geringer Höhe eignen sich am besten.
- Die Markenfarbe wird nur für die Dokumentart im Kopf verwendet (z. B. „Invoice“). Alle anderen Texte, Rahmen und Linien bleiben neutral; wählen Sie eine Farbe, die dunkel genug ist, um auf Weiß gut lesbar zu sein.
- Inhaltsblöcke (Dokumentdaten, Adressen, Tabellen, Summen, Notizen, Bedingungen, Zahlungsdaten) sind von 1 px breiten Rahmen mit gleichmäßigem Innenabstand umgeben; Text in den Rahmen fluchtet mit den Tabellenzellen.

## Validierung und Sicherheit

- Akzeptiert werden nur `data:`-URIs, nie entfernte URLs: PDFs werden serverseitig gerendert, und über eine URL könnte der Renderer beliebige (interne) Adressen abrufen.
- Die dekodierten Bytes müssen zum angegebenen Typ passen (PNG-/JPEG-/WebP-Signatur, SVG-Wurzelelement). SVGs mit `DOCTYPE` oder Entity-Deklarationen werden abgelehnt. Bilder werden per `<img>` eingebettet; dort führen Browser keine Skripte aus und laden keine externen Ressourcen.
- Werte aus Umgebungsvariablen werden beim Rendern von Dokumenten auf dieselbe Weise geprüft; ein ungültiger Wert wird protokolliert und ignoriert (kein Logo / Standardfarbe).

## Bestehende Dokumente

Das Branding greift, wenn ein PDF erzeugt wird. Bereits gespeicherte PDFs (ausgestellte Rechnungen, archivierte Angebote, signierte Dokumente) werden nicht neu gerendert.
