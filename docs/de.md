# SETRAM Le Mans

## Überblick

Diese Integration bringt das **SETRAM-Netz** in Gladys: die Trams und Busse von Le Mans Métropole. Sie liefert die **nächsten Abfahrten, in Echtzeit korrigiert, mit ihrer Verspätung**, an den Haltestellen deiner Wahl (drei im Formular, bis zu 10 weitere per Schaltfläche), gefiltert nach Linie und Richtung. Jede Haltestelle wird zu einem Gerät, das du auf einem Dashboard anzeigen und in Szenen nutzen kannst.

Die Daten stammen aus den **offiziellen Open Data der SETRAM** (Le Mans Métropole, veröffentlicht auf der Plattform Mecatran) unter der Licence Ouverte 2.0 (Etalab): kein Konto und kein Schlüssel anzulegen, die Integration nutzt den öffentlichen Schlüssel des Datensatzes. Der **Fahrplan** (GTFS) wird einmal am Tag erneut abgefragt, nur bei Änderungen heruntergeladen und von der Integration gespeichert. Die **Echtzeit** (GTFS-RT) des ganzen Netzes wird in **einer einzigen Anfrage für alle verfolgten Haltestellen** gelesen, standardmäßig jede Minute (alle 10 Minuten, wenn keine Haltestelle in der nächsten halben Stunde etwas ankündigt, nachts).

Die SETRAM liefert die **geschätzte Zeit ihrer Trams und Busse für die nächsten anderthalb Stunden**: Diese Abfahrten haben ihre geschätzte Zeit und ihre Verspätung. Die anderen sind der **Fahrplan**, markiert mit „(Fahrplan)“. **Ausfallende Fahrten** und **nicht bediente Haltestellen** (Umleitungen, auf manchen Linien häufig) werden angezeigt; eine bereits durchgefahrene Tram oder ein Bus wird nicht mehr angekündigt, auch wenn sie zu früh war.

Die SETRAM veröffentlicht **keine Verkehrsmeldungen** in ihren Open Data (ihr Meldungs-Feed ist immer leer): Die Integration zeigt daher keine an. Die Störungsmeldungen bleiben auf [setram.fr](https://www.setram.fr/).

Dies ist eine **Cloud**-Integration: Sie kontaktiert nur `eur.mecatran.com` (Fahrplan und Echtzeit). Nichts anderes verlässt dein Netzwerk.

## Voraussetzungen

- Gladys Assistant 5.3.0 oder neuer.
- Sonst nichts: Die Open Data der SETRAM brauchen kein Konto.

## Konfiguration

| Feld                | Was eintragen                                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Haltestelle 1, 2, 3 | Der Name der Haltestelle, wie er dort steht („Gares“, „République“), oder die Kennung eines Bahnsteigs („1032“).  |
| Linie               | Nur diese Linie: „T1“, „T2“, „T3“, „C4“, „5“ oder „10A“. Leer: alle Linien der Haltestelle.                       |
| Richtung            | Nur die Ziele mit diesen Wörtern: „Université“, „Espal \| Bellevue“. Leer: beide Richtungen.                      |
| Lesen der Echtzeit  | Alle 30 Sekunden, jede Minute, alle 2 Minuten oder alle 5 Minuten.                                                |
| Sprache der Texte   | Namen der Geräte, Zusammenfassungen und Ausgaben der Szenen. Haltestellennamen und Ziele bleiben auf Französisch. |

Eine Haltestelle fasst die Bahnsteige eines Namens an einem Ort zusammen: „Gares“ liefert beide Trams, den Tempo T3 und die Busse aller Steige; die Steige des Busbahnhofs („Gare routière Quai K“) gehören zu „Gare routière“. Die Schaltfläche **Haltestelle suchen** liefert die Haltestellen mit einigen Wörtern, mit den Kennungen ihrer Bahnsteige und ihren Linien („Bollée [2107, 2108, 2109] → 5, 6, 25“). Einige Wörter reichen, wenn nur eine Haltestelle sie enthält. **Verbindung testen** fragt den Fahrplan erneut ab und liest jede Haltestelle sofort.

Eine Linie wird wie auf dem Fahrzeug geschrieben: „T1“ und „T2“ (die Trams; „tram 1“ oder „1“ gehen auch), „T3“ (der Tempo, eine Schnellbuslinie), „C4“ (die Chronoligne), „5“ bis „35“, „10A“ und „10B“, die Schullinien („100“ bis „163“) und „M“ (La Mancelle). Die abendlichen **Flex-Soir**-Linien (der Bus setzt jeden an der Haltestelle seiner Wahl ab) werden nicht angeboten: Die Open Data beschreiben sie als eine Fahrt pro möglicher Haltestelle, alle zur selben Minute, was das Widget mit Bussen füllen würde, die nur einer sind. Haltestellen **auf Bestellung** (Rufbus, etwa manche Linien sonntags) werden nie als Abfahrten angekündigt.

Mehr Haltestellen als die drei des Formulars (Zuhause, Arbeit, Schule…): **Haltestelle hinzufügen** nimmt dieselben drei Felder — Haltestelle, Linie, Richtung — und verfolgt bis zu 10 weitere Haltestellen. **Haltestellen auflisten** zeigt alle verfolgten Haltestellen nummeriert; **Haltestelle entfernen** nimmt diese Nummer (oder den Namen). Die hinzugefügten Haltestellen werden in der Konfiguration von Gladys gespeichert, also auch in seinen Sicherungen.

## Verwendung

### Geräte

Lege im Tab **Entdecken** die gewünschten Geräte an: **SETRAM \<Haltestelle\>**, mit der nächsten Abfahrt als Text („T1 → Université · 3 Min. (+1 Min. Verspätung)“), der Wartezeit der nächsten und der folgenden Abfahrt (Minuten) und der Verspätung der nächsten (Minuten, nur veröffentlicht, wenn sie in Echtzeit verfolgt wird).

Nachts, ohne Abfahrt in den nächsten drei Stunden, liefert das Gerät die erste Abfahrt des Morgens.

### Dashboard-Widget

![Das Widget der SETRAM-Abfahrten an Gares (generierte Illustration, kein Screenshot)](https://raw.githubusercontent.com/William-De71/gladys-setram-le-mans/main/docs/assets/widgets.de.png)

**Abfahrten in Le Mans**: die nächsten Abfahrten einer Haltestelle, kompakt. Eine Zeile pro Linie und Ziel, mit den nächsten zwei Abfahrten, jede mit ihrer Einheit („2 Min. · 17 Min.“; die Uhrzeit ab einer Stunde Wartezeit: „23:55 · 00:05“). Eine Abfahrt eines anderen Tages nennt ihren Tag („morgen 05:30“) und wird dann allein angezeigt. Innerhalb der Stunde ausfallende Fahrten und nicht bediente Haltestellen werden angezeigt („7 Min. · entfällt 18:58 · 22 Min.“) und färben die Zeile orange, wie eine Verspätung ab 5 Minuten. Ist eine Zeile zu lang, fällt zuerst die übernächste Abfahrt weg, dann die Ausfälle: Die nächste Abfahrt bleibt immer. Die Einstellung **Angezeigte Fahrten** legt die Zahl der Zeilen fest. Wähle eine verfolgte Haltestelle oder gib in den Widget-Einstellungen eine beliebige Haltestelle (und eine Linie) ein. Mit **Mehrere Haltestellen** zeigt ein Widget mehrere Haltestellen-Geräte: Die einer Haltestelle werden unter ihrem Namen zusammengefasst; bei verschiedenen Haltestellen beginnt jede mit einer Zeile mit ihrem Namen.

### Szenen

Auslöser, einmal pro Änderung (die erste Lesung dient nur als Ausgangswert):

- **SETRAM: Abfahrt bald**: Eine Abfahrt einer verfolgten Haltestelle fährt in 2, 3, 5, 10, 15 oder 20 Minuten ab, gerechnet nach ihrer Echtzeit-Schätzung.
- **SETRAM: Abfahrt entfällt**: Eine Fahrt der nächsten Stunde an einer verfolgten Haltestelle entfällt oder bedient die Haltestelle nicht (Umleitung).

Jeder liefert einen fertigen Satz, `{{triggerEvent.data.summary}}`, und seine Werte (Linie, Ziel, Uhrzeit, Verspätung…). Die Aktion **SETRAM: nächste Abfahrten** liefert dieselbe Art von Werten, für eine Nachricht oder eine Bedingung.

Beispiele:

- Wenn die T1 Richtung Université in 10 Minuten an Gares abfährt → die Flurlampe grün schalten.
- Wenn eine Abfahrt deiner Haltestelle entfällt → die Zusammenfassung vor dem Losgehen aufs Handy schicken.
- Jeden Werktag um 7:30 → die nächsten Abfahrten deiner Haltestelle lesen und vom Küchenlautsprecher ansagen lassen.

### Transport

Nur Cloud: Die Daten kommen aus dem Internet. Der Fahrplan einmal am Tag, die Echtzeit des ganzen Netzes in einer Anfrage.

## Fehlerbehebung

- **„Unbekannt oder mehrdeutig“**: Nutze **Haltestelle suchen** und kopiere den genauen Namen oder eine Bahnsteigkennung; für eine Linie ihren Namen wie auf dem Fahrzeug („T1“, „C4“, „5“, „10A“).
- **„(Fahrplan)“ nach einer Abfahrt**: Die Fahrt wird noch nicht in Echtzeit verfolgt (die SETRAM sendet die nächsten anderthalb Stunden); die Uhrzeit ist die des Fahrplans.
- **Keine Abfahrt in der eingegebenen Richtung**: Die Ziele sind die letzten Haltestellen der Fahrten („Université“, „Antarès-Stade Marie Marvingt“, „Espal-Arche de la Nature“, „Bellevue-Hauts de Coulaines“); leere die Richtung, um alle zu sehen.
- **Eine Flex-Soir-Linie fehlt**: Sie wird nicht angeboten, siehe Konfiguration.
- **Keine Verkehrsmeldungen**: Die SETRAM veröffentlicht sie nicht in ihren Open Data; siehe setram.fr.
- **„Die Open Data von SETRAM antworten nicht“**: Die Integration versucht es bei jeder Lesung erneut; bis dahin kommen die Abfahrten aus dem gespeicherten Fahrplan.
- **Ein Problem melden**: Drücke **Diagnose** und kopiere die Zeilen, die mit „SETRAM diagnostic“ beginnen, aus dem Tab Protokolle in ein GitHub-Issue oder eine Antwort im Forum, mit den Versionen von Gladys und der Integration.
