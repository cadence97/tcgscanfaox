# Original TCGScanFaox sound effects, synthesised from scratch (no samples).
import numpy as np, wave, subprocess, os
SR=44100
rng=np.random.default_rng(3)
def t(d): return np.arange(int(SR*d))/SR
def env(x,a=0.005,d=0.4):
    n=len(x); tt=np.arange(n)/SR
    e=np.minimum(1,tt/a)*np.exp(-tt/d); return x*e
def bell(f,d=1.2,amp=1.0,decay=0.5):
    tt=t(d)
    # inharmonic partials give a glassy bell
    parts=[(1,1),(2.01,0.5),(2.76,0.32),(5.4,0.14),(8.9,0.06)]
    s=sum(a*np.sin(2*np.pi*f*m*tt)*np.exp(-tt/(decay/(1+m*0.35))) for m,a in parts)
    return env(s,0.003,decay*1.4)*amp
def noise(d): return rng.standard_normal(int(SR*d))
def lp(x,k):  # one-pole lowpass, k in 0..1 (bigger = brighter)
    y=np.zeros_like(x); a=0
    for i in range(len(x)): a+= k*(x[i]-a); y[i]=a
    return y
def place(buf,s,at):
    i=int(at*SR); e=min(len(buf),i+len(s)); buf[i:e]+=s[:e-i]; return buf
def shimmer(d,start=4000,end=9000,amp=0.25):
    tt=t(d); n=noise(d)
    # band of fast sine sparkles
    out=np.zeros(len(tt))
    for k in range(18):
        f=rng.uniform(start,end); ph=rng.uniform(0,1)
        g=np.exp(-((tt-rng.uniform(0,d))**2)/(2*(0.03+rng.uniform(0,0.05))**2))
        out+=np.sin(2*np.pi*f*tt+ph)*g
    return out*amp/6
def save(name,x,gain=0.9):
    x=x/ (np.max(np.abs(x))+1e-9)*gain
    # gentle fade-out
    f=int(0.02*SR); x[-f:]*=np.linspace(1,0,f)
    pcm=(x*32767).astype(np.int16)
    w=f'/tmp/sfx/{name}.wav'
    with wave.open(w,'wb') as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(SR); wf.writeframes(pcm.tobytes())
    out=f'/home/claude/mtg-scanner/assets/sfx/{name}.mp3'
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',w,'-ac','1','-b:a','64k',out],check=True)
    print(name, os.path.getsize(out))
def note(n): return 440*2**((n-69)/12)

# 1. scan charge: rising filtered whoosh + glassy swell
d=0.7; tt=t(d)
sweep=np.sin(2*np.pi*np.cumsum(np.linspace(300,1400,len(tt)))/SR)*np.linspace(0,1,len(tt))**2*(1-(tt/d)**6)*0.4
wh=lp(noise(d),0.08)*np.sin(np.pi*tt/d)*1.6
save('scan', sweep+wh+shimmer(d,3000,7000,0.15), 0.55)

# 2. reveal (bulk): soft card snap / thup
d=0.18; tt=t(d)
thup=np.sin(2*np.pi*(180-500*tt)*tt)*np.exp(-tt/0.04)
snap=lp(noise(d),0.5)*np.exp(-tt/0.012)*0.6
save('reveal', thup+snap, 0.5)

# 3. rare: two-note chime, C6 -> G6
b=np.zeros(int(SR*1.1))
place(b,bell(note(84),1.0,0.8,0.35),0); place(b,bell(note(91),1.0,1.0,0.45),0.09)
b+=np.pad(shimmer(0.6,5000,9000,0.18),(0,len(b)-int(SR*0.6)))
save('rare', b, 0.75)

# 4. epic: rising arpeggio A5 C#6 E6 A6 with shimmer tail
b=np.zeros(int(SR*1.5))
for i,n in enumerate([81,85,88,93]): place(b,bell(note(n),1.3,0.7+0.1*i,0.45),i*0.075)
place(b,shimmer(1.0,4500,10000,0.3),0.25)
save('epic', b, 0.8)

# 5. legendary: deep gong + major arpeggio + coin jingle
b=np.zeros(int(SR*2.0))
place(b,bell(note(45),2.0,0.9,0.9),0)      # low gong
for i,n in enumerate([76,79,84,88,91]): place(b,bell(note(n),1.4,0.6,0.45),0.05+i*0.07)
for k in range(14):                          # coins
    c=bell(rng.uniform(3200,5200),0.25,0.25,0.05); place(b,c,0.35+rng.uniform(0,0.9))
save('legendary', b, 0.85)

# 6. jackpot: swelling chord + cascading bells + long sparkle
b=np.zeros(int(SR*2.8)); tt=t(2.8)
chord=sum(np.sin(2*np.pi*note(n)*tt)*0.25 for n in [57,64,69,73,76])*np.minimum(1,tt/0.35)*np.exp(-np.maximum(0,tt-0.4)/0.9)
b+=chord
place(b,bell(note(33),2.6,1.0,1.1),0)
for i,n in enumerate([81,84,88,93,96,100,105]): place(b,bell(note(n),1.3,0.55,0.4),0.15+i*0.06)
for i,n in enumerate([105,100,96,93,88]): place(b,bell(note(n),1.0,0.35,0.3),0.75+i*0.09)
place(b,shimmer(1.8,4000,11000,0.35),0.4)
save('jackpot', b, 0.9)

# 7. quest claim: quick ascending sparkle
b=np.zeros(int(SR*0.9))
for i,n in enumerate([88,91,95,100]): place(b,bell(note(n),0.6,0.6,0.22),i*0.05)
save('quest', b, 0.7)

# 8. mana refill (ad reward): warm swell + bloom
d=1.2; tt=t(d)
sw=sum(np.sin(2*np.pi*note(n)*tt) for n in [60,67,72])*np.sin(np.pi*np.minimum(tt/d,1))**2*0.3
b=sw.copy(); place(b,bell(note(84),0.9,0.6,0.35),0.5)
save('mana', b, 0.7)

# 9. ui tap: tiny wooden click
d=0.06; tt=t(d)
save('tap', np.sin(2*np.pi*1900*tt)*np.exp(-tt/0.008)+lp(noise(d),0.6)*np.exp(-tt/0.004)*0.3, 0.35)
