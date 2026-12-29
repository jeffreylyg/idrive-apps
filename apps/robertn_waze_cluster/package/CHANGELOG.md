# Changelog

## Unreleased

## 0.11.0.3

**Cluster map layout** no longer marks a choice with `(restarts CarPlay)`:
switching never restarts CarPlay now. Needs the waze-on-cluster released
with it.

## 0.11.0.2

**Cluster map layout** has two choices: **Windowed map** (the central map
area, as before Upstream small map) and **Fullscreen with dials**. The
earlier Windowed map, the whole-cluster picture scaled into the central map
area, is gone. Switching no longer restarts CarPlay, and `(restarts
CarPlay)` shows only where it still does. Needs the waze-on-cluster
released with it.

## 0.11.0.1

Upstream's 0.8.0 to 0.11.0 (below), with this fork's changes: **Cluster map
layout** and **Fullscreen fade width** open in place as upstream's lists do,
with a picture and a short explanation of the highlighted choice. With
Fullscreen with dials or Windowed map the **Turn card** list reads `—`,
greyed with **Size** and **Show an example**, and its explanation says that
the Cockpit widgets app draws the turn card there. **Delete logs** has an
explanation too. These three rows are iDrive 7's. Needs the waze-on-cluster
released with it.

## 0.11.0

Resize the turn card over the iDrive 7 map from 75% to 150%. Without
directions, moving the size shows an example.

## 0.10.1

On iDrive 8, choose Cluster or Cluster and HUD for CarPlay. Size and
position apply to the experimental HUD map. BMW controls the cluster.

## 0.10.0

Highlight a setting to see an illustration and a short explanation beside it.
**Show on**, **Turn card** and **Cluster map colours** open in place so you
can preview each choice before applying it.

## 0.9.1

On supported CarPlay setups, choose **Turn card → From map app (CarPlay)**
to give your iPhone more room and let the map app show its own directions.

## 0.9.0

While a map layout an app installed waits for your phone to connect again,
the General section shows **Map layouts: Applies at next phone connection**.

## 0.8.0

**Turn card** is a drop-down of **Off**, **Below the arrow** and **At the
top**.

Android Auto's **Zoom** is a slider: to the left shows more map, to the
right bigger text.

CarPlay has **Cluster map colours**, a drop-down: **Dark** (the default)
keeps the cluster map dark, as BMW has it, **Light** keeps it light, and
**Auto** follows the car's day and night. Needs the waze-on-cluster released with it; with an older one the
row is greyed.

CarPlay has **Same Apple Maps view on both screens**, taken at the iPhone's
next connection. If CarPlay keeps disconnecting with it, it turns itself off
and the row under it says so.

## 0.7.2.2

The Logs page has **Delete logs** (press it twice within 5 seconds): it
deletes the logs kept on the head unit, the saved files among them, and
says **Logs deleted**. Needs the waze-on-cluster released with it.

## 0.7.2.1

Upstream's 0.7.1 and 0.7.2 (below), with this fork's changes: the line
under **Show an example** shows only with Upstream small map, whose turn
card it is. Needs the waze-on-cluster released with it.

## 0.7.2

While BMW's navigation guides a route of its own, the cluster and HUD maps
are hidden and the status says **Hidden while BMW navigation guides**; they
come back once the route ends. Needs the waze-on-cluster released with it.

## 0.7.1

While the turn card is on and the navigation guides with the map on the
cluster, the cluster's central display area set to Off or Assisted Driving
View leaves the card without manoeuvres; a line under **Show an example**
then says what to set instead. Needs the waze-on-cluster released with
it to show; with an older one there is no line.

## 0.7.0.1

Upstream's 0.6.21 and 0.7.0 (below), with this fork's Cluster map layout
and Fullscreen fade width. **Turn card** and **Show an example** are
Upstream small map's: in Fullscreen with dials and Windowed map, where the
Cockpit widgets app draws the turn card, they are greyed and the row reads
`Turn card: —`. Requires the next waze-on-cluster.

## 0.7.0

**Turn card** (At the top, the default, Below the arrow or Off) draws the
next manoeuvre, the arrival time and the time left over the cluster map,
over Android Auto's only once you choose a place; **Show an example** shows
one for 10 seconds. With CarPlay, Apple Maps, Google Maps, Waze and Yandex
Maps put the car's arrow in the middle of the cluster map.
Requires the waze-on-cluster released with it.

## 0.6.21

Starts sooner and uses less memory once the Store's deploy tool builds it with a fast start: half the code to load, and its first steps run side by side.

## 0.6.20.3

**Fullscreen fade width**, a new row under Cluster map layout: how
many pixels the edge of the Fullscreen with dials map fades out over. It
offers Cockpit+ 0.9.22's widths in one drop-down: 52 px (standard, the
default), 36 px (compact, wider map), 84 px (soft, wider fade), and the
steps of its custom width from 28 to 160 px. A pick shows at once and is
saved, for the driver's own settings where there are any. The row is
greyed in Upstream small map and Windowed map. In Simplified Chinese:
全屏地图羽化宽度. Requires the next waze-on-cluster; with an older one the
row is greyed and reads —. Not tried on a car.

## 0.6.20.2

The layouts of Cluster map layout have new names, and the drop-down says
when a pick restarts CarPlay. **Upstream small map** (was Native) is the
central map area as upstream has it; **Fullscreen with dials** keeps its
name; **Windowed map** (was Centred small map) is the fullscreen picture
in the central map area. In Simplified Chinese: 上游小地图, 全屏双表盘 and
小窗地图 (were 原生, 全屏保留双表盘 and 居中小地图). A change between Upstream
small map and either of the others restarts CarPlay, as before, because
the phone lays its map out for another size; a layout that would do so
from the one shown now reads `… (restarts CarPlay)`.

Windowed map keeps BMW's right-side widget, the one the BC button pages.
The cluster takes that widget off the screen whenever a map covers the
whole cluster, which this layout did. It now shows the map in the central
map area, under BMW's own gauges, as Upstream small map does, with the
phone's whole-cluster picture scaled down to it (two thirds; whether the
map's text then reads smaller than in Upstream small map has not been
compared on a car). Switching between it and Fullscreen with dials still
does not restart CarPlay; that change is in waze-on-cluster. Requires the
next waze-on-cluster.

## 0.6.20.1

Upstream's 0.6.20 (below) with this fork's Cluster map layout. Requires the
next waze-on-cluster, which no longer blacks out the cluster around the
map in Fullscreen with dials and Centred small map.

## 0.6.20

The app opens faster and uses less background CPU and memory by preparing the Logs QR code only when Logs is opened and backing off driver-profile checks when no user is signed in.

## 0.6.19.2

Cluster fullscreen gives the phone the whole cluster's layout at 1632x720,
the size and safe area Cockpit+ uses on the same cluster, and shows the map
inside the gauges' outline, so the speed scale, the outer readouts, the
bottom bar and the gear indicator stay visible. CarPlay's Patch button is
upstream's again; while fullscreen, patchd gives it that size.

The Cluster fullscreen checkbox is now Cluster map layout, a drop-down of
three, as in Cockpit+: Native (the central map area, as upstream),
Fullscreen with dials (the map over the cluster under the dial faces) and
Centred small map (the map centred between the dials, the speed readout
left clear). Switching between the two whole-cluster layouts is instant;
to or from Native, CarPlay restarts once. The layout shown is the one the
map is in. In English and Simplified Chinese. Requires the next
waze-on-cluster.

## 0.6.19.1

Cluster fullscreen, a checkbox under Show on, unticked by default: the
cluster map over the whole cluster instead of the central map area. The
gauges are covered while it is on, so use it parked or where you do not
need them; the warning lights stay visible. The tick appears once the map
actually covers the cluster, and the checkbox is greyed while the map is
off the cluster or the installed tool is an older one. Saved per driver
profile. Requires the next waze-on-cluster.

With Cluster fullscreen on, CarPlay's patch gives the phone the whole
cluster's layout (1920x720, BMW's own safe area), so the map, the turn card
and the arrival-time card are where CarPlay puts them on a cluster with a
built-in map, at full resolution. Off, the patch is the central map area's,
as before. Ticking or unticking it moves the patch: CarPlay restarts and
the phone reconnects, or where CarPlay cannot be restarted, after a
head-unit restart. Not yet tried on a car: if CarPlay keeps failing to
start with the whole cluster's layout, boot recovery puts the central map
area's patch back. Requires the next waze-on-cluster.

## 0.6.19

The app uses less background CPU and memory, loads translations only for the active language, and generates the Logs QR code faster.

## 0.6.18

The Status rows say Not supported only where the patch cannot be applied,
and why: `Not supported on this head unit`, `Not supported — no cluster
display`, `Not supported — this cluster`, or `Not supported — this
CarPlay version` (`this Android Auto version`). A patch turned off with
Remove patch reads `Removed`, a cluster that shows the map by itself
`Built in`, and a failure `Failed — press Patch to try again` where Patch
can retry it. Neither section offers Patch where it is not supported or
built in.

## 0.6.17

With Own settings for this driver in use, the page loads the current
driver's settings each time it opens and follows a driver change at once,
and a Show on or HUD change is saved only for the driver in use, so it no
longer ends up in another driver's settings and comes back a few seconds
later. If the driver profile can't be read, these settings stay greyed and
the page says `Driver profile can't be read`. Requires the next
waze-on-cluster.

## 0.6.16

Android Auto: Patch, Remove patch, Zoom and Hide phone's turn card can be
changed again while a change waits for the head-unit restart; one restart
applies the last choice. The cluster map row stays on while Android Auto
still runs its patch until that restart.

## 0.6.15

When boot recovery removes the Android Auto patch because Android Auto
crashed with it, Android Auto's Status reads `Removed — Android Auto crashed`.

## 0.6.14

A Patch or Remove patch that fails shows the reason.

## 0.6.13

`Untested version` is gone from CarPlay's and Android Auto's Status: Maps
on cluster patches every software version of the car it can check, and
removes the patch by itself if the head unit then fails to start. Requires
the next waze-on-cluster.

## 0.6.12

The cluster's safe area is back to 504x368 at (286, 72); a smaller area made
Apple Maps show a black or card-only cluster.

## 0.6.11

Apple Maps and Google Maps keep their arrival time, road names and turn
card inside the part of the cluster map you can see, from the next
head-unit start.

## 0.6.10

Waze on cluster is renamed Maps on cluster, with its name translated in
every language, since it shows the map of Waze, Google Maps or Apple Maps.
Your settings stay as they are.

## 0.6.9

CarPlay's Status shows `Update needed` while the CarPlay patch on the car
lacks the arrival time on the cluster map; its Patch button adds it. With
the patch, Apple Maps and Google Maps show your arrival time on the cluster
during a route.

## 0.6.8

A plainer description in the Store: on supported cars the map turns on by
itself after you install the app and restart the head unit.

## 0.6.7

Keep HUD map over BMW's pop-ups, a checkbox in HUD. Unticked, the default,
the HUD map steps aside while BMW's HUD media and list pop-ups show, such
as the media source list, and comes back after they go; it
never steps aside for route guidance. Ticked, it stays shown over them.
Kept for the next start, and per driver profile with Own settings for this
driver.

## 0.6.6

Show on gets **Off**: the map leaves the cluster
and the HUD at once and BMW's own content comes back, with no CarPlay or
Android Auto reconnect and no restart, for a phone that keeps sending its
map after the route ends. Cluster, HUD or both again shows the map with
the phone's next frame. Kept for the next start, and per driver profile
with Own settings for this driver. While Off, the HUD's size and position
and Hide BMW's turn box are greyed.

## 0.6.5

The Store shows the app's icon while it is not installed.

## 0.6.4

Map settings per driver profile, after eroobeeroo's #41. Show on, the HUD
map's size and its position stay shared by every driver profile; Own
settings for this driver, a checkbox under Show on, gives the profile in
use its own copy, which the head unit switches to with the profile.
Unticked, the profile uses the shared settings again. Greyed while no
driver profile is detected.

## 0.6.3

The same app, built by the release that sets its version. Nothing changes
on the car.

## 0.6.2

The app's tile keeps its name in the Apps menu after the app manager stops
the app: the tile shows the name and icon the app manager gives it.

## 0.6.1

Android Auto's Patch is offered on an `Untested version` too, and patches
it; an install leaves such a version as it is. While Android Auto reports
any other conflict, Zoom out, Zoom in and Hide phone's turn card are greyed
and its Status names the conflict (`Changed by another tool`, `Not
supported on this car`, `Unavailable`), also while it is patched.

Remove patch, for CarPlay and Android Auto, is offered whenever something
of the patch is on disk, also while it waits for a restart (`Patched after
restart`). A patch waiting over the original is removed at once and the
Status reads `Not patched`; one waiting over a running patch leaves a
removal that waits too (`Removed after restart`). Requires
waze-on-cluster 0.9.1, which finds Android Auto's edit sites in any aapd
build, undoes the proven builds without their backups, and refuses a
removal of the tool while an edit of its own is left.

## 0.6.0

The map on the HUD, contributed by eroobeeroo and wesleyredhat. Show on, a
drop-down in General, chooses where the map shows: Cluster (the default),
HUD (experimental) or Cluster and HUD (experimental); with both the HUD uses
up to half the upload bandwidth, only what it needs. With the map not on
the cluster, `Cluster map: Off` and the Hide BMW's turn box checkbox is
greyed. A HUD section: `HUD map: …`, the Size slider (5 %
a step from 30 % to 85 %) and `Position: …` with Move left, Move right, Move
up, Move down and Centre, greyed while the HUD is off, and while the
cluster renderer keeps it off after errors (`HUD map: Disabled after
errors`). The settings take effect at once and are kept for the next
start, in a file of their own that waze-on-cluster 0.8 does not read, so
going back to it keeps working. These rows are in the head unit's display language, as is the rest
of the page. Requires waze-on-cluster 0.9.0.

The page's sections: General first, then HUD, CarPlay, Android Auto.
Restart head unit and its Restart row are the page's last rows, so nothing
above them moves when they show.

CarPlay's section shows `CarPlay Wi-Fi: 5 GHz` or `CarPlay Wi-Fi: 2.4 GHz`
while CarPlay runs over Wi-Fi and waze-on-cluster knows the band. On 2.4
GHz a line under it says `Audio may cut out. On your iPhone, turn Wi-Fi off
and on.` Saved logs include CarPlay's Wi-Fi band, the Wi-Fi interfaces'
counters and the kernel's Wi-Fi connection lines.

## 0.5.7

The map's capture starts at boot after the head unit's media bus is up,
ordered after BMW's own media services and never holding any of them up.
Requires waze-on-cluster 0.8.6.

## 0.5.6

When boot recovery removed a patch because the head unit kept restarting
with it, its Status row reads `Removed — head unit kept restarting`, in the
display language, also with part of the patch left, until its Patch button
applies the patch again. On a head unit that refuses the tool, `Not
supported on this car` comes first. Requires waze-on-cluster 0.8.5.

## 0.5.5

On a HIGH F car where waze-on-cluster 0.8.2 removed the patch at boot, the
update puts it back by itself: the app shows `Status: Patched after
restart`, and the map returns at the next head-unit start or drive.
Requires waze-on-cluster 0.8.4.

## 0.5.4

HIGH F head units are supported again, as every variant is; only a head
unit whose variant cannot be read shows `Not supported on this car`.
Requires waze-on-cluster 0.8.3.

## 0.5.3

Every word on both pages, and the tile's name, in the head unit's display
language: each language the iDrive 7 HMI offers, English where a language
has no translation. A change of the display language shows at once. Values
from the tools (reasons, addresses, numbers) are shown as they are.

## 0.5.2

On a head unit that refuses the tool (HIGH F, or a variant it cannot
read), CarPlay and Android Auto both read `Status: Not supported on this
car`, also while a patch from before is on disk or an apply of it waits
for the next start, which boot recovery turns into a restore; Restart head
unit stays offered while one is needed. Neither Patch button, Zoom out,
Zoom in nor the turn card checkbox is offered there; Remove patch stays.
`Cluster map: Unavailable` while the tool reports itself unsupported, and
the Hide BMW's turn box row is greyed. Requires waze-on-cluster 0.8.2.

## 0.5.1

The main page in three sections under header rows. CarPlay and Android Auto
have the same rows with the same words: `Status: …`, Patch and Remove
patch; Android Auto adds Zoom (`Zoom: 170 dpi`), Zoom out, Zoom in and the
Hide phone's turn card checkbox. General: `Cluster map: …` (the map the
shared render draws for either phone), the Hide BMW's turn box checkbox,
Logs, and Restart head unit with its `Restart: …` row. Info rows read
`Name: Value`; on/off settings are `Hide …` checkboxes; `(after restart)`
marks a value that waits for the next head-unit start. Both Status rows
use one set of words (`Patched`, `Not patched`, `Patching…`, `Patched after
restart`, `Failed`, `Not supported on this car`, …). Rows stay in place and
are greyed when they cannot act; while any change runs, every change in
both sections is greyed. Restart head unit, the last row, shows only while
a change waits for a restart; its row says when it failed, why, and when
the 10-minute limit allows the next. The log lines and the setup line are
off the main page; Start capture is on the Logs page. Restart head unit
asks the Node State Manager for a normal restart. Requires
waze-on-cluster 0.8.1.

## 0.5.0

Android Auto next to CarPlay: a line with its state (patched and its
density, off, pending, not supported on this car, untested aapd build),
Enable Android Auto, Disable Android Auto, Zoom out and Zoom in for the
density, and Hide turn card / Show turn card. Restart head unit also
activates a pending Android Auto change. Requires waze-on-cluster 0.8.0.

## 0.4.4

Hide BMW turn box: a checkbox on the main page. Ticked (the default), BMW's
own CarPlay turn-by-turn box on the cluster stays hidden while the Waze map
shows; unticked, it shows. The choice takes effect at once and is kept
across restarts and updates. While the cluster renderer keeps the box shown
(its mapping guard), the checkbox is greyed and labelled unavailable.
Requires waze-on-cluster 0.7.13.

## 0.4.3

A Logs page: Save logs saves an archive of the tools' logs, the journal
lines they keep and their status, and a phone on the car's Wi-Fi hotspot
downloads the saved archives from the address the page shows, as text and as
a QR code. Requires waze-on-cluster 0.7.11.

## 0.4.1

While CarPlay's stream is live but shows no map, the status says why, from
waze-on-cluster 0.7.2 on: "Stream lost — reconnect CarPlay", or "Stream
lost — restarting CarPlay" where the tool restarts CarPlay itself.

## 0.4.0

The page says to set Instrument cluster > Central display area to Map view:
the Waze map replaces the stock map while CarPlay streams it, and the stock
map is back when the stream ends or freezes. A frozen stream shows "Map
frozen — reconnect CarPlay". Requires waze-on-cluster 0.6.0.

## 0.3.1

The page says to set Instrument cluster > Central display area to Off: with
Map view, Route preview or Assisted Driving View there, the cluster shows its
own content in the centre instead of the map.

## 0.3.0

Installing the app from the Store installs the Waze tool and the cluster
renderer too. The tool writes the CarPlay patch as it installs, without
restarting CarPlay; until the next head-unit start the app shows "Patch
pending — reboot to activate". Enable map appears only when the patch is
off, unknown or out of date, Disable map only when it is on. When the install
leaves CarPlay unpatched (an unknown CarPlay build, or another tool starting
CarPlay), the app says why and offers Enable map. The Store can remove the
app and then the Waze tool, which restores CarPlay.

## 0.2.11

When a patch change waits for the next head-unit start, the app says so and
offers a Restart head unit button. A boot recovery service restores the
original CarPlay binary after repeated failed starts with the patch.

## 0.2.10

The map appears on the cluster by itself when CarPlay streams it and goes
away when the stream stops; there is no Show or Stop button. Disable map
turns the feature off.

## 0.2.9

Enable map sets the area where the phone places its guidance, so Waze's
next-turn banner stays visible between the gauges. Units patched with a
full-frame area are prompted to update.

## 0.2.8

The map is drawn in the cluster's native map area (1088x480), under the
gauges. Units patched at another size are prompted to Enable map again.

## 0.2.7

Enable map applies a single patch configuration, including the size the
phone renders the map at. Units on another panel setting are prompted to
update.

## 0.2.6

Enable map uses a single capture path; the capture mode row is removed.
Capture logs has its own button.

## 0.2.5

The status line reads "Patch state unknown — enable the map" until the patch
daemon reports, so the page opens cleanly.

## 0.2.4

After Enable map, the cluster stream starts with the CarPlay session. A patch
waiting for the next head-unit start reads "Patch pending — …".

## 0.2.3

The diagnostic capture window is up to 5 minutes.

## 0.2.2

Capture mode offers a UDP stream sink.

## 0.2.1

Capture logs: a bounded DLT capture, with its status and an early stop.

## 0.2.0

A capture mode choice for Enable map.

## 0.1.0

First release: a page to apply and revert the CarPlay patch, show and stop
the map on the cluster, and read both tools' logs.
