from PIL import Image,ImageDraw,ImageFilter,ImageEnhance
import random,json
from pathlib import Path
random.seed(77)
p=Path("fixtures");p.mkdir(exist_ok=True)
L=["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"]; R=["".join("1" if x=="0" else "0" for x in t) for t in L];G=[t[::-1] for t in R]
P=["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"]
def checksum(s):return str((-sum(int(c)*(3 if i%2==0 else 1) for i,c in enumerate(s[::-1])))%10)
def ean(s):
 if len(s)==13:
  left="".join((L if a=="L" else G)[int(b)] for a,b in zip(P[int(s[0])],s[1:7]));right="".join(R[int(b)] for b in s[7:])
 else:
  left="".join(L[int(b)] for b in s[:4]);right="".join(R[int(b)] for b in s[4:])
 return "101"+left+"01010"+right+"101"
def image(bits):
 im=Image.new("L",(len(bits)*4+112,218),255);d=ImageDraw.Draw(im)
 for i,b in enumerate(bits):
  if b=="1":d.rectangle((56+i*4,24,56+i*4+3,193),fill=0)
 return im
records=[]
for s in ('570123456789','750123456789','789123456789','012345678905','848001234567','1234567','9638507'):
 s=s+checksum(s); base=image(ean(s))
 variants={'clean':base,'rotate15':base.rotate(15,expand=True,fillcolor=255,resample=Image.Resampling.BICUBIC),'rotate90':base.rotate(90,expand=True,fillcolor=255),'blur':base.filter(ImageFilter.GaussianBlur(1.7)),'lowcontrast':base.point(lambda i: int(70+i*0.52)),'small':base.resize((base.width//2,base.height//2),Image.Resampling.LANCZOS),'perspective':base.transform((base.width+40,base.height+40),Image.Transform.PERSPECTIVE,(1.05,.08,-13,-.06,1.04,-6,.00055,.00015),Image.Resampling.BICUBIC,fillcolor=255),'partial_glare':base.copy(),'noise':base.copy()}
 d=ImageDraw.Draw(variants['partial_glare']);d.rectangle((20,74,base.width-20,98),fill=235)
 px=variants['noise'].load()
 for _ in range(base.width*base.height//17):
  x=random.randrange(base.width);y=random.randrange(base.height);px[x,y]=random.randrange(0,256)
 for kind,im in variants.items():
  path=p/f"{s}-{kind}.png";im.convert('RGB').save(path);records.append({'file':str(path),'expected':s,'kind':kind})
for i in range(10):
 im=Image.new('L',(500,250),255);d=ImageDraw.Draw(im)
 for k in range(70):
  x=random.randrange(480);w=random.randrange(1,9);y=random.randrange(0,180);d.rectangle((x,y,x+w,y+random.randrange(10,65)),fill=random.randrange(0,130))
 path=p/f"negative-{i}.png";im.convert('RGB').save(path);records.append({'file':str(path),'expected':None,'kind':'negative'})
Path('fixtures.json').write_text(json.dumps(records))
print(len(records))
