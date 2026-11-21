import io
import pathlib
import subprocess
import sys
import zlib
from PIL import Image


def pixels(payload):
    with Image.open(io.BytesIO(payload)) as image:
        return image.size, image.convert("RGB").tobytes()


for file in pathlib.Path(sys.argv[1]).glob("*.jpg"):
    original = file.read_bytes()
    best = original
    for flags in [("-optimize",), ("-optimize", "-progressive")]:
        candidate = subprocess.run(
            ("jpegtran", "-copy", "all", *flags, str(file)), capture_output=True, check=True
        ).stdout
        if len(zlib.compress(candidate, 9)) < len(zlib.compress(best, 9)):
            assert pixels(candidate) == pixels(original), file
            best = candidate
    if best is not original:
        file.write_bytes(best)
