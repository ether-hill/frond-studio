"""Turn the AI-edited street (Higgsfield Seedream 5.5 edits of street-illustrated,
2026-12-11: fixes to the House with the Heads, then the gap on its left closed;
flat RGB on navy) back into white ink on transparent, 2688px wide, and show more
of the canal's brick quay wall under the street.
Writes public/heads-in-harmony/street-engraving.webp. The page reads its size:
2688 x H, with a clear strip of 44px under the quay wall (see HolidayCard.module.css,
CanalReflection.tsx and tools/holiday-card-webflow/card.js).
Usage: python3 scripts/holiday-card-street-ai.py <generated.png>
"""
import sys
import numpy as np
from PIL import Image

src = sys.argv[1]
OUT = "public/heads-in-harmony/street-engraving.webp"
W, H0 = 2688, 1152
STRIP = 44

im = Image.open(src).convert("RGB").resize((W, H0), Image.LANCZOS)
L = np.array(im).astype(np.float32).mean(2)

# Navy ground is about 40 in brightness, the brightest ink about 235.
A = np.clip((L - 46) / (232 - 46), 0, 1)

# Where the drawing ends: the last row with any ink across the width.
rows = (A > 0.04).mean(1)
end = int(np.nonzero(rows > 0.2)[0][-1]) + 1  # just below the quay's bottom edge

# More quay wall: under the stone course, courses of brick (from the brick of
# the house on the left, between its windows), then the stone course again.
COPE_END = 1095          # the street's edge and the first stone course end here
COURSE = A[1079:1095]    # one stone course
brick = A[615:695, 322:358]
brick_rows = 52
tile = np.tile(brick, (brick_rows // brick.shape[0] + 1, W // brick.shape[1] + 1))[:brick_rows, :W]
tile = tile * 0.85  # a touch darker than the house walls, as a wet canal wall is
bottom = np.vstack([COURSE, A[COPE_END:end]])
A = np.vstack([A[:COPE_END], tile, bottom, np.zeros((STRIP, W), np.float32)])

alpha = (A * 255).astype(np.uint8)
out = Image.new("RGBA", (W, A.shape[0]), (255, 255, 255, 0))
out.putalpha(Image.fromarray(alpha))
out.save(OUT, "WEBP", quality=92, alpha_quality=100, exact=True)
print("wrote", OUT, out.size, "drawing ends at", end)
