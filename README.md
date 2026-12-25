# Klavier lernen

Eine Web-App, mit der man Klavier lernen kann. Sie hört über das Mikrofon zu und erkennt, welche Taste gespielt wurde. Alles läuft im Browser: Der Ton bleibt auf dem Gerät, nichts wird aufgenommen oder verschickt. Es gibt kein Konto und keinen Server.

**Zur App: https://lenneyking.github.io/klavier-lernen/**

**Stand: Phase 1 von 5.** Bisher gibt es die Testseite für das Mikrofon. Lektionen folgen in den nächsten Phasen.

## So testest du die Erkennung

1. Öffne die Seite in Chrome (Android) oder Safari (iPad) und stell das Gerät aufs Notenpult, am besten quer.
2. Tippe auf „Mikrofon starten“ und erlaube das Mikrofon.
3. Folge der Kalibrierung: drei Sekunden Stille, dann fünf Tasten.
4. Tippe auf „Testablauf“ und spiele, was dort steht. Es sind sieben kurze Aufgaben.
5. Tippe am Ende auf „Messwerte kopieren“.

Nach dem ersten Besuch läuft die Seite auch ohne Internet.

## Was klappt und was nicht

Geprüft wurde mit künstlichen Klaviertönen und mit Aufnahmen eines echten Flügels, dazu Rauschen, Hall und der schwache Bass eines Handymikrofons. Wie gut es an deinem Klavier klappt, zeigt erst der Test dort.

Das klappt in diesen Prüfungen zuverlässig:

- einzelne Töne von C2 bis C7 in normaler Lautstärke
- wiederholte Töne, jeder Anschlag zählt einzeln
- lange Töne, sie zählen nur einmal
- neue Töne, während ältere noch nachklingen
- ein Klavier, das insgesamt etwas zu hoch oder zu tief gestimmt ist

Das klappt nicht oder nur manchmal:

- **Mehrere Töne gleichzeitig:** Die App meldet nur einen davon. Eine Prüfung für Akkorde kommt in Phase 5.
- **Leise tiefe Töne:** Handymikrofone hören den Bass kaum. Mit Aufnahmen echter Klaviere überhörte die App unter C3 4 von 10 sehr leise gespielten Tönen.
- **Leise Oktaven:** Klingt ein Ton noch, während du leise dieselbe Taste eine Oktave höher spielst, verwechselt die App die beiden manchmal. Meist zeigt sie das Ergebnis dann als „unsicher“ an.
- **Reden, Husten, Klopfen:** Das kann als Ton erscheinen, meist als „unsicher“.
- **Loslassen:** Die App hört nur, wann ein Ton beginnt, nicht zuverlässig, wann du die Taste loslässt.
- **Haltung, Handgelenk, Finger:** Das kann ein Mikrofon nicht hören.
- **Klangfilter:** Browser und Geräte schalten manchmal Filter gegen Echo und Rauschen ein, die sich nicht ganz abstellen lassen. Die Testseite zeigt, wenn das so ist.

## Einmal einrichten: die Seite online stellen

Die Seite liegt kostenlos bei GitHub Pages. Pages muss einmal eingeschaltet werden:

1. Öffne im Repository **Settings** und dort links **Pages**.
2. Wähle unter „Build and deployment“ bei **Source** den Eintrag **GitHub Actions**.
3. Öffne oben **Actions**, wähle links „Online stellen“ und tippe auf **Run workflow**.

Ab dann geht jede Änderung auf `main` nach wenigen Minuten von selbst online, aber nur, wenn alle Tests bestehen.

## Entwickeln

Nötig ist Node.js ab Version 22.

```
npm install
npm run dev      # Seite lokal öffnen
npm test         # alle Tests
npm run build    # fertige Seite nach dist/
```

Das Mikrofon funktioniert nur über `https` oder auf `localhost`.

| Ordner | Inhalt |
| --- | --- |
| `src/detection` | Tonerkennung, reine Berechnung ohne Browser |
| `src/audio` | Mikrofon und Verbindung zur Tonerkennung |
| `src/ui` | Bildschirme und Tastatur |
| `src/offline` | Betrieb ohne Internet |
| `tests` | Tests, dazu der künstliche Klavierton und die Testszenen |

### Wie die Erkennung arbeitet

1. **Anschlag finden:** Werden viele Frequenzen auf einmal lauter, hat jemand eine Taste angeschlagen. Ein nachklingender Ton wird dagegen überall leiser.
2. **Neues vom Alten trennen:** Die App vergleicht den Klang kurz vor und kurz nach dem Anschlag. Nur was dazugekommen ist, zählt.
3. **Taste bestimmen:** Zwei Verfahren arbeiten zusammen. Eines misst, in welchem Abstand sich die Schwingung wiederholt (die Idee hinter MPM). Das andere prüft für jede Taste, ob ihre Obertöne zum Klang passen. Das verhindert Oktavfehler.
4. **Prüfen:** Kommt eine zweite Taste fast genauso infrage oder schwankt der Ton, gilt das Ergebnis als unsicher.

## Fremde Inhalte

- Schrift: [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) vom Braille Institute, SIL Open Font License 1.1
- Testaufnahmen: [Salamander Grand Piano](https://archive.org/details/SalamanderGrandPianoV3) von Alexander Holm, CC BY 3.0. Sie werden nur für die Tests geladen und sind nicht Teil der Seite.
