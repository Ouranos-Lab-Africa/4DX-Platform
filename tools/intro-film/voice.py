# Puts the first video's voices on a timeline. voice.py <folder with n1.wav ... chioma.wav>
# The readings were acted by Speko (google-tts gemini-3.8-flash-tts), each with its own accent: Ada = Sulafat (American), Amaka = Leda and Tunde = Achird (British), Ngozi = Aoede (French), Chioma = Laomedeia (Italian), Bola = Puck (Akwa Ibom).
# lines.json holds what each says. Writes voice.wav, cues.json, intro.vtt.
import sys,json,os,numpy as np,soundfile as sf
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+'/..'); from cut import cut
D=sys.argv[1]; L=json.load(open(H+'/lines.json')); V={}; T={}; W={}; SR=24000
for f,ls in L.items():
    o,sr=cut(f'{D}/{f}.wav',[t for _,t in ls]); assert sr==SR; allv=np.concatenate([x for x,_ in o]); g=.11/np.sqrt((allv[np.abs(allv)>.01]**2).mean())
    for (k,t),(x,h) in zip(ls,o): V[k]=x*g; T[k]=t; W[k]=f
# (key, pause after). '+' in front: starts together with the line before it, a little later (seconds).
S=[('what',[('is',.35),('app',.5),('three',.3),('qa',.35),('qb',.35),('qc',.7)]),
('whirl',[('busy',.15),('cC',-.35),('cT',-.6),('cB',-.9),('cN',.1),('msgs',.5),('waits',.8)]),
('fit',[('fit',.35),('goalis',.45),('wake',.3),('push20',.3),('steps',.4),('work',.45),('count',.5),('friend',.25),('how',.2),('six',.35),('talk',.7)]),
('title',[('this',.4),('t1',.35),('t2',.35),('t3',.35),('t4',.5),('name',.8)]),
('goal',[('meetA',.15),('hiA',.5),('one',.45),('eight',.8)]),
('week',[('two',.3),('ask',.4),('boxes',.45),('link',.4),('next',.7)]),
('app',[('open',.4),('from',.3),('own',.4),('press',.8),('up',.35),('told0',.7)]),
('stuck',[('cant',.45),('told',.3),('askN',.35),('ans',.25),('thx',.25),('sorted',.9)]),
('score',[('three3',.4),('green',.35),('amber',.35),('red',.25),('canhelp',.8)]),
('meet',[('four',.45),('q1',.25),('a1',.4),('q2',.25),('me',.45),('q3',.8)]),
('end',[('small',.35),('doors',.05),('yayA',-9),('yayB',-9),('yayC',-9),('yayT',-9),('yayN',.9)]),
('you',[('r0',.4),('r1',.35),('r2',.35),('r3',.5),('r4',.6),('try',2.4)])]
t=.3; cues={}; scenes=[]; clips=[]; caps=[]
for name,ls in S:
    if scenes: t+=.15
    scenes.append([name,round(t,3)]); u=t+(.35 if scenes[1:] else .3); top=u
    for k,gap in ls:
        x=V[k]; d=len(x)/SR; cues[k]=[round(u,3),round(u+d,3)]; clips.append((u,x*(.8 if k in('cC','cT','cB','cN') else .62 if k.startswith('yay') else 1)))
        if not(k.startswith('yay') and k!='yayA') : caps.append((u,u+d,T[k],W[k]))
        top=max(top,u+d); u=u+.12 if gap==-9 else u+d+gap
        if gap>0: u=max(u,top+gap if gap>=.25 else u)
    t=u
END=round(t+.2,3); mix=np.zeros(int((END+1)*SR))
for u,x in clips: i=int(u*SR); mix[i:i+len(x)]+=x
sf.write('voice.wav',mix.clip(-.98,.98),SR); json.dump({'cues':cues,'scenes':scenes,'end':END},open('cues.json','w'))
f=lambda x:'%02d:%02d:%06.3f'%(x//3600,x%3600//60,x%60); N=dict(amaka='Amaka',ngozi='Ngozi',tunde='Tunde',bola='Bola',chioma='Chioma'); caps.sort(key=lambda c:c[0])
open('intro.vtt','w').write('WEBVTT\n\n'+'\n'.join(f'{f(a)} --> {f(max(a+.5,min(b+.3,caps[i+1][0])) if i+1<len(caps) else b+.3)}\n{N[w]+": " if w in N else ""}{c}\n' for i,(a,b,c,w) in enumerate(caps)))
print(END,scenes,round(float(np.abs(mix).max()),2))
