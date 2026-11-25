from PIL import Image, ImageDraw, ImageFont
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'zz_preview' / 'magnetic-ball-concepts.png'
OUT.parent.mkdir(exist_ok=True)
S = 3
im = Image.new('RGB', (1200*S, 840*S), '#183328')
d = ImageDraw.Draw(im)
CYAN = '#b7e7ef'
def text(x,y,value,size=20,color=CYAN):
    font=ImageFont.truetype('C:/Windows/Fonts/BIZ-UDGothicB.ttc',size*S)
    d.text((x*S,y*S),value,font=font,fill=color)
def line(points,color=CYAN,width=2):
    d.line([(int(x*S),int(y*S)) for x,y in points],fill=color,width=max(1,int(width*S)))
def circle(x,y,r,fill=None,outline=None,width=2):
    d.ellipse(((x-r)*S,(y-r)*S,(x+r)*S,(y+r)*S),fill=fill,outline=outline,width=max(1,int(width*S)))
def arc(x,y,r,a,b,width=2,color=CYAN,ratio=1):
    pts=[(x+r*math.cos(t),y+r*ratio*math.sin(t)) for t in [math.radians(a+(b-a)*i/80) for i in range(81)]]
    line(pts,color,width)
def ball(x,y,r):
    circle(x+3,y+5,r,fill='#244b3d')
    circle(x,y,r,fill='#568e99')
    circle(x-1.5,y-2,r-1.8,fill=CYAN)
    line([(x-r*.35,y),(x+r*.35,y)],'#568e99',max(1,r*.12))
    line([(x,y-r*.35),(x,y+r*.35)],'#568e99',max(1,r*.12))
def effect(kind,x,y,r,contact=False):
    w=max(1,r*.06)
    if kind==0:
        circle(x,y,r*1.46,outline=CYAN,width=w)
        if contact: circle(x,y,r*1.9,outline='#7baeb6',width=w)
    elif kind==1:
        for side in [-1,1]:
            pts=[]
            for i in range(81):
                t=i/80
                pts.append((x+side*r*(.55+1.2*math.sin(math.pi*t)),y+r*1.45*(2*t-1)))
            line(pts,CYAN,w)
        if contact:
            arc(x,y,r*2.05,130,230,w);arc(x,y,r*2.05,-50,50,w)
    elif kind==2:
        for angle in [0,90,180,270]:
            arc(x,y,r*1.5,angle+14,angle+76,w*1.5)
        if contact:
            for angle in [0,90,180,270]:
                t=math.radians(angle)
                line([(x+r*1.7*math.cos(t),y+r*1.7*math.sin(t)),(x+r*2*math.cos(t),y+r*2*math.sin(t))],CYAN,w)
    else:
        points=[(x+r*1.55*math.cos(math.radians(30+i*60)),y+r*1.55*math.sin(math.radians(30+i*60))) for i in range(7)]
        line(points,CYAN,w)
        if contact:
            for px,py in points[:-1]: circle(px,py,r*.1,fill='#efffff')
    ball(x,y,r)

text(40,28,'MAGNETIC BALL  /  磁場球のエフェクト案',28,'#efffff')
text(40,76,'磁場壁と共通の水色 #b7e7ef ・ グラデーションなし',17)
names=['A  円形バリア','B  磁力線','C  分割リング','D  六角フィールド']
notes=['衝突で輪が外へ広がり、消える','衝突で磁力線が横に広がる','衝突で4方向の短い光が出る','衝突で六つの頂点が明るくなる']
for k in range(4):
    x=30+(k%2)*590;y=120+(k//2)*350
    d.rounded_rectangle((x*S,y*S,(x+560)*S,(y+325)*S),radius=14*S,fill='#496f00')
    text(x+22,y+17,names[k],24,'#f1eed8')
    effect(k,x+120,y+140,32)
    effect(k,x+325,y+140,32,True)
    text(x+90,y+220,'通常',16)
    text(x+292,y+220,'衝突時',16)
    effect(k,x+485,y+143,8.3)
    text(x+444,y+220,'盤面サイズ',13)
    text(x+22,y+276,notes[k],17,'#f1eed8')
im.resize((1200,840),Image.Resampling.LANCZOS).save(OUT)
print(OUT)
