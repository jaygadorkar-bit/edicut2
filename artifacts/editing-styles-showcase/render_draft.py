"""First draft: horizontal Edicut editing showcase."""
import math
import subprocess
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
SOURCE=ROOT/'artifacts/edicut-five-reasons-reel/sources'
AUDIO=ROOT/'media/audio/edicut-five-reasons'
W,H,FPS=1280,720,24
DURATION=24
FONT='C:/Windows/Fonts/arialbd.ttf'
REG='C:/Windows/Fonts/arial.ttf'
fonts={n:ImageFont.truetype(FONT,n) for n in (23,28,36,48,65,94,142)}
small=ImageFont.truetype(REG,20)
music=AUDIO/'music/quick-cut-music-bed.wav'
taps=AUDIO/'sfx/transition-tap.wav'
logo=Image.open(ROOT/'apps/web/public/icons/edicut-logo.png').convert('RGBA')
alpha=logo.getchannel('A')
logo=Image.new('RGBA',logo.size,'white')
logo.putalpha(alpha)
logo.thumbnail((122,52),Image.Resampling.LANCZOS)
texture=Image.open(ROOT/'artifacts/edicut-five-reasons-reel/artwork-background.png').convert('RGB')
texture=ImageOps.fit(texture,(W,H),Image.Resampling.LANCZOS)
texture=Image.blend(texture,Image.new('RGB',(W,H),(5,5,7)),.38).convert('RGBA')
scenes=[
 ('STORIES','YOUTUBE EDITING','Sharper stories. Stronger pacing.',1),
 ('MOMENTS','SHORT-FORM CLIPS','Every moment earns its place.',3),
 ('DETAILS','PRODUCT & REVIEWS','Show the details that matter.',4),
 ('CONVERSATION','PODCAST EDITING','Keep every conversation moving.',5),
 ('MOTION','MOTION & VFX','Give every idea momentum.',7)
]
def ease(x): 
 x=max(0,min(1,x))
 return 1-(1-x)**3
def rounded(d,box,fill,r=18,outline=None,width=1):
 d.rounded_rectangle(tuple(int(v) for v in box),radius=r,fill=fill,outline=outline,width=width)
def make():
 caps=[cv2.VideoCapture(str(SOURCE/f'adrian-{i:02}.mp4')) for _,_,_,i in scenes]
 if any(not c.isOpened() for c in caps): raise RuntimeError('Could not read source clips')
 cmd=['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','pipe:0','-an','-c:v','libx264','-preset','veryfast','-crf','19','-pix_fmt','yuv420p',str(HERE/'picture.mp4')]
 proc=subprocess.Popen(cmd,stdin=subprocess.PIPE)
 previous_gray=None
 points=None
 track=np.array([0.,0.])
 last_scene=-1
 try:
  for frame in range(DURATION*FPS):
   time=frame/FPS
   scene=min(int(time/4.4),4)
   local=time-scene*4.4
   hero,heading,desc,_=scenes[scene]
   cap=caps[scene]
   cap.set(cv2.CAP_PROP_POS_MSEC,(.7+local)*1000)
   ok,bgr=cap.read()
   if not ok: raise RuntimeError(f'Missing video frame at {time}')
   gray=cv2.cvtColor(bgr,cv2.COLOR_BGR2GRAY)
   if scene!=last_scene:
    mask=np.zeros_like(gray); mask[300:720,190:550]=255
    points=cv2.goodFeaturesToTrack(gray,maxCorners=90,qualityLevel=.01,minDistance=9,mask=mask)
    previous_gray=gray
    track=np.array([0.,0.])
    last_scene=scene
   elif points is not None and len(points)>8:
    nxt,status,_=cv2.calcOpticalFlowPyrLK(previous_gray,gray,points,None)
    if nxt is not None:
     good=status.ravel()==1
     if good.sum()>5:
      delta=np.median((nxt-points).reshape(-1,2)[good],axis=0)
      track=np.clip(track+delta,[-45,-45],[45,45])
      points=nxt[good].reshape(-1,1,2)
    previous_gray=gray
   img=texture.copy()
   d=ImageDraw.Draw(img)
   img.alpha_composite(logo,(58,43))
   d.line((58,94,1220,94),fill=(77,70,73,255),width=1)
   incoming=ease(local/.65)
   x=int(61+(1-incoming)*-55)
   d.text((x,151),heading,font=fonts[28],fill=(239,83,91,255))
   d.text((x,199),hero,font=fonts[65] if len(hero)>11 else fonts[94],fill=(246,243,239,255))
   d.text((x,335),desc,font=fonts[28],fill=(209,204,203,255))
   d.line((62,410,178+130*ease(local/3),410),fill=(213,26,43,255),width=4)
   d.text((62,581),f'0{scene+1}  /  05',font=fonts[23],fill=(155,150,150,255))
   for j in range(5):
    rounded(d,(62+j*50,628,99+j*50,633),(220,36,48,255) if j<=scene else (65,60,62,255),2)
   rgb=cv2.cvtColor(bgr,cv2.COLOR_BGR2RGB)
   portrait=Image.fromarray(rgb)
   portrait=ImageOps.fit(portrait,(412,602),Image.Resampling.LANCZOS)
   mask=Image.new('L',(412,602)); ImageDraw.Draw(mask).rounded_rectangle((0,0,411,601),radius=22,fill=255)
   px=int(805+(1-incoming)*80); py=58
   img.paste(portrait,(px,py),mask)
   d=ImageDraw.Draw(img)
   d.rounded_rectangle((px,py,px+411,py+601),radius=22,outline=(150,135,132,180),width=2)
   tx=px+31+int(track[0]*.35); ty=py+453+int(track[1]*.35)
   rounded(d,(tx,ty,tx+170,ty+43),(15,15,17,230),10,outline=(204,56,67,255))
   d.ellipse((tx+12,ty+17,tx+20,ty+25),fill=(235,53,65,255))
   d.text((tx+31,ty+12),'EDIT IN MOTION',font=small,fill=(244,239,236,255))
   if scene==1:
    for j in range(3):
     dx=35*j
     rounded(d,(550+dx,488-j*7,576+dx,540-j*7),(206,22,39,255),5)
   if scene==3:
    for j in range(23):
     height=10+36*abs(math.sin(j*.7+time*4))
     d.line((520+j*9,490-height/2,520+j*9,490+height/2),fill=(224,62,72,255),width=4)
   if scene==4:
    for j in range(3):
     d.ellipse((570+j*53,469,602+j*53,501),outline=(225,62,75,255),width=3)
   if local<.27 and scene:
    transition=int(255*(1-local/.27))
    veil=Image.new('RGBA',(W,H),(15,14,16,transition))
    img=Image.alpha_composite(img,veil)
   proc.stdin.write(img.convert('RGB').tobytes())
 finally:
  proc.stdin.close()
  for c in caps: c.release()
  ret=proc.wait()
 if ret: raise RuntimeError('Video render failed')

def mux():
 graph=['[1:a]volume=1.15,atrim=0:24,afade=t=out:st=22.5:d=1.5[bed]']
 for i,ms in enumerate((0,4400,8800,13200,17600)):
  graph.append(f'[{i+2}:a]volume=0.3,adelay={ms}:all=1[t{i}]')
 graph.append('[bed][t0][t1][t2][t3][t4]amix=inputs=6:normalize=0,alimiter=limit=0.84:level=false[mix]')
 args=['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(HERE/'picture.mp4'),'-i',str(music)]
 for _ in range(5): args+=['-i',str(taps)]
 args+=['-filter_complex',';'.join(graph),'-map','0:v','-map','[mix]','-c:v','copy','-c:a','aac','-b:a','192k','-t','24','-movflags','+faststart',str(HERE/'edicut-editing-styles-draft.mp4')]
 subprocess.run(args,check=True)
if __name__=='__main__':
 make()
 mux()
