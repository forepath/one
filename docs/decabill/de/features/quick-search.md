<!-- nav: Schnellsuche -->

# Schnellsuche

Ein Suchfeld in der oberen Leiste der Konsole, das zu Seiten, Diensten und Einträgen springt, im Kundenbereich und in der Administration.

## Bedienung

- Öffnen Sie die Suche über das Feld in der oberen Leiste, mit **Strg + K** (**⌘ + K** auf dem Mac) oder mit **/** außerhalb eines Textfelds. Auf schmalen Bildschirmen ist das Feld ein Lupensymbol.
- Für Seiten genügt ein Zeichen, für Einträge sind es zwei. Seiten erscheinen sofort, Einträge kurz danach.
- **↑** und **↓** wählen ein Ergebnis, **Enter** öffnet es, **Strg + Enter** (**⌘ + Enter**) öffnet es in einem neuen Tab, **Esc** schließt die Suche.
- Mehrere Wörter grenzen die Ergebnisse ein: Jedes Wort muss vorkommen.
- Wer Zugriff auf die Administration hat, bekommt eine Liste für beide Bereiche. Jedes Ergebnis nennt, ob es zum **Kundenbereich** oder zur **Administration** gehört, und beim Öffnen wechselt der Modus der Konsole mit. Ihre eigenen Sicherheitseinstellungen, Zugriffstoken und autorisierten Apps sind in beiden Bereichen gleich; sie sind mit **Authentifizierung** gekennzeichnet und behalten den aktuellen Modus bei.

## Was gefunden wird

**Seiten**: jede Seite Ihrer Navigation, auch die in Gruppen, im Kontomenü und die der Module, die Sie nutzen, dazu die Seiten darunter (zum Beispiel Buchhaltung, Journal). Gebräuchliche andere Wörter funktionieren ebenfalls, etwa "2FA" für Sicherheit oder "Gutschrift" für die Abrechnung.

**Einträge**, höchstens fünf je Art und Bereich und 40 insgesamt:

| Bereich        | Einträge                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kundenbereich  | Ihre Dienste (Name, Tarif, Abonnementnummer, Hostname, Domainname, IP-Adresse), Abonnements, Rechnungen, Angebote, Dokumente, Projekte, Tickets, Meilensteine, Warenbestellungen, Sendungen, offene Rückstände, Cloud-Konten und DNS-Konten                                                                                                                                                                                       |
| Administration | Dienste, Abonnements, Kunden, Rechnungen, Angebote, Dokumente, Projekte, Tickets, Meilensteine, Warenbestellungen, Sendungen, offene Rückstände, Cloud-Konten, DNS-Konten, Lieferanten, Lieferantenrechnungen, Benutzer, Tarife, Anbieter, Add-ons, Skripte, Zähler, Aktionen, Lagerartikel, Lager, Fahrzeuge, Dokumentvorlagen, Textbausteine und, wenn aktiviert, DATEV-Exporte; Mitarbeiterprofile nur für die Rolle **Admin** |
| Module (beide) | Domains, DNS-Zonen, Subdomains (nur Kundenbereich), Netzwerke, Swarms, installierte Anwendungen, Backup-Pläne und -Ziele, Firewall-Vorlagen, IDS-/IPS-Vorlagen, Alarmkanäle und Alarmvorlagen                                                                                                                                                                                                                                     |

Einträge mit eigener Seite öffnen sich dort. Die übrigen öffnen ihre Liste, gefiltert auf den Eintrag. Entwürfe von Rechnungen und Angeboten haben noch keine Nummer und werden nicht gefunden.

Ergebnisse, deren Name oder Nummer genau Ihrem Text entspricht, stehen mit ihrer Gruppe oben.

Hostnamen, Domainnamen und IP-Adressen eines Dienstes sind die, die seine Seite zeigt. Adressen werden gefunden, sobald der Status des Dienstes zum ersten Mal gelesen wurde. Domains mit Sonderzeichen werden mit vollem Namen oder ganzen Wörtern vom Anfang an gefunden (`müller.de`), nicht mit einem Wortteil.

## Zugriff

- Was gefunden wird, entscheidet der Server, nach denselben Regeln wie die Listen: Kunden finden nur ihre eigenen Einträge, Manager und Admins die des aktuellen Mandanten, und Mitarbeiterprofile bleiben den Admins vorbehalten.
- Admins und Manager finden im Kundenbereich ihre eigenen Dienste und Rechnungen, dort nie die anderer Kunden.
- Jedes Ergebnis wird beim Suchen aus der Datenbank gelesen. Ein Eintrag, der gelöscht wurde oder den Sie nicht öffnen dürfen, erscheint nicht, auch wenn der Suchindex ihn noch kennt.
- Einträge eines Moduls werden nur gefunden, solange die Seite des Moduls in Ihrer Navigation steht. Nach dem Buchen oder Kündigen eines Add-ons kann das bis zu 30 Sekunden dauern.
- Kunden sehen in Ergebnissen keine E-Mail-Adressen und keine internen Notizen. Ziele, Kanäle und Konten werden nur über ihren Namen gefunden, nie über Adresse oder Zugangsdaten.
- Persönliche Zugriffstoken benötigen `search:read` und finden eine Art von Einträgen nur mit dem Scope ihrer Liste, zum Beispiel `invoices:read` für eigene Rechnungen und `invoices:admin` für die des Mandanten. Namen verknüpfter Einträge, etwa der Kunde einer Rechnung, fehlen ohne deren Scope.
- KI-Assistenten, die über den [MCP-Server](./mcp-server.md) verbunden sind, nutzen dieselbe Suche mit den Scopes ihres Tokens. Administratoren können den Bereich `search` dort abschalten. Bereiche, die sie abgeschaltet haben, etwa `invoices`, fehlen auch in den Ergebnissen.

## Betrieb

Mit aktivierten [Suchindizes](./search-indexes.md) werden die meisten Einträge der Administration in OpenSearch gesucht; Dienste und die Einträge der Module kommen immer aus der Datenbank. Ohne sie, oder solange OpenSearch nicht antwortet, wird die Datenbank durchsucht. Eine Einrichtung ist nicht nötig. Die API-Route ist `GET /quick-search?q=`, wahlweise mit `area=customer` oder `area=admin`, begrenzt auf 120 Suchen pro Minute.
