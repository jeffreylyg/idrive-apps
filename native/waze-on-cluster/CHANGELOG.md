# Changelog

## Unreleased

## 0.19.1.4

Fullscreen with dials always uses its map layout: the old way, giving the
phone the whole cluster's size and restarting CarPlay at each switch where
the layouts are not available, is gone. CarPlay's patch is the central map
area's in every layout. A whole-cluster patch of an earlier release shows as
Update needed in Maps on cluster; Patch replaces it.

## 0.19.1.3

When the Cockpit widgets app's camera test asks for it, the render captures
a few seconds of a camera stream on the media bus (the camera unit's
drive-recorder stream, `media_transport.avb_streaming.1`), at most 8 MB,
with a summary of what it carried, and Save logs adds the two newest
captures to its archive as they are (they hold a few seconds of the
camera's picture). Nothing changes until that test asks.

## 0.19.1.2

Fullscreen with dials is one of upstream's map layouts now (this tool's own,
`waze-on-cluster/full`: the whole cluster's 1632x720 with the same safe
area as before), so switching between it and the central map area moves
the phone's map in place: CarPlay no longer restarts. This applies from the
head unit's next start after the update. Where CarPlay's patch cannot have
map layouts, Fullscreen with dials takes the whole cluster's geometry with a
restart, as before.

Windowed map (the whole-cluster picture scaled into the central map area)
is gone: a saved Windowed map is the central map area now.

## 0.19.1.1

Upstream's 0.16.10 to 0.19.1 (below) and its unreleased change, with this
fork's changes.

The turn card also shows on a map inside another app's cluster design,
where that app gives it a place.

Upstream's map layouts (0.18.0), the CarPlay view areas apps declare, and
with them the phone's own turn card (**From map app (CarPlay)**, 0.18.1),
are Upstream small map's: CarPlay is given them only while its patch is
the central map area's, as upstream. Fullscreen with dials and Windowed map
give the phone the whole cluster's 1632x720 instead, as before, with no
layouts. A picture of that size is the whole cluster's; one a layout makes
is the layout's, whatever its size. The turn card's size (0.19.0) is
Upstream small map's too, as the turn card is.

On iDrive 8, whose cluster draws the map itself, the cluster map layout,
its fade and `wide_size` do not apply.

## 0.19.1

Maps on cluster reuses the checked Android Auto display settings when
verifying a change. The supported densities and turn card options stay
the same. CarPlay keeps the map view status intact when it stops sharing
the same view after repeated disconnections.

## 0.19.0

Resize the turn card over the iDrive 7 map from 75% to 150%. Without
directions, moving the size shows an example.

## 0.18.7

Maps on cluster checks Android Auto’s display configuration faster when
preparing or removing the map.

## 0.18.6

Maps on cluster reads the diagnostic app IDs without starting up the
capture service’s code. CarPlay and Android Auto share the same checks
for firmware build IDs.

## 0.18.5

Maps on cluster checks CarPlay and Android Auto compatibility faster.

## 0.18.4

The turn card shows arrival times in iDrive's 12-hour or 24-hour format,
even when you change the setting during navigation.

## 0.18.3

The boot check waits for an ongoing restore to finish if a stop arrives
as soon as the restore starts.

## 0.18.2

On iDrive 8, the experimental HUD map follows the CarPlay cluster stream.
Cars coded 9 or 10 keep BMW's built-in display. For coding 7, the tool
checks the installed CarPlay build for a compatible display and variant
table before offering the high display to the phone. The cluster still
decides when to request it. Save logs includes the stream requests.

## 0.18.1

Maps on cluster can switch between the centred CarPlay map and the wider
safe area for the map app's own turn card during a drive. Android Auto
keeps its turn card settings.

## 0.18.0

Apps that host the map can declare map layouts of their own; the map is
drawn for that shape from the next phone connection on, and the HUD keeps
its look.

The map on the cluster can follow the phone from one map layout to another
within its stream, without restarting the picture.

CarPlay can give the phone several cluster map layouts and switch between
them without reconnecting.

On Android Auto, the cluster map's layouts switch live too: the phone's
cluster stream is 1920x1080 from the next head-unit start, with the map
drawn exactly as before, and each layout a set of margins and insets in it
that the phone takes without reconnecting. Builds where Cinemo's Android
Auto library or aapd's listener is not found keep the 1280x720 stream. Save
logs holds aapd's layout session and its last switch.

## 0.17.2

The Store shows on Maps on cluster's row when the CarPlay or Android Auto
patch you have on is not working because of the tool itself, with the
reason, and the line goes once the patch works again.

## 0.17.1

The CarPlay patch applies, and Maps on cluster can be removed: 0.17.0 left
out a file the CarPlay patch needs.

## 0.17.0

The app's **Cluster map colours** (Auto, Light or Dark; Dark, the cluster as
BMW ships it, by default) reach CarPlay's cluster map and apply at once.

The app's **Same Apple Maps view on both screens** reaches CarPlay at the iPhone's
next connection, and is turned off again when CarPlay keeps disconnecting
with it.

## 0.16.10

When the CarPlay map on the cluster loses its picture (`Stream lost`), the
head unit asks the phone for a new one, so the map comes back by itself,
usually within seconds, without reconnecting the phone.

## 0.16.9.2

The Maps on cluster app's **Delete logs** (its Logs page): patchd deletes
the logs the tools keep on the head unit's flash, Save logs' archives, the
journal windows kept across restarts and the render's and cluster-render's
logs, and says how many files went; the logs service then lists the
archives anew.

## 0.16.9.1

Upstream's 0.15.3 to 0.16.9 (below), with this fork's changes.

Upstream's turn card, now with the phone's own next manoeuvre, is still
Upstream small map's alone, and so is the status line's
`turn_card_blocked`: over a whole-cluster map (Fullscreen with dials,
Windowed map) the Cockpit widgets app draws the turn card. While BMW's
navigation guides a route of its own the map steps aside in every layout,
the whole-cluster ones too: the cluster is BMW's until the route ends, and
the Cockpit widgets app draws nothing meanwhile.

While the cluster map shows the phone's whole-cluster picture (Fullscreen
with dials, Windowed map), CarPlay is given the safe area 560x500 at
536,110 of its 1632x720 picture, Cockpit+ 0.9.26's, in place of 840x570 at
396,40 (Cockpit+ 0.9.22's). Apple Maps, Google Maps and Waze put the car's
arrow in the middle of the safe area: now the middle of the cluster, 35 px
lower than before. The safe area no longer reaches under the Cockpit
widgets app's speed readout and right-side card, and only 4 px under its
turn card. The update plans the patch again with it, for the next
head-unit start; so does a change of the cluster map layout, with a
CarPlay restart. Not tried on a car: where Baidu Maps and Amap put their
arrow is not known.

## 0.16.9

Save logs' wifi-power.txt also holds connman's errors when the car's P2P
(wireless CarPlay and Android Auto) fails to start, and the Wi-Fi chip's
failures: a hung or crashed chip, firmware that did not load, commands that
timed out.

## 0.16.8

Save logs adds wifi-power.txt: connman's lines about powering the car's
Wi-Fi and P2P on and off, and the Internet uplink's about taking and giving
back the car's Wi-Fi, over the current boot. They show when the car switched
its own Wi-Fi off just after starting it, which stops wireless CarPlay.

## 0.16.7

While BMW's navigation guides a route of its own, the map is off on the
cluster and the HUD, so they show BMW's map and route; it comes back once
the route ends. A CarPlay or Android Auto route never hides it.

## 0.16.6

CarPlay and Android Auto maps skip extra picture conversions above 30 fps
by default and ask the renderer to reduce map traffic on the cluster link.

## 0.16.5

Save logs shows whether CarPlay's or Android Auto's audio glitches come with
the cluster map's stream, the car's Wi-Fi or the head unit's CPU:

- `samples.log`: once a second, for the last hour or so, the cluster
  stream's bytes, packets, frames, largest frame, queue wait and losses,
  the map's pictures and cluster-render's upload, each P2P interface's and
  wlan1's traffic and errors, and the CPU time and run-queue wait of
  carplay's, aapd's, the AVB stream handler's, the ALSA routing adapter's
  and the tool's own threads, with which interface CarPlay and Android Auto
  use, the Wi-Fi band, the map's state and every process restart. It is
  kept in RAM only, never on the eMMC.
- `patchd-logs.json` (`audio`): CarPlay's and Android Auto's own lines
  about audio glitches, underruns, lost and late packets and
  retransmissions, with their times.

The head unit's log daemon (DLT) takes a reader only while its tracing is
on, so while a wireless CarPlay or Android Auto session runs the patch
service keeps tracing on and raises only that app's Cinemo log contexts to
INFO; every other app logs as it does. Both go back 25 s after the session
ends. **Start capture** works as it does, also during a session.

## 0.16.4

On iDrive 7, Android Auto's connection to the phone lets its receive
buffer grow with the traffic, so the main and cluster map video and the
audio keep up while the map pans. It takes effect the next time Android
Auto starts.

## 0.16.3

The shutdown checks for CarPlay and Android Auto run together and wait up to half a second for service status. A slow check leaves the other service’s recovery record intact.

## 0.16.2

CarPlay and Android Auto ask the phone to send the cluster map at most 30
frames a second, the most the cluster shows, instead of up to 60, to save
Wi-Fi the phone's audio goes over. Like any change of the patch, it takes
effect when CarPlay or Android Auto next starts. A build where it does not
apply gets the rest of the patch without it.

For the Store's anonymous usage statistics, the tool keeps the patch state
of the CarPlay and Android Auto builds it reads in memory (not on the
eMMC): each build's version, a short fingerprint, whether it can be
patched, and which edits it takes, with why for each one it does not;
for Android Auto also what the patch does to its aapd.conf. It is read
shortly after each head-unit start, so every start reports, whether or
not the app is opened.

## 0.16.1

Reading CarPlay's guidance for the turn card cannot crash CarPlay. On a
CarPlay build where it does not find what it expects, CarPlay runs as it
ships and the turn card shows the navigation's route box.

## 0.16.0

The turn card shows the phone's own next manoeuvre, from CarPlay's and
Android Auto's guidance as carplay and aapd receive it, whatever the
cluster's central display area is set to (Off and Assisted Driving View
included). The patch in memory passes it on to the tool. While the
navigation names no phone as guiding, or that phone's guidance doesn't
come, the card falls back to the navigation's route box, and only then does
the status line name the setting that keeps the card empty.

## 0.15.3

While the turn card is on, its map shows on the cluster and the navigation
guides, the status line names the cluster setting that keeps the card
without manoeuvres: the central display area set to Off or Assisted Driving
View (`"turn_card_blocked":"off"` or `"assisted_driving_view"`).

## 0.15.2.2

Save logs takes the Cockpit widgets app's recording of the car's data (Live
data > Record vehicle data), the one before it and its list of the head
unit's SOME/IP services, scrubbed like the rest of the archive:
`cockpit-vehicle-data.log`, `cockpit-vehicle-data.1.log`,
`cockpit-someip-catalog.txt`. Not tried on a car.

## 0.15.2.1

Upstream's 0.14.26 to 0.15.2 (below), with this fork's changes.

Upstream's turn card is Upstream small map's alone: over a whole-cluster
map (Fullscreen with dials, Windowed map) the tool draws none, and the
Cockpit widgets app draws the turn card, as before. Upstream now asks the
phone for its map alone in every layout, which this fork did for the
whole-cluster layouts with an option of its own (`--showui map`): that
option is gone, and a plan recorded with it still plans.

## 0.15.2

The turn card writes road names in Korean, Japanese, Chinese (Simplified and Traditional), Hebrew, Arabic, Persian, Thai, Georgian and Armenian where it showed question marks: Arabic joined, Hebrew and Arabic right to left. Each script's letters are read from its own file the first time a road name needs them. Their fonts' licence (SIL Open Font License 1.1) is installed with the tool.

## 0.15.1

With the map on both the cluster and the HUD, the moving HUD map goes as packed blocks while the upload to the cluster is short, so the cluster map keeps more of its frame rate: at 2500 KB/s about 7 frames a second instead of about 5, with the HUD at its 10. The HUD alone still goes exact.

## 0.15.0

A turn card shows the next manoeuvre, the arrival time and the time left
over the cluster map while the BMW navigation guides, CarPlay's guidance
included: a turn, a fork, a roundabout's exit or the destination, with the
distance and the road. It is at the top of the map unless the app's Turn
card says Below the arrow or Off; until a place is chosen there, Android
Auto's map, which draws its own turn card, gets none. The card never keeps
the cluster's map slot by itself: it shows only while the map's video does.
The arrival time shows only where it agrees with the car's clock plus the
time left, or as that sum where the phone's is a time zone off; otherwise
the card has none. Its font's licence (Apache-2.0) is installed with the
tool.

Apple Maps, Google Maps, Waze and Yandex Maps put the car's arrow in the
middle of the cluster map: CarPlay's patch gives the phone a narrow safe
area down the middle of the map (8x368 at 534,72) and asks it for the map
alone, without its own turn card or arrival time. On a carplay build where
the patch cannot ask for the map alone, the safe area is 504x368 at 286,72.
An update plans the patch with the safe area for its build; one set with
`--safe` is kept.

## 0.14.33

`kombi-net.txt` is collected when you press Save logs; like the rest of the archive it is gathered in RAM and reaches the head unit's flash only inside the saved archive.
The log file on the head unit's flash takes at most 512 bytes a second (64 KB in reserve), so no run of repeated lines can wear it; the journal still gets every line.

## 0.14.32

Save logs adds `kombi-net.txt`: the head unit's link to the cluster as it was when the Logs page opened (a ping of the cluster, the IPsec associations and counters, the sockets to it and vsomeipd's lines about its services), so a report of the map going with "display service not available" shows whether the cluster still answers.

## 0.14.31

On the F Series HUD (480x240, seen on a Z4 G29 and a 1 Series F40), the HUD map's Standard size is 57 % of the HUD's width, centred with room around it: not cut off at the edges, Position moves it in every direction and Size makes it larger and smaller.

## 0.14.30

Boot recovery's watcher and the journal keeper, which run all the time, are native (Rust): each needs a few MB of memory where it needed about 50, less CPU, and keeps the same files. So are the boot checks that run before CarPlay and Android Auto start, which take milliseconds instead of starting Node.

## 0.14.29

The cluster coding is read as the head unit's own software publishes it, not from a fixed place in the coding data, so cars whose coding data is laid out differently (older software, other coding versions) are recognised as the cluster they are coded with. Save logs names the cluster the same way.

On head-unit software without vsomeip 3 (2019 software), Maps on cluster says Not supported on this head unit and patches nothing.

## 0.14.28

Android Auto started again after a crash keeps touch and iDrive controller input.

## 0.14.27

A patch stays on through normal drives and the Store's restarts: a start in which CarPlay or Android Auto ran its patch healthy for a minute counts as a good start, with or without a shutdown record and whatever the head unit's clock read, unless a crash restarted the head unit, and a restart the Store asks for never counts. Boot recovery turns a patch off after five failed starts (three for a patch not yet proven on the car), and at CarPlay's second crash it sees in one start (the first for a patch not yet proven). Restart loops are caught: crashes, restart records, and starts that reset before the patch ran a healthy minute.

## 0.14.26

The HUD map fits the F Series HUD (480x240) once the cluster renderer finds it: the map is placed again for the HUD size the renderer reports when it reconnects.

## 0.14.25.4

The fullscreen map's edge fade can be chosen, as in Cockpit+ 0.9.22:
`fullscreen_fade` (28 to 160 pixels, 52 by default), the fade of the
`kombi4` outline. Maps on cluster's new Fullscreen fade width sets it
while the map shows: the render takes `{"cmd":"fullscreen","fade":"N"}`,
writes the map's mask again (its layer and the phone's pictures
untouched) and says `fullscreen_fade` in its status; patchd saves it
(`{"cmd":"fullscreen-fade","px":N}`, `fullscreen_fade` in
`map.state.conf`), for each driver's own settings where there are any. A
`kombi4:F` in `fullscreen_holes` keeps its own F.

While the steering wheel's list shows (phone, media), the Fullscreen with
dials map goes back to its map slot, as during a phone call, and returns
1.5 seconds after the list has gone: the next cluster-render releases the
whole-cluster panel for that list, as Cockpit+ 0.9.22 has it, and says so
to its clients. No change here but the words of the log; it needs the next
cluster-render, which this release requires. Not tried on a car.

## 0.14.25.3

Fullscreen with dials looks as Cockpit+ 0.9.22's fullscreen does (it had
the look of Cockpit+ 0.9.15):

- The map shows in a band between the cluster's top and its bottom bar,
  from y 86 to 606 in the middle (it reached from 20 to 664), and its edge
  fades over 52 pixels at the sides and 44 above and below (it faded over
  up to 115). `kombi4`, the shape `fullscreen_holes` has by default, is
  that version's outline and fade; `kombi4:F` still sets another fade (28
  to 160; Cockpit+'s "tight" is 36, its "wide" 84).
- Over a day map the edge fades out wider, as Cockpit+'s does: where the
  map's picture is bright, over up to 70 pixels at the sides and 57 above,
  and a bright pixel in the fade is up to 35 % more see-through. Cockpit+'s
  shader works that out for each pixel; here the map has a second mask,
  for its bright pixels, and the cluster renderer mixes the two by each
  pixel's brightness. A dark pixel and one as bright as a day map's come
  out as in Cockpit+; one in between differs by 4 % of full opacity at
  most. (But for one thing: Cockpit+'s shader skips its sums in a box in
  the middle, which leaves a small step in a day map's edge at the box's
  two upper corners; the masks have none.) It needs the next
  cluster-render, which this release requires;
  with a renderer that refuses the second mask the edge fades at any
  brightness as over a dark map.
- In Fullscreen with dials and Windowed map the phone is asked for its map
  alone: Apple Maps no longer draws its own turn card and arrival-time card
  into the picture (CarPlay's patch sends ShowUI
  `maps:/car/instrumentcluster/map` with the whole cluster's geometry;
  `carplay_patch.js plan --showui map`). The Cockpit widgets app draws both
  over the map in those two layouts. **Without that app the cluster then
  shows the map and no turn card**; Upstream small map keeps the phone's
  own cards, as before. A plan made for the whole cluster by an earlier
  release is planned again at the update and runs from CarPlay's next
  start (the next head-unit start), as any change of the patch at an
  update does.

- During a phone call the fullscreen map leaves the whole cluster, as
  Cockpit+'s does, so the cluster shows its own speed and its right-side
  widget, where the call's card is (the cluster takes that widget off the
  screen while a map covers it). The map moves to the central map area for
  as long and goes back when the call is over. There it keeps its size and
  place: the part of the picture that was in the central map area stays,
  what lay outside it goes (the pictures' `wide_crop`, as `fullscreen = 0`
  shows them). The Cockpit widgets app says when: it
  asks cluster-render for the whole-cluster panel to give way, and the
  render follows what cluster-render then tells every client (`give_way`,
  in the next cluster-render, which this release requires). Meanwhile the
  status keeps `fullscreen` 1 and says `target` `map` and `gave_way` 1.
  **Without that app the map stays over the whole cluster during a call**,
  as before. Windowed map and Upstream small map are in the map area
  anyway.

Not tried on a car: what each navigation app draws for the map's URL, the
new outline over BMW's gauges, the fade over a day map, and the cluster
showing its call card once the map has left the panel.

## 0.14.25.2

The windowed map (`fullscreen = 2`; the app's Windowed map, until now its
Centred small map) keeps the cluster's own right-side widget, the one the
BC button pages. While the whole-cluster panel shows, the KOMBI takes that
widget (slot 0x200) off the screen, and this layout drew the map on the
panel, inside a window between the dials.
It now shows the map in the map slot, under the cluster's own gauges, as
`fullscreen = 0` does: the whole of the phone's 1632x720 picture, scaled
on the head unit to the slot's 1088x480 (two thirds), on the HUD and in a
hosting theme too. The phone keeps the whole cluster's geometry, so a
change between 1 and 2 still does not restart CarPlay: the map moves
between the panel and its slot. `fullscreen_center_holes` is gone: a
configuration that names it must drop it; the `center` shape stays for
`fullscreen_holes`.

## 0.14.25.1

Fullscreen with dials and the centred small map no longer black out the
cluster around the map. The see-through parts were made by an effect over
the map that took colour away, and on the car it took it from BMW's
gauges too: they are drawn into the same picture first. The map's own
layer now draws nothing there instead (cluster-render's masked videos, as
Cockpit+ does it), so the gauges show. A switch between the two layouts
rewrites the mask in place; the map's layer stays. Needs the next
cluster-render; with an older one the map covers the gauges whole, with a
warning.

Also upstream's 0.14.22 to 0.14.25 (below), with this fork's changes.

## 0.14.25

When the car's clock is behind the time the deploy tool last wrote the head unit's restart list (the clock was set back, or reset by a battery disconnect), CarPlay starts again after something other than the tool killed it (such as running out of memory), and Android Auto after it ends, instead of staying off until the next start.

## 0.14.24

On cold starts where the head unit's wall clock is set a few seconds into boot, boot recovery waits briefly for the clock before counting the previous start and arming the patch, so normal parked stops with no shutdown record stay recognised and do not remove a working CarPlay or Android Auto patch.

## 0.14.23

The cluster and HUD map flush late paced frames and idle frames on time on iDrive 7 instead of waiting for the next packet to arrive.

## 0.14.22

Maps on the cluster and HUD use less CPU, memory, and flash wear while streaming and idling, with faster HUD and hosted-map scaling, smaller installed binaries, and fixes for mismatched-size frames, hosted-map scaling warnings, and Save logs memory spikes.

## 0.14.21.2

Cluster fullscreen now follows Cockpit+ (github.com/Hyperionism/
idrive7-cockpit-plus), which runs it on a G20's KOMBI4: while fullscreen,
patchd plans CarPlay's high panel at 1632x720 with the safe area
840x570+396+40 (the status's `res_wanted` and `safe_wanted`) instead of the
mid panel, and the map shows that picture 1:1, centred (`wide_size =
1632x720`). The map slot stays upstream's 1088x480. `fullscreen_holes =
kombi4`, a new shape and the default, shows the map only inside the KOMBI4
bezel's outline as Cockpit+ calibrated it, fading inwards: the scale
numbers, outer readouts, bottom bar and gear window show through, and the
gear window, which the cluster blacks out when a scene covers it, stays
clear. An earlier mid-panel plan is planned again on the next change.

`fullscreen` takes a third value, as Cockpit+'s map modes do: 2 shows the
same whole-cluster picture through `fullscreen_center_holes` (`center` by
default, a new shape after Cockpit+'s center_panel outline: a map centred
between the dials, y 120-600, with a pocket over the cluster's own speed
readout left of it). Between 1 and 2 only the holes change, at once: the
map's layer stays, the phone keeps its geometry and CarPlay is not
restarted. To or from 0 (the map slot) CarPlay restarts as before. The
render's command, its status and patchd take 0, 1 or 2.

## 0.14.21.1

Cluster fullscreen, off by default: a new map setting (`fullscreen`,
saved by the app like the others) moves the cluster map from its central
map slot over the whole 1920x720 cluster. The gauges are covered while it
is on; the telltales stay on top. The picture keeps its shape, fitted to
the cluster's height and centred, or covers all of it with
`fullscreen_stretch = 1` in the configuration. A cluster renderer without
the whole-cluster target keeps the map in its slot. While fullscreen, a
theme hosting the map is ignored, and whether BMW's turn box draws over
the map is unverified.

The phone's layout for the whole cluster while fullscreen: patchd plans
CarPlay's patch for the cluster's own 1920x720 geometry (IC_MID) while the
cluster map is fullscreen and for the central map area's 1088x480 (IC_HIGH,
as before) otherwise, a change of the setting (or of the driver profile)
planning an enabled patch again, CarPlay restarted where it can be; its
status names the panel CarPlay's Patch button applies (`panel_wanted`).
Such a 1920x720 map is decoded at that size (`wide_size`, empty to turn it
off); fullscreen shows the whole picture over the whole cluster at
1920x720, or scaled to 1088x480 with `fullscreen_full_res = 0`; until
CarPlay restarts, the map slot, the HUD and a hosting theme show its
`wide_crop`, the central map area's place, cut out 1:1. `hosted_vpp_scale`
does not apply to these pictures. A fullscreen switch shows the newest
picture on the new target at once instead of with the phone's next frame;
everything else in the map slot is as before.

`fullscreen_holes` (empty by default) makes parts of the fullscreen map
see-through, so the cluster's own gauges under it show there: rectangles,
ellipses and ring arcs in the panel's pixels, their edges faded over
`fullscreen_hole_feather` pixels. It needs a cluster-render with
render_state; the KOMBI showing the gauges through them is still to be
seen on a car.

## 0.14.21

The cluster and HUD map update with lower latency and less CPU and flash wear, and installing or updating patches runs faster and handles clock jumps more reliably.

## 0.14.20

Android Auto reads the copy of aapd.conf with the cluster geometry in
place of `/etc/aapd.conf` without a change to aapd's code, so an aapd
build whose path to that file looks different is no longer refused.
Android Auto is refused only where a part the map needs is not found;
an aapd build whose place to ask for the map again on reconnect is in a
form the patch does not know is patched without it. A downgrade to an
earlier release leaves Android Auto as it ships until that release plans
its own patch.

## 0.14.19

A car whose cluster coding cannot be read is patched as a car coded 7,
on trial. A car coded otherwise is not patched and its Status says why:
on a cluster coded 9 or 10 CarPlay and Android Auto show the map
themselves (`Built in`; an earlier patch of ours goes back so theirs
takes over), a car coded 0 has no cluster display, and on any other
cluster the map's slot, made for the one coded 7, does not fit. A patch
made for another coding than the car now reads is planned again at the
next head-unit start, and on such a car it goes. After a car software
update replaces CarPlay or aapd, they run as they ship until the next
install or Patch, which drops an earlier release's backup of the
replaced build and patches the new one.

Android Auto is patched on aapd builds without the place where the map
is asked for as the phone sets the cluster display up. There, the map
does not come back after the phone reconnects until a route starts it.

## 0.14.18

On a car not coded for the CarPlay cluster map, a map patch that CarPlay's
Patch button applied with a release before 0.11.0 stays on after updating;
it showed `Not supported on this car` until Patch was pressed again.

A patch stays on when the head unit goes off with no shutdown record (a
power cut, or a switch-off whose record was lost) and stays off 3 minutes
or more, also after a short drive; a patch that keeps the head unit
restarting is still removed. Save logs includes a log of how
each head-unit start was counted, kept across restarts.

## 0.14.17

While the map is not seen (the cluster showing other content in its
slot or the slot locked, the HUD giving way to BMW's lists, or the app
hosting it hiding it, also a cluster theme on a page without the map),
the head unit makes one map picture a second instead of one for every
frame and sends none, and the HUD map is not scaled. The phone's stream is
still decoded, so the map is back with its newest picture the moment it
is seen again; with the cluster-render released with it, that picture is
the first one the cluster draws.

## 0.14.16

A map setting the app saves for one driver profile goes into that
profile's settings only; one made for another driver than the one in use
is not saved. While any driver has own settings, a map setting from an
earlier Maps on cluster is not saved either: update the app. Settings
saved by earlier versions stay as they are.

## 0.14.15

The map service runs in the head unit's slice for standard services, level
with the HMI.

## 0.14.14

Android Auto: Patch, Remove patch, Zoom and the turn card take effect at
the next head-unit start (**Restart head unit**), so Android Auto's
touchscreen and iDrive controller keep working after them. Several can be
changed before that restart; changing one back to what already runs leaves
nothing waiting.

## 0.14.13

The patch and recovery services run in the head unit's slice for standard
services, and the journal keeper in its slice for background work, so none
of them takes CPU time ahead of the HMI.

## 0.14.12

The tests build with the cluster renderer's iDrive 7 log-level handling
left out, as the map feed test does not use it. Nothing changes on the car.

## 0.14.11

The map's frames go to the cluster renderer through shared memory where
the renderer takes them, which takes less CPU for each frame. The receive
and decode threads wait without waking while no stream comes.

## 0.14.10

The tests run at once: `make test` takes about a minute and a half instead
of about 18, with the same checks. Nothing changes on the car.

## 0.14.9

Building from source retries a failed package download and shows its
error.

## 0.14.8

The tests remove their temporary files and stop the processes they start
however a run ends, also when it fails or is interrupted.

## 0.14.7

CarPlay's cluster map works on cars where removing or updating
another CarPlay safe-area tool left `Changed by another tool`; restart the
head unit after updating.

## 0.14.6

Uses about 10 MB less of the head unit's memory: the diagnostic DLT
capture now runs inside the patch service instead of a service of its own.
Boot recovery and the journal keeper stay separate.

## 0.14.5

A cluster theme app that draws with layers only can show the map inside its
theme, under its frame and readouts, with a cluster-render release after 0.8.1. The
map goes back to its own place when the theme hides, ends it or exits.
The map's layer says it is the hosted map, so the theme's frame stays over
it. A host whose place the map cannot be drawn in leaves the map in its
own place. Nothing else changes.

## 0.14.4

The rollback and Android Auto tests pass when run side by side or on a busy
machine, and the rollback test also checks this version as the release it
becomes.

## 0.14.3

The patch checks the places it edits, not the whole file: a carplay or
aapd of a known version whose file differs only elsewhere, as on another
firmware image, gets the cluster map like any other. Save logs shows which
part of such a file differs.
A patch you removed with Remove patch stays removed after a car software
update too, until you press Patch. A version whose patch fails its own
check is not tried again at each head-unit start.

## 0.14.2

Installing or updating turns the CarPlay and Android Auto map patches on
by itself for every car software version it can check, with no Patch press
and no more `Untested version`; a version new to your car is removed again
by itself if the head unit then fails to start. A patch you removed stays
removed.

## 0.14.1

The Wi-Fi band test waits for each sample to finish, so it passes on a
busy machine too.

## 0.14.0

Android Auto: the cluster map starts at every connection, also after you
leave the car and get back in, without a route planned.

## 0.13.0

Android Auto's cluster map patch is applied in aapd's memory each time it
starts, as CarPlay's is: `/usr/bin/aapd` and `/etc/aapd.conf` stay as they
ship. Updating from an earlier version puts the original files back and
keeps the map, your zoom and turn-card settings included.

## 0.12.1

The rollback tests treat 0.11.0 and later as releases that patch CarPlay in
memory.
A map shown inside another app's scene on the cluster appears as soon as
its picture is ready, including when that app shows it again while the map
is still.

## 0.12.0

While another app's content on the cluster asks for upload bandwidth
(cluster-render's `others_fps`), the map runs at the lower frame rate it
asks for and makes no more pictures than that, and goes back to its own
rate when that app hides its content or exits.

## 0.11.0

CarPlay's cluster map patch is applied in CarPlay's memory each time it
starts, and `/usr/bin/carplay` stays as it ships: no write of the system
partition to patch, remove or recover it. Updating from an earlier version
puts the original file back and keeps the map, with at most one head-unit
restart; where CarPlay already runs the earlier patch, none.

## 0.10.12

The diagnostic journal is kept in memory and written to storage only around
failures and at shutdown, which greatly reduces writes to the head unit's
storage.
