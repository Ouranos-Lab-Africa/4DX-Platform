# Puts free music (../music) and a few small sounds under each lesson's voices. sound.py <dir> [lesson,lesson]
import sys,os,json,glob,subprocess,numpy as np,soundfile as sf
from scipy.signal import butter,sosfilt,sosfiltfilt,resample_poly
H=os.path.dirname(os.path.abspath(__file__)); D=sys.argv[1]; ks=sys.argv[2].split(',') if len(sys.argv)>2 else [f.split('/')[-1][:-5] for f in sorted(glob.glob(D+'/*.json'))]; SR=44100
def load(n):
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',f'{H}/../music/{n}.mp3','-ac','2','-ar',str(SR),'/tmp/_m.wav'],check=True); x,_=sf.read('/tmp/_m.wav')
    e=np.sqrt(sosfiltfilt(butter(1,1/6,fs=100,output='sos'),(x**2).mean(1)[:len(x)//441*441].reshape(-1,441).mean(1)).clip(1e-7)); return x*np.interp(np.arange(len(x)),np.arange(len(e))*441,(.1/e.clip(.012))**.75)[:,None]
# Good places to start in each song: just before a loud hit, away from the ends.
SONGS=[]
for n in('Happy_Whistling_Ukulele','Advertime','Funshine'):
    x=load(n); e=np.sqrt((x**2).mean(1)[:len(x)//441*441].reshape(-1,441).mean(1)); up=np.maximum(0,np.diff(e,prepend=e[0])); T=len(x)/SR; pts=[]
    for w in np.linspace(3,T-62,7): i=int(w*100); pts.append((i+int(np.argmax(up[i:i+350]))-1)/100)
    SONGS.append((x,pts))
rm=lambda x:np.sqrt((x**2).mean()); f=lambda m:440*2**((m-69)/12); T=lambda d:np.arange(int(d*SR))/SR
tick=(lambda t:np.sin(2*np.pi*1900*t)*np.exp(-t*240)+.5*np.sin(2*np.pi*760*t)*np.exp(-t*110))(T(.06))
for k in ks:
    J=json.load(open(f'{D}/{k}.json')); M=J['marks']; i=J['i']; END=J['end']; N=int(END*SR)
    x,pts=SONGS[i%3]; s=pts[(i//3)%7]; bed=x[int(s*SR):int(s*SR)+N].copy(); bed=np.pad(bed,((0,N-len(bed)),(0,0)))
    v,sr=sf.read(f'{D}/{k}.wav'); v=resample_poly(v,147,80); v=np.pad(v,(0,max(0,N-len(v))))[:N]
    e=np.sqrt(sosfilt(butter(1,5,fs=SR,output='sos'),v**2).clip(0)); on=sosfiltfilt(butter(1,1.6,fs=SR,output='sos'),np.clip(e/.03,0,1)).clip(0,1)
    # Quieter while there's something to learn, up again at the end.
    t=np.arange(N)/SR; part=np.interp(t,[0,M['show']-.6,M['show']+.6,M['remember']-.5,M['remember']+.4,END],[1,1,.55,.55,1,1.15]); g=(1-.62*on)*part
    sh=np.zeros(N)
    for st in J['steps']:
        if st['click']: a=int(st['click']*SR); sh[a:a+len(tick)]+=tick[:max(0,N-a)]*.35
    vg=.12/rm(v[np.abs(v)>.01]); mg=.066/rm(bed); q=int(1.2*SR)
    out=np.stack([v*vg+sh]*2,1)+bed*mg*g[:,None]; out[:int(.03*SR)]*=np.linspace(0,1,int(.03*SR))[:,None]; out[-q:]*=np.linspace(1,0,q)[:,None]
    out=np.tanh(out*1.15)/1.05; out*=min(1,.95/np.abs(out).max()); sf.write(f'{D}/{k}.mix.wav',out,SR); print(k,END,'song',i%3,s,flush=True)
