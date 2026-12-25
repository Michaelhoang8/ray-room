"""Turn a finished render into the pictures the page carries: python socks/pack.py path/to/out 960 720

Each band becomes one grey picture. Dark steps are easier to see than bright ones, so it stores square roots.
Needs numpy and Pillow.
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).parent


def main():
    out, width, height = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    light = np.fromfile(out + '.bands', np.float32).reshape(height, width, 15)
    which = np.fromfile(out + '.which', np.uint8).reshape(height, width)
    top = float(np.quantile(light, 0.9995))
    folder = HERE / 'page/bands'
    folder.mkdir(parents=True, exist_ok=True)
    for k in range(15):
        grey = np.round(np.sqrt(np.clip(light[:, :, k] / top, 0, 1)) * 255).astype(np.uint8)
        Image.fromarray(grey).save(folder / f'{k:02d}.webp', quality=84, method=6)
    Image.fromarray(which * 15).save(HERE / 'page/which.webp', lossless=True, method=6)
    # The true colour of one sock from each cloth, so a test can tell if the pictures lost anything.
    means = [[round(float(light[which == s + 1, k].mean()), 5) for k in range(15)] for s in range(16)]
    (HERE / 'page/size.json').write_text(
        json.dumps({'width': width, 'height': height, 'top': top, 'means': means}, separators=(',', ':')) + '\n',
        newline='\n',
    )


if __name__ == '__main__':
    main()
