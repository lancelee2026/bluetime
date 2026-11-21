import json
import sys
from concurrent.futures import ThreadPoolExecutor

from PIL import Image


def encode(job):
    source, target, quality = job
    with Image.open(source) as original:
        if quality:
            original.save(target, format="WEBP", quality=quality, method=6)
        else:
            original.save(target, format="WEBP", lossless=True, quality=100, method=6, exact=True)
            with Image.open(target) as decoded:
                assert decoded.convert("RGBA").tobytes() == original.convert("RGBA").tobytes(), source
        with Image.open(target) as decoded:
            assert decoded.size == original.size, source


with ThreadPoolExecutor(max_workers=3) as executor:
    list(executor.map(encode, json.load(sys.stdin)))
