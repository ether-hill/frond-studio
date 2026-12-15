# Cut a woodcut tree out along a drawn outline and turn it to white ink.
import json, random, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
OUT = "/Users/user/Projects/frond-studio-live/public/heads-in-harmony/trees/"
def cut(src, P, tid, label, credit, lo=0.4, crown=0.62, gamma=0.9, maxside=1800):
    im = Image.open(src).convert("L")
    s = min(1, maxside/max(im.size)); im = im.resize((round(im.width*s), round(im.height*s)), Image.LANCZOS)
    g = np.asarray(im).astype(np.float32); h, w = g.shape
    bg = ndi.gaussian_filter(ndi.grey_closing(g, size=(31,31)), 25)
    ink = np.clip((bg-g)/(bg*0.6), 0, 1)
    ink = np.clip((ink-lo)/(1-lo), 0, 1)**gamma
    k = w/700
    pm = Image.new("L", (w,h), 0); ImageDraw.Draw(pm).polygon([(x*k, y*k) for x,y in P], fill=255)
    m = ndi.binary_dilation(np.asarray(pm) > 0, iterations=4)
    a = ink*ndi.gaussian_filter(m.astype(np.float32), 4)
    a[a < 0.05] = 0
    rgba = np.zeros((h,w,4),np.uint8); rgba[...,0],rgba[...,1],rgba[...,2] = 238,242,250
    rgba[...,3] = (a*255).astype(np.uint8)
    out = Image.fromarray(rgba); bb = out.getbbox(); out = out.crop(bb); a = a[bb[1]:bb[3], bb[0]:bb[2]]; h, w = a.shape
    out.save(OUT+tid+".webp", quality=90, alpha_quality=100, exact=True)
    ys, xs = np.nonzero((a > 0.5) & (np.arange(h)[:,None] < crown*h))
    rnd = random.Random(3); idx = list(range(len(xs))); rnd.shuffle(idx)
    spots = []; gap = (0.05*w)**2
    for i in idx:
        x, y = xs[i], ys[i]
        if all((x-p)**2+(y-q)**2 > gap for p,q in spots): spots.append((x,y))
        if len(spots) >= 130: break
    prev = Image.new("RGB", out.size, (19,35,59)); prev.paste(out,(0,0),out); prev.resize((600, int(600*h/w))).save(f"cut-{tid}.jpg")
    print(tid, out.size, len(spots))
    return {"id":tid,"label":label,"credit":credit,"src":f"/heads-in-harmony/trees/{tid}.webp","w":w,"h":h,
            "spots":[[round(x/w,4),round(y/h,4)] for x,y in spots]}
