import json
import sys
from concurrent.futures import ThreadPoolExecutor

from PIL import Image


def encode(job):
    source, target, quality, max_edge = job
    with Image.open(source) as original:
        pixels = original
        if max_edge and max(original.size) > max_edge:
            pixels = original.copy()
            pixels.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)
        if quality:
            pixels.save(target, format="WEBP", quality=quality, method=6)
        else:
            pixels.save(target, format="WEBP", lossless=True, quality=100, method=6, exact=True)
            with Image.open(target) as decoded:
                assert decoded.convert("RGBA").tobytes() == pixels.convert("RGBA").tobytes(), source
        with Image.open(target) as decoded:
            assert decoded.size == pixels.size, source


with ThreadPoolExecutor(max_workers=3) as executor:
    list(executor.map(encode, json.load(sys.stdin)))
