# Cameras Card for Home Assistant

A dashboard card that shows up to four cameras in a grid, live or as
refreshing snapshots, with badges for what the cameras detect (motion,
person, vehicle, animal, visitor). Click a camera to open it in a
full-window view, optionally from a different, full-resolution camera entity.

![Cameras card](docs/card.png)

*(Screenshot with placeholder pictures.)*

This repository is a small Home Assistant integration whose only job is to
serve the card and register it as a dashboard resource itself, so nothing has
to be added by hand. It works with any camera integration; the pictures and streams
are Home Assistant's own (the same player as the built-in picture cards).

## Install

1. Copy `custom_components/cameras_card` into your Home Assistant
   `config/custom_components/` folder (or add this repository to HACS as a
   custom repository) and restart Home Assistant.
2. *Settings → Devices & services → Add integration → Cameras Card*.
   There is nothing to configure. Alternatively add this line to
   `configuration.yaml` and restart:

   ```yaml
   cameras_card:
   ```

3. Reload the browser page, then add the card as a *Manual* card with a
   configuration like the one below.

## Card configuration

```yaml
type: custom:cameras-card
title: Cameras              # optional
scale: 1.1                  # optional, size of text and graphics
details: true               # optional, false hides the header and the status rows
live: true                  # optional, false shows snapshots (refreshed about every 10 s)
columns: 2                  # optional; default picks 4, 2 or 1 across to fit
aspect_ratio: "16:9"        # optional
min_width: 360              # optional, pixels; narrower than this the card scrolls sideways
max_width: 1200             # optional, pixels or e.g. "60%"; the card stops growing and is centred
language: en                # optional: en or pl; default is Home Assistant's language
cameras:                    # one to four
  - entity: camera.driveway_sub          # shown in the grid (a low-resolution stream is best)
    full: camera.driveway_main           # optional, opened on click (default: entity)
    name: Driveway                       # optional
    motion: binary_sensor.driveway_motion        # optional detection sensors
    person: binary_sensor.driveway_person
    vehicle: binary_sensor.driveway_vehicle
    animal: binary_sensor.driveway_animal
    visitor: binary_sensor.doorbell_visitor
```

`custom:cameras-card-light` is the same card without the header and the status
rows; the names are shown on the pictures.

Many cameras (Reolink, for example) offer a low-resolution sub-stream and a
full-resolution main stream as two camera entities: put the sub-stream in
`entity` for the grid and the main stream in `full` for the full-window view.

## What is shown

* **Header chips**: how many cameras are online, and the active detections
  ("Driveway: person") or "No detections".
* **Each camera**: the picture, badges for active detections, and a status
  row with the name and the state: the active detections, the time of the
  last detection, or "unavailable". The edge is green when the camera is
  online, red while something is detected and grey when it is unavailable.
* **Full-window view** (click or Enter): the `full` camera with player
  controls, buttons for the previous / next camera (arrow keys work too),
  full screen and close (Esc). The stream stops when the view is closed. In
  the Android companion app the native player is allowed for HLS streams.

Texts are in English or Polish and follow Home Assistant's language.

## License

GPL-3.0. See [LICENSE](LICENSE).
