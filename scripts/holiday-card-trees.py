# Heads in Harmony holiday card: turns public-domain tree etchings (sources and
# credits in components/projects/heads-in-harmony/trees.ts) into white ink and
# finds light spots. SRC = folder holding the downloaded scans.
import json, random
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
Image.MAX_IMAGE_PIXELS = None
SRC = "grand-trees/"
OUT = "/Users/user/Projects/frond-studio-live/public/heads-in-harmony/trees/"
# id, file, crop, ground (fade starts, fraction of crop height), trunk band below crown (x0,x1,y) or None, contrast lo, label, credit
# optional per tree: rectangles (crop fractions x0,y0,x1,y1) where nothing belongs to the tree
EXCL = {}
# optional per tree: a hand-drawn outline of the tree, in pixels of a 1200px-wide
# copy of the whole image (used instead of the automatic outline)
POLY = {"callot": [(355,135),(370,95),(420,50),(480,25),(560,12),(640,18),(700,8),(760,12),(840,18),(920,28),
  (990,52),(1060,78),(1112,118),(1138,175),(1124,240),(1092,282),(1042,312),(1000,332),(960,342),(905,348),
  (872,372),(858,402),(852,440),(862,488),(884,502),(740,504),(758,462),(742,422),(702,392),(640,352),
  (560,322),(482,332),(430,312),(398,292),(364,232),(348,180)]}
T = [
 ("callot", "callot.jpg", (.28,.0,.965,.76), .9, None, .36,
  "Callot's great tree", "Jacques Callot, Village fair at Gondreville (Dorpsfeest te Gondreville), about 1625. Rijksmuseum, Amsterdam (CC0)"),
 ("kolbe", "03-Study-of-Oak-Trees-recto-MET-DP819698.jpg", (.08,.02,.96,.92), .9, None, .16,
  "Kolbe's oaks", "Carl Wilhelm Kolbe, Study of Oak Trees, about 1800. The Metropolitan Museum of Art (CC0)"),
 ("lime", "02-Lime-tree-Tilia-sp-in-open-landscape-at-Waterstock.jpg", (.06,.11,.93,.74), .74, None, .36,
  "Lime at Waterstock", "Soft-ground etching by William Delamotte, 1805. Wellcome Collection (CC BY 4.0)"),
 ("plane", "06-Plane-tree-Platanus-orientalis-L-in-Rycot-Park-Oxfo.jpg", (.08,.05,.93,.79), .76, None, .36,
  "Plane at Rycot", "Soft-ground etching by William Delamotte, 1806. Wellcome Collection (CC BY 4.0)"),
 ("kolbe-etching", "04-Carl-Wilhelm-Kolbe-A-Widely-Expanding-Oak-Tree-1825-1.jpg", (.04,.06,.97,.80), .82, None, .38,
  "Kolbe's spreading oak", "Carl Wilhelm Kolbe, A Widely Expanding Oak Tree, 1825 to 1830. National Gallery of Art, Washington (CC0)"),
]
data=[]
for tid, f, (x0,y0,x1,y1), ground, band, lo, label, credit in T:
    im = Image.open(SRC+f).convert("L"); W,H = im.size
    im = im.crop((int(x0*W),int(y0*H),int(x1*W),int(y1*H)))
    s = min(1, 1700/max(im.size)); im = im.resize((round(im.width*s), round(im.height*s)), Image.LANCZOS)
    g = np.asarray(im).astype(np.float32); h,w = g.shape
    bg = ndi.gaussian_filter(ndi.grey_closing(g, size=(31,31)), 25)
    ink = np.clip((bg-g)/(bg*0.6), 0, 1)
    ink = np.clip((ink-lo)/(1-lo), 0, 1)**1.1
    # the tree: where ink is dense (crown, trunk); thin sky hatching falls away
    dens = ndi.gaussian_filter(ink, 18)
    m = dens > max(0.06, np.percentile(dens, 55)*0.9)
    m = ndi.binary_closing(m, iterations=6); m = ndi.binary_fill_holes(m)
    lab, n = ndi.label(m)
    if n: m = lab == (np.argmax(ndi.sum(m, lab, range(1,n+1)))+1)
    if tid in POLY:
        from PIL import ImageDraw
        k = W/1200
        pts = [((px*k - x0*W)*s, (py*k - y0*H)*s) for px,py in POLY[tid]]
        pm = Image.new("L", (w,h), 0); ImageDraw.Draw(pm).polygon(pts, fill=255)
        m = np.asarray(pm) > 0
    for ex0,ey0,ex1,ey1 in EXCL.get(tid, []):
        m[int(ey0*h):int(ey1*h), int(ex0*w):int(ex1*w)] = False
    if band:
        bx0,bx1,by = band; yy,xx = np.mgrid[0:h,0:w]
        m &= ~((yy > by*h) & ((xx < bx0*w) | (xx > bx1*w)))
    m = ndi.binary_dilation(m, iterations=10)
    feather = ndi.gaussian_filter(m.astype(np.float32), 12)
    yy = np.arange(h)[:,None]/h
    groundfade = np.clip((1-yy)/(1-ground+1e-6) , 0, 1) if ground < 1 else 1
    groundfade = np.where(yy < ground, 1, np.clip(1-(yy-ground)/(1-ground), 0, 1))
    # soften the cut edges of the crop so no straight line shows
    ex = np.minimum(np.arange(w), np.arange(w)[::-1]) / (0.06*w)
    ey = np.minimum(np.arange(h), np.arange(h)[::-1]) / (0.06*h)
    edge = np.clip(np.minimum(ey[:,None], ex[None,:]), 0, 1)
    a = ink*feather*groundfade*edge
    a[a < 0.04] = 0
    rgba = np.zeros((h,w,4),np.uint8); rgba[...,0],rgba[...,1],rgba[...,2]=238,242,250
    rgba[...,3]=(a*255).astype(np.uint8)
    out=Image.fromarray(rgba); out.save(OUT+f"{tid}.webp", quality=90, alpha_quality=100, exact=True)
    # light spots: crown ink, spaced; crown = upper 70% of the tree mask
    ys,xs = np.nonzero((a>0.45) & (yy*np.ones((1,w)) < 0.68))
    rnd = random.Random(5); idx=list(range(len(xs))); rnd.shuffle(idx)
    spots=[]; gap=(0.045*w)**2
    for i in idx:
        x,y=xs[i],ys[i]
        if all((x-p)**2+(y-q)**2>gap for p,q in spots): spots.append((x,y))
        if len(spots)>=150: break
    data.append({"id":tid,"label":label,"credit":credit,"src":f"/heads-in-harmony/trees/{tid}.webp","w":w,"h":h,
                 "spots":[[round(x/w,4),round(y/h,4)] for x,y in spots]})
    prev=Image.new("RGB",(w,h),(19,35,59)); prev.paste(out,(0,0),out); prev.resize((w//3,h//3)).save(f"grand-prev-{tid}.jpg")
    print(tid,(w,h),len(spots))
json.dump(data,open("grand.json","w"))
