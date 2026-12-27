# render.py <scene numbers> : films those scenes from film.html on port 8099, one mp4 each.
import sys,json,subprocess,os,math
from playwright.sync_api import sync_playwright
J=json.load(open('cues.json')); sc=J['scenes']; FPS=30; tot=round(J['end']*FPS); b=[0]+[math.ceil(s[1]*FPS-1e-6) for s in sc[1:]]+[tot]
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page(viewport={'width':1920,'height':1080}); pg.goto('http://localhost:8099/film.html'); pg.evaluate('ready')
    for i in map(int,sys.argv[1].split(',')):
        f=subprocess.Popen(f'ffmpeg -y -loglevel error -f image2pipe -framerate {FPS} -c:v mjpeg -i - -vf scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int+full_chroma_inp,format=yuv420p -c:v libx264 -crf 21 -preset medium -colorspace bt709 -color_primaries bt709 -color_trc bt709 tmp{i}.mp4',shell=True,stdin=subprocess.PIPE)
        for n in range(b[i],b[i+1]):
            pg.evaluate('t=>seek(t)',n/FPS); f.stdin.write(pg.screenshot(type='jpeg',quality=92))
        f.stdin.close(); assert f.wait()==0; os.rename(f'tmp{i}.mp4',f's{i}.mp4'); print(i,b[i+1]-b[i],flush=True)
