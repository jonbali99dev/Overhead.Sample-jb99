# Aircraft silhouettes

Contours adapted from RexKramer1/AircraftShapesSVG, commit
0743718760c42a5e91801adc053b5b828a434a5e:
https://github.com/RexKramer1/AircraftShapesSVG

Author: RexKramer1 and upstream contributors credited in that repository.
License: GNU GPL version 3; full text in LICENSE alongside this file.
These assets and the generated aircraft-shapes.js retain that license.

Overhead modifications (2026-11-13): use primary contours only, remove internal
accents (including vertical-fin lines), fill as solid silhouettes, rotate
nose-right, center and uniformly scale into a common 1000 × 680 canvas.
The narrow rear fin projection is bridged between its roots; no separate fin is drawn.

81 individual source contours are supplied as standalone SVGs. Additional codes
resolve to family approximations in public/flight.js (aircraftShapeAliases).
E175 uses E170; E190 and E2 use E195; ATR 42/72 variants use AT45/AT75;
A319 uses A318; 737-600 uses 737-700. Fokker jets and ERJ variants use
approximate regional-jet contours. These are visual fallbacks, not exact drawings.
Unknown aircraft use a Boeing 737-800 silhouette. Helicopters and military
variants are outside this passenger-aircraft set.

Regenerate using scripts/generate-aircraft.py with svgpathtools installed
and a checkout of the upstream repository. SVGs are solid currentColor fills
with no outline or internal markings. The app uses the same generated paths.
