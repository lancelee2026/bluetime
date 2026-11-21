"""Author the garden eel's albedo and microdetail in its cylindrical UV space."""
from pathlib import Path
import numpy as np
from PIL import Image


out = Path(__file__).resolve().parent.parent / 'wildlife-textures'
w, h = 512, 2048
v, u = np.mgrid[0:h, 0:w].astype(np.float32)
u = (u + .5) / w
v = (v + .5) / h
rng = np.random.default_rng(8337)
back = (.5 - .5*np.cos(u*2*np.pi)) ** 1.2
body = np.stack((179 - 35*back, 170 - 29*back, 129 - 25*back), axis=-1)
skin = np.sin(v*460 + np.sin(u*6*np.pi)*3.5)*1.15 + rng.normal(0, 1.45, u.shape)
head = np.exp(-((v-.932)/.083)**2)
body += (skin - head * 3)[..., None]

def mark(cx, cy, sx, sy):
    dx = np.minimum(abs(u-cx), 1-abs(u-cx))/sx
    field = dx**2 + ((v-cy)/sy)**2
    return np.clip((1.30-field)*2.2, 0, 1)

spots = np.zeros(u.shape, dtype=np.float32)
for _ in range(166):
    dot = mark(rng.random(), rng.uniform(.02, .973), rng.uniform(.012,.036), rng.uniform(.0015,.0088))
    spots = np.maximum(spots,dot*rng.uniform(.55,.98))
for flank in [.24,.76]:
    for cy,sx,sy in [(.78,.080,.026),(.64,.066,.023),(.52,.053,.017)]:
        spots = np.maximum(spots, mark(flank,cy,sx,sy)*.96)
# Fine dark line above the lower lip, wrapped in the front quarter of the snout.
front = np.minimum(u,1-u)
lip = np.exp(-((v-(.939-.12*front))/.0038)**2)*np.clip((.20-front)*9,0,1)
mask = np.maximum(spots*.92, lip*.68)[..., None]
rgb = body*(1-mask) + np.array([29,24,19])*mask
Image.fromarray(np.clip(rgb,0,255).astype(np.uint8)).save(out/'eel-color.jpg',quality=94,subsampling=0)

relief = .62 + rng.normal(0,.019,u.shape) + .022*np.sin(v*1050 + u*63) + .018*spots
dy,dx=np.gradient(relief)
normal = np.stack((-dx*2.8,-dy*1.6,np.ones_like(dx)),axis=-1)
normal /= np.linalg.norm(normal,axis=-1)[...,None]
Image.fromarray(np.clip(normal*127.5+127.5,0,255).astype(np.uint8)).save(out/'eel-normal.jpg',quality=92,subsampling=0)
