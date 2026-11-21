"""Rebuild a smaller tile at the original grain density using an overlapping crop."""
import math
import sys
from PIL import Image

source, target = sys.argv[1:]
size, seam = 1024, 96
with Image.open(source) as original:
    x = (original.width - size - seam) // 2
    y = (original.height - size - seam) // 2
    tile = original.convert("RGB").crop((x, y, x + size + seam, y + size + seam))

# The opposite edge continues into the crop margin. Blend back to the interior
# while retaining the original texels away from the two seams.
weights = [int(255 * math.sin(i * math.pi / (2 * seam)) ** 2) for i in range(seam)]
row = Image.new("L", (seam, size + seam))
row.putdata(weights * (size + seam))
edge = Image.composite(tile.crop((0, 0, seam, size + seam)), tile.crop((size, 0, size + seam, size + seam)), row)
tile.paste(edge, (0, 0))
column = Image.new("L", (size, seam))
column.putdata([weight for weight in weights for _ in range(size)])
edge = Image.composite(tile.crop((0, 0, size, seam)), tile.crop((0, size, size, size+seam)), column)
tile.paste(edge, (0, 0))
tile.crop((0, 0, size, size)).save(target, format="WEBP", quality=84, method=6)
