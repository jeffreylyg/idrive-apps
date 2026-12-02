# Cockpit widgets

Draws the cluster widgets of
[Cockpit+](https://github.com/Hyperionism/idrive7-cockpit-plus) over the
cluster map of [Maps on cluster](../robertn_waze_cluster), on a BMW with
iDrive 7 and the KOMBI4 cluster:

- a **digital speed readout**,
- a **turn card** (arrow, distance, road) before each turn of the phone's
  or the car's route,
- an **arrival-time capsule** (arrival time, time and distance left),
- a **right-side card** with pages for media (cover, title, artist,
  progress), trip values and tyre pressures, paged with the BC button.

It is Cockpit+'s own app (GPL-3.0-only), changed to work beside this
repository's tools instead of Cockpit+'s builds of them
([What is changed](#what-is-changed-from-cockpit)). Its menus and the
widgets' texts are in Simplified Chinese.

![Every widget, with Fullscreen with dials](docs/cockpit-fullscreen-with-dials.png)

![The turn card and the arrival time, with Windowed map](docs/cockpit-windowed-map.png)

The pictures are drawn on a computer (`node tools/preview.js`) with made-up
values: a dark field stands for the map, the outline is the central map
area, and BMW's own gauges are not drawn. **The app has not been tried on a
car yet.**

## What it draws

The app draws nothing by itself: it follows the **Cluster map layout**
chosen in Maps on cluster, and only while the map is on the cluster.

| Cluster map layout | Drawn | BMW's own |
|---|---|---|
| **Fullscreen with dials** | All four widgets, over the whole cluster. The speed readout is where the map covers BMW's digital speed; the right-side card is where the cluster takes its own right-side widget off the screen while a map covers the whole cluster. | The dial rings, the outer readouts, the bottom bar, the warning lights. |
| **Windowed map** | The turn card and the arrival time, inside the central map area. | Everything else, the digital speed and the right-side widget (the one the BC button pages) among them. |
| **Upstream small map**, or no map on the cluster | Nothing. | The whole cluster. |

A change of layout is followed within about a second. Without a route the
turn card and the arrival time are not drawn; the turn card shows from 350 m
before a turn (a setting).

## Install

In the Store, install **Cockpit widgets** (仪表盘部件). It needs **Cluster
renderer** and **Maps on cluster** from this repository, which the Store
installs with it. It starts with the head unit and needs no further step;
its tile opens its settings.

**The phone's own cards.** Maps on cluster asks the phone for its full
cluster page, so Apple Maps and Google Maps draw a turn card and an arrival
card of their own inside the map picture, and this app's then show as well.
Until this repository can ask the phone for the map alone (Cockpit+ does:
a change to CarPlay's patch, not made here yet), pick one pair in
**Turn card, arrival time and speed**: turn this app's two off and keep the
phone's, or keep these and accept the phone's under them.

## Settings

- **Turn card, arrival time and speed:** each on or off; how far before a
  turn the card shows; a translucent plate or none behind each; the speed
  readout is on with Fullscreen with dials.
- **Right-side card:** which pages the BC button goes through (media, trip
  values, tyres; a charging page shows by itself while a plug-in hybrid
  charges), and whether a tyre, gearbox or 12 V warning brings its page up.
  The warnings can be previewed.
- **General:** the widgets on or off; the units (as the car's, or metric,
  US, UK, and each one on its own); the vehicle type (as detected, plug-in
  hybrid, petrol or diesel); **Demo data**, which draws made-up values, a
  route and a song among them, for a look at the widgets. Leave it off when
  driving: the speed shown is made up too.
- **Adjust widget positions:** moves the turn card, the arrival time and the
  speed readout in steps of 2, 10 or 30 pixels.
- **Live data:** what the app receives right now, for a report when a
  widget shows nothing.

## Where the values come from

Every value is read from the head unit's own services (SOME/IP), which fill
them from the car and from CarPlay, Android Auto or BMW's navigation:

| Widget | Service |
|---|---|
| Speed, units | `Vehicle2.statusCarSpeed2`, `Vehicle`, `EnvironmentalInformation`, `KombiIF` |
| Turn card, arrival time | `Guidance`, `GuidanceEventList`, `GuidanceRenderedContent`, `ProjectedModeGuiding`, `CarPlayManager`, `AndroidAutoProjectedManager` |
| Media page | `HmiMediaState`, `MediaPlayer` |
| BC button | `KombiIF.statusKombiSelection`, `Light` (the stalk) |
| Trip and tyre pages | `KombiIF`, `CDS`, `CDS2`, `BasicDataSet`, `TPMS`, `Vehicle`, `Charging` |

The app sends nothing to the car: no diagnostic (UDS) request, no setting.
The speed is the car's own speed signal (its centre of gravity's), so it can
read a little lower than BMW's dial, which shows a margin.

## What is changed from Cockpit+

Cockpit+ 0.9.15 (commit 0ba2af6) is the base; `git log` of this folder has
each change.

- **The map is not this app's.** Cockpit+ hosts the map on the whole-cluster
  panel itself, with a mask its own build of cluster-render draws, and
  offers the layouts in its menu. Here waze-on-cluster shows the map and
  Maps on cluster offers the layouts; this app reads the layout from
  waze-on-cluster's status and draws over the map
  (`overlay_renderer.js`, `_mapLayout`). Its layers never ask for a display
  slot, so they cannot bring the whole-cluster panel up, or keep it up, by
  themselves.
- **Windowed map** keeps BMW's digital speed and right-side widget, so
  only the two cards are drawn, in the map slot.
- **No diagnostic requests.** Cockpit+ reads some values (high-voltage
  power, fuel rate, 12 V voltage, intake temperature, brake pressure) from
  control units over UDS. This build never does (`noDiag`), asks for no
  such service, and writes no file for other apps; pages show `--` for a
  value only UDS had.
- **Cluster only, four widgets.** Cockpit+'s HUD widgets and its outer
  readouts (below the speed, the corners, the gear digit, the brake bar,
  the cabin temperature) are fixed off and have no settings
  (`app.js`, `FIXED_SETTINGS`).
- **Demo data is off** unless chosen; Cockpit+ shows it until the first
  value arrives from the car.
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
node test/fork_tests.js           # the layouts, no UDS, the package, the menus
node tools/gen.js                 # after changing app.json or the locale (needs python3)
node tools/preview.js docs        # the pictures above
```

The package carries no BMW file: the head unit's installer links the app
against the oap-sdk on the unit (mgu-store, "Packages built elsewhere"). The
version is `package/package.json`'s, set by a release.

The package has a menu text file for each of the head unit's 33 display
languages, as the kit's build writes them. They hold the same Chinese
menus and differ in the app's name alone: Chinese in `zh_CN.json`, English
in the others. `package/` keeps `zh_CN.json` and `en_GB.json`;
`tools/build.js` writes the other 31, each `en_GB.json` byte for byte, into
the copy of the tree it packs, and `tools/gen.js` checks the list in
`tools/texts.js` against the kit's build.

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
