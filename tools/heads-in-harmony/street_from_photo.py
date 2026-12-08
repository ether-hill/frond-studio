# The street drawn from today's photo of Keizersgracht 123: pen lines traced
# from the photo (accurate to the real houses, bikes, cars and boats), with the
# summer foliage taken out and bare winter trees drawn in its place.
# Writes three files:
#   <out>-lines.webp  traced lines as white on transparent (raster)
#   <out>-vector.svg  the same lines straightened into a clean vector drawing
#   <out>-trees.svg   winter trees, quay ripples (overlay for the raster)
# Usage: street_from_photo.py photo.png outprefix
import sys, math, random, numpy as np, cv2
from scipy import ndimage as nd
from skimage.morphology import skeletonize, remove_small_objects
src,outp=sys.argv[1],sys.argv[2]
SC=1.5
im=cv2.imread(src)[100:1250,0:2135]
im=cv2.resize(im,None,fx=SC,fy=SC,interpolation=cv2.INTER_CUBIC)
h,w=im.shape[:2]
hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV).astype(float)
H,S,V=hsv[...,0]*2,hsv[...,1]/255,hsv[...,2]/255
# sky
cand=((H>185)&(H<235)&(S>0.08)&(V>0.55))|((S<0.08)&(V>0.85))
cand=nd.binary_opening(cand,iterations=1)
lab,n=nd.label(cand); sky=np.isin(lab,list(set(np.unique(lab[:3]))-{0}))
sky=nd.binary_dilation(nd.binary_closing(sky,iterations=2),iterations=3)
# foliage (and the overhanging branch)
leaf=(H>35)&(H<170)&(S>0.2)&(V>0.18)
leaf=nd.binary_opening(nd.binary_closing(leaf,iterations=4),iterations=2)
lab,n=nd.label(leaf); sz=nd.sum(np.ones_like(H),lab,range(1,n+1))
leaf=np.isin(lab,np.where(sz>1500*SC*SC)[0]+1)
leaf=nd.binary_fill_holes(nd.binary_closing(leaf,iterations=6))
poly=(np.array([(0,0),(1045,0),(1045,60),(1000,170),(900,195),(760,190),(560,160),(320,150),(120,110),(0,90)])*SC).astype(np.int32)
br=np.zeros((h,w),np.uint8); cv2.fillPoly(br,[poly],1)
QUAY=int(1012*SC)   # the canal starts here; below it we draw water ourselves
cut=sky|leaf|br.astype(bool)
cut[QUAY:]=True
# pen lines: difference of Gaussians on a lightly smoothed grey image
g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY)
g=cv2.bilateralFilter(g,7,30,5).astype(float)/255
a=cv2.GaussianBlur(g,(0,0),1.0); b=cv2.GaussianBlur(g,(0,0),1.6)
line=np.clip(((b-a)-0.008)/0.022,0,1)
line*=1-cv2.GaussianBlur(cut.astype(float),(0,0),2.5)
lab,n=nd.label(line>0.35); sizes=nd.sum(np.ones_like(line),lab,range(1,n+1))
line[np.isin(lab,np.where(sizes<14)[0]+1)]=0
out=np.dstack([np.full_like(line,255)]*3+[line*255]).astype(np.uint8)
cv2.imwrite(outp+'-lines.webp',cv2.cvtColor(out,cv2.COLOR_RGBA2BGRA),[cv2.IMWRITE_WEBP_QUALITY,90])

# ---- winter trees where the summer crowns were ----
random.seed(4)
TR=[]
def branch(x,y,ang,length,width,depth):
    if depth==0 or length<5: return
    x2=x+math.cos(ang)*length; y2=y-math.sin(ang)*length
    mx=(x+x2)/2+random.uniform(-0.1,0.1)*length; my=(y+y2)/2+random.uniform(-0.08,0.08)*length
    TR.append((width,f"M{x:.1f} {y:.1f}Q{mx:.1f} {my:.1f} {x2:.1f} {y2:.1f}"))
    n=2 if depth>3 else random.choice((2,2,3))
    for k in range(n):
        da=random.uniform(0.2,0.55)*(1 if k%2 else -1)+random.uniform(-0.08,0.08)
        branch(x2,y2,ang+da,length*random.uniform(0.7,0.82),max(0.7,width*0.68),depth-1)
def tree(x,base,top,spread):
    # a leader that wanders upward, throwing out limbs alternately left and
    # right; each limb forks into finer twigs (like an Amsterdam elm in winter)
    hgt=base-top
    TR.append((7,f"M{x-5:.1f} {base}L{x:.1f} {base-hgt*0.3:.1f}"))
    cx,cy,ang=x,base-hgt*0.3,math.pi/2
    side=1; seg=hgt*0.085; wd=5.5
    for i in range(8):
        nx=cx+math.cos(ang)*seg; ny=cy-math.sin(ang)*seg
        TR.append((wd,f"M{cx:.1f} {cy:.1f}L{nx:.1f} {ny:.1f}"))
        limb=math.pi/2+side*random.uniform(0.45,0.95)*spread
        branch(nx,ny,limb,hgt*random.uniform(0.16,0.24)*(1-i*0.06),wd*0.7,7)
        side=-side; cx,cy=nx,ny; ang+=random.uniform(-0.12,0.12); wd=max(1.5,wd*0.84)
    branch(cx,cy,ang,seg*1.2,wd,6)
# trunk positions measured on the photo (photo px x2, then the 1.5 upscale)
for x,base,top,sp in ((0.152,0.775,0.23,1.1),(0.35,0.77,0.02,1.0),(0.897,0.79,0.0,1.15),(0.02,0.76,0.3,0.9)):
    tree(x*w,base*h,top*h+30,sp)
# quay chains and canal ripples below the quay line
RP=[]
random.seed(7); y=QUAY+24
while y<h-10:
    k=(y-QUAY)/(h-QUAY); x=random.uniform(-40,0)
    while x<w:
        Ln=random.uniform(16,46)*(0.6+k*1.6)
        if random.random()<0.55: RP.append(f"M{x:.0f} {y:.0f}h{Ln:.0f}")
        x+=Ln+random.uniform(22,80)
    y+=10+k*18
trees="".join(f'<path stroke-width="{wd:.1f}" d="{d}"/>' for wd,d in TR)
over=f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" fill="none" stroke="#fff" stroke-linecap="round"><path stroke-width="2" d="M0 {QUAY}H{w}{''.join(RP)}"/><g opacity="0.85">{trees}</g></svg>'''
open(outp+'-trees.svg','w').write(over)

# ---- vector version: trace the lines into clean strokes ----
m=line>0.4
sk=skeletonize(m); sk=remove_small_objects(sk,18,connectivity=2)
ys,xs=np.nonzero(sk); pix=set(zip(ys.tolist(),xs.tolist()))
N8=[(-1,-1),(-1,0),(-1,1),(0,-1),(0,1),(1,-1),(1,0),(1,1)]
def nb(p):
    y,x=p; return [(y+a,x+b) for a,b in N8 if (y+a,x+b) in pix]
deg={p:len(nb(p)) for p in pix}; nodes={p for p,d in deg.items() if d!=2}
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
parts=[]
for pth in paths:
    pts=[(x,y) for y,x in pth]
    s=rdp(pts,0.9)
    if len(s)<2: continue
    segs=[]
    for p0,p1 in zip(s,s[1:]):
        dx,dy=p1[0]-p0[0],p1[1]-p0[1]; L=math.hypot(dx,dy)
        if L>8 and abs(dy)<=L*math.sin(math.radians(2.5)):   # nearly level: make it level
            yv=(p0[1]+p1[1])/2; p0,p1=(p0[0],yv),(p1[0],yv)
        elif L>8 and abs(dx)<=L*math.sin(math.radians(2.5)):  # nearly plumb: make it plumb
            xv=(p0[0]+p1[0])/2; p0,p1=(xv,p0[1]),(xv,p1[1])
        segs.append((p0,p1))
    tot=sum(math.hypot(q[0]-p[0],q[1]-p[1]) for p,q in segs)
    if tot<10: continue
    parts.append(f"M{segs[0][0][0]:.1f} {segs[0][0][1]:.1f}"+"".join(f"L{q[0]:.1f} {q[1]:.1f}" for p,q in segs))
vec=f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round"><path stroke-width="1.8" d="{''.join(parts)}"/><path stroke-width="2" d="M0 {QUAY}H{w}{''.join(RP)}"/><g opacity="0.85">{trees}</g></svg>'''
open(outp+'-vector.svg','w').write(vec)
print(w,h,len(parts),len(vec)//1024,'KB')
