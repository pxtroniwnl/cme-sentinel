# 3D model credits

## NASA models

Source: NASA 3D Resources, https://github.com/nasa/NASA-3D-Resources (folder `3D Models/`).
License: NASA media, no copyright (https://www.nasa.gov/nasa-brand-center/images-and-media).
Not endorsed by NASA.

| File | NASA model | Used for |
| --- | --- | --- |
| `iss.glb` | International Space Station (ISS) (D) (IGOAL) | ISS, other crewed stations |
| `hubble.glb` | Hubble Space Telescope (A) | Hubble |
| `terra.glb` | Terra | Terra |
| `aqua.glb` | Aqua | Aqua |
| `aura.glb` | Aura | Aura |
| `landsat.glb` | Landsat 8 | Landsat 8 and 9 |
| `suomi-npp.glb` | Suomi NPP | Suomi NPP, NOAA-20, NOAA-21 |
| `goes.glb` | GOES-R | GOES satellites |
| `tdrs.glb` | TDRS | TDRS satellites |
| `icesat2.glb` | ICESat-2 | ICESat-2 |
| `grace.glb` | GRACE | GRACE-FO |
| `jason.glb` | Sentinel-6 / Jason | Jason-3, Sentinel-6 |
| `oco2.glb` | OCO-2 | OCO-2 |
| `swift.glb` | Swift | Swift |
| `geo-comsat.glb` | SSL-1300 | representative model for GEO payloads |
| `cubesat.glb` | CubeSat | representative model for CubeSats |

Changes made by `frontend/scripts/models/build-models.mjs`:

- Meshes merged, welded and simplified to at most 32 000 triangles.
- Textures resized to 512 px and stored as WebP.
- Draco removed; geometry meshopt-compressed and quantized.
- Models scaled to their real size in meters and centered.

The ISS and Hubble files come from an earlier gltfpack pass. That pass removed decals, handrails and small parts. They were only re-tagged, not re-simplified.

## Procedural archetypes

These files were built from boxes and cylinders by the same script. License: CC0 1.0.

`starlink.glb`, `oneweb.glb`, `gnss.glb`, `iridium.glb`, `smallsat.glb`, `generic-sat.glb`, `generic-rocket.glb`, `generic-debris.glb`.

They are representative shapes for a family, not accurate models of any satellite.

## Orbit tint

Every primitive carries a `_TINT` vertex attribute, a normalized byte:

- **1** marks the body and structure. The viewer's custom shader tints these parts with the color of the object's orbital regime.
- **0** marks parts that keep their own material: solar arrays, antennas, mirrors and glass. In the NASA models these are found by material name.

## Icons

The marker icons in `../icons/marker-*.svg` were drawn for this project (CC0 1.0).
