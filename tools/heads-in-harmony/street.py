# A clean line drawing of Keizersgracht 121-129, measured from the photos.
# Units are pixels of the modern photo (street level at y=993); the House with
# the Heads (123) is our SVG redraw, placed over its spot.
import re, math, random
P=[]
def L(x1,y1,x2,y2): P.append(f"M{x1:.1f} {y1:.1f}L{x2:.1f} {y2:.1f}")
def R(x,y,w,h): P.append(f"M{x:.1f} {y:.1f}h{w:.1f}v{h:.1f}h{-w:.1f}Z")
def C(cx,cy,r): P.append(f"M{cx-r:.1f} {cy:.1f}a{r} {r} 0 1 0 {2*r} 0a{r} {r} 0 1 0 {-2*r} 0")
def raw(d): P.append(d)
HOLES=[]  # windows and doors: textures keep clear of them
def window(cx,y,w,h,cols=3,top=2,bottom=2,sill=True,lintel=True):
    x=cx-w/2; HOLES.append((x-10,y-12,x+w+10,y+h+10)); R(x,y,w,h); R(x+3,y+3,w-6,h-6)
    mid=y+h*0.5; L(x+3,mid,x+w-3,mid)
    for k in range(1,cols): L(x+3+(w-6)*k/cols,y+3,x+3+(w-6)*k/cols,y+h-3)
    for k in range(1,top): L(x+3,y+3+(mid-y-3)*k/top,x+w-3,y+3+(mid-y-3)*k/top)
    for k in range(1,bottom): L(x+3,mid+(y+h-3-mid)*k/bottom,x+w-3,mid+(y+h-3-mid)*k/bottom)
    if sill: L(x-6,y+h+4,x+w+6,y+h+4)
    if lintel: L(x-4,y-6,x+w+4,y-6)
    if GL.random()<0.4:  # a glint of reflected light across the upper panes
        gx=x+w*GL.uniform(0.15,0.5); gy=y+h*0.08
        GLINTS.append(f"M{gx:.1f} {gy+h*0.22:.1f}L{gx+w*0.25:.1f} {gy:.1f}M{gx+w*0.12:.1f} {gy+h*0.3:.1f}L{gx+w*0.38:.1f} {gy+h*0.06:.1f}")
GL=random.Random(11); GLINTS=[]
def door(cx,ytop,w,arch=False,surround=True,stoop=0):
    x=cx-w/2; b=993-stoop
    HOLES.append((x-24,ytop-26,x+w+24,993))
    if arch:
        raw(f"M{x:.1f} {b}V{ytop+w/2:.1f}A{w/2} {w/2} 0 0 1 {x+w:.1f} {ytop+w/2:.1f}V{b}")
        if surround: raw(f"M{x-10:.1f} {b}V{ytop+w/2:.1f}A{w/2+10} {w/2+10} 0 0 1 {x+w+10:.1f} {ytop+w/2:.1f}V{b}")
    else:
        R(x,ytop,w,b-ytop); L(cx,ytop+(b-ytop)*0.35,cx,b)
        R(x+4,ytop+4,w-8,(b-ytop)*0.3-6)
        if surround: raw(f"M{x-12:.1f} {b}V{ytop-12:.1f}H{x+w+12:.1f}V{b}"); L(x-20,ytop-20,x+w+20,ytop-20)
    if stoop:
        for k in range(stoop//14):
            yy=b+k*14; L(x-14-k*8,yy,x+w+14+k*8,yy)
        L(x-14-(stoop//14)*8,993,x-14,b); L(x+w+14+(stoop//14)*8,993,x+w+14,b)

# ---- a proper neck gable (as on no. 125 in the photo) -----------------------
CLIPS=[]   # tiled roof patches, each clipped to its own shape
def tiled(shape_d, x0,x1,y0,y1, step=11, tile=16):
    cid=f"c{len(CLIPS)}"; d=[]
    y=y0+step; k=0
    while y<y1:
        d.append(f"M{x0:.0f} {y:.1f}H{x1:.0f}")
        x=x0+(tile/2 if k%2 else 0)
        while x<x1:
            d.append(f"M{x:.1f} {y:.1f}q{tile*0.25:.1f} {-step*0.55:.1f} 0 {-step+2:.1f}"); x+=tile
        y+=step; k+=1
    CLIPS.append(f'<clipPath id="{cid}"><path d="{shape_d}"/></clipPath><path clip-path="url(#{cid})" stroke-width="1.1" opacity="0.7" d="{"".join(d)}"/>')
def volute(cx,cy,r,dirn=1):
    # a scroll curl: three shrinking half-turns
    d=f"M{cx+r*dirn:.1f} {cy:.1f}"; rr=r; sgn=1
    for k in range(3):
        d+=f"A{rr:.1f} {rr:.1f} 0 0 {1 if dirn>0 else 0} {cx-(rr*0.5 if k%2==0 else -rr*0.25)*dirn*sgn:.1f} {cy+(rr*0.9 if k%2==0 else -rr*0.6)*sgn:.1f}"
        rr*=0.55; sgn=-sgn
    raw(d)
def neck_gable(x0,x1,sh,top,nw,dormer=None):
    """A neck gable over the house x0..x1: shoulders at y=sh, neck nw wide up to y=top."""
    m=(x0+x1)/2; nl,nr=m-nw/2,m+nw/2; ridge=top-28
    # the tiled roof behind, seen either side of the neck
    roof=f"M{x0} {sh}L{m} {ridge}L{x1} {sh}Z M{nl-4} {sh}V{top-40}H{nr+4}V{sh}Z"
    tiled(roof,x0,x1,ridge,sh)
    raw(f"M{x0} {sh}L{m-(m-x0)*0.12:.1f} {ridge+(sh-ridge)*0.12:.1f}M{x1} {sh}L{m+(x1-m)*0.12:.1f} {ridge+(sh-ridge)*0.12:.1f}")
    if dormer:
        dx=dormer; R(dx-26,sh-92,52,50); raw(f"M{dx-34} {sh-92}L{dx} {sh-118}L{dx+34} {sh-92}"); L(dx,sh-92,dx,sh-42); L(dx-26,sh-67,dx+26,sh-67)
    # cornice at the shoulders
    for y,o in ((sh,0),(sh-8,4),(sh-14,8)): L(x0-o,y,x1+o,y)
    # the neck: white stone edges, doubled
    for o in (0,9):
        L(nl+o,sh-14,nl+o,top); L(nr-o,sh-14,nr-o,top)
    # claw pieces: big scrolls from the outer corners up the neck sides
    for side in (-1,1):
        ex=x0+14 if side<0 else x1-14; nx=nl if side<0 else nr
        raw(f"M{ex:.1f} {sh-14}C{ex:.1f} {sh-60} {nx-side*-10:.1f} {sh-50} {nx:.1f} {sh-(sh-top)*0.45:.1f}")
        raw(f"M{ex+side*-16:.1f} {sh-14}C{ex+side*-16:.1f} {sh-46} {nx-side*-6:.1f} {sh-40} {nx:.1f} {sh-(sh-top)*0.36:.1f}")
        volute(ex+side*-8, sh-28, 13, -side)
        # carved leaf in the claw
        lx=(ex+nx)/2; ly=sh-34
        raw(f"M{lx-8:.1f} {ly:.1f}q8 -14 16 0M{lx-4:.1f} {ly-6:.1f}q4 -8 8 0")
    # window in the neck, a cornice over it
    window(m, top+56, nw*0.52, (sh-top)*0.42, cols=2, top=2, bottom=2, lintel=False)
    L(nl,top+38,nr,top+38); L(nl-4,top+32,nr+4,top+32)
    # crowning arch: a thick white band with a keystone, the hoist beam under it
    R_=nw/2+4
    raw(f"M{nl-4} {top}A{R_:.1f} {R_:.1f} 0 0 1 {nr+4} {top}")
    raw(f"M{nl+8} {top}A{nw/2-8:.1f} {nw/2-8:.1f} 0 0 1 {nr-8} {top}")
    L(nl-6,top,nl+10,top); L(nr-10,top,nr+6,top)
    R(m-6,top-R_-6,12,14)
    R(m-7,top-14,14,12); L(m,top-2,m,top+10); raw(f"M{m-3:.1f} {top+10}q3 6 6 0")

# ---- 121: wide classical house (photo: white frieze of round windows, bracketed
# cornice, dark tiled roof with two pedimented dormers, a chimney) ----
X0,X1=-120,745
L(X0,993,X1,993); L(X1,993,X1,262)
for y in (950,960): L(X0,y,X1,y)
for cx in (-50,70,190,310,555,675): window(cx,775,74,168,cols=3,top=3,bottom=3)
door(430,790,84,arch=True,surround=True)
for cx in (-50,70,190,310,430,555,675):
    window(cx,575,72,134,cols=3,top=2,bottom=3)
    window(cx,418,70,100,cols=3,top=2,bottom=2)
    R(cx-22,962,44,22)  # cellar lights
# white frieze band with a row of round windows
for y in (370,362,300,292): L(X0,y,X1,y)
for k in range(13):
    cx=-95+k*65; C(cx,331,13); C(cx,331,8)
# cornice on brackets
for y in (284,276,266): L(X0-6,y,X1+6,y)
for x in range(X0+4,X1-6,30): R(x,284,10,8)
# tiled roof with two dormers and a chimney
roof121=f"M{X0} 266L{X0+34} 176H{X1-44}L{X1} 266Z"
tiled(roof121,X0,X1,170,266)
raw(f"M{X0} 266L{X0+34} 176H{X1-44}L{X1} 266")
for cx in (190,560):
    R(cx-28,190,56,62); R(cx-22,198,44,50); L(cx,198,cx,248); L(cx-22,214,cx+22,214); L(cx-22,231,cx+22,231)
    raw(f"M{cx-36} 190L{cx} 166L{cx+36} 190Z")
R(-70,120,34,56); R(-74,112,42,8)

# ---- 123: the House with the Heads (our redraw) ----
# The House with the Heads: traced from the public-domain elevation engraving
# (elevation.py), placed so its chimneys and ground line sit on the photo's.
import json as _json
EL=_json.load(open(__import__('sys').argv[1]+'/elev.json'))
s=0.935; tx=747-15*s; ty=993-1280*s
# the engraving's lines as a smooth white raster (vector tracing broke them up)
import base64 as _b64
ELIMG=_b64.b64encode(open(__import__('sys').argv[1]+'/elev-lines.webp','rb').read()).decode()

# ---- 125: narrow house with a neck gable (photo: claw scrolls, hoist beam, arch) ----
A0,A1=1645,1915
L(A0,993,A1,993); L(A0,993,A0,372); L(A1,993,A1,372)
for y in (955,965): L(A0,y,A1,y)
for cx in (1700,1785): window(cx,790,66,148,cols=2,top=2,bottom=3)
door(1872,760,62,surround=True,stoop=42)
for cx in (1700,1785,1870):
    window(cx,595,64,120,cols=2,top=2,bottom=2)
    window(cx,430,62,106,cols=2,top=2,bottom=2)
neck_gable(A0,A1,372,196,118,dormer=1885)

# ---- 127: broad cornice house, five bays, door in the middle on a stoop ----
B0,B1=1915,2690
L(B0,993,B1,993)
for y in (950,960): L(B0,y,B1,y)
bays=(1995,2170,2345,2520,2615)
bays=(1990,2150,2310,2470,2630)
for cx in bays:
    if cx!=2310: window(cx,728,84,182,cols=3,top=2,bottom=3)
door(2310,735,82,surround=True,stoop=56)
for cx in bays:
    window(cx,500,82,138,cols=3,top=2,bottom=2)
    window(cx,365,78,86,cols=3,top=1,bottom=2)
    R(cx-32,284,64,26); L(cx,284,cx,310)
for y in (345,338): L(B0,y,B1,y)
for y in (262,252,244): L(B0-6,y,B1+6,y)
raw(f"M{B0} 244L{B0+40} 120H{B1-40}L{B1} 244")
R(2286,150,48,52); raw(f"M2278 150L2310 128L2342 150")
L(2420,120,2420,92); R(2405,72,30,20)  # chimney

# ---- 129: tall narrow house, arched windows with white surrounds, neck gable ----
C0,C1=2690,2930
L(C0,993,C1,993); L(C1,993,C1,330)
def arched(cx,y,w,h):
    x=cx-w/2
    raw(f"M{x} {y+h}V{y+w/2}A{w/2} {w/2} 0 0 1 {x+w} {y+w/2}V{y+h}Z")
    raw(f"M{x-8} {y+h+6}V{y+w/2}A{w/2+8} {w/2+8} 0 0 1 {x+w+8} {y+w/2}V{y+h+6}")
    L(x,y+h*0.55,x+w,y+h*0.55); L(cx,y+w/2,cx,y+h)
door(2760,770,70,surround=True,stoop=0)
arched(2865,790,56,150)
for cx in (2755,2865):
    arched(cx,585,56,140)
    arched(cx,420,54,120)
neck_gable(C0,C1,372,200,96)

# ---- 131: brick cornice house ----
E0,E1=2930,3360
L(E0,993,E1,993)
for cx in (3000,3110,3220,3320):
    window(cx,760,74,170,cols=2,top=2,bottom=3)
    window(cx,560,72,140,cols=2,top=2,bottom=2)
    window(cx,400,70,110,cols=2,top=2,bottom=2)
for y in (352,342,334): L(E0-4,y,E1,y)
raw(f"M{E0} 334L{E0+30} 230H{E1}")

# ---- 119: plain cornice house to the left of 121 ----
F0,F1=-560,-120
L(F0,993,F1,993); L(F0,993,F0,300)
for cx in (-500,-390,-280,-170):
    window(cx,770,70,165,cols=3,top=2,bottom=3)
    window(cx,575,68,130,cols=3,top=2,bottom=2)
    window(cx,420,66,98,cols=3,top=1,bottom=2)
for y in (330,320,312): L(F0-4,y,F1,y)
raw(f"M{F0} 312L{F0+30} 220H{F1}")

# ---- further along the canal: 113-117 to the left, 133-135 to the right ----
def neck_house(x0,x1,ytop,bays):
    L(x0,993,x1,993); L(x0,993,x0,ytop+40); L(x1,993,x1,ytop+40)
    bw=(x1-x0)/bays
    for i in range(bays):
        cx=x0+bw*(i+0.5)
        window(cx,780,bw*0.55,150,cols=2,top=2,bottom=2)
        window(cx,590,bw*0.55,122,cols=2,top=2,bottom=2)
        window(cx,430,bw*0.53,104,cols=2,top=2,bottom=2)
    neck_gable(x0,x1,ytop+40,ytop-150,(x1-x0)*0.42)
def cornice_house(x0,x1,ytop,bays,door_bay=None):
    L(x0,993,x1,993); L(x0,993,x0,ytop); L(x1,993,x1,ytop)
    bw=(x1-x0)/bays
    for i in range(bays):
        cx=x0+bw*(i+0.5)
        if i==door_bay: door(cx,770,bw*0.55,surround=True,stoop=42)
        else: window(cx,770,bw*0.62,165,cols=3,top=2,bottom=3)
        window(cx,575,bw*0.6,132,cols=3,top=2,bottom=2)
        window(cx,420,bw*0.58,98,cols=3,top=1,bottom=2)
    for y in (ytop,ytop-10,ytop-18): L(x0-4,y,x1+4,y)
    raw(f"M{x0} {ytop-18}L{x0+30} {ytop-110}H{x1-30}L{x1} {ytop-18}")
    roof_pts.append((x0+30,x1-30,ytop-110,x0,x1,ytop-18))
roof_pts=[]
neck_house(-1300,-1060,340,3)
cornice_house(-1060,-560,330,4,door_bay=1)
neck_house(3360,3600,350,3)
cornice_house(3600,4000,320,3,door_bay=2)

# ---- textures: roof tiles, brick, cobbles ----
TX=[]   # finer strokes, drawn thinner
def tl(x1,y1,x2,y2): TX.append(f"M{x1:.1f} {y1:.1f}L{x2:.1f} {y2:.1f}")
def roof_tiles(xl0,xr0,ytop,xl1,xr1,ybot,step=10,tile=16):
    # rows of tiles between a top edge (xl0..xr0 at ytop) and the eaves (xl1..xr1 at ybot)
    y=ytop+step; k=0
    while y<ybot-2:
        f=(y-ytop)/(ybot-ytop)
        a=xl0+(xl1-xl0)*f+3; b=xr0+(xr1-xr0)*f-3
        tl(a,y,b,y)
        x=a+(tile/2 if k%2 else 0)
        while x<b:
            tl(x,y,x,y-step+2); x+=tile
        y+=step; k+=1
roof_tiles(B0+40,B1-40,120,B0,B1,244)
roof_tiles(F0+30,F1,220,F0,F1,312)
roof_tiles(E0+30,E1,230,E0,E1,334)
for r in roof_pts: roof_tiles(*r)
def bricks(x0,x1,y0,y1,n):
    for _ in range(n):
        x=random.uniform(x0+20,x1-40); y=random.uniform(y0+10,y1-30)
        if any(a<x+40 and x<c and b<y+24 and y<d for a,b,c,d in HOLES): continue
        for r in range(random.randint(2,4)):
            yy=y+r*7; off=(r%2)*9
            for c in range(random.randint(1,3)):
                xx=x+off+c*19; tl(xx,yy,xx+14,yy)
random.seed(3)
bricks(F0,F1,330,950,26); bricks(X0,X1,380,950,60); bricks(A0,A1,375,950,22)
bricks(B0,B1,350,950,60); bricks(C0,C1,375,950,20); bricks(E0,E1,355,950,26)
bricks(-1300,-1060,380,950,18); bricks(-1060,-560,340,950,36); bricks(3360,3600,390,950,18); bricks(3600,4000,330,950,30)
# cobbles between the houses and the quay
random.seed(5); y=1012
while y<1078:
    x=-1400+random.uniform(0,20)
    while x<3800:
        Lc=random.uniform(9,15); tl(x,y,x+Lc,y); x+=Lc+random.uniform(5,9)
    y+=random.uniform(9,12)

# ---- winter trees along the quay ----
TR=[]
def branch(x,y,ang,length,width,depth):
    if depth==0 or length<6: return
    x2=x+math.cos(ang)*length; y2=y-math.sin(ang)*length
    # a slight bend in each limb
    mx=(x+x2)/2+random.uniform(-0.12,0.12)*length; my=(y+y2)/2+random.uniform(-0.08,0.08)*length
    TR.append((width,f"M{x:.1f} {y:.1f}Q{mx:.1f} {my:.1f} {x2:.1f} {y2:.1f}"))
    n=2 if depth>2 else random.choice((2,3))
    for k in range(n):
        da=random.uniform(0.22,0.6)*(1 if k%2 else -1)+random.uniform(-0.1,0.1)
        branch(x2,y2,ang+da,length*random.uniform(0.68,0.8),max(0.6,width*0.66),depth-1)
def tree(x,h,seed):
    random.seed(seed)
    trunk=h*0.38
    TR.append((5,f"M{x-3:.1f} 1080Q{x+2:.1f} {1080-trunk*0.5:.1f} {x:.1f} {1080-trunk:.1f}"))
    for k in range(3):
        branch(x,1080-trunk,math.pi/2+(k-1)*0.42+random.uniform(-0.15,0.15),h*0.26,3.4,7)
for x,h,sd in ((-1000,800,6),(-330,820,1),(860,860,2),(1660,880,3),(2520,820,4),(3200,800,5),(3700,820,7)):
    tree(x,h,sd)

# ---- bicycles parked by the quay ----
FIG=[]  # people and bicycles, a little finer than the buildings
def fg(d): FIG.append(d.replace("--"," "))  # a negated negative (flipped figures) is just positive
def wheel(cx,cy,r):
    fg(f"M{cx-r:.1f} {cy:.1f}a{r} {r} 0 1 0 {2*r} 0a{r} {r} 0 1 0 {-2*r} 0")          # tyre
    fg(f"M{cx-r+3:.1f} {cy:.1f}a{r-3} {r-3} 0 1 0 {2*r-6} 0a{r-3} {r-3} 0 1 0 {-2*r+6} 0")  # rim
    for k in range(6):                                                                  # a few spokes
        a=k*math.pi/6; fg(f"M{cx-math.cos(a)*(r-3):.1f} {cy-math.sin(a)*(r-3):.1f}L{cx+math.cos(a)*(r-3):.1f} {cy+math.sin(a)*(r-3):.1f}")
def bike(x,flip=1,ground=1078,basket=False):
    # a Dutch "omafiets": step-through frame, mudguards, chain guard, rack,
    # swept-back handlebars, sprung saddle, and sometimes a crate on the front
    f=flip; r=28; y=ground-r; xr=x; xf=x+86*f
    wheel(xr,y,r); wheel(xf,y,r)
    for cx in (xr,xf): fg(f"M{cx-r-3:.1f} {y+2:.1f}A{r+4} {r+4} 0 0 1 {cx+r+3:.1f} {y+2:.1f}")  # mudguards
    bb=(x+40*f,y+4)                                    # bottom bracket
    st=(x+30*f,y-44)                                   # seat post top
    hd=(x+72*f,y-48)                                   # head tube top
    fg(f"M{xr:.1f} {y}L{bb[0]:.1f} {bb[1]}L{st[0]:.1f} {st[1]}")                       # chainstay + seat tube
    fg(f"M{xr:.1f} {y}L{st[0]+2*f:.1f} {st[1]+8}")                                     # seat stay
    fg(f"M{bb[0]:.1f} {bb[1]}Q{x+58*f:.1f} {y-4} {hd[0]-2*f:.1f} {hd[1]+20}L{hd[0]:.1f} {hd[1]}L{xf:.1f} {y}")  # curved down tube, fork
    fg(f"M{bb[0]+2*f:.1f} {bb[1]-6}Q{x+62*f:.1f} {y-14} {hd[0]-3*f:.1f} {hd[1]+28}")  # second (loop) tube
    fg(f"M{xr-4*f:.1f} {y-6}h{50*f}v10h{-50*f}z")                                       # chain guard
    fg(f"M{bb[0]:.1f} {bb[1]}m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0")                     # chainring
    fg(f"M{st[0]-14*f:.1f} {st[1]-6}q{14*f} -6 {26*f} 0q-4 6 -{26*f} 0M{st[0]-6*f:.1f} {st[1]}v-6M{st[0]+4*f:.1f} {st[1]}v-6")  # saddle + springs
    fg(f"M{xr-16*f:.1f} {y-38}h{40*f}M{xr-12*f:.1f} {y-38}L{xr:.1f} {y}")              # rear rack
    fg(f"M{hd[0]:.1f} {hd[1]}l{-2*f} -10q{-18*f} -4 {-24*f} 6M{hd[0]-2*f:.1f} {hd[1]-10}q{10*f} -2 {14*f} 6")  # handlebars
    fg(f"M{xf-8*f:.1f} {y-8}l{4*f} 14")                                                 # kickstand-ish
    if basket:
        fg(f"M{hd[0]+4*f:.1f} {hd[1]-2}h{30*f}v24h{-30*f}z M{hd[0]+4*f:.1f} {hd[1]+10}h{30*f}M{hd[0]+14*f:.1f} {hd[1]-2}v24M{hd[0]+24*f:.1f} {hd[1]-2}v24")
for x,f,bk in ((1080,1,0),(1135,1,1),(1190,-1,0),(1265,1,0),(1320,1,1),(1700,1,0),(1760,1,1),(1830,-1,0),(1880,1,0),
               (-200,1,0),(-120,-1,1),(560,1,1),(2610,1,0),(2680,-1,0),(2860,1,1),
               (-1250,1,0),(-1180,1,1),(-860,-1,0),(3420,1,0),(3480,-1,1),(3880,1,0)):
    bike(x,f,basket=bool(bk))
# a bike leaning on a tree
fg("M1600 1078l60 -76")
def person(x,kind,flip=1,ground=1072):
    """Winter figures drawn with some volume: coats that flare, scarves that
    trail, a stride, hats, gloves; each a little character."""
    f=flip; y=ground
    def head(cx,cy,r=10): fg(f"M{cx-r:.1f} {cy:.1f}a{r} {r} 0 1 0 {2*r} 0a{r} {r} 0 1 0 {-2*r} 0")
    if kind=="man":      # overcoat, homburg hat, scarf, walking with a stride
        fg(f"M{x-6*f} {y}q{-4*f} -24 {-2*f} -44M{x+14*f} {y}q{6*f} -22 {2*f} -44")          # legs mid-stride
        fg(f"M{x-12*f} {y}h{12*f}M{x+10*f} {y}h{12*f}")                                         # shoes
        fg(f"M{x-14*f} {y-40}Q{x-18*f} {y-90} {x-8*f} {y-118}Q{x+4*f} {y-126} {x+18*f} {y-118}Q{x+28*f} {y-88} {x+24*f} {y-40}Q{x+5*f} {y-34} {x-14*f} {y-40}Z")  # coat
        fg(f"M{x+5*f} {y-118}v78")                                                              # coat front
        fg(f"M{x-8*f} {y-112}q{-14*f} 24 {-6*f} 46M{x+18*f} {y-112}q{14*f} 20 {12*f} 44")       # arms
        fg(f"M{x-6*f} {y-120}q{12*f} 8 {24*f} 0l{6*f} 26l{-6*f} 2")                             # scarf, end hanging
        head(x+5*f,y-134)
        fg(f"M{x-10*f} {y-142}h{30*f}M{x-4*f} {y-142}q{1*f} -14 {9*f} -14q{8*f} 0 {9*f} 14")     # hat
    elif kind=="woman":  # long flared coat, beret, scarf blowing, handbag
        fg(f"M{x} {y}l{-3*f} -16M{x+12*f} {y}l{4*f} -16M{x-6*f} {y}h{8*f}M{x+12*f} {y}h{8*f}")   # boots
        fg(f"M{x-16*f} {y-16}Q{x-8*f} {y-70} {x-4*f} {y-112}Q{x+6*f} {y-120} {x+16*f} {y-112}Q{x+22*f} {y-70} {x+32*f} {y-16}Q{x+8*f} {y-10} {x-16*f} {y-16}Z")
        fg(f"M{x+6*f} {y-112}v96M{x-2*f} {y-70}h{16*f}")                                       # front, belt
        fg(f"M{x-4*f} {y-110}q{-10*f} 20 {-2*f} 40M{x+16*f} {y-110}q{12*f} 22 {6*f} 42")        # arms
        fg(f"M{x+22*f} {y-70}l{6*f} 4v18h{-14*f}v-18z")                                         # handbag
        fg(f"M{x-4*f} {y-114}q{12*f} 8 {22*f} 0q{-12*f} -2 {-30*f} 10q{-10*f} 4 {-18*f} 0")    # scarf blowing back
        head(x+6*f,y-128)
        fg(f"M{x-6*f} {y-134}q{12*f} -14 {26*f} -2q{-12*f} 4 {-26*f} 2")                        # beret
    elif kind=="child":  # puffy jacket, bobble hat, mittens
        fg(f"M{x} {y}v-24M{x+10*f} {y}v-24")
        fg(f"M{x-10*f} {y-22}q{-4*f} -20 {2*f} -46q{8*f} -6 {16*f} 0q{6*f} 26 {2*f} 46z")
        fg(f"M{x-8*f} {y-60}q{-10*f} 14 {-8*f} 26M{x+16*f} {y-60}q{8*f} 12 {6*f} 24")
        head(x+5*f,y-78,8)
        fg(f"M{x-3*f} {y-84}q{8*f} -12 {16*f} 0M{x+5*f} {y-94}m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0")
    elif kind=="dog":    # a long-eared spaniel trotting
        fg(f"M{x} {y}l{2*f} -16M{x+8*f} {y}l{-2*f} -16M{x+36*f} {y}l{3*f} -16M{x+44*f} {y}l{-2*f} -16")
        fg(f"M{x-4*f} {y-16}q{6*f} -14 {26*f} -12q{20*f} 2 {26*f} 12q{-24*f} 6 {-52*f} 0z")
        fg(f"M{x+46*f} {y-20}q{6*f} -14 {14*f} -14q{6*f} 4 {4*f} 10q{-6*f} 2 {-10*f} 0M{x+56*f} {y-30}q{4*f} 10 {-2*f} 16")
        fg(f"M{x-4*f} {y-18}q{-10*f} -6 {-12*f} -16")
        fg(f"M{x+60*f} {y-30}Q{x+80*f} {y-60} {x+96*f} {y-96}")                                  # lead up to a hand
    elif kind=="cyclist":  # riding along, coat tails and scarf flying
        bike(x,f,ground=y+6)
        sx=x+30*f; hx=x+72*f; yb=y+6-28
        fg(f"M{sx:.1f} {yb-50}q{10*f} -40 {16*f} -66")                                          # back
        fg(f"M{sx+16*f:.1f} {yb-116}q{14*f} 14 {hx-sx-24*f:.1f} {40}")                          # arm to bars
        fg(f"M{sx:.1f} {yb-50}q{14*f} 10 {22*f} 32l{-6*f} 26M{sx:.1f} {yb-52}q{20*f} 4 {28*f} 22l{4*f} 22")  # legs on pedals
        fg(f"M{sx-2*f:.1f} {yb-56}q{-18*f} 6 {-26*f} 22")                                       # coat tail
        head(sx+20*f,yb-130)
        fg(f"M{sx+12*f:.1f} {yb-118}q{-20*f} 2 {-40*f} -6q{8*f} 8 {-4*f} 14")                   # scarf flying
# people: left out (the drawing is the street itself)


# ---- street, trees, quay and canal ----
for y in (993,1004): L(-1400,y,3800,y)
# lamp posts
for x in (-1150,-330,330,1300,2215,3060,3650):
    L(x,993,x,860); R(x-9,832,18,28); raw(f"M{x-12} 832L{x} 818L{x+12} 832")
L(-1400,1082,3800,1082); L(-1400,1090,3800,1090); L(-1400,1190,3800,1190)
for x in range(-1380,3800,150):
    R(x-4,1060,8,22); C(x,1057,4)
    if x+150<3800: TX.append(f"M{x+4} {1066}Q{x+75} {1080} {x+146} 1066")
random.seed(9)
for y in range(1100,1186,10):
    TX.append(f"M-1400 {y}H3800")
    off=0 if (y//10)%2 else 22
    for x in range(-1400+off,3800,44):
        if random.random()<0.35: TX.append(f"M{x} {y}v10")
# a moored boat
# (no boat: the water is left plain)
random.seed(7); y=1210
while False and y<1290:  # no lines in the water
    k=(y-1190)/140; x=random.uniform(-1400,-640)
    while x<3800:
        Ln=random.uniform(14,40)*(0.6+k*1.6)
        if random.random()<0.55: P.append(f"M{x:.0f} {y:.0f}h{Ln:.0f}")
        x+=Ln+random.uniform(18,70)
    y+=8+k*14
W0,W1,T,B=-1307,3693,-230,1295
roof=''
trees="".join(f'<path stroke-width="{w:.1f}" d="{d}"/>' for w,d in TR)
figs=f'<path stroke-width="1.7" d="{"".join(FIG)}"/><path stroke-width="1.1" opacity="0.6" d="{"".join(GLINTS)}"/>'
svg=f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{W0} {T} {W1-W0} {B-T}" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round"><path stroke-width="1.1" opacity="0.55" d="{''.join(TX)}"/><path stroke-width="2" d="{''.join(P)}"/><image href="data:image/webp;base64,{ELIMG}" x="{tx:.1f}" y="{ty:.1f}" width="{EL['w']*s:.1f}" height="{EL['h']*s:.1f}"/>{roof}{"".join(CLIPS)}<g opacity="0.8">{trees}</g>{figs}</svg>'''
open(__import__('sys').argv[2],'w').write(svg)
print(len(svg)//1024,'KB')
