# Cuts one long acted reading into its lines. cut(wav file, [line, line...]) -> [(sound, how well the words match), ...]
# Hears the words with Parakeet (sherpa-onnx, github.com/k2-fsa/sherpa-onnx releases, asr-models), then cuts in the quiet between lines.
import re,os,difflib,numpy as np,soundfile as sf,sherpa_onnx
from scipy.signal import resample_poly
M=os.environ.get('PARAKEET','/tmp/vo/pk'); _r=None
def words(a,sr):
    global _r
    if _r is None: _r=sherpa_onnx.OfflineRecognizer.from_transducer(encoder=M+'/encoder.int8.onnx',decoder=M+'/decoder.int8.onnx',joiner=M+'/joiner.int8.onnx',tokens=M+'/tokens.txt',model_type='nemo_transducer',num_threads=2)
    s=_r.create_stream(); s.accept_waveform(16000,resample_poly(a,16000,sr).astype(np.float32)); _r.decode_stream(s); w=[]
    for t,x in zip(s.result.timestamps,s.result.tokens):
        if x.startswith((' ','▁')) or not w: w.append([x.strip(' ▁'),t])
        else: w[-1][0]+=x
    return w
N=dict(zip('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen'.split(),map(str,range(16)))); N.update(twenty='20')
def toks(s): return [N.get(x,x) for x in re.sub(r"[^a-z0-9 ]",'',re.sub(r'\[.*?\]',' ',s).lower().replace('-',' ').replace('’',"'")).split()]
def tight(x,sr,q,keep=.42):
    # A pause inside a line longer than half a second is shortened.
    fr=int(.02*sr); e=np.array([np.sqrt((x[k:k+fr]**2).mean()) for k in range(0,len(x)-fr,fr)])<q; out=[];k=0;last=0
    while k<len(e):
        if e[k]:
            j=k
            while j<len(e) and e[j]: j+=1
            if (j-k)*.02>keep+.1:
                m=int(keep/2/.02); out.append(x[last:(k+m)*fr]); last=(j-m)*fr
            k=j
        else: k+=1
    return np.concatenate(out+[x[last:]])
def cut(f,lines,pad=(.05,.16)):
    a,sr=sf.read(f); a=a.mean(1) if a.ndim>1 else a; h=[(t,x) for w,x in words(a,sr) for t in toks(w)]
    want=[(t,i) for i,l in enumerate(lines) for t in toks(l)]; m=difflib.SequenceMatcher(None,[t for t,_ in want],[t for t,_ in h],autojunk=False)
    at={}; hit=[0]*len(lines)
    for b in m.get_matching_blocks():
        for k in range(b.size): i=want[b.a+k][1]; at.setdefault(i,[]).append(h[b.b+k][1]); hit[i]+=1
    fr=int(.02*sr); e=np.array([np.sqrt((a[k:k+fr]**2).mean()) for k in range(0,len(a)-fr,fr)]); q=max(.004,e.max()*.018); quiet=e<q
    runs=[];k=0
    while k<len(e):
        if quiet[k]:
            j=k
            while j<len(e) and quiet[j]: j+=1
            runs.append((k*.02,j*.02)); k=j
        else: k+=1
    cuts=[0]
    for i in range(1,len(lines)):
        lo=max(at.get(i-1,[cuts[-1]])); hi=min(at.get(i,[lo+3]))+.12; c=[r for r in runs if r[1]>lo+.05 and r[0]<hi]
        cuts.append(sum(max(c,key=lambda r:r[1]-r[0]))/2 if c else (lo+hi)/2)
    cuts.append(len(a)/sr); out=[]
    for i in range(len(lines)):
        x=a[int(cuts[i]*sr):int(cuts[i+1]*sr)]; ee=np.array([np.sqrt((x[k:k+fr]**2).mean()) for k in range(0,max(1,len(x)-fr),fr)]); on=np.where(ee>q)[0]
        if len(on): x=x[max(0,int(on[0]*fr-pad[0]*sr)):int((on[-1]+1)*fr+pad[1]*sr)]
        x=tight(x,sr,q); n=min(len(x)//2,int(.012*sr)); x=x.copy(); x[:n]*=np.linspace(0,1,n); x[-n:]*=np.linspace(1,0,n)
        out.append((x,hit[i]/max(1,len(toks(lines[i])))))
    return out,sr
