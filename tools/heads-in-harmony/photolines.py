# Pen-and-ink lines from a colour photo (XDoG), white on transparent, sky and
# the overhanging branch removed. Usage: photolines.py in.png out.webp
import sys, numpy as np, cv2
from scipy import ndimage as nd
src,dst=sys.argv[1],sys.argv[2]
im=cv2.imread(src)[100:1250,0:2135]
im=cv2.resize(im,None,fx=1.5,fy=1.5,interpolation=cv2.INTER_CUBIC)
h,w=im.shape[:2]
hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV).astype(float)
H,S,V=hsv[...,0]*2,hsv[...,1]/255,hsv[...,2]/255
cand=((H>185)&(H<235)&(S>0.08)&(V>0.55))|((S<0.08)&(V>0.85))
cand=nd.binary_opening(cand,iterations=1)
lab,n=nd.label(cand); sky=np.isin(lab,list(set(np.unique(lab[:3]))-{0}))
sky=nd.binary_dilation(nd.binary_closing(sky,iterations=2),iterations=3)
poly=(np.array([(0,0),(1045,0),(1045,60),(1000,170),(900,195),(760,190),(560,160),(320,150),(120,110),(0,90)])*1.5).astype(np.int32)
br=np.zeros((h,w),np.uint8); cv2.fillPoly(br,[poly],1); sky|=br.astype(bool)
g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype(float)/255
g=cv2.bilateralFilter((g*255).astype(np.uint8),7,30,5).astype(float)/255
s=1.0
a=cv2.GaussianBlur(g,(0,0),s); b=cv2.GaussianBlur(g,(0,0),s*1.6)
dog=b-a          # positive on the dark side of an edge
line=np.clip((dog-0.008)/0.022,0,1)
# thin the leafy speckle a little: drop the tiniest isolated dots
lab,n=nd.label(line>0.35); sizes=nd.sum(np.ones_like(line),lab,range(1,n+1))
line[np.isin(lab,np.where(sizes<5)[0]+1)]*=0.3
line*=(1-cv2.GaussianBlur(sky.astype(float),(0,0),2))
yy=np.linspace(0,1,h)[:,None]
line*=np.clip((1-yy)/0.15,0,1)
out=np.dstack([np.full_like(line,255)]*3+[line*255]).astype(np.uint8)
cv2.imwrite(dst,cv2.cvtColor(out,cv2.COLOR_RGBA2BGRA),[cv2.IMWRITE_WEBP_QUALITY,88])
print(w,h)
