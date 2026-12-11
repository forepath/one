<!-- nav: Dateianhänge -->

# Dateianhänge

Agenstra unterstützt Anhänge an Tickets, Wissensseiten und Chat-Prompts.

## Unterstützte Objekte

- Tickets: Anhänge erscheinen unter der Ticketbeschreibung und sind in den DTOs der Ticketliste und -details enthalten.
- Wissensseiten: Anhänge erscheinen unter der Seitenbeschreibung und sind in den Seiten- bzw. Baum-DTOs enthalten.
- Chat-Prompts und Plan-Verfeinerung: Sie können Dateien über die Kontextauswahl hochladen oder auf das Chat-Eingabefeld ziehen. Die Nachricht speichert die Metadaten des Anhangs und zeigt unter der Benutzernachricht eine kleine Karte zum Herunterladen an.

## Speicherung und Agentenkontext

Die Inhalte der Anhänge werden über die gemeinsame Dateispeicher-Abstraktion im Bereich `agenstraAttachments` gespeichert. Die Datenbank enthält nur Metadaten und einen generierten Speicherschlüssel; von Benutzern angegebene Dateinamen werden bereinigt und nie als Pfadwurzel verwendet.

Verweist ein Chat-Prompt auf Tickets oder Seiten, werden deren Anhänge bei der Kontextanreicherung aufgelöst. Explizite Chat-Anhänge werden auf dieselbe Weise aufgelöst. Die aufgelösten Dateien werden über die controller-interne `system-files`-API des Managers in jeden ausgewählten Agent-Container unter `/opt/agenstra/context/...` kopiert; der Manager schreibt diese Dateien als root und härtet sie so, dass der Runtime-Benutzer sie lesen, aber nicht schreiben kann. Über die benutzerseitige, auf den Workspace beschränkte Datei-API sind sie nicht erreichbar.

## Sicherheit

Alle Upload-, Listen- und Download-Vorgänge ermitteln vor dem Dateizugriff den zugehörigen Workspace. Downloads erfordern den Metadatensatz des Anhangs und Zugriff auf den Workspace; rohe Speicherschlüssel dienen daher nicht als Berechtigungsnachweis.

Uploads akzeptieren eine Datei mit höchstens `AGENSTRA_ATTACHMENT_MAX_BYTES` (Standard: 25 MiB). Das Limit greift bereits beim Parsen des Multipart-Bodys; größere Uploads werden daher mit **413** abgebrochen, bevor sie gepuffert werden oder eine Zugriffsprüfung läuft. Uploads unterliegen einem Rate Limit von 30 Requests pro Minute und Client-IP (darüber **429**).
