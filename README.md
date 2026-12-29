# Skyline

A flight simulator that runs in the browser: nine aircraft, four offline airports, real places with a live map, weather, night flying and an autopilot. Works with keyboard, mouse, gamepad and touch.

On a phone, open the page in Chrome and choose "Add to Home screen" to start it full screen.

Needs WebGL 2 with hardware acceleration.

## Data and licences
- Terrain: AWS Terrain Tiles (Mapzen). Roads, water, buildings, runways: © OpenStreetMap contributors, through OpenFreeMap. Search: Nominatim. Weather: Open-Meteo.
- Imagery: Sentinel-2 cloudless 2021 by EOX, CC BY-NC-SA 4.0 (non-commercial), or Esri World Imagery for the sharper option.
- `FINE_GLSL.txt` is the source of the ground detail shader, partly translated from [MapSynth](https://github.com/xirtus/mapsynth) by Andreas Xirtus, under the [Mozilla Public License 2.0](https://mozilla.org/MPL/2.0/).
