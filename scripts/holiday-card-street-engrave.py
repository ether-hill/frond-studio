"""Hand fixes to the street drawing for the holiday card (no AI):
close the gap left of the House with the Heads, take out the heads the house
doesn't have (the middle-floor busts and the two medallions), give the big
windows strong white frames and bars, and turn the soft grey tones into
engraved line hatching. Writes public/heads-in-harmony/street-engraved.webp.
Usage: python3 scripts/holiday-card-street-engrave.py [out.webp]
"""
import sys
import numpy as np
from PIL import Image, ImageDraw

SRC = "public/heads-in-harmony/street-illustrated.webp"
OUT = sys.argv[1] if len(sys.argv) > 1 else "public/heads-in-harmony/street-engraved.webp"

im = Image.open(SRC).convert("RGBA")
A = np.array(im)[..., 3].astype(np.float32)  # white ink: alpha is the drawing
H, W = A.shape
CX = 1275  # the house is symmetric about this column

# 1. No alley: slide everything left of the house right until it meets it.
GAP_L, GAP_R = 787, 872
shift = GAP_R - GAP_L
left = A[:, :GAP_L].copy()
A[:, shift:GAP_R] = left
A[:, :shift] = left[:, :shift]  # keep the far edge drawn

# 2. Busts on the middle floor: fill each with the pilasters above it.
for xc in (910, 1063, 1200, 1350, 1489, 1640):
    x0, x1 = xc - 22, xc + 22
    src = A[620:660, x0:x1].copy()
    for y in range(656, 716):
        A[y, x0:x1] = src[(y - 656) % 40]

# 3. The two medallions (head over a round boss) above the side windows.
def tile(y0, y1, x0, x1, px0, px1):
    patch = A[y0:y1, px0:px1].copy()
    w = px1 - px0
    for x in range(x0, x1):
        A[y0:y1, x] = patch[:, (x - x0) % w]

# Clean brick and band just right of the left medallion, mirrored for the right one.
tile(522, 611, 960, 1013, 1013, 1033)
m = lambda x: 2 * CX - x
A[522:611, m(1013) + 1 : m(960) + 1] = A[522:611, 960:1013][:, ::-1]  # same, mirrored

# 4. Engraving: mid tones become fine horizontal hatching, so the drawing reads
# as cut lines rather than soft grey; solid whites and empty sky stay as they are.
yy = np.arange(H)[:, None].astype(np.float32)
screen = (np.sin(yy * 2 * np.pi / 3.2) * 0.5 + 0.5)  # 0..1, period about 3px
t = A / 255.0
mid = np.clip((t - 0.12) / 0.76, 0, 1)
lines = np.clip((mid - screen) * 4 + 0.5, 0, 1)  # thicker lines where lighter
out = np.where(t > 0.88, 1.0, np.where(t < 0.12, t * 0.6, lines))
A = (np.clip(out, 0, 1) * 255).astype(np.uint8)

img = Image.new("RGBA", (W, H), (255, 255, 255, 0))
img.putalpha(Image.fromarray(A))

# 5. Strong white window frames, a mullion and a transom, as in the 1622 print.
d = ImageDraw.Draw(img)
windows = [
    *[(x0, 618, x1, 740) for x0, x1 in ((948, 1032), (1092, 1172), (1230, 1316), (1373, 1456), (1525, 1612))],
    *[(x0, 795, x1, 975) for x0, x1 in ((948, 1032), (1092, 1172), (1373, 1456), (1525, 1612))],
    *[(x0, 475, x1, 555) for x0, x1 in ((1092, 1172), (1230, 1316), (1373, 1456))],
]
for x0, y0, x1, y1 in windows:
    d.rectangle((x0, y0, x1, y1), outline=(255, 255, 255, 255), width=4)
    xm = (x0 + x1) // 2
    d.rectangle((xm - 2, y0, xm + 2, y1), fill=(255, 255, 255, 255))
    yt = y0 + int((y1 - y0) * 0.36)
    d.rectangle((x0, yt - 2, x1, yt + 2), fill=(255, 255, 255, 255))

img.save(OUT, "WEBP", quality=92, alpha_quality=100, exact=True)
print("wrote", OUT, img.size)
