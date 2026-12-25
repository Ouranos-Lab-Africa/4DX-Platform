# Music and little sounds for each lesson, mixed under the voices. sound.py <dir> [lesson,lesson]
import sys,json,glob,numpy as np,soundfile as sf
from scipy.signal import butter,sosfilt,fftconvolve,resample_poly
D=sys.argv[1]; ks=sys.argv[2].split(',') if len(sys.argv)>2 else [f.split('/')[-1][:-5] for f in sorted(glob.glob(D+'/*.json'))]
SR=44100; f=lambda m:440*2**((m-69)/12); T=lambda d:np.arange(int(d*SR))/SR
filt=lambda x,c,k='low',o=2:sosfilt(butter(o,c,k,fs=SR,output='sos'),x)
rng=np.random.default_rng(4)
def marimba(m,d=.7): t=T(d); w=f(m)*2*np.pi*t; return (np.sin(w)*np.exp(-t*6)+.35*np.sin(w*3.93)*np.exp(-t*16)+.12*np.sin(w*9.6)*np.exp(-t*40))*np.minimum(1,t*600)
def pluck(m,d=.6): t=T(d); w=f(m)*2*np.pi*t; return .8*sum(np.sin(w*h)/h*np.exp(-t*(4+h*4)) for h in range(1,7))*np.minimum(1,t*400)
def bell(m,d=1.1): t=T(d); w=f(m+12)*2*np.pi*t; return .6*(np.sin(w)*np.exp(-t*4)+.4*np.sin(w*2.76)*np.exp(-t*9)+.2*np.sin(w*5.4)*np.exp(-t*18))*np.minimum(1,t*600)
def keys(m,d=.8): t=T(d); w=f(m)*2*np.pi*t; return .9*np.sin(w+1.3*np.exp(-t*5)*np.sin(w))*np.exp(-t*4)*np.minimum(1,t*300)
def pad(ms,d): t=T(d); return filt(sum(np.sin(2*np.pi*f(m)*(1+e)*t+p)+.3*np.sin(4*np.pi*f(m)*(1+e)*t) for m in ms for e,p in((-.0022,0),(.0025,1.3))),1400)*np.minimum(1,t/.3)*np.minimum(1,(d-t)/.3)/len(ms)
def bass(m,d): t=T(d); w=2*np.pi*f(m)*t; return np.tanh(1.6*(np.sin(w)+.25*np.sin(2*w)))*np.minimum(1,t*200)*np.exp(-t*2.2)*np.minimum(1,(d-t)*60)
kick=(lambda t:np.sin(2*np.pi*np.cumsum(48+110*np.exp(-t*38))/SR)*np.exp(-t*9))(T(.35))
def shaker(d=.07): t=T(d); return filt(rng.normal(size=len(t)),6500,'high')*np.sin(np.pi*np.minimum(1,t/d))**1.5
snap=(lambda t:filt(filt(rng.normal(size=len(t)),1500,'high'),6000)*np.exp(-t*38))(T(.16))
rim=(lambda t:np.sin(2*np.pi*1700*t)*np.exp(-t*90))(T(.06))
click=(lambda t:(np.sin(2*np.pi*2300*t)*np.exp(-t*260)+.6*np.sin(2*np.pi*900*t)*np.exp(-t*120)))(T(.05))
def blip(a,b,d=.13): t=T(d); return np.sin(2*np.pi*np.cumsum(a+(b-a)*t/d)/SR)*np.sin(np.pi*t/d)**.7
def woosh(d=.45): t=T(d); n=rng.normal(size=len(t)); return (filt(n,900)*(1-t/d)+filt(n,3800,'high')*.5*t/d)*np.sin(np.pi*t/d)**2
PROG=[[([0,4,7,11],-24+5-5),([-3,0,4,7],-27),([-7+2,0,5,9],-19),([-5,-1,2,7],-17)],   # I vi IV V
 [([-5+2,0,5,9],-19),([-5,0,4,7],-24),([-3,2,5,9],-22),([-5,-1,2,7],-17)],             # IV I ii V
 [([-3,0,4,7],-27),([-3,0,5,9],-19),([-5,0,4,7],-24),([-5,-1,2,7],-17)],               # vi IV I V
 [([0,4,7,9],-24),([2,5,9,12],-22),([0,5,9,12],-19),([0,4,7,12],-24)]]                 # I ii IV I
PAT=[[0,3,6,8,10,11,14],[0,2,4,7,8,12,14],[0,3,4,6,9,11,12],[2,4,6,10,12,14],[0,4,6,7,10,12,15]]
INS=[marimba,pluck,keys,bell]
for k in ks:
    J=json.load(open(f'{D}/{k}.json')); M=J['marks']; i=J['i']; END=J['end']; bpm=[104,112,96,118,100,108,122][i%7]; B=60/bpm; BAR=4*B; key=60+[5,0,2,7,-2,3,4,-3,1][i%9]; pr=PROG[i%4]; pat=PAT[(i*2+1)%5]; ins=INS[(i*3)%4]; ins2=INS[(i*3+1)%4]
    N=int((END+.2)*SR); L,R,wet,dr,fx=(np.zeros(N) for _ in range(5))
    def add(b,x,t,g=1):
        a=int(t*SR)
        if 0<=a<N: x=x[:N-a]; b[a:a+len(x)]+=x*g
    for b in range(int(END/BAR)+1):
        t0=b*BAR; s='idea' if t0<M['show']-.2 else 'show' if t0<M['remember']-.3 else 'end'
        ch,bs=pr[b%4]; ch=[key+c for c in ch]
        if t0>END-1.6: break
        add(wet,pad(ch,BAR+.3),t0,.13)
        busy=1 if s!='show' else .5; arp=[ch[0],ch[2],ch[3],ch[1]+12,ch[2],ch[3],ch[1]+12]
        for n,p in enumerate(pat):
            m=arp[(n+(b%2)*3)%7]; I=ins if (b//4)%2==0 or s=='end' else ins2
            add(L if n%2 else R,I(m),t0+p*B/4,.27*busy); add(R if n%2 else L,I(m),t0+p*B/4,.14*busy); add(wet,I(m)*.3,t0+p*B/4,.3)
        if b>0:
            for p,d in((0,.8),(6,.5),(10,.6)): add(dr,bass(key+bs+(12 if key+bs<36 else 0),B*d*2),t0+p*B/4,.3)
            if s=='show': continue   # quiet while there's something to learn
            for p in range(16): add(dr,shaker(),t0+p*B/4+(.012 if p%2 else 0),[.07,.03,.09,.03][p%4])
            for p in (0,4,8,12): add(dr,kick,t0+p*B/4,.55)
            for p in (4,12): add(dr,snap,t0+p*B/4,.35)
    # sounds that go with the picture
    add(fx,blip(300,700),.05,.25)
    for t in (M['show'],M['remember']): add(fx,woosh(),t-.12,.5)
    for s in J['steps']:
        if s['click']: add(fx,click,s['click'],.55); add(fx,blip(500,820,.09),s['click']+.05,.13)
    for n,m in enumerate((67,72,76,79,84)): add(fx,ins(key-60+m),J['lines'][-1]['b']+.1+n*.09,.3)
    ir=rng.normal(size=int(1.1*SR))*np.exp(-np.arange(int(1.1*SR))/SR*5); ir=filt(ir,3200); ir/=np.sqrt((ir**2).sum())
    w=fftconvolve(wet+.25*(L+R),ir)[:N]*.5+wet*.8
    v,sr=sf.read(f'{D}/{k}.wav'); v=v if v.ndim==1 else v.mean(1); v=resample_poly(v,SR,sr); v=np.pad(v,(0,max(0,N-len(v))))[:N]
    e=np.sqrt(filt(v**2,6,'low',1).clip(0)); duck=1/(1+(e/.02)**1.2*.9); duck=filt(duck,4,'low',1).clip(.38,1); vr=np.sqrt((v[np.abs(v)>.02]**2).mean()); v*=.15/vr
    mus=np.stack([L+w+dr,R+np.roll(w,220)+dr],1); mus*=.075/np.sqrt((mus**2).mean()); fade=np.minimum(1,(N-np.arange(N))/SR/1.1)[:,None]
    out=v[:,None]+mus*duck[:,None]*fade*np.where(np.arange(N)/SR<M['show'],1,.85)[:,None]+fx[:,None]*.33
    out=np.tanh(out*1.15)/1.05; out*=min(1,.93/np.abs(out).max()); sf.write(f'{D}/{k}.mix.wav',out,SR); print(k,round(END,1),bpm,flush=True)
