"""Bake sunlight refracted by a periodic wind-wave surface into a small looping atlas."""
from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

DOMAIN = 10
TILE = 128
GUTTER = 3
SIZE = TILE - 2 * GUTTER
GRID = 600
RECEIVER_DEPTH = 2.4
FRAMES = 48
COLUMNS = 8
ETA = 1 / 1.333
SUN = np.array([.45, -.86, .25])
SUN /= np.linalg.norm(SUN)
# Periodic wave numbers, amplitude in metres, cycles per loop and phase.
# Unequal directions and strengths produce sparse folds mixed with short branches.
WAVES = [
    (2, 1, .096, 1, .9), (3, -1, .066, 1, 2.7),
    (5, 2, .057, 2, 1.1), (2, 5, .043, 2, 3.2),
    (7, -2, .022, 2, 5.4), (3, -6, .020, 2, 1.6),
    (9, 4, .012, 3, .4), (8, -6, .009, 3, 2.9),
    (1, 9, .007, 3, 5.1), (12, 2, .005, 3, 1.8),
]


def trace(x, z, phase):
    height, dx, dz = np.zeros_like(x), np.zeros_like(x), np.zeros_like(x)
    for kx, kz, amplitude, cycles, start in WAVES:
        ax, az = 2 * np.pi / DOMAIN * np.array([kx, kz])
        angle = ax * x + az * z - 2 * np.pi * phase * cycles + start
        height += amplitude * np.sin(angle)
        slope = amplitude * np.cos(angle)
        dx += ax * slope
        dz += az * slope

    normal = np.array([-dx, np.ones_like(x), -dz])
    normal /= np.linalg.norm(normal, axis=0)
    incidence = -np.einsum("i,ijk->jk", SUN, normal)
    transmit = ETA * incidence - np.sqrt(1 - ETA**2 * (1 - incidence**2))
    ray = ETA * SUN[:, None, None] + transmit * normal
    travel = (RECEIVER_DEPTH + height) / -ray[1]

    # Remove the displacement of a flat surface. The game applies that displacement
    # using the actual depth below its waterline.
    flat_y = -np.sqrt(1 - ETA**2 * (SUN[0] ** 2 + SUN[2] ** 2))
    px = (x + travel * ray[0] + RECEIVER_DEPTH * ETA * SUN[0] / flat_y) * SIZE / DOMAIN
    pz = (z + travel * ray[2] + RECEIVER_DEPTH * ETA * SUN[2] / flat_y) * SIZE / DOMAIN
    column, row = np.floor(px).astype(int), np.floor(pz).astype(int)
    fx, fz = px - column, pz - row
    density = np.zeros((SIZE, SIZE))
    for iz, wz in ((0, 1 - fz), (1, fz)):
        for ix, wx in ((0, 1 - fx), (1, fx)):
            pixel = ((row + iz) % SIZE * SIZE + (column + ix) % SIZE).ravel()
            density += np.bincount(pixel, weights=(wx * wz).ravel(), minlength=SIZE**2).reshape(SIZE, SIZE)
    density *= (SIZE / GRID) ** 2
    softened = gaussian_filter(density, .72, mode="wrap")
    field = np.log1p(1.8 * softened) / np.log1p(1.8 * 5.0)
    return np.rint(255 * np.clip(field, 0, 1)).astype(np.uint8)


def main():
    coords = (np.arange(GRID) + .5) / GRID * DOMAIN
    x, z = np.meshgrid(coords, coords)
    atlas = np.zeros((TILE * (FRAMES // COLUMNS), TILE * COLUMNS), dtype=np.uint8)
    frames = np.array([trace(x, z, frame / FRAMES) for frame in range(FRAMES)], dtype=np.float32)
    # Filter around the periodic seam as well as between internal frames.
    filtered = np.rint(frames * .72 + .14 * (np.roll(frames, -1, axis=0) + np.roll(frames, 1, axis=0))).astype(np.uint8)
    for frame, field in enumerate(filtered):
        row, column = divmod(frame, COLUMNS)
        pixels = np.pad(field, GUTTER, mode="wrap")
        atlas[row*TILE:(row+1)*TILE, column*TILE:(column+1)*TILE] = pixels
    output = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "material-textures" / "wave-focus.webp"
    Image.fromarray(atlas).save(output, "WEBP", quality=79, method=6)
    print(output, output.stat().st_size)


if __name__ == "__main__":
    main()
