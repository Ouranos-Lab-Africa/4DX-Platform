# Films lessons: film.py <site folder on :8099> <out folder> lesson,lesson
import sys,json,subprocess,os,time
from playwright.sync_api import sync_playwright
S,O=sys.argv[1:3]
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page(viewport={'width':1920,'height':1080},device_scale_factor=2/3)
    for k in sys.argv[3].split(','):
        if os.path.exists(f'{O}/{k}.mp4'): continue
        t=time.time(); pg.goto(f'http://127.0.0.1:8099/lf.html?l={k}'); end=pg.evaluate('ready'); n=round(end*30)
        f=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','-','-i',f'{S}/L/{k}.mix.wav','-vf','scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int+full_chroma_inp,format=yuv420p','-c:v','libx264','-crf','26','-preset','medium','-tune','animation','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','aac','-b:a','80k','-shortest','-movflags','+faststart',f'{O}/{k}.tmp.mp4'],stdin=subprocess.PIPE)
        for i in range(n): pg.evaluate('t=>seek(t)',i/30); f.stdin.write(pg.screenshot(type='jpeg',quality=92))
        f.stdin.close(); assert f.wait()==0; os.rename(f'{O}/{k}.tmp.mp4',f'{O}/{k}.mp4')
        subprocess.run(['ffmpeg','-y','-loglevel','error','-ss',str(json.load(open(f'{S}/L/{k}.json'))['marks']['show']-.6),'-i',f'{O}/{k}.mp4','-frames:v','1','-q:v','4','-vf','scale=640:-1',f'{O}/{k}.jpg'],check=True)
        print(k,n,round(time.time()-t),os.path.getsize(f'{O}/{k}.mp4')//1024,'KB',flush=True)
