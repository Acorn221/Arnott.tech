"""
Packs the pictures from capture.mjs into packages/worker/src/cube-preview.bin.

Every 8x8 block of the JPEG is stored for each color its stickers could be. Blocks
don't depend on each other, as there's a restart marker after each one, so the
worker can make a picture of any cube just by joining them up.

  python3 scripts/link-preview/pack.py <folder>
"""

import io
import itertools
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

COLORS = "ROWYGB"
WIDTH, HEIGHT = 1200, 630
COLUMNS, ROWS = WIDTH // 8, -(-HEIGHT // 8)
OUTPUT = Path(__file__).resolve().parents[4] / "packages/worker/src/cube-preview.bin"
folder = Path(sys.argv[1])


def load(name):
    return np.asarray(Image.open(folder / f"{name}.png").convert("RGB")).astype(np.float32)


def encode(pixels):
    """Returns everything before the first block, then each block"""
    out = io.BytesIO()
    image = Image.fromarray(np.clip(np.rint(pixels), 0, 255).astype(np.uint8))
    image.save(out, "JPEG", quality=88, subsampling=0, restart_marker_blocks=1)
    data = out.getvalue()
    scan = data.index(b"\xff\xda")
    start = scan + 2 + struct.unpack(">H", data[scan + 2 : scan + 4])[0]
    blocks, last, at = [], start, start
    while (at := data.index(b"\xff", at)) >= 0:
        marker = data[at + 1]
        if 0xD0 <= marker <= 0xD9:
            blocks.append(data[last:at])
            last = at + 2
            if marker == 0xD9:
                return data[:start], blocks
        at += 2


def halve(pixels):
    height, width = pixels.shape[:2]
    return pixels.reshape(height // 2, 2, width // 2, 2, -1).mean(axis=(1, 3))


def to_blocks(pixels):
    padded = np.pad(pixels, ((0, ROWS * 8 - HEIGHT), (0, 0), (0, 0)), mode="edge")
    return padded.reshape(ROWS, 8, COLUMNS, 8, 3).swapaxes(1, 2).reshape(-1, 8, 8, 3)


variants = np.stack([load(color) for color in COLORS])
is_sticker = np.ptp(variants, axis=0).max(axis=-1) > 2
owner = np.zeros(is_sticker.shape, dtype=int)
for place in range(3):
    difference = np.abs(variants - load(f"digit-{place}")).sum(axis=-1)
    owner += difference.argmin(axis=0) * 6**place
owner[~is_sticker] = -1
# Pixels blended from two stickers can look like a third
real = [i for i in range(54) if (owner == i).sum() > 200]
owner[~np.isin(owner, real)] = -1

base = to_blocks(halve(np.where((owner == -1)[..., None], variants[0], 0)))
added = {
    i: np.stack([to_blocks(halve(np.where((owner == i)[..., None], v, 0))) for v in variants])
    for i in real
}
touches = {i: to_blocks(halve(np.repeat((owner == i)[..., None], 3, axis=-1).astype(np.float32))).any(axis=(1, 2, 3)) for i in real}

pending, wanted = [], []
for at in range(ROWS * COLUMNS):
    stickers = [i for i in real if touches[i][at]]
    options = list(itertools.product(range(6), repeat=len(stickers)))
    wanted.append((stickers, len(options)))
    for option in options:
        pending.append(base[at] + sum(added[i][c][at] for i, c in zip(stickers, option)))

# Any picture of these would do, as each block comes out the same wherever it is
pending += [pending[-1]] * (-len(pending) % COLUMNS)
sheet = np.stack(pending).reshape(-1, COLUMNS, 8, 8, 3).swapaxes(1, 2).reshape(-1, WIDTH, 3)
encoded = []
for top in range(0, len(sheet), 8000):
    encoded += encode(sheet[top : top + 8000])[1]
header = encode(np.zeros((HEIGHT, WIDTH, 3)))[0]

# Neighbours with the same stickers are joined, one run per combination of colors
runs = []
position = 0
for at, (stickers, count) in enumerate(wanted):
    is_last = at == len(wanted) - 1
    marker = b"\xff" + bytes([0xD9 if is_last else 0xD0 + at % 8])
    options = [block + marker for block in encoded[position : position + count]]
    position += count
    if runs and runs[-1][0] == stickers and len(stickers) < 3:
        runs[-1][1] = [a + b for a, b in zip(runs[-1][1], options)]
    else:
        runs.append([stickers, options])
runs.insert(0, [[], [header]])

index = json.dumps(
    [[stickers, [len(option) for option in options]] for stickers, options in runs],
    separators=(",", ":"),
).encode()
index += b" " * (-len(index) % 4)
OUTPUT.write_bytes(
    struct.pack("<I", len(index)) + index + b"".join(option for _, options in runs for option in options)
)
print(f"{len(real)} stickers, {len(runs)} runs, {max(len(s) for s, _ in wanted)} at most in a block")
print(f"index {len(index) / 1024:.0f}KB, total {OUTPUT.stat().st_size / 1024:.0f}KB")
