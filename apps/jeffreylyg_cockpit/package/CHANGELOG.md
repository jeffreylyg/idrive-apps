# Changelog

## Unreleased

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

