# Puts free music (../music) and a few small sounds under the voices. Reads cues.json and voice.wav, writes mix.wav.
import os,json,subprocess,numpy as np,soundfile as sf
from scipy.signal import butter,sosfilt,sosfiltfilt,resample_poly
H=os.path.dirname(os.path.abspath(__file__)); J=json.load(open('cues.json')); C=J['cues']; SC=dict(J['scenes']); END=J['end']; SR=44100; N=int(END*SR)
def load(n):
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',f'{H}/../music/{n}.mp3','-ac','2','-ar',str(SR),'_m.wav'],check=True); x,_=sf.read('_m.wav'); os.remove('_m.wav'); return x
def level(x,w=6):  # evens out the quiet and loud parts of a song, slowly
    e=np.sqrt(sosfiltfilt(butter(1,1/w,fs=100,output='sos'),(x**2).mean(1)[:len(x)//441*441].reshape(-1,441).mean(1)).clip(1e-7)); g=np.interp(np.arange(len(x)),np.arange(len(e))*441,(.1/e.clip(.012))**.75*1); return x*g[:,None]
W=level(load('Happy_Whistling_Ukulele')); A=level(load('Advertime')); V=level(load('Funshine')); seg=lambda x,a,d:x[int(a*SR):int((a+d)*SR)]
bed=np.zeros((N,2)); d=C['doors'][1]-1.75
def lay(x,t,g=1,fi=.05,fo=.8):
    i=int(t*SR); x=x[:N-i].copy(); a,b=int(fi*SR),min(len(x),int(fo*SR)); x[:a]*=np.linspace(0,1,a)[:,None]; x[-b:]*=np.linspace(1,0,b)[:,None]; bed[i:i+len(x)]+=x*g
start=next(k for k in range(0,len(W),441) if np.abs(W[k:k+441]).max()>.03)/SR
wt=C['waits'][0]; lay(seg(W,start,wt-.2+.5),0,1,.02,1.1)                      # the song starts, and stops when the big thing waits
f0=SC['fit']+.05; g0=SC['goal']; lay(seg(W,start+wt,g0-f0+.6),f0,1,.6,1)                         # and comes back with the story
a0=next(k for k in range(0,len(A),441) if np.abs(A[k:k+441]).max()>.03)/SR
lay(seg(A,a0,d-g0+.4),g0,1,.3,.5)                                              # a second song, when we go to work
k=int(np.argmax([np.sqrt((V[int(s*SR):int((s+8)*SR)]**2).mean()) for s in range(20,100)]))+20
lay(seg(V,k,END-d+.02),d,1.15,.03,3)                                           # the bank opens
v,vr=sf.read('voice.wav'); v=resample_poly(v,147,80); v=np.pad(v,(0,max(0,N-len(v))))[:N]
e=np.sqrt(sosfilt(butter(1,5,fs=SR,output='sos'),v**2).clip(0)); on=np.clip(e/.03,0,1); on=sosfiltfilt(butter(1,1.6,fs=SR,output='sos'),on).clip(0,1); duck=1-.62*on
sh=np.zeros(N); T=lambda x:np.arange(int(x*SR))/SR
def add(x,t,g): i=int(t*SR); x=x[:N-i]; sh[i:i+len(x)]+=x*g
tick=(lambda t:np.sin(2*np.pi*1900*t)*np.exp(-t*240)+.5*np.sin(2*np.pi*760*t)*np.exp(-t*110))(T(.06)); f=lambda m:440*2**((m-69)/12)
ding=lambda *ms:sum(np.pad(np.sin(2*np.pi*f(m)*T(.9))*np.exp(-T(.9)*5.5),(int(i*.08*SR),int((3-i)*.08*SR))) for i,m in enumerate(ms))
clock=(lambda t:np.sin(2*np.pi*1100*t)*np.exp(-t*70))(T(.08))
for i in range(int((SC['fit']-wt-.4)/.7)): add(clock,wt+.2+i*.7,.10+.02*(i%2))   # a clock, while it waits
pr=C['press'][1]-.3; sk=C['cant'][0]+.6*(C['cant'][1]-C['cant'][0]); so=C['ans'][1]+.15
for t in(pr,sk-.95,sk,C['cant'][1]-.55,so,C['try'][1]+.5): add(tick,t,.35)
add(ding(77,81),pr+.45,.10); add(ding(84,89,84),C['told'][0]+.45,.09); add(ding(77,81,84),so+.2,.09); add(ding(77,81,84),C['link'][1]-.6,.09)
rm=lambda x:np.sqrt((x**2).mean()); vg=.12/rm(v[np.abs(v)>.01]); mg=.062/rm(bed[int(SC['goal']*SR):int(SC['end']*SR)])
out=np.stack([v*vg+sh]*2,1)+bed*mg*duck[:,None]; q=int(1.8*SR); out[-q:]*=np.linspace(1,0,q)[:,None]; out=np.tanh(out*1.15)/1.05; out*=min(1,.95/np.abs(out).max()); sf.write('mix.wav',out,SR)
print('end',END,'voice over music dB',round(20*np.log10(rm(v[on>.8]*vg)/rm((bed*mg*duck[:,None])[on>.8])),1),'party from',k)
