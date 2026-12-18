"""Chroma-key a generated image (green or magenta flat background) to transparent WebP.
usage: keyout.py in.png out.webp [size]
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

src, dst = sys.argv[1], sys.argv[2]
size = int(sys.argv[3]) if len(sys.argv) > 3 else 768
im = Image.open(src).convert('RGB')
a = np.asarray(im).astype(np.float32)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
# detect key color from corners
corner = np.concatenate([a[:8, :8].reshape(-1, 3), a[-8:, -8:].reshape(-1, 3)]).mean(0)
magenta = corner[1] < 100 and corner[0] > 150 and corner[2] > 150
if magenta:
    dom = np.minimum(r, b) - g
else:
    dom = g - np.maximum(r, b)
t1, t2 = 18.0, 90.0
alpha = 1.0 - np.clip((dom - t1) / (t2 - t1), 0, 1)
# un-mix the key color from edge pixels: observed = alpha*fg + (1-alpha)*key
key = corner.reshape(1, 1, 3)
al3 = np.maximum(alpha, 0.05)[..., None]
unmixed = (a - (1 - alpha[..., None]) * key) / al3
out = np.where((alpha < 0.999)[..., None], unmixed, a)
# residual spill clamp
if not magenta:
    cap = np.maximum(out[..., 0], out[..., 2])
    out[..., 1] = np.where(dom > 0, np.minimum(out[..., 1], cap), out[..., 1])
rgba = np.dstack([out, alpha * 255]).clip(0, 255).astype(np.uint8)
img = Image.fromarray(rgba, 'RGBA')
# slight alpha erosion/smoothing to kill fringe
al = img.getchannel('A').filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
img.putalpha(al)
bbox = img.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
if bbox:
    img = img.crop(bbox)
# pad to square with margin
w, h = img.size
s = int(max(w, h) * 1.06)
canvas = Image.new('RGBA', (s, s), (0, 0, 0, 0))
canvas.paste(img, ((s - w) // 2, s - h - int(s * 0.03)))
canvas = canvas.resize((size, size), Image.LANCZOS)
canvas.save(dst, 'WEBP', quality=88, method=6)
print(dst, canvas.size)
