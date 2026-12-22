# Maps on cluster

Shows your phone's navigation map on the instrument cluster of a BMW with
iDrive 7, or iDrive 8 with CarPlay. It can also show it on the head-up
display (experimental).

- **CarPlay:** Waze, Apple Maps, Google Maps or Yandex Maps.
- **Android Auto** on iDrive 7 supports Google Maps.

Whether your car and its software are supported can differ for CarPlay and
Android Auto. The app's **Status** for each tells you.

![The map on the cluster](../../docs/hud/cluster-map.jpg)

## Install

1. In the [mgu Store](https://github.com/robertnisipeanu/mgu-store), install
   **Maps on cluster** from the `robertnisipeanu/idrive-apps` source (add the
   source if your Store doesn't list it). The Store installs everything it
   needs with it.
2. Restart the head unit when the Store asks.
3. In the car's settings, set **Instrument cluster > Central display area**
   to **Map view**.
4. Connect your phone and start navigation.

## iDrive 8 with CarPlay

Start with **Cluster**. Select the cluster's map view, connect CarPlay
and open your map app. The phone and BMW decide when a stream is
available. Try starting a route if the app sends no map while idle.
The app listens automatically, including after reconnecting.

- **Built in** means BMW already offers a cluster display. Leave it as is.
- On cars with cluster coding 7 and a compatible CarPlay build,
  **Patched** means the phone can be offered a display. The cluster still
  needs to request and decode it. This is experimental.
- **Waiting for the phone** means there is no live map stream. Select
  **Cluster and HUD** to mirror a live map. The HUD cannot start a map
  independently. Use **Size** and **Position** to adjust the copy.
- If the car is unsupported or the map stays blank, save logs after
  reconnecting. Include the phone app, route state and cluster view in
  the report. Leave BMW's coding alone.

The Android Auto, turn card, map colour and Apple Maps view controls
below apply to iDrive 7. BMW controls these features on iDrive 8.

## What happens automatically on iDrive 7

- Installing the app turns the map on for CarPlay and for Android Auto,
  each where your car supports it. You don't need to press anything.
- If a **Status** isn't `Patched` after the restart, see
  [If the map doesn't show](#if-the-map-doesnt-show).
- Updates keep it on.
- The map shows whenever your phone sends it. The app doesn't need to be
  open.

### Do I need to press Patch or Remove patch?

No. Leave them alone unless something is wrong.

- Press **Patch** when that phone type's **Status** says `Not patched`,
  `Removed`, `Update needed`, `Removed — head unit kept restarting` or
  `Removed — Android Auto crashed`. For any other Status, see
  [If the map doesn't show](#if-the-map-doesnt-show).
- **Remove patch** turns the map off for that phone type. Use it only if
  you want the map off, or to troubleshoot. It stays off, also after
  updates, until you press **Patch**.
- CarPlay and Android Auto are separate. If you only use CarPlay, leave
  Android Auto's buttons alone, and the other way round. Neither one
  affects the other.

## Settings

The app uses the head unit's display language. Highlight a setting to see
what it does on the right. **Show on**, **Cluster map layout**,
**Fullscreen fade width**, **Turn card** and **Cluster map colours** show
the current choice under the heading. Press the controller
to open the list, turn it to preview a choice, then press to select it.
You can also tap a choice.

See the [iDrive 7 screenshots and controller recording](https://github.com/robertnisipeanu/idrive-apps/pull/303).

**General**

- **Show on:** where the map shows: **Cluster** (the default), **HUD
  (experimental)**, **Cluster and HUD (experimental)** or **Off**. The
  change is immediate. **Off** shows BMW's own content on both. On iDrive 8
  the cluster always shows the map itself, and Show on offers **Cluster**
  or **Cluster and HUD (experimental)**; the HUD map shows while the
  cluster shows CarPlay's map.
- **Cluster map layout** (iDrive 7): where the map sits on the cluster:
  - **Upstream small map** (the default): the central map area, as
    upstream. The phone lays its map out for that area.
  - **Fullscreen with dials:** the map fills the cluster inside the
    gauges' outline, in a band between the cluster's top and its bottom
    bar, its edge fading out (the outline and fade of Cockpit+ 0.9.22's
    fullscreen). **The dial faces are covered**; the speed scale, the
    outer readouts, the top of the cluster, the bottom bar with the gear
    indicator and the warning lights stay visible.
  - **Windowed map:** the fullscreen picture in a window: the map in the
    central map area again, under BMW's own gauges, showing the phone's
    whole-cluster picture scaled down to it (two thirds). BMW's right-side
    widget, the one the BC button pages, stays: the cluster takes it off
    the screen whenever a map covers the whole cluster. Whether the map's
    text reads smaller than in Upstream small map has not been compared on
    a car: the picture is scaled to two thirds, but the phone is given more
    pixels for the same size of glass and may draw its map larger for them.

  In Fullscreen with dials and Windowed map CarPlay's patch gives the
  phone the whole cluster's layout (1632x720, as Cockpit+ does on this
  cluster). In every layout it asks the phone for its map alone: the phone
  draws neither its turn card nor its arrival-time card on the cluster.
  The Cockpit widgets app (below) draws both over the map in these two
  layouts; **without that app the cluster shows the map and no turn
  card**, as with Cockpit+'s own fullscreen. In Upstream small map the
  patch is the central map area's, as upstream, and the turn card is this
  tool's own (**Turn card**, below). Switching between Fullscreen with
  dials and Windowed map is immediate (the map moves between
  the whole cluster and the central map area; CarPlay keeps running);
  switching to or from Upstream small map restarts CarPlay (the phone
  reconnects), or waits for a head-unit restart where CarPlay cannot be
  restarted. The list says which: a layout whose pick restarts CarPlay
  from the one shown reads `… (restarts CarPlay)`. The layout shown is the
  one the map is actually in; the list is greyed while the map is off
  the cluster or the installed tool is an older one. In Fullscreen with
  dials a theme hosting the map is ignored.

  **Cockpit widgets**, a separate app of this repository
  ([its README](../jeffreylyg_cockpit/README.md)), draws over the map and
  follows this layout: a digital speed readout, the gear, a turn card with
  the lanes to take under it, the arrival time, a right-side card (media,
  trip values, tyres) and readouts round the gauges (brake pressure, oil
  and coolant temperature, cabin temperature, the 12 V battery) with
  Fullscreen with dials, where the map covers BMW's digital speed and the
  cluster takes its right-side widget off the screen; the turn card, the
  lanes and the arrival time with Windowed map; nothing with Upstream
  small map.
  During a phone call that app also has the Fullscreen with dials map
  give the cluster back, as Cockpit+ does: the map moves to the central
  map area until the call is over, so the cluster shows its own speed and
  its right-side widget, where the call's card is. The layout chosen here
  stays as it is. Without that app the map stays over the whole cluster
  during a call.
  The list the steering wheel's thumbwheel brings up (phone, media) gets
  the cluster back the same way, with or without that app, as Cockpit+ has
  it: the map and the widgets cover that list, so cluster-render lets go of
  the whole cluster while it shows, the map moves to the central map area,
  and both return 1.5 seconds after the list has gone. Not tried on a car.
- **Fullscreen fade width** (iDrive 7): how many pixels the edge of the
  Fullscreen with dials map fades out over, Cockpit+'s widths: **52 px
  (standard)**, the default; **36 px (compact, wider map)**; **84 px
  (soft, wider fade)**; and its custom steps from 28 to 160 px. A narrower
  fade shows more map near the gauges' outline, a wider one blends it in
  more softly. The change is immediate: only the map's mask is redrawn.
  Over a day map the edge fades out wider than over a night map at every
  width, as in Cockpit+. The row is greyed in the other two layouts, and
  while the installed tool is an older one.
- **Own settings for this driver:** ticked, the current driver profile
  keeps its own display choice, cluster map layout, fullscreen fade width,
  HUD size, position and preference for showing the map over BMW's pop-ups.
  Show on and the HUD settings are greyed for a moment while the page loads
  the current driver's settings. Once any driver has own settings, they are
  also greyed for a moment after a driver change and while this checkbox's
  change is saved, and if the driver profile can't be read, they stay
  greyed and the page says `Driver profile can't be read`.
- **Map layouts: Applies at next phone connection:** an app you installed
  brought a map layout of its own; reconnect your phone to use it.
- **Hide BMW's turn box:** ticked (the default), BMW's turn-by-turn box on
  the cluster is hidden while the map shows.
- **Turn card** puts the next manoeuvre, arrival time and time left **At
  the top** (the CarPlay default) or **Below the arrow**. The arrival time
  follows iDrive's 12-hour or 24-hour clock. Choose **Off** to hide this
  card. Android Auto draws its own, so ours shows over it only once you
  choose a place.
- On supported CarPlay setups, **From map app (CarPlay)** gives the phone
  a wider area and lets the app draw its own directions. Each app decides
  what to show. The card can cover more of the map, Waze may omit it and
  Yandex may put the arrow to the left. Pick any of the other three choices
  to return to the centred layout. The Android Auto setting is preserved.
- **Size** scales our card from 75% to 150%. Without directions, moving
  it shows an example for 10 seconds. It does not resize directions drawn
  by the phone.
- **Show an example** previews our card on the cluster for 10 seconds.
  This button is hidden when the map app draws the card.
- Our turn card is Upstream small map's: with **Fullscreen with dials** or
  **Windowed map** the Cockpit widgets app draws the turn card instead, and
  this list reads `Turn card: —`, greyed with **Size** and **Show an
  example**.
- While our turn card is on and the navigation guides with the map on the
  cluster, the cluster's central display area set to Off or Assisted
  Driving View leaves the card without manoeuvres; a line under these then
  says what to set: `Instrument cluster › Central display area: Map view or
  Route preview`.
- **Logs:** opens the Logs page (see below).

**Head-up display**

- **HUD map:** what the HUD map is doing.
- **Keep HUD map over BMW's pop-ups:** unticked (the default), the map steps
  aside while BMW's pop-ups and lists show on the HUD (calls, Traffic
  Camera Information, the media source list). Ticked, it
  stays. Unavailable on iDrive 8.
- **Size** adjusts the map width from 30% to 85% of the HUD in steps of 5%.
- **Move left**, **Move right**, **Move up** and **Move down** shift the
  map by 10 pixels per press. **Centre** resets its position and keeps
  the size you chose.

**CarPlay** and **Android Auto**

- **Status:** whether the map is on for that phone type.
- **Patch** and **Remove patch:** see
  [above](#do-i-need-to-press-patch-or-remove-patch).
- **Cluster map colours** (CarPlay only): **Dark** (the default) keeps the
  cluster map dark, as BMW has it; **Light** keeps it light; **Auto**
  follows the car's day and night.
- **Same Apple Maps view on both screens** (CarPlay only): the cluster
  shows Apple Maps as the head unit's screen does. It takes effect when the
  iPhone next connects; until then the row says **(from next connection)**.
  If CarPlay keeps disconnecting with it, it turns itself off and says so
  under the row.
- **CarPlay Wi-Fi** (CarPlay only): the Wi-Fi band your iPhone uses.
- **Zoom** (Android Auto only): a slider; to the left shows more map, to
  the right bigger text.
- **Hide phone's turn card** (Android Auto only): hides Google Maps' own
  turn card at the top of the map.

**Restart head unit** shows when a change needs a restart. Press it to
apply the change. Android Auto's changes all wait for it: set what you
want first, then restart once.

## If the map doesn't show

| If you see | Do this |
|---|---|
| `Status: Not patched` | Press **Patch**. |
| `Status: Update needed` | Press **Patch**. |
| `Status: Patched after restart` or `Removed after restart` | Restart the head unit. If **Restart head unit** shows on the app's page, press it. |
| `Status: Removed — head unit kept restarting` | The patch was removed because the head unit kept restarting. Press **Patch** to try again. If it happens again, [report it](#logs-and-reporting-a-problem). |
| `Status: Removed — Android Auto crashed` | The patch was removed because Android Auto crashed with it. Press **Patch** to try again. If it happens again, [report it](#logs-and-reporting-a-problem). |
| `Status: Removed` | You removed the patch. Press **Patch** to apply it again. |
| `Status: Not supported on this head unit` | Your head unit doesn't support the map. |
| `Status: Not supported — no cluster display` | Your car is coded without a cluster display. |
| `Status: Built in` | Your car's cluster shows the CarPlay or Android Auto map by itself. Nothing to patch. |
| `Status: Not supported — this cluster` | The map is made for another cluster than your car's. |
| `Status: Not supported — this CarPlay version` or `this Android Auto version` | The map can't be added to your car's version of CarPlay or Android Auto. A car software update may change that. [Report it](#logs-and-reporting-a-problem) with your logs. |
| `Status: Unavailable` | If it stays once the head unit has fully started, [report it](#logs-and-reporting-a-problem). |
| `Status: Failed — press Patch to try again` | Press **Patch**. If it fails again, [report it](#logs-and-reporting-a-problem). |
| `Status: Failed`, `Partly patched` or `Changed by another tool` | [Report it](#logs-and-reporting-a-problem). |
| `Cluster map: Off` | Check **Show on**: **Off** and **HUD (experimental)** keep the map off the cluster. Check that CarPlay's or Android Auto's Status is `Patched`. |
| `Cluster map: Waiting for the phone` | Connect your phone. |
| `Cluster map: Waiting for the phone's map` | Start navigation on your phone. |
| `Cluster map: Frozen` or `Stream lost` | Reconnect your phone: unplug it, or turn its Wi-Fi off and on. This can happen after you change the cluster's Central display area. |
| The map never shows on the cluster | Set **Instrument cluster > Central display area** to **Map view**. With Route preview or Assisted Driving View the cluster's own content takes the centre. |
| `Cluster map: Error` or `Unavailable` | [Report it](#logs-and-reporting-a-problem). |
| `HUD map: Disabled after errors` | Update **Cluster renderer** in the Store. The cluster map keeps working. |
| CarPlay audio cuts out and `CarPlay Wi-Fi: 2.4 GHz` | On your iPhone, turn Wi-Fi off and on. |

## Logs and reporting a problem

1. Open **Logs** on the app's page.
2. Press **Save logs**.
3. Turn on the car's Wi-Fi hotspot and connect your phone to it.
4. Scan the QR code on the right or open the **Address** on the left.
   Download the newest file. The list shows the time in UTC and the size
   of each saved file, newest first.
5. Open an issue at
   [github.com/robertnisipeanu/idrive-apps/issues](https://github.com/robertnisipeanu/idrive-apps/issues):
   say what you saw, what you expected, your car model, and attach the file.

The file holds the map's logs and the head unit's recent messages. Your
car's VIN, network and device names and addresses are removed from it.

If you are asked for a capture: press **Start capture**, reconnect your
phone, wait until the problem shows, then press **Save logs**. The capture
stops by itself after 5 minutes.

**Delete logs**, the page's last row (iDrive 7), deletes the logs kept on
the head unit: the saved files, the journal kept across restarts, and the
map's and the renderer's logs. Press it twice within 5 seconds; it says
**Logs deleted** when it is done. Not while a save runs. The logs in RAM go
at the next head-unit restart anyway.

## Remove

In the Store, remove the **Maps on cluster** app, then the **Maps on
cluster** tool. The original CarPlay and Android Auto come back at the next
head-unit restart.

## For developers

The map service and the patches are in
[waze-on-cluster](../../native/waze-on-cluster).

### Languages

The app is in the head unit's display language, every one the iDrive 7 HMI
offers: English (UK, US), German, Dutch (also Flemish), Danish, Swedish,
Norwegian, Finnish, Polish, Czech, Slovak, Slovenian, Hungarian, Romanian,
French (France, Canada), Italian, Turkish, Spanish (Spain, Latin America),
Portuguese (Portugal, Brazil), Greek, Russian, Ukrainian, Indonesian,
Vietnamese, Japanese, Korean, Simplified Chinese (also Cantonese
simplified), Traditional Chinese (also Cantonese traditional), Arabic,
Hebrew and Thai. A word a language has no translation for is English.

A language is one file, `locales/<code>.json`: the HMI's languages it is
for (`CommonTypes.Language`), its RHMI text files (named as the oap-sdk
names those languages) and its words, each keyed by the English (`{0}`,
`{1}` stand for the values):

```json
{ "hmiLanguages": ["DEUTSCH"], "rhmiTexts": ["de_DE"],
  "words": { "Status: {0}": "Status: {0}", "Save logs": "Logs speichern" } }
```

`node tools/build.js` writes them into the app (`src/locales.js`) and into
the RHMI text files, which hold the tile's name and the Logs page's title.
`node tools/test_i18n.js` checks that every language has every word with
the same `{n}`, and every HMI language its text file.

### iDrive 8 controls

[Watch the display selection and HUD controls](docs/id8-controls.mp4)

The emulator recording is sped up. The Logs screenshot shows the service
disconnected to keep the private download address out of the image.

| iDrive 8 | Emulator |
|---|---|
| General and display selection | ![](docs/id8-main-general.png) |
| HUD size at 75% | ![](docs/id8-main-hud.png) |
| CarPlay and Android Auto on a cluster with built-in support | ![](docs/id8-main-carplay.png) |
| Logs | ![](docs/id8-logs-page.png) |

### iDrive 7 settings previews

Each focusable setting has an entry in `src/previews.js`. Keep the choices
in the same order as the native value list. The header and the initial
highlight show the saved choice with its own caption and picture. Keep the
three-choice and four-choice Turn card lists in sync. Only the latter
includes the CarPlay map app, and the head unit shows one list at a time.
The Logs page uses the download address to generate its QR code on demand.

- Translate captions in `locales/` and run `node tools/gen_locales.js`.
  The preview has room for three lines. `node tools/test_i18n.js` checks
  the captions and the single-line choice labels in every language.
  It estimates widths by default. Set `BMW_FONT` to a local copy of
  `BMWTALG.ttf` to measure glyphs in that font. Check wrapping on the
  head unit too, especially where it uses fallback fonts.
- The SDK loads `preview-*.png` from
  `package/rhmiData/variantGroups/Common/images/`. Each illustration
  uses the top 419 pixels of a 957 × 639 transparent canvas so the caption
  stays clear. Run `python3 tools/make_previews.py` with Pillow built
  with libimagequant to redraw the set, or name the pictures to redraw
  only those. Without libimagequant it writes full-colour PNGs, as this
  fork's `layout-full`, `layout-window` and `fade` are: Pillow's own
  palettes band the glow.
- `node tools/test_page.js` checks coverage, focus changes, image dimensions
  and QR replacement on iDrive 7. Hmi8 has its own RHMI description with a native drop-down and a square QR preview.

### Build and test

```sh
node tools/test_control.js           # the socket client against fake sockets
node tools/test_page.js              # the page against a fake SDK and HMI
WOC_PAGE_HMI=ID8 node tools/test_page.js   # the same with iDrive 8's page
node tools/test_profiles.js          # the driver profiles against fake sockets and SessionManager
node tools/test_i18n.js              # every language: its words, placeholders, RHMI text files
node tools/build.js                  # robertn_waze_cluster@<version>.src.tgz
node tools/build.js --sdk <donor>    # also robertn_waze_cluster@<version>.tgz
```

The app ships as a source package (`mgu-app.json`; `"build": "unit"` in the
catalog). The repository carries no oap-sdk, which is BMW's: the head unit's
deploy tool links the app against the unit's own oap-sdk. To build the OAP
tgz locally, pass a donor bundle with `--sdk` (or `MGU_SDK_DONOR`), for
example the one `mgu-deploy.sh sdk-donor` takes from the unit. The tests
need no donor.

`node tools/fakes.js <render.sock> <patch.sock>` runs both fakes by hand;
Enter starts or stops a fake CarPlay stream.

| Path | |
|---|---|
| `src/robertn_waze_cluster.js` | the app |
| `src/i18n.js`, `src/locales.js` | the words in the display language; the languages, written from `locales/` |
| `locales/<code>.json` | a language's words (Languages) |
| `src/waze_cluster_control.js` | the render and patch socket clients and the status logic |
| `src/logs_control.js` | the logs socket client |
| `src/profile_sync.js` | the driver profile in use and its own map settings |
| `src/qr.js`, `src/qrcodegen.js` | the QR code PNG; Project Nayuki's generator (MIT, `LICENSE-qrcodegen.txt`) |
| `src/previews.js` | illustrations and captions for settings, choices and Logs |
| `tools/` | build, fakes, tests, artwork and text measurement |
| `package/` | the package tree (manifest, RHMI UI, config, CHANGELOG) |

### License

GPL-3.0-or-later (`LICENSE`). Third-party files keep their own licenses.
