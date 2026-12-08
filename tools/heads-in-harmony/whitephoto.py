# Turn an old photograph of the street into white light on transparent:
# light stone and glass glow, dark brick falls away, the sky is cut along the
# rooflines. Usage: whitephoto.py in.jpg out.webp x0 y0 x1 y1 [fade_bottom]
import sys, numpy as np, cv2
from scipy import ndimage as nd
from skimage.morphology import remove_small_objects
src,dst=sys.argv[1],sys.argv[2]
x0,y0,x1,y1=map(int,sys.argv[3:7])
fb=float(sys.argv[7]) if len(sys.argv)>7 else 0.12
im=cv2.imread(src)[y0:y1,x0:x1]
if im.shape[1]>2400: im=cv2.resize(im,(2400,int(im.shape[0]*2400/im.shape[1])),interpolation=cv2.INTER_AREA)
g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype(float)/255
h,w=g.shape
gb=cv2.GaussianBlur((g*255).astype(np.uint8),(0,0),1.5)
e=cv2.Canny(gb,40,110)>0
e[:max(6,h//80)]=False
e=remove_small_objects(e,max(40,w//40),connectivity=2)
e=nd.binary_dilation(e,iterations=1)
first=np.full(w,h)
for x in range(w):
    ys=np.nonzero(e[:,x])[0]
    if len(ys): first[x]=ys[0]
first=nd.median_filter(first,size=max(9,w//120))
first=nd.minimum_filter1d(first,max(5,w//300))
sky=(np.arange(h)[:,None]<first[None,:]-2).astype(float)
skyf=cv2.GaussianBlur(sky,(0,0),1.4)
lo,hi=np.percentile(g[sky<0.5],[4,99])
L=np.clip((g-lo)/(hi-lo),0,1)**1.25
a=L*(1-skyf)
yy=np.linspace(0,1,h)[:,None]
a*=np.clip((1-yy)/fb,0,1)
xx=np.arange(w)[None,:]
a*=np.clip(xx/60,0,1)*np.clip((w-xx)/60,0,1)
out=np.dstack([np.full_like(a,255),np.full_like(a,255),np.full_like(a,255),a*255]).astype(np.uint8)
cv2.imwrite(dst,cv2.cvtColor(out,cv2.COLOR_RGBA2BGRA),[cv2.IMWRITE_WEBP_QUALITY,88])
print(w,h)
