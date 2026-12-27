# shot.py <out.png> <seconds...> : a sheet of frames to look at. Run in the folder with cues.json.
import sys,subprocess,time
from playwright.sync_api import sync_playwright
ts=[float(x) for x in sys.argv[2:]]
s=subprocess.Popen(['python3','-m','http.server','8099','-d','.'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1920,'height':1080}); pg.on('pageerror',lambda e:print('ERR',e)); pg.on('console',lambda m:print(m.text) if m.type=='error' else None)
    pg.goto('http://localhost:8099/film.html'); pg.evaluate('ready')
    from PIL import Image,ImageDraw; import io
    c=3; W=Image.new('RGB',(c*640,-(-len(ts)//c)*360))
    for i,t in enumerate(ts):
        pg.evaluate('t=>seek(t)',t); im=Image.open(io.BytesIO(pg.screenshot(type='jpeg',quality=90))).resize((636,358)); ImageDraw.Draw(im).text((4,4),str(t),fill='red'); W.paste(im,(i%c*640,i//c*360))
    W.save(sys.argv[1]); b.close()
s.kill()
