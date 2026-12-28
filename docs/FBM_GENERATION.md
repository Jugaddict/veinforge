# Multi-octave fbm for Veinforge WorldGen

## Core
- Elevation: fbm(x*scale, y*scale, octaves=5, seed)
- Moisture: fbm(x*scale+offset, y*scale+offset, octaves=3, seed+99)
- Lacunarity 2.0, gain 0.5 (standard)
- Higher octaves = more detail (ridges, small features)
- Lower octaves = large biome structure

## Biome thresholds (tune)
- elev > 0.68 → highland / rock (impassable or hard)
- elev < 0.32 → lowland / dirt / wetland (if moist high)
- moist > 0.60 → forest overlay
- else meadow

## Resource clustering
- Place vein centers using low-octave fbm so clusters are deterministic and biome-aware
- Avoid rock tiles for mineable veins

## Browser reference
See public/veinforge-freeroam.html for a working free-roam implementation.
Interactive explorer: local fbm-explore.html (click to reseed, arrows to change octaves).
