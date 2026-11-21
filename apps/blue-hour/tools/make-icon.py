from PIL import Image,ImageDraw
from pathlib import Path
import math
N=768
im=Image.new('RGB',(N,N));p=im.load()
for y in range(N):
 for x in range(N):
  glow=max(0,1-math.hypot((x-N*.7)/N,(y-N*.05)/N))**3
  t=y/N
  p[x,y]=(int(5+14*(1-t)+55*glow),int(43+54*(1-t)+80*glow),int(65+46*(1-t)+50*glow))
d=ImageDraw.Draw(im,'RGBA')
for i in range(4):
 x=N*(.57+i*.045)
 d.polygon([(x,0),(x+10,0),(N*(.1+i*.26),N),(N*(.23+i*.26),N)],fill=(188,228,199,13))
# A stone arch opens toward the whale.
d.arc((80,185,690,1050),180,360,fill=(43,91,98,255),width=89)
d.arc((80,185,690,1050),180,360,fill=(117,161,147,140),width=5)
def bez(a,b,c,d,n=18):
 return [((1-t)**3*a[0]+3*(1-t)**2*t*b[0]+3*(1-t)*t*t*c[0]+t**3*d[0],(1-t)**3*a[1]+3*(1-t)**2*t*b[1]+3*(1-t)*t*t*c[1]+t**3*d[1])for t in [i/n for i in range(n+1)]]
whale=bez((180,390),(260,316),(489,307),(570,370))+bez((570,370),(600,401),(451,452),(345,414))+[(262,405),(170,458),(189,409),(133,374),(204,391)]
d.polygon(whale,fill=(182,208,185,255))
d.polygon([(370,401),(293,484),(430,421)],fill=(141,181,167,255))
d.ellipse((535,375,544,384),fill=(10,48,62,255))
for x,y,r in [(248,226,4),(534,171,3),(598,278,4),(398,148,2),(291,531,3)]:d.ellipse((x-r,y-r,x+r,y+r),fill=(213,237,211,160))
im.resize((512,512),Image.Resampling.LANCZOS).save(Path(__file__).resolve().parents[1]/'listing/icon.png')
