# Offline photon-density approximation of refracted light through a wavy water surface.
# Texture generation, no runtime readback and no screen-space stripe overlay.
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from pathlib import Path
N=1024
x,z=np.meshgrid(np.arange(N)/N*2*np.pi,np.arange(N)/N*2*np.pi)
gx=np.zeros((N,N));gz=np.zeros((N,N))
for kx,kz,a,phase in [(2,1,.4,.3),(-1,3,.18,2),(3,-2,.13,.7),(4,3,.07,1.4),(-3,4,.065,3.2),(5,1,.05,4.5)]:
 gx-=a*kx*np.sin(kx*x+kz*z+phase);gz-=a*kz*np.sin(kx*x+kz*z+phase)
ix=np.mod(np.arange(N)[None,:]+gx*51,N).astype(int);iz=np.mod(np.arange(N)[:,None]+gz*51,N).astype(int)
density=np.zeros((N,N),dtype=np.float32);np.add.at(density,(iz.ravel(),ix.ravel()),1)
density=gaussian_filter(density,1.15,mode='wrap');density=np.clip((density-.4)/(np.percentile(density,99.3)-.4),0,1);density=np.power(density,.8)
Image.fromarray((density*255).astype('uint8')).resize((512,512),Image.Resampling.LANCZOS).convert('RGB').save(Path(__file__).resolve().parents[1]/'public/assets/textures/caustics.png')
