# Changelog

## Unreleased

## 0.1.0.15

The camera test asks for views 3 (left) and 4 (right) of the camera unit's
drive-recorder stream, the side cameras alone (7 is all cameras, as
IterioDev's Drive Recorder found; the last recording showed the unit takes
8 as 0, no camera), and once the unit took the request it asks
waze-on-cluster for an 8 s capture of that stream for Save logs.

## 0.1.0.14

Live data's camera test now asks the camera unit's drive-recorder stream for
the left or right camera for 20 s (ICAM2Proxy: attached as an indirect
client, changeState to view 7 or 8, then given back), as IterioDev's Turn
View asks for its front camera, instead of switching the park menu's view,
which the central display did not show; never over a view in use. While it
holds, a running recording probes the head unit twice.

## 0.1.0.13

Live data has a camera test: **Try the left camera** and **Try the right
camera** ask the surround view for that camera (XView3D's
changePerspective, as the park menu shows it), only while the car stands;
the row under them says how it went. Record vehicle data also reads the
video stream fields of the camera unit's proxy (ICAM2Proxy's streamInfo,
cameraProxyState and targetBitrate) and, on the car, notes the head unit's
side of the camera picture (processes, video devices, shared memory, Unix
sockets, network bytes) at the start, when a camera view first shows and at
the end.

## 0.1.0.12

Record vehicle data also follows the surround view cameras' services while
it records, read only like the others: the 3D view, the park menu's choice
of camera and view, the PDC, the camera proxy and players. At its end the
recording says, for each service it follows for itself alone, whether the
car offered it and which of its fields and events sent a value. The list of
SOME/IP services ends with those camera services' whole entries as BMW's
catalog has them (arguments and types) and with what they name; a list an
earlier version wrote is written again with the next recording.

## 0.1.0.11

The Store's description of the app no longer says it draws the turn card,
the lanes and the arrival time with Windowed map: with Windowed map it draws
nothing.

## 0.1.0.10

The turn card, lanes and arrival time it drew in the central map area for
Maps on cluster's earlier Windowed map are gone with that layout: with
Windowed map (the central map area) the turn card is Maps on cluster's, and
this app draws nothing there. Fullscreen with dials is as before.

## 0.1.0.9

The cluster-render client it ships is cluster-render 0.10.0's (upstream's
host layouts and turn card places, which this app does not use).

## 0.1.0.8

Four changes of Cockpit+ 0.9.26 and 0.9.29, as they are there:

- The car can go to sleep: no diagnostic request goes out from 60 s after
  the car says it is parked (locked and left, or running a standby
  function with nobody in it), or after the head unit has gone off with
  the ignition off. Until now they stopped only once the car said it was
  locked. They start again as soon as the car or the head unit is in use.
- The media card follows every player of the head unit, not CarPlay's
  alone: Bluetooth, USB and Android Auto show their state, progress and
  cover. The progress stops while paused, a cover that comes late or as a
  file shows, a source that has gone is cleared after 5 s, and a lyric
  line sent as the title is not taken for a new track. New on the Cluster
  page: an album line on the card (off unless chosen).
- The temperatures at which the oil, coolant and gearbox readings turn
  red are settings on the Units page: 118, 108 and 105 °C unless set. A
  hot oil or gearbox reading is red now, as in Cockpit+ 0.9.29 (it was
  amber); the gearbox warning follows its setting (critical 10 °C above).
- The tyre page is the Vehicle Health page: a drawing of the car seen
  from above with each tyre's pressure and temperature beside its wheel
  (CHECK when one is off), and the 12 V battery, oil and gearbox under it
  (a plug-in hybrid's or electric car's high-voltage battery in the
  middle). A warning shows its wheel or reading large, with a banner.

Not tried on a car.

## 0.1.0.7

Live data has **Delete recorded data**: it deletes the vehicle data
recordings and the list of services, in memory and in the app's data
folder (press it twice; not while recording). A recording is also deleted
by itself a week after it was made, when the app starts. Save logs'
archives keep their copies. Not tried on a car.

## 0.1.0.6

While Record vehicle data runs, the app also follows, read only, what the
head unit hears of the driver assistance (cruise control's displayed speed
and state, the distance it keeps, its messages and pop-ups, its settings)
and of the steering wheel's buttons, so that the recording shows which of
them a button on the left spoke changes. It does not follow them at other
times. Not tried on a car.

## 0.1.0.5

Live data can record for five minutes what the car tells the app (Record
vehicle data), to find the data behind the buttons on the steering wheel's
left spoke: each value of the services the app follows, the cluster's slot
table as cluster-render reports it and its events, the map tool's status,
and marks added from the menu, with the car's time. Navigation, media and
phone are left out. With it the app lists the head unit's SOME/IP services.
Save logs of Maps on cluster takes both (waze-on-cluster's next release).
Not tried on a car.

## 0.1.0.4

The cabin temperature is larger: as large as the 12V readout beside it
(its digits 28 px, were 20; its label 16 px, was 11), on the same two
rows. Where the bottom bar has room its box is wider; between the gear
and the outside temperature (US plug-in hybrids) a long value shrinks to
fit.

The gear under the speed (D1 to D8) is cyan, where it was white and hard
to see over a day map. Next to BMW's D in the bottom bar it stays white.

## 0.1.0.3

Three changes of Cockpit+ 0.9.23 and 0.9.24, as they are there:

- The gearbox oil temperature is the right one. The value in the car's
  data set is 48 above the temperature, so 70 °C showed as 118 °C, past
  the warning at 105 °C. It is now read as Cockpit+ reads it, and the
  gearbox's own answer, asked for every five seconds, comes first.
- The media card keeps its cover: it no longer goes away after a track
  change or in the middle of a track, and a track without one loses the
  last track's after five seconds. Music over Bluetooth or USB shows as
  playing while it plays, and its cover is asked for a second time, for
  a source that sends it late.
- The texts of the right-side cards have a lighter shadow, of one weight
  at every size.

Not taken from those versions: a long title still pages, where Cockpit+
now scrolls it, and CarPlay is told the same size of the cluster as
before.

The main page's Cluster row names where the gear shows as that setting's
own row does (Below speed, Next to D (bottom bar) or Off), not by the
setting's internal value (`below_speed`).

Its copy of the renderer's client is cluster-render 0.9.3's: an app the
renderer keeps off the display until the next ignition cycle (its loss
guard) stops sending to it.

## 0.1.0.2

New: the lanes of the turn ahead, on the cluster. Where the route gives
lane guidance (the phone's maps app through CarPlay or Android Auto, or
BMW's navigation), a strip under the turn card shows the lanes before the
turn: the ones to take bright with a blue line under them, the others dim,
at most six. It shows with Fullscreen with dials and with Windowed map,
under the turn card, and moves with the card. It has its own switch (on
unless switched off), size and background on the Nav cards and speed page,
and Widget positions moves it from its place under the card. Cockpit+
draws lanes on its HUD only.

Traditional Chinese is no longer shipped: this repository keeps its wording
in Simplified Chinese and English only. A head unit set to Traditional
Chinese shows the Simplified Chinese menus, as a head unit of any other
language does, and Display language offers Simplified Chinese and English
(a saved choice of Traditional Chinese shows Simplified Chinese).

## 0.1.0.1

The widgets are now those of Cockpit+ 0.9.22 (0.1.0 had 0.9.15's), still
without its HUD ones, so Fullscreen with dials looks as Cockpit+'s
fullscreen does:

- The speed readout has Cockpit+'s new digits and the gear under it. Where
  the cluster renderer has text layers, it draws the digits itself, and a
  change of speed sends the digits alone.
- The turn card and the arrival time sit on a light glass plate; each has a
  size, the turn card an alignment.
- New: Cockpit+'s readouts round the gauges. A brake bar under the right
  dial, oil and coolant temperature bottom left, the 12 V battery bottom
  right, the cabin temperature in the bottom bar, and a plug-in hybrid's or
  electric car's battery charge in its gauge. Each has a switch.
- The menus are Cockpit+ 0.9.22's, without its HUD page and its map
  settings, and gain a display language (Simplified Chinese, Traditional
  Chinese, English).

**The app now sends diagnostic requests, read-only.** Brake pressure,
gearbox oil temperature, 12 V voltage, intake-air temperature, fuel rate
and a plug-in hybrid's high-voltage values are read from the DSC, the
engine, the gearbox and the battery unit with UDS ReadDataByIdentifier and
OBD reads, as Cockpit+ reads them; 0.1.0 sent none. Nothing else can be
sent (no write, no routine, no coding), and nothing while the car is
locked. While it reads, the app writes `/tmp/mgu-edrive-wanted.json`, a
note for the eDrive app.

With Fullscreen with dials and Windowed map the turn card and the arrival
time on the cluster are now this app's alone: the next waze-on-cluster,
which this release requires, asks the phone for its map without its own
cards there, and shows the fullscreen map inside Cockpit+ 0.9.22's outline.

During a phone call (ringing, dialling, talking or on hold, and two seconds
after it ends) Fullscreen with dials gives the whole cluster back, as
Cockpit+ does: the widgets go and the app asks the Cluster renderer for the
map to move to the central map area, so the cluster shows its own speed and
its right-side widget with the call's card. After the call both come back.
It needs the next Cluster renderer and waze-on-cluster, which this release
requires, and the app now asks the head unit for one more service, the
phone's call state (`ConnectivityAggregator.aggregatedCallState`), as
Cockpit+ 0.9.22 does. While the head unit gives no call state, nothing
changes during a call. Windowed map keeps its two cards through a call: it
never covers the call's card.

Not tried on a car yet.

## 0.1.0

First release. The cluster widgets this fork lacked, from Cockpit+
(github.com/Hyperionism/idrive7-cockpit-plus, GPL-3.0-only): a digital
speed readout, a turn card, an arrival-time capsule and a right-side card
(media, trip values, tyres; the BC button pages it), drawn over the cluster
map of Maps on cluster.

It follows that app's Cluster map layout. With **Fullscreen with dials**
all four are drawn, on the whole cluster: the speed readout where the map
covers BMW's own digits, the right-side card where the cluster takes its
own widget off the screen. With **Windowed map** the turn card and the
arrival time are drawn inside the central map area, and BMW's own speed
readout and right-side widget stay. With **Upstream small map**, or with no map on the
cluster, nothing is drawn.

Changed from Cockpit+: the app never hosts or masks the map (waze-on-cluster
shows it); it sends no diagnostic (UDS) request to any control unit and
writes no file for other apps, so every value comes from the head unit's
own services; it draws on the cluster only, never on the HUD; made-up demo
values show only when Demo data is chosen. Its menus are in Simplified
Chinese. Requires cluster-render and the next waze-on-cluster.

