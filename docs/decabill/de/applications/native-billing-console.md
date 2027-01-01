<!-- nav: Desktop-App -->

# Decabill Desktop (native Billing Console)

Decabill Desktop (`apps/decabill/native-billing-console`) ist die Electron-Shell um die Billing Console. Sie führt dieselbe Console aus wie die Web-Bereitstellung (ausgeliefert von einem mitgelieferten lokalen SSR-Server). Über **Settings (⚙) → Configuration URL** verweisen Sie sie auf die Laufzeitkonfiguration Ihrer Umgebung, also die `CONFIG`-URL. Sie ist ein zusätzlicher Kanal neben der Web-Console und erscheint mit jeder Decabill-Version über die gemeinsame Desktop-Release-Pipeline von ForePath (`tools/desktop-release` im Repository).

## Downloads

Alle Dateien werden unter [downloads.decabill.com](https://downloads.decabill.com/) im Pfad `releases/<version>/desktop/` veröffentlicht:

| Plattform     | Datei                                                             | Signiert mit                                  |
| ------------- | ----------------------------------------------------------------- | --------------------------------------------- |
| Windows (x64) | `decabill_<version>_amd64.exe` (Installationsprogramm)            | Authenticode                                  |
| Windows (x64) | `native-billing-console-win32-x64-<version>.zip`                  | Authenticode (Binärdateien)                   |
| Linux (x64)   | `decabill_<version>_amd64.deb`, `decabill-<version>-1.x86_64.rpm` | GPG-Schlüssel von ForePath (rpm, Repositorys) |
| Linux (x64)   | `native-billing-console-linux-x64-<version>.zip`                  | nur Prüfsummen                                |

Jede Datei ist zusätzlich mit ihrer SHA-256-Prüfsumme in `SHA256SUMS` und im signierten Release-Manifest aufgeführt; siehe [Integrität der Desktop-Releases](../security/vulnerability-reporting-and-artifacts.md#integrität-der-desktop-releases). macOS-Builds (`native-billing-console-darwin-<arch>-<version>.zip`, mit Developer ID signiert und notarisiert) werden veröffentlicht, sobald die Apple-Signatur-Secrets konfiguriert sind; die Pipeline dafür steht bereits. Betriebssystemsignaturen werden angebracht, sobald die Signaturzertifikate von ForePath in der Release-Pipeline konfiguriert sind. Releases, die davor gebaut wurden, sind nicht signiert (nur Prüfsummen und das signierte Release-Manifest; siehe [DR-007](../security/accepted-risks.md#dr-007-desktop-app-noch-keine-vom-betriebssystem-anerkannte-code-signatur)).

## Unter Linux aus dem Paket-Repository installieren

Die apt- und rpm-Repositorys sind mit dem Desktop-GPG-Schlüssel von ForePath signiert (`https://downloads.decabill.com/forepath-desktop.asc`). Updates kommen danach über den Paketmanager.

**Debian / Ubuntu**

```bash
curl -fsSL https://downloads.decabill.com/forepath-desktop.asc | sudo gpg --dearmor -o /usr/share/keyrings/forepath-desktop.gpg
sudo curl -fsSL -o /etc/apt/sources.list.d/decabill.sources https://downloads.decabill.com/apt/decabill-stable.sources
sudo apt update && sudo apt install decabill
```

**Fedora / RHEL / openSUSE (dnf / zypper)**

```bash
sudo rpm --import https://downloads.decabill.com/forepath-desktop.asc
sudo curl -fsSL -o /etc/yum.repos.d/decabill.repo https://downloads.decabill.com/rpm/stable/decabill.repo
sudo dnf install decabill
```

Für den Beta-Kanal verwenden Sie stattdessen `decabill-beta.sources` bzw. `rpm/beta/decabill.repo`. Vergleichen Sie den Fingerabdruck des Schlüssels (`gpg --show-keys forepath-desktop.asc`) mit dem Fingerabdruck des Desktop-Schlüssels von ForePath `03A2 B840 2D07 34AA 6408  E6D1 286C 65B8 2D78 8747`, bevor Sie ihm vertrauen.

## Updates in der App

Die App sucht eine Minute nach dem Start und danach alle sechs Stunden nach Updates, oder auf Anforderung über **Settings (⚙) → Check for updates** (macOS: Anwendungsmenü **Settings → Check for Updates...**).

- **Kanäle**: **Stable** (Standard) oder **Beta**, auswählbar im selben Einstellungsdialog bzw. Menü. Eine Beta-Installation erhält Beta- und Stable-Releases, eine Stable-Installation nur Stable-Releases. Wechseln Sie von Beta zurück zu Stable, bleibt die installierte Beta-Version erhalten, bis es ein neueres Stable-Release gibt – die App installiert nie eine ältere Version.
- **Prüfung vor der Installation**: Der Update-Feed verweist nur auf das Release. Die App lädt das **signierte Decabill-Release-Manifest** herunter, prüft dessen ECDSA-Signatur gegen die in die App kompilierten öffentlichen Schlüssel und kontrolliert Produkt, Version und Kanal sowie, dass die Version neuer ist als die installierte. Danach lädt sie die Datei für die Plattform herunter und prüft deren SHA-256-Prüfsumme und Größe gegen das Manifest. Alles, was nicht übereinstimmt, wird abgelehnt.
- **macOS**: Die geprüfte ZIP-Datei wird über den Squirrel.Mac-Updater von Electron eingespielt, der zusätzlich verlangt, dass das Update dieselbe Developer-ID-Signatur trägt; die App startet anschließend in der neuen Version neu.
- **Windows** (Installationen per Installationsprogramm): Das geprüfte Installationsprogramm läuft im Hintergrund und startet die App neu. Ist die installierte App mit Authenticode signiert, muss das Installationsprogramm vom selben Herausgeber signiert sein. Bei ZIP-Installationen erscheint stattdessen ein Download-Link.
- **Linux**: deb- bzw. rpm-Installationen erhalten den Hinweis, mit `sudo apt update && sudo apt install --only-upgrade decabill` oder `sudo dnf upgrade decabill` zu aktualisieren; ZIP-Installationen erhalten einen Download-Link.
- Entwicklungs-Builds (`0.0.0`, nicht paketiert) suchen nie nach Updates.

Die Einstellungen liegen in `config.json` im Benutzerdatenverzeichnis der App (`updateChannel`, neben `configUrl` und der optionalen `navigationAllowlist`). Update-Downloads landen dort in `updates/` und werden beim nächsten Download ersetzt. Update-Aktivitäten werden in `logs/main.log` protokolliert.

## Sicherheit der Desktop-Shell

- **Eingebetteter Console-Server**: Die App startet den Console-Server auf einem freien lokalen Port, gebunden ausschließlich an `127.0.0.1` (`HOST=127.0.0.1`), mit erzwungener Content Security Policy (`CSP_ENFORCE=true`) und in installierten Builds mit `NODE_ENV=production`. Die Kartenkacheln der Fuhrparkseiten stammen aus `CSP_IMG_SRC_EXTRA` (`https://tile.openstreetmap.org`, sofern nicht gesetzt). Die Fenster laden `http://127.0.0.1:<port>`. Die Origins der Server, die die Laufzeitkonfiguration (`configUrl`) nennt, werden in `CSP_CONNECT_SRC_EXTRA` des Servers aufgenommen (mitsamt ihren WebSocket-Origins), damit selbst gehostete APIs über reines http erreichbar bleiben; eine `configUrl` mit reinem http setzt für den Server `CONFIG_ALLOW_INSECURE_HTTP=true`.
- **Fenster**: Jedes Fenster und jede Ansicht läuft in einer Sandbox mit Context Isolation und ohne Node-Integration; die Entwicklertools stehen nur in Entwicklungs-Builds zur Verfügung. Mitgelieferte Seiten (Startbildschirm, Titelleiste, Einstellungen) navigieren nie.
- **Berechtigungen**: Die Console-Seite auf der App-Origin darf in die Zwischenablage schreiben, Benachrichtigungen anzeigen und in den Vollbildmodus wechseln. Alle anderen Web-Berechtigungen (Kamera, Mikrofon, Standort, Lesen der Zwischenablage, MIDI, Öffnen externer Protokolle, ...) und jeder Gerätezugriff (HID, seriell, USB) werden für alle Origins verweigert.
- **Navigation**: Das Console-Fenster bleibt auf den folgenden Origins und öffnet alles andere im Systembrowser:
  - die App-Origin (`http://127.0.0.1:<port>`);
  - Stripe Checkout (`https://checkout.stripe.com`) für Rechnungszahlungen und die Einrichtung der automatischen Abrechnung; dessen Weiterleitungen (3-D Secure, Bankseiten) werden wie ein Anmeldeablauf verfolgt, bis das Fenster wieder auf der App-Origin ist;
  - die Server der Laufzeitkonfiguration: jede URL unter `urls` eines Abschnitts (REST-API, WebSockets, Frontend-URL) sowie `issuer` / `postLogoutRedirectUri` für OIDC aus `authentication.config`. Die App liest die Laufzeitkonfiguration einmal beim Start; ein Server, der zu diesem Zeitpunkt nicht erreichbar ist, steht bis zum nächsten Start nicht auf der Liste;
  - die Origins in `navigationAllowlist` der `config.json` (Array von Origins, keine Einstellungsoberfläche) und in der Umgebungsvariable `DESKTOP_NAVIGATION_ALLOWLIST` (durch Komma oder Leerzeichen getrennte Origins), z. B. ein föderierter Identity Provider oder die Seiten einer anderen Zahlungsmethode;
  - während eines Anmeldeablaufs: Eine Server-Weiterleitung von einer der oben genannten Origins (z. B. vom SAML-Anmelde-Endpunkt der API) darf auf eine andere https-Origin führen (den Identity Provider); diese Origin darf genutzt werden, bis das Fenster wieder auf der App-Origin ist. Weiterleitungen der App-Origin selbst verlassen die Liste nie.

  Pop-ups von Console-Seiten öffnen sich als weitere App-Fenster, alle anderen Pop-ups und Links im Systembrowser; `file:`, `javascript:` und andere Nicht-Web-URLs werden blockiert.

- **Sitzung**: Die Console hält ihre Sitzung im Arbeitsspeicher. Die Desktop-App stellt `forepathDesktopSession` (`getRefreshToken()`, `setRefreshToken(token | null)`) ausschließlich der Console-Seite auf der App-Origin bereit, damit der Benutzer nach einem Neustart angemeldet bleibt. Das Refresh-Token wird mit dem Schlüsselspeicher des Betriebssystems verschlüsselt (Electron `safeStorage`: Keychain, DPAPI, libsecret / KWallet) in `session.bin` im Benutzerdatenverzeichnis abgelegt (Modus 0600). Ohne Schlüsselspeicher (unter Linux auch beim Fallback `basic_text`) bleibt das Token nur im Arbeitsspeicher, und der Benutzer meldet sich nach einem Neustart erneut an. Wenn Sie die Server-URL in den Einstellungen ändern, wird das gespeicherte Token gelöscht. Tokens mit mehr als 512 Zeichen werden abgelehnt.

## Weiterführende Dokumentation

- **[Frontend Billing Console](./frontend-billing-console.md)** Die Console, die die Desktop-App hostet
- **[Schwachstellenmeldung und Artefakte](../security/vulnerability-reporting-and-artifacts.md)** Prüfsummen, signierte Manifeste, Prüfung von Signaturen
- **[Akzeptierte Risiken](../security/accepted-risks.md)** DR-007 (Signatur der Desktop-App)

## Lizenz

Diese Anwendung steht unter der **Business Source License 1.1 (BUSL-1.1)** mit einem Additional Use Grant.

Copyright (c) 2025 IPvX UG (haftungsbeschränkt)

Den vollständigen Text finden Sie in der LICENSE-Datei im Verzeichnis der Desktop-App; die Aufteilung der Lizenzen im Produkt beschreibt [Lizenzierung](../README.md#lizenzierung).
