# Cockpit widgets

Draws the cluster widgets of
[Cockpit+](https://github.com/Hyperionism/idrive7-cockpit-plus) over the
cluster map of [Maps on cluster](../robertn_waze_cluster), on a BMW with
iDrive 7 and the KOMBI4 cluster:

- a **digital speed readout**, with the gear under it,
- a **turn card** (arrow, distance, road) before each turn of the phone's
  or the car's route, with the **lanes** to take under it where the route
  gives them,
- an **arrival-time capsule** (arrival time, time and distance left),
- a **right-side card** with pages for media (cover, title, artist,
  progress), trip values and the car's health (a drawing of the car with
  its tyre pressures, the 12 V battery, oil and gearbox), paged with the
  BC button,
- **readouts round the gauges**: a brake bar, oil and coolant temperature,
  the cabin temperature, the 12 V battery, and a plug-in hybrid's or
  electric car's battery charge in its gauge.

It is Cockpit+'s own app (GPL-3.0-only), its 0.9.22 with fixes of its
0.9.24 to 0.9.29, changed to work beside this repository's tools instead of
Cockpit+'s builds of them and without its HUD widgets
([What is changed](#what-is-changed-from-cockpit)). Its
menus are in Simplified Chinese, whatever the head unit's language. The
widgets' texts follow **Display language**: Simplified Chinese unless
English is chosen.

![Every widget, with Fullscreen with dials](docs/cockpit-fullscreen-with-dials.png)

The picture is drawn on a computer (`node tools/preview.js`) with made-up
values: a dark field stands for the map, and BMW's own gauges are not
drawn. **The app has not been tried on a car yet.**

## What it draws

The app draws nothing by itself: it follows the **Cluster map layout**
chosen in Maps on cluster, and only while the map is on the cluster.

| Cluster map layout | Drawn | BMW's own |
|---|---|---|
| **Fullscreen with dials** | Every widget, over the whole cluster. The speed readout is where the map covers BMW's digital speed; the right-side card is where the cluster takes its own right-side widget off the screen while a map covers the whole cluster; the readouts sit in the free corners and beside BMW's own: the brake bar under the right dial (not in Park), oil and coolant temperature bottom left, the 12 V battery bottom right, the cabin temperature in the bottom bar. | The dial rings, BMW's outer readouts, the bottom bar, the warning lights. |
| **Windowed map**, or no map on the cluster | Nothing. | The whole cluster. |

A change of layout is followed within about a second. Without a route the
turn card, the lanes and the arrival time are not drawn; the turn card shows
from 350 m before a turn (a setting). Each widget and readout has its own
switch.

**The lanes.** Where the route gives lane guidance, a strip under the turn
card shows the lanes before the turn: the ones to take bright, with a blue
line under them, the others dim. A road with more than six lanes shows the
six round the ones to take, with dots at the end that is cut. The strip
shows as soon as the route gives lanes, which can be before the turn card
does, and goes when it gives none. It sits under the turn card and moves
with it (with the card switched off, where the card would be). Its switch,
its size and its background are beside the card's, each its own, and
**Widget positions** moves it from its place under the card.
Lane guidance comes from the phone's maps app through CarPlay or Android
Auto, or from BMW's navigation. A route that gives none shows no strip:
**Live data**'s navigation row says `[4 lanes]` while lanes arrive. BMW's
navigation can give a second row, the lanes after these; it is not drawn.

**During a phone call** (ringing, dialling, talking or on hold, and two
seconds after it ends) Fullscreen with dials gives the whole cluster back,
as Cockpit+ does: the widgets go, the map shrinks to the central map area
(the part of it that was there stays as it is), and the cluster shows its
own digital speed and its right-side widget, where the call's card is.
After the call the map and the widgets come back
by themselves. The app asks the Cluster renderer for it, and Maps on
cluster's service moves the map; with the widgets switched off (General)
nothing is asked and the map stays over the whole cluster.

**While the steering wheel's list shows** (the one its thumbwheel brings
up: phone, media) Fullscreen with dials gives the cluster back in the
same way, as Cockpit+ does: the map and the widgets cover that list, so
the Cluster renderer lets go of the whole cluster while it shows, the map
shrinks to the central map area, and the widgets go with it. Both come
back 1.5 seconds after the list has gone. This app asks for nothing here;
it needs the Cluster renderer that Maps on cluster's next release
installs. Not tried on a car.

## Install

In the Store, install **Cockpit widgets** (仪表盘部件). It needs **Cluster
renderer** and **Maps on cluster** from this repository, which the Store
installs with it. It starts with the head unit and needs no further step;
its tile opens its settings.

**The phone's own cards.** Maps on cluster asks the phone for its map
alone (CarPlay's patch; Cockpit+ does the same for its fullscreen), so
with Fullscreen with dials the turn card and the arrival time on the
cluster are this app's and no other. Turned off here, there are none in
that layout. With Windowed map, Maps on cluster draws a turn card of its
own (its **Turn card** row), and this app nothing.

## Settings

The menus are Cockpit+'s, without its HUD page and its map settings.

- **General:** the widgets on or off; the display language; the units (as
  the car's, or metric, US, UK, and each one on its own), the oil
  temperature below which the engine counts as cold and those at which the
  oil, coolant and gearbox readings turn red (118, 108 and 105 °C unless
  set); the vehicle type (as
  detected, electric, plug-in hybrid, petrol or diesel); **Demo data**,
  which draws made-up values, a route and a song among them, for a look at
  the widgets. Leave it off when driving: the speed shown is made up too.
- **Cluster:** which pages the BC button takes the right-side card through
  (media, trip values, vehicle health; a charging page shows by itself while a
  plug-in hybrid charges), the album cover behind the media page and an
  album line on it (off unless chosen); the
  readouts round the gauges, each on or off, and what the two bottom
  corners show; the gear's place; two optional lines under the speed
  (consumption, power; off unless chosen); whether a tyre, gearbox or 12 V
  warning brings its page up. The warnings can be previewed.
- **Nav cards and speed:** the turn card, the lanes under it, the arrival
  time and the speed readout, each on or off, with its size and a
  translucent plate or none behind it; how far before a turn the card
  shows and how its text is aligned; the speed's digits (Cockpit+'s or
  BMW's) and an offset added to the speed shown.
- **Widget positions:** moves the turn card (the lanes go with it), the
  lanes from their place under it, the arrival time, the speed readout and
  the gear in steps of 2, 10 or 30 pixels.
- **Live data:** what the app receives right now, for a report when a
  widget shows nothing; **read the diagnostic values now**, and a 30-second
  recording of the brake values to a file (below); **Record vehicle data**,
  five minutes of what the car tells the app (below).

## Where the values come from

Every value is read from the head unit's own services (SOME/IP), which fill
them from the car and from CarPlay, Android Auto or BMW's navigation:

| Widget | Service |
|---|---|
| Speed, units | `Vehicle2.statusCarSpeed2`, `Vehicle`, `EnvironmentalInformation`, `KombiIF` |
| Turn card, lanes, arrival time | `Guidance`, `GuidanceEventList`, `GuidanceRenderedContent`, `ProjectedModeGuiding`, `CarPlayManager`, `AndroidAutoProjectedManager` |
| Media page | `HmiMediaState`, `MediaPlayer` (each player: CarPlay, Bluetooth, USB, Android Auto) |
| BC button | `KombiIF.statusKombiSelection`, `Light` (the stalk) |
| Trip and vehicle health pages | `KombiIF`, `CDS`, `CDS2`, `BasicDataSet`, `TPMS`, `Vehicle`, `Charging` |
| Gear, oil, coolant and gearbox temperature | `VehicleInformation`, `MDrive`, `CDS`, `CDS2`, `BasicDataSet` |
| Cabin temperature | `Climate2`, `ClimateMaster` |
| Brake bar | `VehicleStabilizationManagement` (pedal, ABS), and the brake pressure below |
| Phone call, for giving the cluster back | `ConnectivityAggregator.aggregatedCallState` |

The speed is the car's own speed signal (its centre of gravity's), so it can
read a little lower than BMW's dial, which shows a margin; **Nav cards and
speed** has an offset for it.

### Diagnostic reads

A few values no service carries are read from control units with
diagnostic requests, sent through the head unit's `InternalTasu` service,
as Cockpit+ reads them (0.1.0 of this app sent none):

| Value | Control unit |
|---|---|
| Brake pressure, for the brake bar: about four times a second while the bar is on | DSC (0x29) |
| Fuel rate, 12 V voltage, intake-air and oil temperature | engine, DME (0x12) |
| Gearbox oil temperature | gearbox, EGS (0x18) |
| High-voltage voltage, current, charge and cell temperature (plug-in hybrid, electric) | battery, SME (0x07) |

They are reads only: UDS ReadDataByIdentifier (service 0x22, at most eight
identifiers of one unit in a request) and OBD modes 01 and 09. The kit's
gate, `package/javascript/kit/readonly-diag.js`, refuses to send anything
else: no write, no routine, no session change, no coding; it sends one
request at a time, at least 25 ms apart. Nothing is read while the car is
locked or Demo data is on. `test/fork_tests.js` holds the gate to that.

**The car can sleep.** Requests to a car that is going to sleep keep it
awake, so the kit's diagnostic link sends none from 60 s after the car
says the customer is not in it (its state 1 to 3: locked and left, or a
standby function running with nobody inside, from `VehicleCondition` or
its copy without a CRC), or after the head unit's power mode says nobody
uses it (`Lifecycle.powerStateDetailed`: off, sleep delay, power down)
while the ignition is off. With the ignition on, someone in the car or the
engine running, everything is read as before (`kit/condition.js`,
`kit/diag.js`; Cockpit+ 0.9.29's guard).

While it reads, the app writes `/tmp/mgu-edrive-wanted.json` every 1.5 s: a
note that asks the eDrive app of idrive7-apps, where that is installed, to
publish power and charge (`/dev/shm/cluster-info`, which this app reads).
The brake recording in Live data writes `/tmp/cluster-metrics-probe.log`.
It changes no setting of the car.

### Recording the car's data

**Live data > Record vehicle data** records for five minutes what the car
tells the app, to find the data behind something the driver does that the
app does not read yet (first: the buttons on the steering wheel's left
spoke, cruise control and the distance to the car ahead). Start it, do what
is to be looked into, then press **Save logs** on the Logs page of Maps on
cluster: the archive takes the recording (`cockpit-vehicle-data.log`) and
the list of services below. **Add a mark** puts a numbered line in, to
tell which press was which; press it only when the car stands, or have a
passenger press it.

Each line has the car's time and the seconds since the start:

- each value of the services the app follows (the hub asks for all of them
  while it records): the latest of each at the start, then each change. A
  value that changes many times a second is written at most twice a
  second, unless a part of it changes that had kept still for 3 s or more:
  then at once, the line naming the part;
- the cluster's slot table as cluster-render reports it (which of the
  HMI's contents each slot holds), and its `give_way` and target events;
- the map tool's status, and the marks.

While it records, the app also follows services it reads at no other time:
what the head unit hears of the driver assistance (cruise control's
displayed speed and state, the distance it keeps, its messages and
pop-ups, its settings), of the steering wheel's buttons, and the surround
view cameras' services (the 3D view, the park menu's choice of camera and
view, the PDC, the camera proxy and players) (`RECORDING_SERVICES` in
`vehicle_recorder.js`; app.json asks for them read only). A first recording
showed that the buttons of the left spoke change neither the cluster's slot
table nor a value the app followed before; these services are where the
head unit learns of them. The cameras' are there to find how a view is
picked and where its picture goes. At the end of a recording the file says,
for each of these services, whether the car offered it and which of its
fields and events sent a value.

Navigation, media, phone, account and diagnostic services are left out,
and so are values named as a place or the VIN. The recording is in
`/dev/shm/jeffreylyg_cockpit/vehicle-data.log` (the one before it beside
it, `.1.log`), at most 4 MB, and a copy in the app's data folder, which
goes back to shared memory after a restart. With its first recording the
app writes `someip-catalog.txt` beside it: the head unit's SOME/IP services
from BMW's catalog (`/etc/oap/someip/someip-interfaces.json`), with their
fields, events and methods by name, read a slice at a time. It ends with
the whole entries of the camera services (`DEFINED_SERVICES`) as the
catalog has them, arguments and types, and of what those name elsewhere in
it; it is made again when that set changes. Recording sends nothing to the
car.

On the car a recording also notes the head unit's side of the camera
picture (`camera_probe.js`): at its start, 2 s after the surround view first
shows a camera's picture, and at its end, the processes whose name or
command line speaks of cameras or video (with what they have open, where
that can be read), the video and media devices with their names, the shared
memory and Unix sockets, and each network interface's bytes since the first
probe. Names, sizes and counters only.

The copy in the data folder goes back to shared memory for a week after the
recording; a week after, the app's start deletes the recording and its list,
there and in shared memory. **Delete recorded data** deletes them at once,
in both places (a first press asks, a second within 5 s deletes; not while
recording). Save logs' archives keep their copies until they make way for
newer ones (at most 5).

**Try the left camera** and **Try the right camera** (the camera test, under
the recording's rows) ask the camera unit's drive-recorder stream for that
camera for 20 s, the way IterioDev's Turn View asks for its front camera:
attached as `ICAM2Proxy`'s indirect client, `changeState` to DR_ACTIVE /
MODE_MOSAIK with view 3 (left) or 4 (right), then `clientDetach` (the views
as IterioDev's Drive Recorder found them in a car: 7 all cameras, 5 front
and rear, 1 / 2 front / rear, 3 / 4 left / right, 6 left and right). That
stream does not touch the central display. Once the camera unit took the
request, the test asks waze-on-cluster for an 8 s capture of the stream on
the media bus (`/dev/shm/jeffreylyg_cockpit/camera-capture.req`), which Save
logs then carries. They ask only while the car stands, one request at a
time, never over a view the park menu or another app has; the row under
them says how it went, and a running recording gets a line of each step,
the camera unit's state before and after, and two probes of the head unit
during the 20 s. This is the one thing on the page that asks the car to do
something.

## What is changed from Cockpit+

Cockpit+ 0.9.22 (commit bae7cef) is the base; 0.1.0 was built on 0.9.15.
Three changes of its 0.9.23 and 0.9.24 (commit 366ab0f) are in, as they
are there: the gearbox oil temperature (the value in the car's data set
is 48 above the temperature, and the gearbox's own answer comes first:
`signals.js`, and a second identifier to read it by in `app.json`), the
media card's cover and play state (`media_tracker.js`), and the lighter
text shadow of the right-side cards (`overlay_renderer.js`,
`drawTextBoldShadow`). Four of its 0.9.26 and 0.9.29 (commit 8459ae5)
too, as they are there: the sleep guard of the diagnostic link
(`kit/condition.js`, `kit/diag.js`, `kit/readonly-diag.js`), the media
card's sources (every `MediaPlayer` instance, the pause, the covers, a
source that has gone; `media_tracker.js`) with its album line, the
temperatures at which the oil, coolant and gearbox readings turn red as
settings (`resolveTempThresholds`), red where 0.9.24 drew a hot oil or
gearbox reading amber, and the Vehicle Health page in place of the tyre
page: a drawing of the car seen from above with each tyre's pressure and
temperature beside its wheel, and the 12 V battery, oil and gearbox (a
plug-in hybrid's or electric car's high-voltage battery) under it; a
warning shows the wheel or the reading large, with a banner
(`car_schematic.js`, `_paintRightTpmsAlerts`). With the album line off
the media card keeps 0.9.24's layout. waze-on-cluster gives CarPlay
0.9.26's safe area for the whole-cluster picture, 560x500+536+110, so the
phone's car arrow sits in the middle of the cluster, between the speed
readout and the right-side card. `git log` of this folder has each
change.

- **The map is not this app's.** Cockpit+ hosts the map on the whole-cluster
  panel itself, with a mask its own build of cluster-render draws, and
  offers the layouts and the mask's fade in its menu. Here waze-on-cluster
  shows the map, inside Cockpit+ 0.9.22's outline with its standard fade,
  and Maps on cluster offers the layouts and the fade's width (Fullscreen
  fade width: Cockpit+'s standard 52, compact 36 and soft 84 pixels and the
  steps of its custom width, in one list); this app reads the layout from
  waze-on-cluster's status and draws over the map
  (`overlay_renderer.js`, `_mapLayout`). Its layers never ask for a display
  slot, so they cannot bring the whole-cluster panel up, or keep it up, by
  themselves. The fade widens where the map is bright (a day map), as
  Cockpit+'s does, with a cluster renderer that takes the map's second
  mask: a dark pixel and a day-bright one fade as in Cockpit+, one in
  between within 4 % of full opacity (6 % at 96 pixels), at every width.
- **No HUD widgets.** Cockpit+'s HUD layers (its own HUD navigation, three
  lines of readouts, the distance to the car ahead) are fixed off and have
  no page (`app.js`, `FIXED_SETTINGS`); the service only they read (the
  distance to the car ahead) is not asked for.
- **A phone call gives the cluster back, through the renderer.** Cockpit+
  stops hosting the map and hides its layers, so the whole-cluster panel
  goes. Here the map is waze-on-cluster's: the app hides its layers and
  asks cluster-render for the panel to give way (`give_way`,
  `overlay_renderer.js` `_syncGiveWay`), which tells waze-on-cluster to
  take the map to its slot for as long. When and how long are Cockpit+'s
  (the head unit's call state, held two seconds after the call). In the
  map slot the map keeps its size and place (the part of the picture that
  was there); Cockpit+'s own waze-on-cluster shows the picture's middle,
  a twentieth smaller.
- **The steering wheel's list gives the cluster back, through the
  renderer.** Cockpit+'s companion tool sets cluster-render's
  `panel_yield_slots = 0x202`: the panel is released while that list
  shows, and its hosted map falls back to the map slot. Here cluster-render
  ships that setting and tells its clients that the panel gives way, so
  waze-on-cluster takes the map to its slot as for a call; this app only
  follows the map (`_mapLayout`), as before.
- **Lanes under the turn card.** Cockpit+ 0.9.22 draws lane guidance on
  its HUD and none on the cluster (its code leaves that to the cluster's
  own lane bar). Here a strip under the turn card draws the lanes, with
  the lane painter of Cockpit+'s HUD
  (`hud_nav_renderer.js`, `drawLaneRow`; `overlay_renderer.js`,
  `_paintClusterLaneBar`). Switched off, the cluster is as Cockpit+'s.
- **A larger cabin temperature.** Cockpit+ draws it in 11 px (the label)
  and 20 px (the digits). Here it is as large as the 12V readout in the
  corner beside it, a 16 px label and 28 px digits, on the same two rows.
  Its box is wider where the bottom bar has room: 84 px on a petrol car
  (1696..1780, between BMW's outside temperature and the 12V readout),
  64 px on a metric plug-in hybrid or electric car (1164..1228, between the
  arrival capsule and BMW's drive mode). Between the gear and the outside
  temperature (a US plug-in hybrid) it stays 51 px, and a long value
  shrinks to fit (`overlay_renderer.js`, `CABIN_TEMP_PLACES`,
  `_paintCabinTemp`).
- **The gear under the speed in cyan.** Cockpit+ draws D1..D8 white, which
  a day map washes out; here it is the app's cyan (`COL.gear`), on its own
  and beside the readings under the speed. Next to BMW's D, in the black
  bottom bar, the digit stays white, as that D.
- **No Traditional Chinese.** Cockpit+ has a Traditional Chinese locale:
  its menus on a head unit set to that language, and a choice of **Display
  language**. This repository keeps its wording in Simplified Chinese and
  English only, so that locale is not shipped: such a head unit shows the
  Simplified Chinese menus, as a head unit of any other language does.
- **Demo data is off** unless chosen; Cockpit+ shows it until the first
  value arrives from the car.
- **Not taken from Cockpit+ 0.9.23 and 0.9.24.** A long title still pages:
  theirs scrolls, which redraws the card about fifteen times a second
  from the upload budget the map shares. CarPlay is still told 138x61 mm
  for the whole-cluster picture (waze-on-cluster's patch); theirs says
  207x92 mm, for which, by its own account, the phone draws the map at
  two thirds of the size, with more of it. Its zoom choice for the small
  map goes with that. Its turn card and arrival time in the map slot
  with the stock map are not taken either: with Windowed map the map
  slot's turn card is Maps on cluster's. Its menus follow the head unit's
  language; these
  are Simplified Chinese. Its check that the fullscreen map is live
  before the speed shows is not needed: this app draws by
  waze-on-cluster's status.
- **Not taken from Cockpit+ 0.9.26 and 0.9.29.** The trip page is still
  0.9.22's: theirs is a curved efficiency gauge with the trip computer's
  period, redrawn as the consumption moves. The media card keeps its blue
  on a petrol car (theirs is orange there), its rows where they were
  without the album line (theirs are 14 to 16 px higher) and 0.9.24's
  backdrop shape (theirs is measured again). Its menus follow the head
  unit's language here too.
- The renderer's client is this repository's
  (`native/cluster-render/js/cluster_render_client.js`).

## For developers

```
package/                 the app as it ships, and its source
  javascript/            Cockpit+'s modules (app.js is its main.js) and font packs
  javascript/kit/        the idrive7-apps kit's runtime
  rhmiData/, *.json      generated from app.json: the menus, the SOME/IP manifest, ...
app.json                 the kit's app spec: the menus, the settings, the services
kit/tools/               the kit's build (Python 3), run by tools/gen.js
tools/gen.js             writes the generated part of package/ from app.json
tools/build.js           packs package/ into the OAP package (the release build)
tools/texts.js           the text files the package has and package/ does not keep
tools/preview.js         draws the widgets into PNG files
test/                    Cockpit+'s tests, adapted, and this repository's own
```

```sh
node test/cockpit_plus_tests.js   # Cockpit+'s tests of what is unchanged
node test/fork_tests.js           # the layouts, the phone call, the lanes, the speed's text layers, read-only UDS, the package, the menus
node tools/gen.js                 # after changing app.json or the locale (needs python3)
node tools/preview.js docs        # the pictures above
```

The package carries no BMW file: the head unit's installer links the app
against the oap-sdk on the unit (mgu-store, "Packages built elsewhere"). The
version is `package/package.json`'s, set by a release.

The package has a menu text file for each of the head unit's 33 display
languages, as the kit's build writes them: `zh_CN.json` (Simplified
Chinese) and 32 that hold the same menus under the app's English name.
`package/` keeps the menus' texts once, in `zh_CN.json`, and the English
name as the one entry of `en_GB.json`, where the Store's catalog reads its
title. `tools/build.js` writes the 32 files, `en_GB.json`'s whole table
among them, into the copy of the tree it packs, and `tools/gen.js` checks
the list in `tools/texts.js` against the kit's build. The app's wording is
Simplified Chinese and English alone.

## License and credits

GPL-3.0-only (`LICENSE`), as Cockpit+.

- [Cockpit+](https://github.com/Hyperionism/idrive7-cockpit-plus) by
  Hyperionism, itself built upon chyiz/idrive7-cluster-plus (GPL-3.0): the
  app.
- [idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) by
  cauliflowermossgrape (MIT, `kit/LICENSE`): the kit (`package/javascript/kit`,
  `kit/tools`) and redline's navigation decoding and arrows
  (`redline_nav.js`, `redline_hud_nav.js`).
- `cluster_render_client.js`: MPL-2.0, Robert Nisipeanu.
- `jpeg_decoder.js` (jpeg-js): Apache-2.0 / BSD-3-Clause.
- Fonts: Ubuntu (Ubuntu Font Licence 1.0), Noto Sans and Noto Sans CJK
  (SIL Open Font License 1.1); `package/javascript/kit/fonts` has the
  licences. On the car BMW's own font is used where the unit has it; none
  is shipped.

`package/javascript/NOTICE` travels with the package.
