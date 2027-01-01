<!-- nav: Native Agent Console -->

# Agenstra Desktop (native Agent Console)

Agenstra Desktop (`apps/agenstra/native-agent-console`) ist die Electron-Shell um die Agent Console. Sie ist ein zusätzlicher Kanal neben der Webkonsole und erscheint mit jeder Agenstra-Version über die gemeinsame Desktop-Release-Pipeline von ForePath (`tools/desktop-release` im Repository).

## Downloads

Alle Dateien werden unter [downloads.agenstra.com](https://downloads.agenstra.com/) im Pfad `releases/<version>/desktop/` veröffentlicht:

| Plattform     | Datei                                                             | Signiert mit                                  |
| ------------- | ----------------------------------------------------------------- | --------------------------------------------- |
| Windows (x64) | `agenstra_<version>_amd64.exe` (Installer)                        | Authenticode                                  |
| Windows (x64) | `native-agent-console-win32-x64-<version>.zip`                    | Authenticode (Binärdateien)                   |
| Linux (x64)   | `agenstra_<version>_amd64.deb`, `agenstra-<version>-1.x86_64.rpm` | GPG-Schlüssel von ForePath (rpm, Repositorys) |
| Linux (x64)   | `native-agent-console-linux-x64-<version>.zip`                    | nur Prüfsummen                                |

Jede Datei ist zusätzlich mit ihrem SHA-256 in `SHA256SUMS` und im signierten Release-Manifest aufgeführt; siehe [Integrität der Desktop-Releases](../security/vulnerability-reporting-and-artifacts.md#integrität-der-desktop-releases). macOS-Builds (`native-agent-console-darwin-<arch>-<version>.zip`, mit Developer ID signiert und notarisiert) werden veröffentlicht, sobald die Apple-Signing-Secrets konfiguriert sind; die Pipeline dafür steht bereits. Signaturen des Betriebssystems werden angewendet, sobald die Signaturzertifikate von ForePath in der Release-Pipeline konfiguriert sind; zuvor gebaute Releases sind unsigniert (siehe [AR-001](../security/accepted-risks.md#ar-001-desktop-app-keine-vom-betriebssystem-vertrauenswürdige-codesignatur-kein-in-app-auto-update)).

## Unter Linux aus dem Paket-Repository installieren

Die apt- und rpm-Repositorys sind mit dem Desktop-GPG-Schlüssel von ForePath signiert (`https://downloads.agenstra.com/forepath-desktop.asc`). Updates erhalten Sie anschließend über den Paketmanager.

**Debian / Ubuntu**

```bash
curl -fsSL https://downloads.agenstra.com/forepath-desktop.asc | sudo gpg --dearmor -o /usr/share/keyrings/forepath-desktop.gpg
sudo curl -fsSL -o /etc/apt/sources.list.d/agenstra.sources https://downloads.agenstra.com/apt/agenstra-stable.sources
sudo apt update && sudo apt install agenstra
```

**Fedora / RHEL / openSUSE (dnf / zypper)**

```bash
sudo rpm --import https://downloads.agenstra.com/forepath-desktop.asc
sudo curl -fsSL -o /etc/yum.repos.d/agenstra.repo https://downloads.agenstra.com/rpm/stable/agenstra.repo
sudo dnf install agenstra
```

Für den Beta-Kanal verwenden Sie stattdessen `agenstra-beta.sources` / `rpm/beta/agenstra.repo`. Vergleichen Sie den Fingerabdruck des Schlüssels (`gpg --show-keys forepath-desktop.asc`) mit dem Fingerabdruck des ForePath-Desktop-Schlüssels `03A2 B840 2D07 34AA 6408  E6D1 286C 65B8 2D78 8747`, bevor Sie ihm vertrauen.

## Updates in der App

Die App sucht eine Minute nach dem Start und danach alle sechs Stunden nach Updates, auf Wunsch auch sofort über **Settings (⚙) → Check for updates** (macOS: Anwendungsmenü **Settings → Check for Updates...**).

- **Kanäle**: **Stable** (Standard) oder **Beta**, auswählbar im selben Einstellungsdialog / Menü. Eine Beta-Installation erhält Beta- und Stable-Releases, eine Stable-Installation nur Stable-Releases. Wechseln Sie von Beta zurück zu Stable, bleibt die installierte Beta erhalten, bis es ein neueres Stable-Release gibt – die App installiert nie eine ältere Version.
- **Prüfung vor der Installation**: Der Update-Feed verweist nur auf das Release; die App lädt das **signierte Release-Manifest von Agenstra** herunter, prüft dessen ECDSA-Signatur gegen die in die App einkompilierten öffentlichen Schlüssel, prüft Produkt, Version und Kanal sowie, ob die Version neuer als die installierte ist, lädt dann die Datei für die Plattform herunter und prüft deren SHA-256 und Größe gegen das Manifest. Alles, was nicht übereinstimmt, wird abgelehnt.
- **macOS**: Die geprüfte ZIP-Datei wird über den Squirrel.Mac-Updater von Electron angewendet, der zusätzlich verlangt, dass das Update dieselbe Developer-ID-Signatur trägt; die App startet in der neuen Version neu.
- **Windows** (Installationen per Installer): Der geprüfte Installer läuft im Hintergrund und startet die App neu. Ist die installierte App mit Authenticode signiert, muss der Installer vom selben Herausgeber signiert sein. ZIP-Installationen zeigen stattdessen einen Download-Link.
- **Linux**: deb- / rpm-Installationen erhalten den Hinweis, mit `sudo apt update && sudo apt install --only-upgrade agenstra` bzw. `sudo dnf upgrade agenstra` zu aktualisieren; ZIP-Installationen erhalten einen Download-Link.
- Entwicklungs-Builds (`0.0.0`, nicht paketiert) suchen nie nach Updates.

Die Einstellungen liegen in `config.json` im Benutzerdatenverzeichnis der App (`updateChannel`, neben `configUrl` und der optionalen `navigationAllowlist`); Update-Downloads landen dort in `updates/` und werden beim nächsten Download ersetzt. Update-Aktivitäten werden in `logs/main.log` protokolliert.

## Sicherheit der Desktop-Shell

- **Eingebetteter Konsolenserver**: Die App startet den Konsolenserver auf einem freien lokalen Port, ausschließlich an `127.0.0.1` gebunden (`HOST=127.0.0.1`), mit erzwungener Content Security Policy (`CSP_ENFORCE=true`) und in installierten Builds mit `NODE_ENV=production`. Die Fenster laden `http://127.0.0.1:<port>`. Die Origins der Server aus der Laufzeitkonfiguration (`configUrl`) werden der Variable `CSP_CONNECT_SRC_EXTRA` des Servers hinzugefügt (mit ihren WebSocket-Origins), sodass selbst gehostete APIs über reines http erreichbar bleiben; eine `configUrl` mit reinem http setzt für den Server `CONFIG_ALLOW_INSECURE_HTTP=true`.
- **Fenster**: Jedes Fenster und jede View läuft in einer Sandbox mit Context Isolation und ohne Node-Integration; die Entwicklertools stehen nur in Entwicklungs-Builds zur Verfügung. Mitgelieferte Seiten (Splash, Titelleiste, Einstellungen) navigieren nie.
- **Berechtigungen**: Die Konsolenseite auf dem App-Origin darf in die Zwischenablage schreiben, Benachrichtigungen anzeigen und in den Vollbildmodus wechseln. Alle anderen Web-Berechtigungen (Kamera, Mikrofon, Standort, Lesen der Zwischenablage, MIDI, Öffnen externer Protokolle, ...) und jeder Gerätezugriff (HID, seriell, USB) werden für jeden Origin verweigert.
- **Navigation**: Das Konsolenfenster bleibt auf diesen Origins und öffnet alles andere im Systembrowser:
  - dem App-Origin (`http://127.0.0.1:<port>`);
  - den Servern der Laufzeitkonfiguration: jede URL unter `urls` eines Abschnitts (REST-API, WebSockets, Frontend-URL) sowie `issuer` / `postLogoutRedirectUri` für OIDC aus `authentication.config`. Die App liest die Laufzeitkonfiguration einmal beim Start; ein Server, der zu diesem Zeitpunkt nicht erreichbar ist, steht bis zum nächsten Start nicht auf der Liste;
  - den Origins in `navigationAllowlist` von `config.json` (Array von Origins, keine Einstellungsoberfläche) und in der Umgebungsvariable `DESKTOP_NAVIGATION_ALLOWLIST` (komma- oder leerzeichengetrennte Origins), z. B. einem föderierten Identity Provider;
  - während eines Anmeldevorgangs: Eine Server-Weiterleitung von einem der oben genannten Origins (z. B. vom SAML-Anmelde-Endpoint der API) darf zu einem anderen https-Origin (dem Identity Provider) führen; dieser Origin darf verwendet werden, bis das Fenster wieder auf dem App-Origin ist. Weiterleitungen des App-Origins selbst verlassen die Liste nie.

  Pop-ups von Konsolenseiten öffnen sich als weitere App-Fenster, alle anderen Pop-ups und Links im Systembrowser; `file:`, `javascript:` und andere Nicht-Web-URLs werden blockiert.

- **Sitzung**: Die Konsole hält ihre Sitzung im Arbeitsspeicher. Die Desktop-App stellt `forepathDesktopSession` (`getRefreshToken()`, `setRefreshToken(token | null)`) ausschließlich der Konsolenseite auf dem App-Origin bereit, sodass der Benutzer nach einem Neustart angemeldet bleibt. Das Refresh-Token wird mit dem Schlüsselspeicher des Betriebssystems verschlüsselt (Electron `safeStorage`: Keychain, DPAPI, libsecret / KWallet) in `session.bin` im Benutzerdatenverzeichnis gespeichert (Modus 0600). Ohne Schlüsselspeicher (unter Linux auch beim Fallback `basic_text`) bleibt das Token nur im Arbeitsspeicher, und der Benutzer meldet sich nach einem Neustart erneut an. Ändern Sie die Server-URL in den Einstellungen, wird das gespeicherte Token gelöscht. Token mit mehr als 512 Zeichen werden abgelehnt.

## Weiterführende Dokumentation

- **[Frontend Agent Console](./frontend-agent-console.md)** Die Konsole, die die Desktop-App hostet
- **[Schwachstellenmeldung und Artefakte](../security/vulnerability-reporting-and-artifacts.md)** Prüfsummen, signierte Manifeste, Signaturprüfung
- **[Akzeptierte Risiken](../security/accepted-risks.md)** AR-001 (Desktop-Signierung und Updates)

## Lizenz

Diese Anwendung steht unter der **Business Source License 1.1 (BUSL-1.1)**.

Copyright (c) 2025 IPvX UG (haftungsbeschränkt)
