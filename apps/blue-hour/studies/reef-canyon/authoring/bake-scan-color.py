"""Project color from the registered high-density scan onto a new mesh atlas."""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree


def rasterize(width, height, uv, faces, positions, normals):
    """Interpolated surface location and normal at each covered texel."""
    surface = np.zeros((height, width, 6), dtype=np.float32)
    valid = np.zeros((height, width), dtype=bool)
    for indices in faces:
        a, b, c = uv[indices]
        lower = np.maximum(0, np.floor(np.min([a, b, c], axis=0)).astype(int))
        upper = np.minimum([width - 1, height - 1], np.ceil(np.max([a, b, c], axis=0)).astype(int))
        left, top = lower
        right, bottom = upper
        u, v = b - a, c - a
        determinant = u[0] * v[1] - u[1] * v[0]
        if abs(determinant) < 1e-9:
            continue
        y, x = np.mgrid[top:bottom + 1, left:right + 1]
        dx, dy = x + 0.5 - a[0], y + 0.5 - a[1]
        s = (dx * v[1] - dy * v[0]) / determinant
        t = (dy * u[0] - dx * u[1]) / determinant
        coverage = (s >= -1e-5) & (t >= -1e-5) & (s + t <= 1.00001)
        weights = np.stack((1 - s - t, s, t), axis=-1)[coverage].astype(np.float32)
        packed = np.concatenate((positions[indices], normals[indices]), axis=1)
        surface[y[coverage], x[coverage]] = weights @ packed
        valid[y[coverage], x[coverage]] = True
    return surface, valid


def source_colors(texture, uv):
    height, width = texture.shape[:2]
    x = np.clip(uv[:, 0] * width - 0.5, 0, width - 1)
    y = np.clip(uv[:, 1] * height - 0.5, 0, height - 1)
    left, top = np.floor(x).astype(int), np.floor(y).astype(int)
    right, bottom = np.minimum(left + 1, width - 1), np.minimum(top + 1, height - 1)
    s, t = (x - left)[:, None], (y - top)[:, None]
    return ((texture[top, left] * (1 - s) + texture[top, right] * s) * (1 - t)
            + (texture[bottom, left] * (1 - s) + texture[bottom, right] * s) * t)


def bake(job):
    layout = json.loads((job / 'layout.json').read_text())
    def array(name, columns, dtype='<f4'):
        return np.fromfile(job / (name + '.bin'), dtype=dtype).reshape(-1, columns)

    width, height = layout['width'], layout['height']
    surface, valid = rasterize(width, height, array('uv', 2), array('indices', 3, '<u4'),
                               array('positions', 3), array('normals', 3))
    if not np.any(valid):
        raise ValueError('Empty texture projection')
    source = array('source-pos', 3)
    source_normal = array('source-norm', 3)
    colors = source_colors(np.asarray(Image.open(layout['source']).convert('RGB'), dtype=np.float32),
                           array('source-uv', 2))
    points = surface[valid]
    index = cKDTree(source)
    output = np.zeros((len(points), 3), dtype=np.uint8)
    for start in range(0, len(points), 48000):
        chunk = points[start:start + 48000]
        distance, nearest = index.query(chunk[:, :3], k=12, workers=3)
        normal = chunk[:, 3:]
        normal /= np.maximum(0.001, np.linalg.norm(normal, axis=1))[:, None]
        match = np.clip(np.einsum('njk,nk->nj', source_normal[nearest], normal), -1, 1)
        cost = distance ** 2 + ((1 - match) * layout.get('normalMatch', 0.014)) ** 2
        weights = 1 / np.maximum(1e-8, cost) ** 1.7
        weights /= np.sum(weights, axis=1)[:, None]
        output[start:start + len(chunk)] = np.round(np.einsum('nj,njk->nk', weights, colors[nearest])).astype(np.uint8)

    result = np.zeros((height, width, 3), dtype=np.uint8)
    result[valid] = output
    # Extend island edge colors into their padding before building mips.
    edges = distance_transform_edt(~valid, return_distances=False, return_indices=True)
    result[~valid] = result[edges[0][~valid], edges[1][~valid]]
    Image.fromarray(result).save(layout['output'])


if __name__ == '__main__':
    bake(Path(sys.argv[1]))
