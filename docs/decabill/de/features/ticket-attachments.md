<!-- nav: Ticket-Anhänge -->

# Anhänge an Projekt-Tickets

Projekt-Tickets in Decabill unterstützen Dateianhänge unterhalb der Ticketbeschreibung.

Anhänge werden über die gemeinsame Dateispeicher-Abstraktion im Bereich `projectTicketAttachments` gespeichert und in der vorhandenen Registry `billing_stored_files` registriert, einschließlich Inhalts-Hashes und Signaturen, wenn die Signierung aktiviert ist. Die Dateien sind im Datei-Explorer für Admins unter `project/tickets/attachments/...` sichtbar.

## Sicherheit

Die Anhang-Endpunkte erfordern zusätzlich zu den PAT-Scopes Zugriff auf das Projekt:

- `attachments:read` zum Auflisten/Herunterladen.
- `attachments:admin` zum Hochladen/Löschen (nur Admins).

Die API ermittelt immer zuerst Projekt und Ticket; allein über einen Speicherschlüssel wird nie Download-Zugriff gewährt.

- Uploads werden schon beim Streaming begrenzt (eine Datei, `DECABILL_TICKET_ATTACHMENT_MAX_BYTES`, Standard 25 MiB): Größere Dateien werden mit `413` abgelehnt, bevor sie gepuffert werden.
- Downloads werden immer als `Content-Disposition: attachment` mit `X-Content-Type-Options: nosniff` ausgeliefert. Nur PDF, PNG, JPEG, GIF, WebP und reiner Text behalten ihren gespeicherten Content-Type; alle anderen Typen (HTML, SVG, Skripte) werden als `application/octet-stream` ausgeliefert, sodass eine hochgeladene Datei nie im Origin der Console ausgeführt werden kann.

## Autoren von Kommentaren

Ticket-Kommentare enthalten die E-Mail-Adresse des Autors nur für Admins und Manager (und den statischen API-Schlüssel) sowie für den Autor selbst. Kunden, die eine Antwort von Mitarbeitenden lesen, erhalten `authorIsStaff: true` ohne E-Mail-Adresse, und die Console zeigt stattdessen **Support** an. Der Broadcast des Projekt-Boards (`ticketCommentCreated`) enthält nie die E-Mail-Adresse eines Autors aus dem Team.
