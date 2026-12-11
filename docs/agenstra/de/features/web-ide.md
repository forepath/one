<!-- nav: Web-IDE -->

# Web-IDE

Integration des Monaco Editors zum Bearbeiten von Code in Agent-Containern. Syntaxhervorhebung, Codevervollständigung und Dateiverwaltung.

## Übersicht

Die Web-IDE bietet einen vollwertigen Code-Editor im Browser auf Basis des Monaco Editors (desselben Editors, auf dem VS Code beruht). Damit bearbeiten Sie Dateien direkt in Agent-Containern, mit Syntaxhervorhebung, Codevervollständigung und IntelliSense.

## Funktionen

### Syntaxhervorhebung

Der Monaco Editor unterstützt Syntaxhervorhebung für:

- JavaScript/TypeScript
- Python
- Java
- C/C++
- Go
- Rust
- und viele weitere Sprachen

### Codevervollständigung

- IntelliSense für unterstützte Sprachen
- Vorschläge zur automatischen Vervollständigung
- Parameterhinweise
- Kurzinfos beim Überfahren mit der Maus

### Dateiverwaltung

- Dateisystem mit Mehrfachauswahl durchsuchen
- Dateien und Ordner kopieren, ausschneiden und einfügen (einschließlich rekursivem Kopieren von Ordnern und mehreren Verschiebungen in einer Warteschlange)
- Mehrere Dateien öffnen (Tabs werden angepasst, wenn eine Datei oder ein übergeordneter Ordner verschoben wird)
- Dateien speichern
- Neue Dateien anlegen
- Dateien löschen

### Editor-Funktionen

- Zeilennummern
- Code-Faltung
- Suchen und Ersetzen
- Bearbeiten mit mehreren Cursorn
- Hervorhebung zusammengehöriger Klammern
- Automatische Einrückung

## Verwendung

### Datei öffnen

1. Durchsuchen Sie das Dateisystem in der Seitenleiste
2. Klicken Sie auf eine Datei, um sie im Editor zu öffnen
3. Der Dateiinhalt wird geladen und mit Syntaxhervorhebung angezeigt

### Datei bearbeiten

1. Nehmen Sie Änderungen im Editor vor
2. Änderungen werden hervorgehoben (Hinweis auf ungespeicherte Änderungen)
3. Speichern Sie die Datei (Strg+S bzw. Cmd+S)
4. Die Datei wird in den Container geschrieben
5. Eine Erfolgsmeldung wird angezeigt

### Datei anlegen

1. Klicken Sie mit der rechten Maustaste in den Dateibrowser
2. Wählen Sie „Neue Datei“ oder „Neuer Ordner“
3. Geben Sie den Namen ein
4. Die Datei wird im Container angelegt
5. Die Datei wird im Editor geöffnet

## Editor-Konfiguration

Folgendes lässt sich im Editor konfigurieren:

- Design (hell/dunkel)
- Schriftgröße
- Tab-Breite
- Zeilenumbruch
- Zeilenenden

## Weiterführende Dokumentation

- **[Dateiverwaltung](./file-management.md)** Dateioperationen
- **[Chat-Oberfläche](./chat-interface.md)** Chat mit Agenten

## Externe Ressourcen

- **[Dokumentation des Monaco Editors](https://microsoft.github.io/monaco-editor/)** Editor-Dokumentation

_Details zur Editor-Integration finden Sie in den unten verlinkten Funktions- und Bereitstellungsdokumenten._
