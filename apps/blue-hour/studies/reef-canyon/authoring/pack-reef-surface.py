"""Keep full color resolution and pack height/roughness in a separate map."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

prefix, diffuse, height, rough = map(Path, sys.argv[1:])
color = Image.open(diffuse).convert("RGB")
color.save(prefix.with_name(prefix.name + "-color.jpg"),
           quality=84, optimize=True, subsampling=2)
maps = [np.asarray(Image.open(path).convert("L").resize((1024, 1024), Image.Resampling.LANCZOS))
        for path in (height, rough)]
packed = np.stack((*maps, np.zeros_like(maps[0])), axis=-1)
Image.fromarray(packed).save(prefix.with_name(prefix.name + "-relief.jpg"),
                            quality=93, optimize=True, subsampling=0)
