# SETRAM Le Mans

## Overview

This integration brings the **SETRAM network** into Gladys: the trams and buses of Le Mans Métropole. It gives the **next departures, corrected in real time, with their delay**, at the stops you choose (three in the form, up to 10 more with a button), filtered by line and direction. Each stop becomes a device to show on a dashboard and to use in scenes.

The data come from the **official open data of SETRAM** (Le Mans Métropole, published on the Mecatran platform) under the Licence Ouverte 2.0 (Etalab): no account and no key to create, the integration uses the public key given with the dataset. The **timetable** (GTFS) is asked again once a day, downloaded only when it changed, and kept by the integration. The **real time** (GTFS-RT) of the whole network is read in **one request for every followed stop**, every minute by default (every 10 minutes while no stop announces anything in the next half hour, at night).

SETRAM gives the **estimated time of its trams and buses for the next hour and a half**: those departures have their estimated time and their delay. The others are the **timetable**, marked "(timetable)". **Cancelled trips** and **stops not served** (diversions, frequent on some lines) are shown; a tram or bus already gone is no longer announced, even when it was early.

SETRAM publishes **no traffic messages** in its open data (its alert feed is always empty): the integration therefore shows none. The disruption messages stay on [setram.fr](https://www.setram.fr/).

This is a **cloud** integration: it contacts `eur.mecatran.com` only (timetable and real time). Nothing else leaves your network.

## Requirements

- Gladys Assistant 5.3.0 or later.
- Nothing else: the open data of SETRAM need no account.

## Configuration

| Field                    | What to enter                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------ |
| Stop 1, 2, 3             | The name of the stop as written on it ("Gares", "République") or the id of a platform ("1032").        |
| Line                     | Only this line: "T1", "T2", "T3", "C4", "5" or "10A". Empty: every line of the stop.                   |
| Direction                | Only the destinations holding these words: "Université", "Espal \| Bellevue". Empty: both ways.        |
| Reading of the real time | Every 30 seconds, every minute, every 2 minutes or every 5 minutes.                                    |
| Language of the texts    | Names of the devices, summaries and outputs of the scenes. Stop names and destinations stay in French. |

A stop gathers the platforms of one name in one place: "Gares" gives both trams, the tempo T3 and the buses of every platform; the bays of the bus station ("Gare routière Quai K") go with "Gare routière". The **Find a stop** button gives the stops holding a few words, with the ids of their platforms and their lines ("Bollée [2107, 2108, 2109] → 5, 6, 25"). A few words are enough when one stop only holds them. **Test the connection** asks for the timetable again and reads each stop at once.

A line is written as on the vehicle: "T1" and "T2" (the trams; "tram 1" or "1" work too), "T3" (the tempo, a bus rapid transit line), "C4" (the chronoligne), "5" to "35", "10A" and "10B", the school lines ("100" to "163") and "M" (La Mancelle). The evening **Flex-Soir** lines (the bus drops each rider at the stop of their choice) are not offered: the open data describe them as one trip per possible stop, all leaving at the same minute, which would fill the widget with buses that are one. Stops served **on booking** (on-demand transport, some lines on Sundays for instance) are never announced as departures.

More stops than the three of the form (home, work, school…): **Add a stop** takes the same three fields — stop, line, direction — and follows up to 10 more stops. **List the stops** shows every followed stop, numbered; **Remove a stop** takes that number (or the name). The added stops are kept in the configuration of Gladys, so in its backups.

## Usage

### Devices

In the **Discover** tab, create the devices you want: **SETRAM \<stop\>**, with the next departure as text ("T1 → Université · 3 min (+1 min late)"), the wait of the next departure and of the following one (minutes), and the delay of the next one (minutes, published only when it is followed in real time).

At night, with no departure in the next three hours, the device gives the first departure of the morning.

### Dashboard widget

![The SETRAM departures widget at Gares (generated illustration, not a screenshot)](https://raw.githubusercontent.com/William-De71/gladys-setram-le-mans/main/docs/assets/widgets.en.png)

**Le Mans departures**: the next departures of a stop, compact. One row per line and destination, with its next two departures, each with its unit ("2 min · 17 min"; the time beyond an hour of wait: "23:55 · 00:05"). A departure of another day gives its day ("tomorrow 05:30") and is then shown alone. The trips cancelled within the hour and the stops not served are shown ("7 min · cancelled 18:58 · 22 min") and turn the row orange, like a delay of 5 minutes or more. When a row is too long, the departure after the next goes first, then the cancellations: the next departure always stays. The **Routes shown** setting sets the number of rows. Pick a followed stop, or type any stop (and a line) in the settings of the widget. With **Several stops**, one widget shows several stop devices: those of one stop are gathered under its name; for different stops, each stop opens with a row of its name.

### Scenes

Triggers, once per change (the first reading is only a baseline):

- **SETRAM: departure soon**: a departure of a followed stop leaves in 2, 3, 5, 10, 15 or 20 minutes, counted on its real-time estimate.
- **SETRAM: departure cancelled**: a trip of the next hour at a followed stop is cancelled, or does not serve the stop (diversion).

Each gives a ready-made sentence, `{{triggerEvent.data.summary}}`, and its values (line, destination, time, delay…). The action **SETRAM: next departures** returns the same kind of values, to put in a message or test in a condition.

Examples:

- When the T1 towards Université leaves Gares in 10 minutes → turn the hall lamp green.
- When a departure of your stop is cancelled → send the summary to your phone before you leave.
- Every weekday at 7:30 → read the next departures of your stop and have the kitchen speaker announce them.

### Transport

Cloud only: the data come from the internet. The timetable once a day, the real time of the whole network in one request.

## Troubleshooting

- **"Unknown or ambiguous"**: use **Find a stop**, then copy the exact name or a platform id; for a line, its name as on the vehicle ("T1", "C4", "5", "10A").
- **"(timetable)" after a departure**: the trip is not followed in real time yet (SETRAM sends the next hour and a half); the time is the timetable.
- **No departure in the direction typed**: the destinations are the last stops of the trips ("Université", "Antarès-Stade Marie Marvingt", "Espal-Arche de la Nature", "Bellevue-Hauts de Coulaines"); empty the direction to see them all.
- **A Flex-Soir line is missing**: it is not offered, see Configuration.
- **No traffic messages**: SETRAM does not publish them in its open data; see setram.fr.
- **"The open data of SETRAM do not answer"**: the integration tries again at each reading; meanwhile, the departures come from the timetable kept.
- **To report a problem**: press **Diagnostic**, then copy the lines starting with "SETRAM diagnostic" from the Logs tab into a GitHub issue or a reply on the forum, with the versions of Gladys and of the integration.
