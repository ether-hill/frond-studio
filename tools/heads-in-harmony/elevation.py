# The House with the Heads from the public-domain elevation engraving
# (Wikimedia Commons, "Huis met de Hoofden façade.jpg"): traced into clean
# white vector lines. The roof's printed shadows are cleaned up by mirroring
# the (symmetrical) left half of the roof onto the right.
# Usage: elevation.py elev.jpg out.json   (paths in engraving pixels)
import sys, json, math, numpy as np, cv2
from skimage.morphology import skeletonize, remove_small_objects
from scipy import ndimage as nd
src,dst=sys.argv[1],sys.argv[2]
g=cv2.imread(src,cv2.IMREAD_GRAYSCALE).astype(float)/255
h,w=g.shape
AX=412  # the façade's centre line (between the two chimneys)
for y in range(150,540):
    for x in range(AX,800):
        g[y,x]=g[y,2*AX-x]
# printed shading along the roof edges: lift the solid black to paper
band=np.zeros_like(g,bool); band[150:540,25:100]=True; band[150:540,2*AX-100:2*AX-25]=True
g[band&(g<0.22)]=0.85
S=2
g=cv2.resize(g,None,fx=S,fy=S,interpolation=cv2.INTER_CUBIC)
a=cv2.GaussianBlur(g,(0,0),1.2); b=cv2.GaussianBlur(g,(0,0),2.0)
line=np.clip(((b-a)-0.02)/0.05,0,1)
m=line>0.45
m=remove_small_objects(m,30,connectivity=2)   # brick-texture dots
sk=skeletonize(m); sk=remove_small_objects(sk,10,connectivity=2)
ys,xs=np.nonzero(sk); pix=set(zip(ys.tolist(),xs.tolist()))
N8=[(-1,-1),(-1,0),(-1,1),(0,-1),(0,1),(1,-1),(1,0),(1,1)]
def nb(p):
    y,x=p; return [(y+a,x+b) for a,b in N8 if (y+a,x+b) in pix]
nodes={p for p in pix if len(nb(p))!=2}
vis=set(); paths=[]; ek=lambda a,b:(a,b) if a<b else (b,a)
def walk(s,m2):
    path=[s,m2]; vis.add(ek(s,m2)); prev,cur=s,m2
    while cur not in nodes:
        nx=[q for q in nb(cur) if q!=prev and ek(cur,q) not in vis]
        if not nx: break
        q=nx[0]; vis.add(ek(cur,q)); path.append(q); prev,cur=cur,q
    return path
for s in nodes:
    for m2 in nb(s):
        if ek(s,m2) not in vis: paths.append(walk(s,m2))
for s in pix:
    for m2 in nb(s):
        if ek(s,m2) not in vis: paths.append(walk(s,m2))
def rdp(pts,eps):
    if len(pts)<3: return pts
    A=np.array(pts[0],float); B=np.array(pts[-1],float); ab=B-A; L=np.hypot(*ab); P=np.array(pts,float)
    d=np.hypot(*(P-A).T) if L==0 else np.abs(ab[0]*(P[:,1]-A[1])-ab[1]*(P[:,0]-A[0]))/L
    i=int(np.argmax(d))
    return rdp(pts[:i+1],eps)[:-1]+rdp(pts[i:],eps) if d[i]>eps else [pts[0],pts[-1]]
out=[]
for p in paths:
    pts=[(x/S,y/S) for y,x in p]
    s=rdp(pts,0.45)
    segs=[]
    for p0,p1 in zip(s,s[1:]):
        dx,dy=p1[0]-p0[0],p1[1]-p0[1]; L=math.hypot(dx,dy)
        if L>4 and abs(dy)<=L*0.05: yv=(p0[1]+p1[1])/2; p0,p1=(p0[0],yv),(p1[0],yv)
        elif L>4 and abs(dx)<=L*0.05: xv=(p0[0]+p1[0])/2; p0,p1=(xv,p0[1]),(xv,p1[1])
        segs.append((p0,p1))
    if sum(math.hypot(q[0]-p[0],q[1]-p[1]) for p,q in segs)<3: continue
    out.append([segs[0][0]]+[q for p,q in segs])
json.dump({"w":w,"h":h,"paths":out},open(dst,'w'))
print(len(out))

# Also write the lines as a smooth raster (white on transparent), which keeps
# the engraving's fine strokes unbroken: <dst without .json>-lines.png
soft=np.clip(((b-a)-0.016)/0.045,0,1)
lab,n=nd.label(soft>0.3); sizes=nd.sum(np.ones_like(soft),lab,range(1,n+1))
soft[np.isin(lab,np.where(sizes<80)[0]+1)]=0
out=np.dstack([np.full_like(soft,255)]*3+[soft*255]).astype(np.uint8)
cv2.imwrite(dst.replace('.json','-lines.png'),cv2.cvtColor(out,cv2.COLOR_RGBA2BGRA))
