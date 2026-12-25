# Speaks every lesson. Ada teaches, Tobi interrupts. Writes <out>/<lesson>.wav and .json (who says what, when) and .vtt captions.
import json,sys,re,numpy as np,soundfile as sf
from kokoro_onnx import Kokoro
out,scenes=sys.argv[1],json.load(open(sys.argv[2])); S=json.load(open('script.json')); only=sys.argv[3].split(',') if len(sys.argv)>3 else list(S)
k=Kokoro('/tmp/film/kokoro-v1.0.onnx','/tmp/film/voices-v1.0.bin'); SR=24000
def say(text,who):
    a,_=k.create(text.replace('4DX','four D X'),voice='af_heart' if who=='A' else 'am_puck',speed=1.06 if who=='A' else 1.12,lang='en-us')
    n=np.where(np.abs(a)>.01)[0]; a=a[max(0,n[0]-300):n[-1]+1400]; return a*(.105/np.sqrt((a[np.abs(a)>.01]**2).mean()))
for idx,key in enumerate(S):
    if key not in only: continue
    L,sc=S[key],scenes[key]; t=.25; lines=[]; clips=[]; marks={}
    def line(text,part,step=None,focus=None,gap=.24):
        global t
        who='T' if text.startswith('T: ') else 'A'; text=text[3:] if who=='T' else text
        a=say(text,who); lines.append(dict(who=who,text=text,a=round(t,3),b=round(t+len(a)/SR,3),part=part,step=step,focus=focus)); clips.append((t,a)); t+=len(a)/SR+gap
    marks['idea']=0
    for i,x in enumerate(L['idea']):
        nxt=L['idea'][i+1] if i+1<len(L['idea']) else ''
        line(x,'idea',gap=.12 if x.startswith('T: ') or nxt.startswith('T: ') else .3)
    t+=.25; marks['show']=round(t,3); steps=[]
    t+=.45
    # A step with no words stays out of the film: it's for the practice.
    use=[i for i,s in enumerate(L['steps']) if s]
    for i,st in enumerate(L['steps'][n] for n in use):
        at=t if i else marks['show']; st=[[x,None] if isinstance(x,str) else x for x in st]
        # What Tobi says never carries the press: Ada's last line does.
        for n,(x,f) in enumerate(st): line(x,'show',i,f,gap=.16 if n+1<len(st) else .1)
        press='data-press' in sc['screens'][use[i]] and i+1<len(use); click=t+.22 if press else None
        t=(click+.5) if press else t+.35
        steps.append(dict(at=round(steps[-1]['next'] if steps else at,3),click=click and round(click,3),next=round(click+.04 if press else t-.3,3)))
    t+=.3; marks['remember']=round(t,3); t+=.3; line('Remember. '+L['remember'],'remember',gap=.35); line('Now, you try.','remember'); end=round(t+1.0,2)
    mix=np.zeros(int((end+.1)*SR),np.float32)
    for u,a in clips: i=int(u*SR); mix[i:i+len(a)]+=a
    env=[round(float(np.sqrt((mix[int(f/30*SR):int((f+1)/30*SR)]**2).mean())),3) for f in range(int(end*30))]
    sf.write(f'{out}/{key}.wav',mix,SR); json.dump(dict(key=key,i=idx,lines=lines,steps=steps,use=use,marks=marks,end=end,env=env,remember=L['remember']),open(f'{out}/{key}.json','w'))
    f=lambda x:'%02d:%06.3f'%(x//60,x%60)
    open(f'{out}/{key}.vtt','w').write('WEBVTT\n\n'+'\n'.join(f"{f(l['a'])} --> {f(min(l['b']+.15,lines[n+1]['a'] if n+1<len(lines) else 1e9))}\n{'<i>'+l['text']+'</i>' if l['who']=='T' else l['text']}\n" for n,l in enumerate(lines)))
    print(key,end,flush=True)
