# Klavier lernen

Statische Web-App zum Klavierlernen mit Tonerkennung über das Mikrofon. TypeScript und Vite, ohne Framework, online über GitHub Pages. Überblick und bekannte Grenzen stehen in der README.

## Regeln

- Texte, Kommentare und Commit-Nachrichten auf Deutsch, Namen im Code auf Englisch. Texte in der App kurz und in Alltagssprache, mit „du“.
- Das Repository ist öffentlich: keine persönlichen Angaben, keine Aufnahmen.
- Kein Login, kein Backend. Ton wird nur auf dem Gerät verarbeitet und nie verschickt.
- Nur gemeinfreie Melodien oder eigene Übungen.
- Nach jeder Phase anhalten und auf den Test am echten Klavier warten.
- Ehrlich sagen, was nicht zuverlässig klappt, in der App und in der README.
- Vor jedem Push auf `main`: `npm test` und `npm run build`. Jeder Push geht online.

## Phasen

1. Mikrofon-Testseite mit Kalibrierung, Testablauf und „Messwerte kopieren“
2. Wartemodus mit Noten (VexFlow), Tastatur-Anzeige und einer Lektion
3. Alle zehn Lektionen, Fortschritt mit Export und Import, Tageseinheit von 10 bis 15 Minuten, einfache Prüfung von zwei Tönen
4. Fehleranalyse (Schwaches kommt öfter dran), Schleifen, Tempo
5. Akkordprüfung, Songs mit Akkorden links und Melodie rechts

## Entscheidungen

- Notennamen mit H, umschaltbar auf B (`NoteNaming`). C4 ist das mittlere C.
- Zielgeräte: Handy im Querformat (Chrome) und iPad (Safari), im normalen Browser-Tab. Aus etwa einem Meter lesbar, Knöpfe mindestens 48 Pixel hoch.
- Wartemodus: Weiter geht es erst beim richtigen Ton. Eine Taste „Weiter“ hilft, falls die Erkennung hängt.
- Unsichere Ergebnisse (`certain: false`) sind nie ein Fehler. Falsch erkannt ist schlimmer als gar nicht erkannt.
- Metronom standardmäßig nur sichtbar. Spielt die App selbst Töne, pausiert die Erkennung.
- Im Rhythmus: „zu früh“ und „zu spät“ nur als grober Hinweis.
- Lektionen als Datendateien, eine je Lektion, mit klarer Meldung, wenn ein Takt nicht aufgeht.
- Lektion 1 erklärt zwei Unterschiede zur Gitarre: Am Klavier ist der Daumen Finger 1, und Klaviernoten klingen wie notiert.
- Die App kann Haltung nicht prüfen, deshalb gibt es kurze Selbstchecks.

## Tonerkennung

Die Grenzwerte in `src/detection` stammen aus Vergleichen mit Aufnahmen zweier echter Klaviere und rund 4400 Anschlägen in Testszenen. Wer einen Wert ändert, prüft danach alle Tests, besonders Wiederholungen, Oktaven und Geräusche: Verbesserungen an einer Stelle kosten oft an einer anderen.
