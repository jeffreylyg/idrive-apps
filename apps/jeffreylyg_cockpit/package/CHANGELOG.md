# Changelog

## Unreleased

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
During a phone call the widgets stay (Cockpit+ takes its map and widgets
off the cluster for a call). Not tried on a car yet.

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

