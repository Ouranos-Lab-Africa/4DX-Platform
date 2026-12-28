# Puts each lesson's acted voices on a timeline. voice.py <folder with the readings> <out> <scenes.json> [lesson,lesson]
# The readings were acted by Speko (google-tts gemini-3.8-flash-tts), two lessons to a file (look-bell.wav ...), or one (people.wav). The accent changes from video to video:
#   American (Sulafat): look bell give meeting comment close    British (Autonoe): finish split goal link guest people    French (Aoede): add progress approve start given addmember sortpeople
#   Italian (Laomedeia): stuck check team change retarget newpass    Spanish (Zephyr): extra target undo join reset theme    German (Erinome): result person restore org role repeat    Akwa Ibom (Kore): help late leaves months find
# Tobi's jokes are in tobi1.wav ... (which lessons: tobi.json): 1 and 5 British, 2 Italian, 3 and 6 American, 4 French.
# Writes <out>/<lesson>.wav and .json (who says what, when) and .vtt captions.
import json,sys,os,glob,numpy as np,soundfile as sf
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+'/..'); from cut import cut
D,out,scenes=sys.argv[1],sys.argv[2],json.load(open(sys.argv[3])); S=json.load(open(H+'/script.json')); only=sys.argv[4].split(',') if len(sys.argv)>4 else list(S); SR=24000
tx=lambda x:x[0] if isinstance(x,list) else x
def level(o): a=np.concatenate([x for x,_ in o]); return .105/np.sqrt((a[np.abs(a)>.01]**2).mean())
allT=[(k,tx(q)[3:]) for k,L in S.items() for q in L['idea']+[q for s in L['steps'] if s for q in s] if tx(q).startswith('T: ')]
# Which of Tobi's jokes are in which file
order=json.load(open(H+'/tobi.json')); V={}
def keep(o,names,texts,f):
    g=level(o)
    for n,t,(x,h) in zip(names,texts,o):
        V[n]=x*g
        if h<.75: print('  check',f,n,repr(t),round(h,2),f'{len(x)/SR:.1f}s')
for f,keys in order.items():
    if not set(only)&set(keys): continue
    ls=[(k,t) for k,t in allT if k in keys]; ls.sort(key=lambda z:keys.index(z[0])); o,_=cut(f'{D}/{f}.wav',[t for _,t in ls]); keep(o,[(k,'T',t) for k,t in ls],[t for _,t in ls],f)
def ada(L): return L['open']+[x for x in L['idea'] if not x.startswith('T: ')]+([L['bridge']] if 'bridge' in L else [])+[tx(q) for s in L['steps'] if s for q in s if not tx(q).startswith('T: ')]+['Remember. '+L['remember'],'Now, you try!']
for f in sorted(x for x in glob.glob(D+'/*.wav') if 'tobi' not in x):
    ks=os.path.basename(f)[:-4].split('-')
    if not set(only)&set(ks): continue
    ls=[(k,t) for k in ks for t in ada(S[k])]; o,_=cut(f,[t for _,t in ls]); keep(o,[(k,'A',t) for k,t in ls],[t for _,t in ls],os.path.basename(f))
for idx,key in enumerate(S):
    if key not in only: continue
    L,sc=S[key],scenes[key]; t=.25; lines=[]; clips=[]; marks={}
    def line(text,part,step=None,focus=None,gap=.3):
        global t
        who='T' if text.startswith('T: ') else 'A'; text=text[3:] if who=='T' else text
        a=V[(key,who,text)]; lines.append(dict(who=who,text=text,a=round(t,3),b=round(t+len(a)/SR,3),part=part,step=step,focus=focus)); clips.append((t,a)); t+=len(a)/SR+gap
    # First, what this lesson is for. The title is on the screen. Then a little story, and the line that ties it to 4DX.
    for x in L['open']: line(x,'open',gap=.3)
    t+=.2; marks['idea']=round(t,3); t+=.25
    for i,x in enumerate(L['idea']):
        nxt=L['idea'][i+1] if i+1<len(L['idea']) else ''
        line(x,'idea',gap=.12 if x.startswith('T: ') or nxt.startswith('T: ') else .32)
    if L.get('bridge'): line(L['bridge'],'bridge')
    t+=.2; marks['show']=round(t,3); steps=[]
    t+=.45
    # A step with no words stays out of the film: it's for the practice.
    use=[i for i,s in enumerate(L['steps']) if s]
    for i,st in enumerate(L['steps'][n] for n in use):
        at=t if i else marks['show']; st=[[x,None] if isinstance(x,str) else x for x in st]
        # What Tobi says never carries the press: Ada's last line does.
        for n,(x,f) in enumerate(st): line(x,'show',i,f,gap=.15 if n+1<len(st) else .1)
        press='data-press' in sc['screens'][use[i]] and i+1<len(use); click=t+.25 if press else None
        t=(click+.7) if press else t+.5
        steps.append(dict(at=round(steps[-1]['next'] if steps else at,3),click=click and round(click,3),next=round(click+.04 if press else t-.3,3)))
    t+=.25; marks['remember']=round(t,3); t+=.3; line('Remember. '+L['remember'],'remember',gap=.35); line('Now, you try!','remember'); end=round(t+1.4,2)
    mix=np.zeros(int((end+.1)*SR),np.float32)
    for u,a in clips: i=int(u*SR); mix[i:i+len(a)]+=a
    env=[round(float(np.sqrt((mix[int(f/30*SR):int((f+1)/30*SR)]**2).mean())),3) for f in range(int(end*30))]
    sf.write(f'{out}/{key}.wav',mix,SR); json.dump(dict(key=key,i=idx,lines=lines,steps=steps,use=use,marks=marks,end=end,env=env,remember=L['remember']),open(f'{out}/{key}.json','w'))
    f=lambda x:'%02d:%06.3f'%(x//60,x%60)
    open(f'{out}/{key}.vtt','w').write('WEBVTT\n\n'+'\n'.join(f"{f(l['a'])} --> {f(min(l['b']+.15,lines[n+1]['a'] if n+1<len(lines) else 1e9))}\n{'<i>'+l['text']+'</i>' if l['who']=='T' else l['text']}\n" for n,l in enumerate(lines)))
    print(key,end,flush=True)
