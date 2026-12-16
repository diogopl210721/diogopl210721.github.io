"use strict";
const APP_VER="202612161100";
/* ===== Análise automática de pacotes de multitrack ===== */
const KIND_RULES=[
  ["click",/click|clique|metr[oô]nomo|metronome/i],
  ["guide",/guia|guide|\bcues?\b/i],
  ["pad",/(^|[^a-z])pads?([^a-z]|$)/i],
  ["drums",/bateria|batera|drum|tambor|perc|kick|snare|\btoms?\b|caj[oó]n|shaker|tamb/i],
  ["bass",/bass|baixo|\bsub\b/i],
  ["gtr",/gtr|guit|viol[aã]o|\bag\b|\beg\b|drive|lead gtr/i],
  ["keys",/org[aã]o|organ|piano|keys|teclad|synt|synth|rhodes|wurli|string|cordas|loop|arp|bell/i],
  ["vox",/vocal|voz|vox|\bbv\b|back|coro|choir/i]];
function detectKind(name){for(const [k,re] of KIND_RULES)if(re.test(name))return k;return"other"}
const KIND_ORDER={click:0,guide:1,drums:2,bass:3,gtr:4,keys:5,vox:6,pad:7,other:8};

/* Nome e artista a partir do nome do pacote: "FERNANDINHO - MOISES" */
function titleCase(s){return s.toLowerCase().replace(/(^|[\s(\-/])([\p{L}])/gu,(m,a,b)=>a+b.toUpperCase())}
function parsePackageName(n){n=(n||"").replace(/\.[^.]+$/,"").replace(/^\d{6,}_/,"").replace(/_/g," ").replace(/\s+/g," ").trim();
  /* tira do nome o que é técnico: tom, BPM, afinação (ex.: "F# Minor-70bpm-441hz") */
  n=n.replace(/[\s_-]+[A-G](?:#|b)?m?\s+\d{2,3}(?:[.,]\d+)?\s*$/,"");
  const n0=n;n=n.replace(/[\s-]*\(?\b\d{2,3}(?:[.,]\d)?\s?bpm\b\)?/gi,"").replace(/[\s-]*\b4[34]\d\s?hz\b/gi,"")
     .replace(/[\s-]*\b[A-G](?:#|b|♯|♭)?\s?(?:[Mm]aior|[Mm]enor|[Mm]ajor|[Mm]inor|maj|min|m)\b/g,"").replace(/[\s-]*\(\s*\)/g,"").replace(/[\s-]+$/,"").replace(/\s+/g," ").trim();
  if(n!==n0&&!/\s[-–]\s/.test(n))n=n.replace(/(\S)-(\S)/g,(m,x,y)=>/[A-Za-zÀ-ú]/.test(x)&&/[A-Za-zÀ-ú]/.test(y)&&/[A-ZÀ-Ú]/.test(y)?x+" - "+y:m);
  const p=n.split(/\s+-\s+|\s+–\s+/);if(p.length>=2)return{artist:titleCase(p[0]),title:titleCase(p.slice(1).join(" - "))};return{artist:"",title:titleCase(n)}}

/* Mono em taxa reduzida para análise */
function toMonoDown(chans,factor){const n=Math.floor(chans[0].length/factor),out=new Float32Array(n),c=chans.length;
  for(let i=0;i<n;i++){let s=0;const b=i*factor;for(let k=0;k<factor;k++)for(let j=0;j<c;j++)s+=chans[j][b+k];out[i]=s/(factor*c)}return out}

/* Picos (para desenhar a onda) e último som */
function peaksOf(chans,buckets){const len=chans[0].length,out=new Array(buckets).fill(0),per=len/buckets;let mx=0,last=0;
  for(let b=0;b<buckets;b++){const a=Math.floor(b*per),e=Math.min(len,Math.floor((b+1)*per));let m=0;
    for(const ch of chans)for(let i=a;i<e;i+=8){const v=ch[i]<0?-ch[i]:ch[i];if(v>m)m=v}out[b]=m;if(m>mx)mx=m}
  const thr=0.01;for(let b=buckets-1;b>=0;b--)if(out[b]>thr){last=(b+1)*per;break}
  return{peaks:out.map(v=>Math.round(v*100)/100),max:mx,lastSample:last}}

/* BPM e primeiro tempo a partir da faixa de click */
function detectClick(mono,sr){let mx=0;for(let i=0;i<mono.length;i++){const v=Math.abs(mono[i]);if(v>mx)mx=v}
  if(mx<0.01)return null;const th=0.3*mx,ref=Math.floor(0.15*sr),t=[];
  for(let i=0;i<mono.length;){if(Math.abs(mono[i])>th){t.push(i/sr);i+=ref}else i++}
  if(t.length<8)return null;const d=[];for(let i=1;i<t.length;i++)d.push(t[i]-t[i-1]);
  const sorted=[...d].sort((a,b)=>a-b),med=sorted[Math.floor(sorted.length/2)];
  const good=d.filter(x=>Math.abs(x-med)<0.02);const avg=good.reduce((a,b)=>a+b,0)/good.length;
  let bpm=60/avg;if(Math.abs(bpm-Math.round(bpm))<0.12)bpm=Math.round(bpm);else bpm=Math.round(bpm*10)/10;
  return{bpm,offset:Math.round(t[0]*1000)/1000,clicks:t.length,steady:good.length/d.length}}

/* Tom por croma (perfis de Krumhansl) */
function fftMag(re){const n=re.length,im=new Float64Array(n);
  for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){const t=re[i];re[i]=re[j];re[j]=t}}
  for(let len=2;len<=n;len<<=1){const ang=-2*Math.PI/len,wr=Math.cos(ang),wi=Math.sin(ang);
    for(let i=0;i<n;i+=len){let cr=1,ci=0;for(let k=0;k<len/2;k++){const a=i+k,b=a+len/2,tr=re[b]*cr-im[b]*ci,ti=re[b]*ci+im[b]*cr;
      re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti;const ncr=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=ncr}}}
  const m=new Float64Array(n/2);for(let i=0;i<n/2;i++)m[i]=re[i]*re[i]+im[i]*im[i];return m}
function chromaOf(mono,sr,t0,t1){const N=8192,hop=4096,c=new Float64Array(12),win=new Float64Array(N);for(let i=0;i<N;i++)win[i]=0.5-0.5*Math.cos(2*Math.PI*i/(N-1));
  const bins=[];for(let k=1;k<N/2;k++){const f=k*sr/N;if(f>55&&f<1800)bins.push([k,((Math.round(12*Math.log2(f/440))+69)%12+12)%12])}
  const a=Math.max(0,Math.floor(t0*sr)),b=Math.min(mono.length-N,Math.floor(t1*sr));
  for(let s=a;s<b;s+=hop){const re=new Float64Array(N);for(let i=0;i<N;i++)re[i]=mono[s+i]*win[i];const m=fftMag(re);for(const [k,p] of bins)c[p]+=m[k]}
  let sum=0;for(const v of c)sum+=v;if(sum>0)for(let i=0;i<12;i++)c[i]/=sum;return c}
function detectKey(chromas){const c=new Float64Array(12);chromas.forEach(x=>{for(let i=0;i<12;i++)c[i]+=x[i]});
  const maj=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],mi=[6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
  const corr=(p,r)=>{const x=[],y=[...c];for(let i=0;i<12;i++)x.push(p[((i-r)%12+12)%12]);const mx=x.reduce((a,b)=>a+b)/12,my=y.reduce((a,b)=>a+b)/12;
    let n=0,dx=0,dy=0;for(let i=0;i<12;i++){n+=(x[i]-mx)*(y[i]-my);dx+=(x[i]-mx)**2;dy+=(y[i]-my)**2}return n/Math.sqrt(dx*dy||1)};
  const r=[];for(let i=0;i<12;i++){r.push({i,minor:false,s:corr(maj,i)});r.push({i,minor:true,s:corr(mi,i)})}
  r.sort((a,b)=>b.s-a.s);return{best:r[0],alt:r[1],confidence:r[0].s-r[1].s}}

/* Seções a partir da guia: fala + contagem de 1 compasso antes de cada parte */
function detectSections(mono,sr,bpm,offset,sig){const hopS=0.02,h=Math.floor(sr*hopS),n=Math.floor(mono.length/h),e=new Float32Array(n);
  for(let i=0;i<n;i++){let s=0;for(let j=i*h;j<(i+1)*h;j++)s+=mono[j]*mono[j];e[i]=Math.sqrt(s/h)}
  let mx=0;for(const v of e)if(v>mx)mx=v;if(mx<0.01)return[];const th=Math.max(0.01,mx*0.03),gap=Math.round(0.3/hopS),segs=[];
  for(let i=0;i<n;){if(e[i]>th){let j=i,quiet=0;while(j<n&&quiet<gap){quiet=e[j]>th?0:quiet+1;j++}segs.push([i*hopS,(j-quiet)*hopS]);i=j}else i++}
  const bar=(sig||4)*60/bpm,starts=[];
  for(const [a,b] of segs){const d=b-a;if(d<bar*0.8||d>bar*1.2)continue;
    const st=Math.round((a-offset)/bar)*bar+bar+offset;
    if(starts.length&&st-starts[starts.length-1]<=2.01*bar)starts[starts.length-1]=st;else starts.push(st)}
  const out=[{name:"Intro",t:0}];starts.forEach((t,i)=>{if(t>bar*0.5)out.push({name:"Parte "+(i+1),t:Math.round(t*1000)/1000})});
  return out}

/* ===== Análise de uma música inteira (um MP3): batida, acordes e seções ===== */
const NOTE_SHARP=["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"],NOTE_FLAT=["C","Db","D","Eb","E","F","Gb","G","Ab","A","Bb","B"];
const FLAT_KEYS=new Set(["F","Bb","Eb","Ab","Db","Gb","Dm","Gm","Cm","Fm","Bbm","Ebm"]);
function chordName(root,minor,keyLabel){const names=FLAT_KEYS.has(keyLabel)||/b/.test(keyLabel||"")?NOTE_FLAT:NOTE_SHARP;return names[((root%12)+12)%12]+(minor?"m":"")}
function parseChord(c){const m=/^([A-G])([#b]?)(.*)$/.exec(c||"");if(!m)return null;const idx={C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1]]+(m[2]==="#"?1:m[2]==="b"?-1:0);return{root:(idx+12)%12,rest:m[3],flat:m[2]==="b"}}
function transposeChord(c,semi){if(!semi)return c;return String(c).split("/").map(part=>{const p=parseChord(part);if(!p)return part;const names=p.flat||semi<0?NOTE_FLAT:NOTE_SHARP;return names[(p.root+semi+120)%12]+p.rest}).join("/")}

const clampNum=(v,a,b)=>Math.min(b,Math.max(a,v));
/* Envelope de ataques (fluxo espectral) */
function onsetEnvelope(mono,sr){const N=1024,hop=256,n=Math.floor((mono.length-N)/hop);if(n<10)return{env:new Float32Array(0),hopS:hop/sr};
  const win=new Float64Array(N);for(let i=0;i<N;i++)win[i]=0.5-0.5*Math.cos(2*Math.PI*i/(N-1));
  let prev=new Float64Array(N/2);const env=new Float32Array(n);
  for(let f=0;f<n;f++){const re=new Float64Array(N);const o=f*hop;for(let i=0;i<N;i++)re[i]=mono[o+i]*win[i];const m=fftMag(re);let s=0;
    for(let k=1;k<N/2;k++){const v=Math.log1p(100*Math.sqrt(m[k]));const d=v-prev[k];if(d>0)s+=d;prev[k]=v}env[f]=s}
  let mean=0;for(const v of env)mean+=v;mean/=n;for(let i=0;i<n;i++)env[i]=Math.max(0,env[i]-mean);return{env,hopS:hop/sr}}

/* Andamento: autocorrelação + ajuste fino pelo alinhamento da grade na música inteira */
function detectTempoMix(env,hopS){const n=env.length;if(n<200)return null;
  const score=(lag)=>{let s=0;for(let i=0;i+lag<n;i++)s+=env[i]*env[i+lag];return s/(n-lag)};
  let best=null;for(let bpm=60;bpm<=190;bpm+=0.5){const lag=60/bpm/hopS,l0=Math.floor(lag),fr=lag-l0;const v=score(l0)*(1-fr)+score(l0+1)*fr;
    const w=Math.exp(-0.5*Math.pow(Math.log2(bpm/120)/0.9,2));const sc=v*w;if(!best||sc>best.sc)best={bpm,sc}}
  const grid=(bpm)=>{const P=60/bpm/hopS;let bestPh=0,bestS=-1;const steps=64;for(let k=0;k<steps;k++){const ph=k*P/steps;let s=0,c=0;for(let t=ph;t<n-1;t+=P){const i=Math.floor(t),fr=t-i;s+=env[i]*(1-fr)+env[i+1]*fr;c++}s/=c||1;if(s>bestS){bestS=s;bestPh=ph}}return{s:bestS,ph:bestPh}};
  // período preciso: pico da autocorrelação em 8, 16, 32 e 64 batidas (interpolação parabólica)
  const P0=60/best.bpm/hopS;let period=P0;
  for(const mlt of [8,16,32,64]){const c=mlt*period,lo=Math.floor(c-period*0.2),hi=Math.ceil(c+period*0.2);if(hi+2>=n*0.7)break;let bi=lo,bv=-1;const sc=[];
    for(let l=lo;l<=hi;l++){const v=score(l);sc[l]=v;if(v>bv){bv=v;bi=l}}
    const y0=sc[bi-1]??bv,y2=sc[bi+1]??bv,den=y0-2*bv+y2,dx=den?0.5*(y0-y2)/den:0;period=(bi+clampNum(dx,-0.5,0.5))/mlt}
  let fine={bpm:60/(period*hopS)};
  let bpm=fine.bpm;if(Math.abs(bpm-Math.round(bpm))<0.12)bpm=Math.round(bpm);else bpm=Math.round(bpm*10)/10;
  const g=grid(bpm);return{bpm,phase:g.ph*hopS+512*hopS/256}}

/* Croma por quadro: harmônico (65 Hz–2 kHz) e grave (40–200 Hz) */
function chromaFrames(mono,sr){const N=4096,hop=1024,n=Math.max(0,Math.floor((mono.length-N)/hop));const win=new Float64Array(N);for(let i=0;i<N;i++)win[i]=0.5-0.5*Math.cos(2*Math.PI*i/(N-1));
  const map=[];for(let k=1;k<N/2;k++){const f=k*sr/N;if(f<40||f>2000)continue;const p=((Math.round(12*Math.log2(f/440))+69)%12+12)%12;map.push([k,p,f<200,f>=65])}
  const ch=[],bass=[],rms=[];for(let fr=0;fr<n;fr++){const re=new Float64Array(N);const o=fr*hop;let e=0;for(let i=0;i<N;i++){const v=mono[o+i];re[i]=v*win[i];e+=v*v}const m=fftMag(re);
    const c=new Float64Array(12),b=new Float64Array(12);for(const [k,p,lo,hi] of map){const v=Math.sqrt(m[k]);if(hi)c[p]+=v;if(lo)b[p]+=v}ch.push(c);bass.push(b);rms.push(Math.sqrt(e/N))}
  return{ch,bass,rms,hopS:hop/sr}}
const norm12=v=>{let s=0;for(const x of v)s+=x*x;s=Math.sqrt(s)||1;return v.map(x=>x/s)};

/* Acordes por tempo, com suavização (Viterbi) e preferência pelos acordes do tom */
function detectChordsMix(frames,beats,keyRoot,keyMinor,keyLabel){const B=beats.length-1;if(B<4)return[];
  const T=[];for(let r=0;r<12;r++)for(const mi of [0,1]){const t=new Float64Array(12);t[r]=1;t[(r+(mi?3:4))%12]=0.85;t[(r+7)%12]=0.8;T.push({r,mi,t:norm12(t)})}
  const tonic=keyMinor?(keyRoot+3)%12:keyRoot;const dia=new Set([[0,0],[2,1],[4,1],[5,0],[7,0],[9,1]].map(([o,mi])=>((tonic+o)%12)+":"+mi));
  const bc=[],bb=[];for(let i=0;i<B;i++){const a=Math.floor(beats[i]/frames.hopS),z=Math.max(a+1,Math.floor(beats[i+1]/frames.hopS));const c=new Float64Array(12),b=new Float64Array(12);let cnt=0;
    for(let f=a;f<z&&f<frames.ch.length;f++){for(let p=0;p<12;p++){c[p]+=frames.ch[f][p];b[p]+=frames.bass[f][p]}cnt++}bc.push(cnt?norm12(c):null);bb.push(cnt?norm12(b):null)}
  const K=T.length,em=bc.map((c,i)=>T.map(x=>{if(!c)return 0;let s=0;for(let p=0;p<12;p++)s+=c[p]*x.t[p];s+=0.45*(bb[i]?bb[i][x.r]:0);if(dia.has(x.r+":"+x.mi))s+=0.12;return s}));
  const change=0.14;let prev=em[0].slice(),back=[];for(let i=1;i<B;i++){let bestPrev=0;for(let k=1;k<K;k++)if(prev[k]>prev[bestPrev])bestPrev=k;const cur=new Array(K),bk=new Array(K);
    for(let k=0;k<K;k++){const stay=prev[k],sw=prev[bestPrev]-change;if(stay>=sw){cur[k]=stay+em[i][k];bk[k]=k}else{cur[k]=sw+em[i][k];bk[k]=bestPrev}}back.push(bk);prev=cur}
  let k=0;for(let j=1;j<K;j++)if(prev[j]>prev[k])k=j;const path=new Array(B);path[B-1]=k;for(let i=B-2;i>=0;i--){k=back[i][k];path[i]=k}
  const out=[];for(let i=0;i<B;i++){const x=T[path[i]],name=chordName(x.r,x.mi,keyLabel);if(!out.length||out[out.length-1].c!==name)out.push({t:Math.round(beats[i]*1000)/1000,c:name,b:i})}
  // acordes de menos de 2 tempos entram no anterior
  for(let pass=0;pass<3;pass++){for(let i=1;i<out.length;i++){const len=(out[i+1]?out[i+1].b:B)-out[i].b;if(len<2){out.splice(i,1);i--}}
    for(let i=1;i<out.length;i++)if(out[i].c===out[i-1].c){out.splice(i,1);i--}}
  return out}

/* Seções: novidade na matriz de auto-similaridade por compasso + rótulos por repetição e energia */
function detectSectionsMix(frames,beats,sig,chords,given){const bars=[];for(let i=0;i+sig<beats.length;i+=sig)bars.push([beats[i],beats[i+sig]]);const nb=bars.length;if(nb<12)return[{name:"Intro",t:0}];
  const feat=bars.map(([a,z])=>{const fa=Math.floor(a/frames.hopS),fz=Math.max(fa+1,Math.floor(z/frames.hopS));const c=new Float64Array(12);let e=0,cnt=0;
    for(let f=fa;f<fz&&f<frames.ch.length;f++){for(let p=0;p<12;p++)c[p]+=frames.ch[f][p];e+=frames.rms[f];cnt++}return{c:norm12(c),e:cnt?e/cnt:0}});
  const emax=Math.max(...feat.map(f=>f.e))||1;feat.forEach(f=>f.e/=emax);
  const sim=(i,j)=>{let s=0;for(let p=0;p<12;p++)s+=feat[i].c[p]*feat[j].c[p];return 0.75*s+0.25*(1-Math.abs(feat[i].e-feat[j].e))};
  const W=4,nov=new Float64Array(nb);for(let i=W;i<nb-W;i++){let s=0;for(let a=-W;a<W;a++)for(let b=-W;b<W;b++){const sg=(a<0)===(b<0)?1:-1;s+=sg*sim(i+a,i+b)}nov[i]=Math.max(0,s)}
  const nmax=Math.max(...nov)||1;let bounds=[0];const minLen=4,barLen=bars[0][1]-bars[0][0];
  if(given&&given.length>1){bounds=[...new Set(given.map(t=>Math.max(0,Math.min(nb-1,Math.round((t-beats[0])/barLen)))))].sort((a,b)=>a-b);if(bounds[0]!==0)bounds.unshift(0)}
  else{const cand=[...nov].map((v,i)=>({i,v:v/nmax})).filter(x=>x.v>0.22&&x.i>=minLen&&x.i<=nb-2).sort((a,b)=>b.v-a.v);
    for(const c of cand){if(bounds.every(b=>Math.abs(b-c.i)>=minLen))bounds.push(c.i)}bounds.sort((a,b)=>a-b)}
  const segs=[...new Set(bounds)].sort((a,b)=>a-b).map((b,k,arr)=>({a:b,z:k+1<arr.length?arr[k+1]:nb}));
  segs.forEach(s=>{s.e=0;const c=new Float64Array(12);for(let i=s.a;i<s.z;i++){s.e+=feat[i].e;for(let p=0;p<12;p++)c[p]+=feat[i].c[p]}s.e/=(s.z-s.a);s.c=norm12(c)});
  const ssim=(x,y)=>{let s=0;for(let p=0;p<12;p++)s+=x.c[p]*y.c[p];return s-1.2*Math.abs(x.e-y.e)-0.02*Math.abs((x.z-x.a)-(y.z-y.a))};
  let cl=0;segs.forEach((s,i)=>{if(s.cl!=null)return;s.cl=cl;for(let j=i+1;j<segs.length;j++)if(segs[j].cl==null&&ssim(s,segs[j])>0.93)segs[j].cl=cl;cl++});
  const info={};segs.forEach(s=>{const x=info[s.cl]||(info[s.cl]={n:0,e:0});x.n++;x.e+=s.e});Object.values(info).forEach(x=>x.e/=x.n);
  const rep=Object.entries(info).filter(([k,x])=>x.n>1).sort((a,b)=>b[1].e-a[1].e);
  const chorus=rep.length?+rep[0][0]:null,verse=rep.length>1?+rep[1][0]:null;
  const names=segs.map((s,i)=>{if(i===0&&s.e<0.6&&s.cl!==chorus)return"Intro";if(i===segs.length-1&&s.z-s.a<=8&&s.cl!==chorus)return"Final";
    if(s.cl===chorus)return"Refrão";if(s.cl===verse)return"Verso";if(segs[i+1]&&segs[i+1].cl===chorus&&s.z-s.a<=8)return"Pré-refrão";
    if(info[s.cl].n===1&&i>segs.length/2)return"Ponte";return info[s.cl].n>1?"Interlúdio":"Instrumental"});
  const count={},tot={};names.forEach(n=>tot[n]=(tot[n]||0)+1);
  const keepT=given&&given.length>1?[...given].sort((a,b)=>a-b):null;
  return segs.map((s,i)=>{const n=names[i];count[n]=(count[n]||0)+1;const label=tot[n]>1&&!/Intro|Final/.test(n)?n+" "+count[n]:n;
    let t=i===0?0:bars[s.a][0];if(keepT){const near=keepT.reduce((b,x)=>Math.abs(x-t)<Math.abs(b-t)?x:b,keepT[0]);if(Math.abs(near-t)<barLen*0.75)t=near}
    return{name:label,t:Math.round(t*1000)/1000}})}

/* Junta tudo para um MP3 único */
function analyzeMix(mono,sr,known){let tp;if(known&&known.bpm){tp={bpm:known.bpm,phase:known.offset||0}}else{const on=onsetEnvelope(mono,sr);tp=detectTempoMix(on.env,on.hopS)}if(!tp)return null;
  const beatLen=60/tp.bpm,dur=mono.length/sr,beats=[];for(let t=tp.phase;t<dur;t+=beatLen)beats.push(t);
  const fr=chromaFrames(mono,sr);const totalC=new Float64Array(12);fr.ch.forEach(c=>{for(let p=0;p<12;p++)totalC[p]+=c[p]});const sum=totalC.reduce((a,b)=>a+b,0)||1;
  const key=detectKey([Array.from(totalC,v=>v/sum)]);const keyLabel=keyName(key.best.i,key.best.minor);
  let chords=detectChordsMix(fr,beats,key.best.i,key.best.minor,keyLabel);
  // tempo 1 do compasso: fase em que as trocas de acorde mais caem
  const sig=(known&&known.sig)||4,hits=new Array(sig).fill(0);chords.forEach(c=>hits[c.b%sig]++);const down=known&&known.bpm?0:hits.indexOf(Math.max(...hits));
  const barLen=sig*beatLen;let firstDown=beats[down]%barLen;if(firstDown>barLen-0.08)firstDown-=barLen;firstDown=Math.max(0,firstDown);const barBeats=[];for(let t=firstDown;t<dur;t+=beatLen)barBeats.push(t);const offset=Math.round(firstDown*1000)/1000;
  const sections=detectSectionsMix(fr,barBeats,sig,chords,known&&known.bounds);
  chords=chords.map(({t,c})=>({t,c}));
  return{bpm:tp.bpm,offset,key:keyLabel,keyAlt:keyName(key.alt.i,key.alt.minor),keyConf:key.confidence,chords,sections,sig}}

/* Numera nomes repetidos: Verso 1, Verso 2… (Intro e Final ficam sem número) */
const GENERIC_SEC=/^(parte|se[cç][aã]o|nova se[cç][aã]o)\b/i;
function renumberSections(ms){const base=m=>m.name.replace(/\s+\d+$/,"").trim(),tot={},cnt={};const sorted=[...ms].sort((a,b)=>a.t-b.t);
  sorted.forEach(m=>{const b=base(m);tot[b]=(tot[b]||0)+1});sorted.forEach(m=>{const b=base(m);cnt[b]=(cnt[b]||0)+1;m.name=tot[b]>1&&!/^(Intro|Final|Tag)$/i.test(b)&&!GENERIC_SEC.test(b)?b+" "+cnt[b]:b});return ms}

/* ================= Utilidades ================= */
const $=s=>document.querySelector(s);
const uid=()=>Math.random().toString(36).slice(2,9)+Date.now().toString(36).slice(-4);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=s=>{if(!isFinite(s)||s<0)s=0;const m=Math.floor(s/60),x=Math.floor(s%60);return m+":"+String(x).padStart(2,"0")};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const KEYS=["C","C#","D","Eb","E","F","F#","G","Ab","A","Bb","B"],KEYS_MIN=["C","C#","D","D#","E","F","F#","G","G#","A","Bb","B"];
const ALT={Db:"C#","D#":"Eb",Gb:"F#","G#":"Ab","A#":"Bb",Cb:"B","E#":"F",Fb:"E","B#":"C"};
function parseKey(k){const m=/^\s*([A-Ga-g])([#b]?)\s*(m(?!aj))?/.exec(k||"");if(!m)return null;let r=m[1].toUpperCase()+m[2];r=ALT[r]||r;const i=KEYS.indexOf(r);return i<0?null:{i,minor:!!m[3]}}
const keyName=(i,mi)=>(mi?KEYS_MIN:KEYS)[((i%12)+12)%12]+(mi?"m":"");
const transposeKey=(k,s)=>{const p=parseKey(k);return p?keyName(p.i+s,p.minor):(k||"—")};
const midiHz=m=>440*Math.pow(2,(m-69)/12);
const KIND={click:{l:"Click",v:"--k-click"},guide:{l:"Guia",v:"--k-guide"},drums:{l:"Bateria / perc.",v:"--k-drums"},bass:{l:"Baixo",v:"--k-bass"},gtr:{l:"Guitarra / violão",v:"--k-gtr"},keys:{l:"Teclas / synth",v:"--k-keys"},vox:{l:"Voz",v:"--k-vox"},pad:{l:"Pad",v:"--k-pad"},other:{l:"Outro",v:"--k-other"}};
const LEFT=new Set(["click","guide"]);
const isMobile=/iPhone|iPad|Android/i.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
const AUDIO_EXT=/\.(mp3|wav|wave|m4a|aac|aif|aiff|flac|ogg|oga|opus|caf)$/i;
let cssCache={};const cv=n=>cssCache[n]||(cssCache[n]=getComputedStyle(document.documentElement).getPropertyValue(n).trim());
let toastT;function toast(msg,ms=3600){const t=$("#toast");t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,ms)}
function busy(label,p){const b=$("#busy");if(label==null){b.hidden=true;return}b.hidden=false;$("#busyLabel").textContent=label;$("#busyBar").style.width=Math.round((p||0)*100)+"%"}

/* ================= Armazenamento no aparelho ================= */
let db=null;
function idbOpen(){return new Promise(res=>{try{const r=indexedDB.open("dds-multitrack",1);r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore("songs",{keyPath:"id"});d.createObjectStore("setlists",{keyPath:"id"});d.createObjectStore("stems");d.createObjectStore("meta")};r.onsuccess=()=>res(r.result);r.onerror=()=>res(null);r.onblocked=()=>res(null)}catch(e){res(null)}})}
function idb(store,mode,fn){if(!db)return Promise.resolve(null);return new Promise(res=>{try{const tx=db.transaction(store,mode);const req=fn(tx.objectStore(store));tx.oncomplete=()=>res(req&&"result"in req?req.result:true);tx.onerror=tx.onabort=()=>res(null)}catch(e){res(null)}})}
const timers={};
function saveSong(s,o){if(!s.demo&&!(o&&o.local)){s.dirty=true;s.updatedAt=Date.now();Sync.soon()}clearTimeout(timers[s.id]);timers[s.id]=setTimeout(()=>idb("songs","readwrite",st=>st.put(JSON.parse(JSON.stringify(s)))),350)}
function saveSet(x,o){if(!(o&&o.local)){x.dirty=true;x.auto=false;x.updatedAt=Date.now();Sync.soon()}idb("setlists","readwrite",st=>st.put(JSON.parse(JSON.stringify(x))))}
function saveMeta(){clearTimeout(timers.meta);timers.meta=setTimeout(()=>idb("meta","readwrite",st=>st.put({settings:S.settings,currentSet:S.currentSet,lastSong:S.curSongId},"state")),300)}

/* ================= Estado ================= */
const S={have:new Set(),songs:[],sets:[],currentSet:null,idx:-1,curSongId:null,side:"set",tab:"tracks",confirm:null,
  settings:{master:0.9,clickVol:0.7,padVol:0.45,padOn:false,padKey:null,minBg:"pad",iem:false,jumpMode:"section",preload:isMobile?"end":"always"}};
const songById=id=>S.songs.find(s=>s.id===id);
const curSet=()=>S.sets.find(s=>s.id===S.currentSet)||S.sets[0];
const curSong=()=>songById(S.curSongId);
function newSong(o){return Object.assign({id:uid(),name:"Sem nome",artist:"",key:"—",bpm:120,sig:4,beatOffset:0,duration:0,trimStart:0,trimEnd:null,semi:0,tempo:100,applied:{semi:0,tempo:100},click:{on:false,sub:1,countIn:0},markers:[],tracks:[]},o)}
const memStems=new Map();

/* ================= Motor de áudio ================= */
const E={ctx:null,node:null,ready:null,SR:44100,decks:[],cur:null,vamp:null,queued:null,clickNodes:[],padVoice:null,padKey:null,wake:null};
/* iPhone: a chave de silencioso (e o modo "ambiente") cala o Web Audio. Pedimos a sessão de "reprodução"
   e tocamos um <audio> mudo em loop, que faz o iOS tratar o app como player de música. */
let iosKeep=null;
function silentWav(){const sr=8000,n=sr/2,b=new ArrayBuffer(44+n),v=new DataView(b),w=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
  w(0,"RIFF");v.setUint32(4,36+n,true);w(8,"WAVEfmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr,true);v.setUint16(32,1,true);v.setUint16(34,8,true);w(36,"data");v.setUint32(40,n,true);
  for(let i=0;i<n;i++)v.setUint8(44+i,128);return URL.createObjectURL(new Blob([b],{type:"audio/wav"}))}
function unlockAudio(){try{if(navigator.audioSession&&navigator.audioSession.type!=="playback")navigator.audioSession.type="playback"}catch(e){}
  try{if(!iosKeep){iosKeep=document.createElement("audio");iosKeep.src=silentWav();iosKeep.loop=true;iosKeep.setAttribute("playsinline","");iosKeep.setAttribute("x-webkit-airplay","deny");iosKeep.preload="auto"}
    if(iosKeep.paused){const pr=iosKeep.play();if(pr&&pr.catch)pr.catch(()=>{})}}catch(e){}
  if(E.ctx&&E.ctx.state!=="running"){const r=E.ctx.resume();if(r&&r.catch)r.catch(()=>{})}}
["pointerdown","touchend","click","keydown"].forEach(ev=>document.addEventListener(ev,unlockAudio,{capture:true,passive:true}));
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&E.ctx&&E.ctx.state!=="running"){const r=E.ctx.resume();if(r&&r.catch)r.catch(()=>{})}});
function ensureCtx(){unlockAudio();
  if(E.ctx){if(E.ctx.state!=="running")E.ctx.resume();return E.ctx}
  const AC=window.AudioContext||window.webkitAudioContext;let c;
  try{c=new AC({sampleRate:44100,latencyHint:"interactive"})}catch(e){c=new AC({latencyHint:"interactive"})}
  E.ctx=c;E.SR=c.sampleRate;c.onstatechange=()=>{if(c.state==="interrupted"||c.state==="suspended"){if(E.cur&&E.cur.playing&&!document.hidden)c.resume().catch(()=>{})}};
  E.master=c.createGain();const lim=c.createDynamicsCompressor();lim.threshold.value=-1.5;lim.knee.value=0;lim.ratio.value=20;lim.attack.value=0.002;lim.release.value=0.08;E.master.connect(lim).connect(c.destination);
  E.clickGain=c.createGain();E.clickPan=c.createStereoPanner();E.clickGain.connect(E.clickPan).connect(E.master);
  padSetup(c);
  E.decks=[new Deck(0),new Deck(1)];E.cur=E.decks[0];
  E.ready=loadWorklet();E.ready.catch(err=>toast(err.message,8000));
  applyGlobalMix();setInterval(engineTick,25);
  return c}
async function loadWorklet(){const c=E.ctx;
  try{await c.audioWorklet.addModule("mixer-worklet.js?v="+APP_VER)}catch(e){throw new Error("Este navegador não suporta o mixer de áudio. Use Chrome, Edge ou Safari atualizados.")}
  E.node=new AudioWorkletNode(c,"dds-mixer",{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]});E.node.connect(E.master)}
class Deck{
  constructor(i){Object.assign(this,{i,song:null,key:null,loaded:false,loading:null,playing:false,ratio:1,dur:0,startPos:0,endPos:0,anchorTime:0,anchorPos:0,pending:null,clickFrom:0,endHandled:false,handoff:false,token:0,ch:{}})}
  post(m,tr){m.deck=this.i;E.node.port.postMessage(m,tr||[])}
  F(t){return Math.round(t*E.SR)}
  bounds(){const s=this.song;this.ratio=s.applied.tempo/100;this.startPos=(s.trimStart||0)/this.ratio;this.endPos=s.trimEnd!=null?Math.min(this.dur,s.trimEnd/this.ratio):this.dur;if(this.endPos<=this.startPos)this.endPos=this.dur}
  pos(){if(!this.playing)return this.anchorPos;const t=E.ctx.currentTime;if(this.pending&&t>=this.pending.time){this.anchorTime=this.pending.time;this.anchorPos=this.pending.pos;this.pending=null}return this.anchorPos+(t-this.anchorTime)}
  play(pos,countIn){const now=E.ctx.currentTime+0.08;let t0=now;
    if(countIn>0){const sig=this.song.sig||4,beat=60/(this.song.bpm*this.ratio);for(let k=0;k<countIn*sig;k++)playTick(now+k*beat,k%sig===0?0:1);t0=now+countIn*sig*beat}
    this.post({type:"clear"});this.post({type:"fade",at:0,from:1,target:1,frames:1});this.post({type:"start",at:this.F(t0),pos:this.F(pos)});
    Object.assign(this,{anchorTime:t0,anchorPos:pos,pending:null,clickFrom:t0,playing:true,endHandled:false,handoff:false})}
  stopNow(){if(this.playing)this.anchorPos=Math.max(this.startPos,Math.min(this.pos(),this.endPos));this.post({type:"clear"});this.post({type:"stop",at:0});this.playing=false;this.pending=null}
  stopAt(t){this.post({type:"stop",at:this.F(t)})}
  jumpAt(t,p){this.post({type:"jump",at:this.F(t),pos:this.F(p)});this.pending={time:t,pos:p};this.endHandled=false}
  seek(p){p=clamp(p,0,this.dur);this.endHandled=false;if(!this.playing){this.anchorPos=p;return}
    cancelClicks();this.post({type:"clear"});const t=E.ctx.currentTime+0.04;this.post({type:"jump",at:this.F(t),pos:this.F(p)});Object.assign(this,{anchorTime:t,anchorPos:p,pending:null,clickFrom:t})}
  fade(from,to,secs,at){this.post({type:"fade",at:this.F(at),from,target:to,frames:Math.round(secs*E.SR)})}
  unload(){this.token++;if(this.playing)this.stopNow();if(E.node)this.post({type:"reset"});Object.assign(this,{song:null,key:null,loaded:false,loading:null})}
}
/* Saída dividida (Fones L/R): esquerda = fone dos músicos, direita = público (mesa de som). Cada faixa escolhe para onde vai. */
const ROUTES=["pub","fone","both"],ROUTE_L={pub:"PA",fone:"🎧",both:"🎧+PA"},ROUTE_T={pub:"Só para o público (lado direito)",fone:"Só no fone (lado esquerdo)",both:"Fone e público (os dois lados)"};
function trackRoute(t){return t.route||(LEFT.has(t.kind)?"fone":"pub")}
function routeBtn(t){const r=trackRoute(t);return`<button class="r r-${r}${S.settings.iem?"":" off"}" data-tid="${t.id}" data-route="1" title="${ROUTE_T[r]}${S.settings.iem?"":" · ligue Fones L/R"}" aria-label="Saída de ${esc(t.name)}: ${ROUTE_T[r]}">${ROUTE_L[r]}</button>`}
function cycleRoute(s,tr){if(!S.settings.iem){S.settings.iem=true;applyGlobalMix();saveMeta();renderTransport();
    toast("Fones L/R ligado: lado esquerdo vai para o fone dos músicos e o direito para o público. Toque de novo para mudar a saída desta faixa.",6500);renderArr();if(typeof Stage!=="undefined")Stage.sync();return}
  const r=trackRoute(tr);tr.route=ROUTES[(ROUTES.indexOf(r)+1)%3];saveSong(s,{local:true});applyTrackMix(E.cur);renderArr();if(typeof Stage!=="undefined")Stage.sync();toast(tr.name+": "+ROUTE_T[tr.route],2500)}
function trackMatrix(song,t){const anySolo=song.tracks.some(x=>x.solo);const g=(t.mute?0:(anySolo&&!t.solo?0:t.vol))*minFactor(t);
  if(S.settings.iem){const r=trackRoute(t);if((t.ch||2)===1)return r==="fone"?[g,0,0,0]:r==="pub"?[0,0,g,0]:[g,0,g,0];const h=g*0.707;return r==="fone"?[h,h,0,0]:r==="pub"?[0,0,h,h]:[h,h,h,h]}
  const pan=t.pan||0;if((t.ch||2)===1){const th=(pan+1)*Math.PI/4;return[g*Math.min(1,Math.cos(th)*Math.SQRT2),0,g*Math.min(1,Math.sin(th)*Math.SQRT2),0]}
  return[g*Math.min(1,1-pan),0,0,g*Math.min(1,1+pan)]}
function applyTrackMix(d){if(!d||!d.song||!d.loaded||!E.node)return;const g={};d.song.tracks.forEach(t=>{t.ch=d.ch[t.id]||t.ch;g[t.id]=trackMatrix(d.song,t)});d.post({type:"gains",g})}
function applyGlobalMix(){if(!E.ctx)return;const st=S.settings;E.master.gain.value=st.master;E.clickGain.gain.value=st.clickVol;E.padGain.gain.value=st.padVol*0.7;E.clickPan.pan.value=st.iem?-1:0;E.padPan.pan.value=st.iem?1:0;E.decks.forEach(applyTrackMix)}

/* Click gerado e pad */
function playTick(t,kind){const c=E.ctx,o=c.createOscillator(),g=c.createGain();o.type="triangle";o.frequency.value=kind===0?1760:kind===1?1320:990;
  const pk=kind===2?0.35:0.8;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(pk,t+0.002);g.gain.exponentialRampToValueAtTime(0.0001,t+0.055);
  o.connect(g).connect(E.clickGain);o.start(t);o.stop(t+0.07);E.clickNodes.push({o,t});if(E.clickNodes.length>300)E.clickNodes=E.clickNodes.filter(x=>x.t>c.currentTime-1)}
function cancelClicks(){if(!E.ctx)return;const now=E.ctx.currentTime;E.clickNodes.forEach(x=>{if(x.t>now)try{x.o.stop()}catch(e){}});E.clickNodes=E.clickNodes.filter(x=>x.t<=now)}
function scheduleClicks(d,from,to){const s=d.song;if(to<=from)return;const sub=s.click.sub||1,sig=s.sig||4,beat=60/(s.bpm*d.ratio),tick=beat/sub,off=(s.beatOffset||0)/d.ratio;
  const segs=[],a={time:d.anchorTime,pos:d.anchorPos},p=d.pending;if(p){segs.push([a,from,Math.min(to,p.time)]);segs.push([p,Math.max(from,p.time),to])}else segs.push([a,from,to]);
  for(const [an,s0,e0] of segs){if(e0<=s0)continue;const ps=an.pos+(s0-an.time),pe=an.pos+(e0-an.time);
    for(let k=Math.ceil((ps-off)/tick-1e-9);;k++){const sp=off+k*tick;if(sp>=pe)break;if(sp<0||sp>d.endPos)continue;playTick(an.time+(sp-an.pos),(k%sub!==0)?2:((((k/sub)%sig)+sig)%sig===0?0:1))}}
  d.clickFrom=to}
/* pad: ver pad.js */
/* Tom e andamento (offline, SoundTouch) */
let STmod=null;
async function loadST(){if(STmod)return STmod;try{STmod=await import("./vendor/soundtouch.js")}catch(e){throw new Error("Não consegui carregar o processador de tom. Recarregue o app e tente de novo.")}return STmod}
async function stRender(buf,semi,ratio){const {SoundTouch,SimpleFilter,WebAudioBufferSource}=await loadST();
  const n=buf.length,sr=buf.sampleRate,ch=buf.numberOfChannels,L=new Float32Array(n+sr),R=ch>1?new Float32Array(n+sr):null;L.set(buf.getChannelData(0));if(R)R.set(buf.getChannelData(1));
  const st=new SoundTouch();st.pitchSemitones=semi;st.tempo=ratio;const f=new SimpleFilter(new WebAudioBufferSource({numberOfChannels:2,getChannelData:c=>c&&R?R:L}),st);
  const target=Math.round(n/ratio),out=new AudioBuffer({length:target,numberOfChannels:ch>1?2:1,sampleRate:sr}),oL=out.getChannelData(0),oR=ch>1?out.getChannelData(1):null;
  const chunk=16384,tmp=new Float32Array(chunk*2);let w=0,got,it=0;
  while(w<target&&(got=f.extract(tmp,chunk))>0){for(let i=0;i<got&&w<target;i++,w++){oL[w]=tmp[2*i];if(oR)oR[w]=tmp[2*i+1]}if(++it%6===0)await sleep(0)}
  return out}

/* Decodificação e carga nos decks */
const decoders={};
async function decodeBlob(blob,sr){const d=decoders[sr]||(decoders[sr]=new OfflineAudioContext(2,1,sr));return d.decodeAudioData(await blob.arrayBuffer())}
function isMonoBuf(b){if(b.numberOfChannels<2)return true;const l=b.getChannelData(0),r=b.getChannelData(1),step=Math.max(1,Math.floor(b.length/6000));for(let i=0;i<b.length;i+=step)if(Math.abs(l[i]-r[i])>2e-3)return false;return true}
function toInt16(b){const n=b.length,l=b.getChannelData(0);
  if(isMobile&&b.numberOfChannels>1&&!isMonoBuf(b)){const r=b.getChannelData(1),o=new Int16Array(n);for(let i=0;i<n;i++){const v=(l[i]+r[i])*0.5;o[i]=v>=1?32767:v<=-1?-32768:v*32767}return{ch:1,len:n,buf:o.buffer}}
  const mono=isMonoBuf(b);
  if(mono){const o=new Int16Array(n);for(let i=0;i<n;i++){const v=l[i];o[i]=v>=1?32767:v<=-1?-32768:v*32767}return{ch:1,len:n,buf:o.buffer}}
  const r=b.getChannelData(1),o=new Int16Array(n*2);for(let i=0;i<n;i++){let v=l[i];o[2*i]=v>=1?32767:v<=-1?-32768:v*32767;v=r[i];o[2*i+1]=v>=1?32767:v<=-1?-32768:v*32767}return{ch:2,len:n,buf:o.buffer}}
async function stemBuffer(song,t){if(song.demo){const bufs=await demoBuffers(E.SR);return bufs[t.id]||null}
  if(!S.have.has(t.id))return null;const blob=await idb("stems","readonly",s=>s.get(t.id));if(!blob||blob===true)return null;return decodeBlob(blob,E.SR)}
const prepKey=s=>s.id+"|"+s.applied.semi+"|"+s.applied.tempo+"|"+s.tracks.map(t=>t.id).join(",");
function loadIntoDeck(d,song,onProg){
  const tok=++d.token;if(d.playing)d.stopNow();d.loaded=false;d.song=song;d.key=prepKey(song);d.ch={};d.post({type:"reset"});
  d.dur=(song.duration||0)/(song.applied.tempo/100);d.bounds();d.anchorPos=d.startPos;d.endHandled=false;
  const job=(async()=>{const ratio=song.applied.tempo/100,semi=song.applied.semi,n=song.tracks.length||1;let maxLen=0;
    for(let i=0;i<song.tracks.length;i++){const t=song.tracks[i];let b=await stemBuffer(song,t);if(tok!==d.token)return false;
      if(b){if(semi!==0||ratio!==1){b=await stRender(b,semi,ratio);if(tok!==d.token)return false}
        const q=toInt16(b);b=null;d.ch[t.id]=q.ch;t.ch=q.ch;d.post({type:"stem",id:t.id,ch:q.ch,len:q.len,buf:q.buf,g:trackMatrix(song,t)},[q.buf]);maxLen=Math.max(maxLen,q.len)}
      onProg&&onProg((i+1)/n);await sleep(0)}
    if(tok!==d.token)return false;d.dur=maxLen/E.SR;d.bounds();d.anchorPos=d.startPos;d.loaded=true;d.loading=null;return true})();
  d.loading=job;job.catch(()=>{if(tok===d.token){d.loading=null;d.key=null}});return job}

/* ================= Transporte ================= */
function sectionsOf(d){const s=d&&d.song;if(!s)return[];const ms=[...s.markers].sort((a,b)=>a.t-b.t);const r=d.ratio||s.applied.tempo/100,end=d.endPos||s.duration/r;
  return ms.map((m,i)=>({name:m.name,start:m.t/r,end:i+1<ms.length?ms[i+1].t/r:end}))}
function curSectionIdx(d){const p=d.pos(),sec=sectionsOf(d);let r=-1;sec.forEach((x,i)=>{if(p>=x.start-0.02)r=i});return r}
async function loadSong(id,{play=false,idx=null}={}){
  const song=songById(id);if(!song)return;ensureCtx();
  try{await E.ready}catch(e){return}
  const key=prepKey(song);let d=E.decks.find(x=>x.key===key&&(x.loaded||x.loading));
  if(d&&E.cur!==d&&E.cur.playing&&!E.cur.handoff)E.cur.stopNow();
  if(!d){if(E.cur.playing)pause();if(S.settings.preload==="end")E.decks.forEach(x=>{if(!x.playing)x.unload()});d=E.decks.find(x=>x!==E.cur&&!x.playing)||E.cur;if(d.playing)d.stopNow()}
  if(idx!=null)S.idx=idx;if(S.curSongId!==id)E.secEdit=false;S.curSongId=id;saveMeta();E.vamp=null;E.queued=null;E.cur=d;renderAll();
  const miss=missingTracks(song);if(miss.length===song.tracks.length&&song.tracks.length){d.unload();d.song=song;renderAll();toast("Os áudios desta música ainda não estão neste aparelho. Vincule o pacote para tocar.",6000);openLink(song);return}
  if(miss.length)toast(miss.length+" faixa(s) sem áudio neste aparelho: "+miss.map(t=>t.name).join(", "),6000);
  if(!d.loaded){const label="Carregando "+song.name;busy(label,0);let ok;try{ok=await(d.key===key&&d.loading?d.loading:loadIntoDeck(d,song,p=>busy(label,p)))}catch(e){busy(null);toast(e.message||"Não foi possível carregar os arquivos.");return}
    busy(null);if(!ok||E.cur!==d)return}
  d.bounds();if(!d.playing){d.anchorPos=d.startPos;d.endHandled=false}
  applyTrackMix(d);applySongPad(d.song);renderAll();padFollow();freeIdle();if(play)startPlay();
}
function nextSong(){const set=curSet();if(!set||S.idx<0)return null;const id=set.songIds[S.idx+1];return id?songById(id):null}
function freeIdle(){const nx=nextSong(),nk=nx&&prepKey(nx);E.decks.forEach(d=>{if(d!==E.cur&&!d.playing&&d.key&&d.key!==nk)d.unload()})}
function maybePreload(){const nx=nextSong();if(!nx||!E.node)return;const k=prepKey(nx);if(E.decks.some(d=>d.key===k))return;
  const other=E.decks.find(d=>d!==E.cur);if(!other||other.playing||other.loading)return;
  const c=E.cur;const remain=c&&c.song?c.endPos-c.pos():0;
  if(S.settings.preload==="always"||(c&&c.playing&&remain<90))loadIntoDeck(other,nx).then(ok=>ok&&renderSide()).catch(()=>{})}
async function startPlay(){const d=E.cur;if(!d)return;ensureCtx();await E.ctx.resume();try{await E.ready}catch(e){return}
  if(!d.loaded){if(S.curSongId)return loadSong(S.curSongId,{play:true,idx:S.idx});return}
  let pos=d.anchorPos;if(pos>=d.endPos-0.05)pos=d.startPos;const ci=pos<=d.startPos+0.05?(d.song.click.countIn||0):0;
  d.play(pos,ci);keepAwake(true);renderTransport()}
function pause(){E.decks.forEach(d=>{if(d.playing)d.stopNow()});cancelClicks();keepAwake(false);renderTransport()}
function stopToStart(){if(E.min){E.min=null;clearInterval(minTimer);E.minX=0}pause();const d=E.cur;if(d&&d.song){d.anchorPos=d.startPos;d.endHandled=false}E.vamp=null;E.queued=null;renderSections();drawArr();renderTime()}
async function goNext(dir){const set=curSet();if(!set||!set.songIds.length)return;let i=S.idx+dir;if(i<0||i>=set.songIds.length){toast(dir>0?"Esta é a última música do repertório.":"Esta é a primeira música do repertório.");return}
  ensureCtx();if(E.cur&&E.cur.playing&&dir>0){await crossfadeTo(i,2);return}const was=E.cur&&E.cur.playing;pause();await loadSong(set.songIds[i],{idx:i,play:was})}
async function crossfadeTo(i,secs){const set=curSet(),id=set.songIds[i],song=songById(id);if(!song)return;await E.ready;
  const from=E.cur,k=prepKey(song);let to=E.decks.find(d=>d.key===k);
  if(!to){to=E.decks.find(d=>d!==from);busy("Carregando "+song.name,0);try{await loadIntoDeck(to,song,p=>busy("Carregando "+song.name,p))}catch(e){busy(null);toast(e.message);return}busy(null)}
  else if(to.loading){busy("Terminando de carregar "+song.name,0.9);await to.loading;busy(null)}
  if(!to.loaded)return;const t=E.ctx.currentTime+0.05;
  if(from.playing){from.handoff=true;from.fade(1,0,secs,t);from.stopAt(t+secs+0.05);const tok=from.token;setTimeout(()=>{if(from.token===tok&&from.handoff){from.playing=false;from.handoff=false;freeIdle()}},(secs+0.3)*1000)}
  cancelClicks();to.bounds();to.play(to.startPos,0);to.fade(0,1,Math.max(0.05,secs*0.5),t);
  E.cur=to;S.idx=i;S.curSongId=id;E.vamp=null;E.queued=null;applyTrackMix(to);applySongPad(to.song);renderAll();padFollow()}
function engineTick(){const c=E.ctx;if(!c||!E.node)return;const now=c.currentTime;
  for(const d of E.decks){if(!d.playing||!d.song||d.handoff)continue;
    if(d.song.click.on)scheduleClicks(d,Math.max(d.clickFrom,now),now+0.15);else d.clickFrom=Math.max(d.clickFrom,now+0.15);
    if(d!==E.cur)continue;const pos=d.pos(),secs=sectionsOf(d);
    if(E.queued&&!d.pending){const q=E.queued;if(q.time<=now+0.4&&q.time>=now){d.jumpAt(q.time,secs[q.idx]?secs[q.idx].start:q.pos);E.queued=null;setTimeout(renderSections,(q.time-now)*1000+30)}else if(q.time<now)E.queued=null}
    if(E.vamp!=null&&!d.pending){const s=secs[E.vamp];if(s&&pos>=s.start-0.05&&pos<s.end&&s.end-pos<0.35)d.jumpAt(d.anchorTime+(s.end-d.anchorPos),s.start)}
    const set=curSet(),tr=(set&&set.trans)||{mode:"stop",xfade:6,gap:2},hasNext=!!nextSong(),remain=d.endPos-pos;
    if(E.vamp==null&&!d.endHandled&&!d.pending){
      if(tr.mode==="xfade"&&hasNext&&remain<=tr.xfade){d.endHandled=true;crossfadeTo(S.idx+1,Math.max(0.5,Math.min(tr.xfade,remain)));continue}
      if(remain<=0.35){d.endHandled=true;const endT=d.anchorTime+(d.endPos-d.anchorPos);d.stopAt(endT);
        setTimeout(async()=>{if(E.cur!==d||!d.endHandled)return;d.playing=false;d.anchorPos=d.endPos;
          if(hasNext&&tr.mode==="auto"){await sleep(Math.max(0,tr.gap)*1000);if(E.cur===d&&!d.playing)await loadSong(set.songIds[S.idx+1],{idx:S.idx+1,play:true})}
          else if(hasNext){await loadSong(set.songIds[S.idx+1],{idx:S.idx+1});toast("Pronta para tocar: "+curSong().name)}
          else{keepAwake(false);renderTransport()}},Math.max(0,endT-now)*1000+40)}}}
  if(!(timers.pl>0)){timers.pl=40;maybePreload()}else timers.pl--;
  if(typeof Live!=="undefined")Live.tick()}
async function keepAwake(on){try{if(on&&!E.wake&&navigator.wakeLock){E.wake=await navigator.wakeLock.request("screen");E.wake.addEventListener("release",()=>E.wake=null)}else if(!on&&E.wake){await E.wake.release();E.wake=null}}catch(e){}}
function gotoSection(i){ensureCtx();const d=E.cur;if(!d||!d.song)return;const s=sectionsOf(d)[i];if(!s)return;
  if(!d.playing){d.anchorPos=s.start;d.endHandled=false;renderSections();drawArr();renderTime();return}
  if(E.queued&&E.queued.idx===i&&!E.queued.forced){E.queued=null;renderSections();if(typeof Stage!=="undefined")Stage.sync();return}  /* tocar de novo cancela a espera */
  if(S.settings.jumpMode==="now"){d.seek(s.start);E.queued=null;renderSections();return}
  const song=d.song,bar=(song.sig||4)*60/(song.bpm*d.ratio),off=(song.beatOffset||0)/d.ratio,p=d.pos();
  let target=off+Math.ceil((p-off)/bar+1e-6)*bar;if(target-p<0.45)target+=bar;
  if(S.settings.jumpMode==="section"){const secs=sectionsOf(d),ci=curSectionIdx(d),cs=secs[ci];if(cs&&cs.end-p>0.12)target=cs.end;if(E.vamp!=null&&E.vamp!==i)E.vamp=null}
  let t=d.anchorTime+(target-d.anchorPos);if(d.pending)t=Math.max(t,d.pending.time+0.01);t=Math.max(t,d.clickFrom+0.001);
  E.queued={idx:i,time:t,pos:s.start};renderSections();if(typeof Stage!=="undefined")Stage.sync()}
/* Ministração: a banda vira fundo (teclado + pad) repetindo a parte atual enquanto o ministro fala;
   ao tocar numa parte, a banda inteira entra no próximo compasso, no tempo. */
let minTimer=null;
function minFactor(t){const x=E.minX||0;if(!x||t.kind==="click")return 1;const keep=S.settings.minBg!=="pad"&&(t.kind==="keys"||t.kind==="pad");return keep?1-x*0.3:1-x}
function minRamp(to,sec){clearInterval(minTimer);const from=E.minX||0,t0=performance.now();
  minTimer=setInterval(()=>{const k=Math.min(1,(performance.now()-t0)/(sec*1000));E.minX=from+(to-from)*k;applyTrackMix(E.cur);if(k>=1)clearInterval(minTimer)},60)}
function minRefresh(){renderTransport();renderSections();drawArr();if(typeof Stage!=="undefined")Stage.sync()}
async function toggleMin(){ensureCtx();if((!E.cur||!E.cur.song)&&S.curSongId){await E.ready;await loadSong(S.curSongId,{idx:S.idx})}const d=E.cur;if(!d||!d.song){toast("Abra uma música primeiro.");return}
  if(E.min){if(E.min.entering)return;if(E.min.next!=null)return minEnter(E.min.next);minExit(1.5);return}
  E.min={prevPad:S.settings.padOn};if(!S.settings.padOn){S.settings.padOn=true;padFollow()}
  if(d.playing){const i=curSectionIdx(d);if(i>=0)E.vamp=i;E.queued=null;minRamp(1,2.5);toast("Ministração: só o pad. Escolha a parte em que a banda vai entrar e desligue Ministrar quando quiser.",5500)}
  else toast("Ministração: pad ligado. Escolha a parte e desligue Ministrar para a banda entrar.",5500);
  minRefresh()}
function minExit(sec){if(!E.min)return;const prev=E.min.prevPad;E.min=null;minRamp(0,sec);if(!prev){S.settings.padOn=false;padFollow()}minRefresh()}
function sectionTap(i){if(E.min&&!E.min.entering){E.min.next=E.min.next===i?null:i;const s=E.cur&&sectionsOf(E.cur)[i];
    if(E.min.next!=null)toast(`"${s?s.name:"Parte"}" em espera. Desligue Ministrar para a banda entrar.`,3500);minRefresh();return}
  gotoSection(i)}
const isWaiting=i=>(E.queued&&E.queued.idx===i)||(E.min&&E.min.next===i);
function minEnter(i){const d=E.cur;if(!d||!d.song)return;const s=sectionsOf(d)[i];if(!s)return;ensureCtx();const prev=E.min.prevPad;
  const padBack=ms=>setTimeout(()=>{if(!E.min&&!prev){S.settings.padOn=false;padFollow()}minRefresh()},ms);
  if(!d.playing){E.min=null;clearInterval(minTimer);E.minX=0;E.vamp=null;E.queued=null;if(!d.loaded)return;applyTrackMix(d);
    d.play(s.start,1);keepAwake(true);padBack((60/(d.song.bpm*d.ratio))*(d.song.sig||4)*1000);minRefresh();return}
  E.vamp=null;E.queued=null;const jm=S.settings.jumpMode;S.settings.jumpMode="bar";gotoSection(i);S.settings.jumpMode=jm;const q=E.queued;if(!q)return;q.forced=true;
  clearInterval(minTimer);E.minX=0;const g={};d.song.tracks.forEach(t=>g[t.id]=trackMatrix(d.song,t));E.minX=1;
  d.post({type:"gainsAt",at:d.F(q.time),g});E.min.entering=true;
  setTimeout(()=>{E.min=null;E.minX=0;applyTrackMix(d)},Math.max(0,q.time-E.ctx.currentTime)*1000+30);
  padBack(Math.max(0,q.time-E.ctx.currentTime)*1000+400);minRefresh()}
function toggleVamp(i){const d=E.cur;if(!d||!d.song)return;if(i==null)i=curSectionIdx(d);if(i<0){toast("Marque as seções da música para usar a repetição.");return}E.vamp=E.vamp===i?null:i;renderSections();drawArr()}

/* ================= Música de exemplo ================= */
const demoCache={};
function demoSong(){const bpm=80,bar=3;return newSong({id:"demo",demo:true,name:"Exemplo DDS",artist:"Música gerada no app",key:"G",bpm,sig:4,duration:50.5,trimEnd:49.5,click:{on:true,sub:1,countIn:1},
  markers:[{name:"Intro",t:0},{name:"Verso",t:4*bar},{name:"Refrão",t:8*bar},{name:"Final",t:12*bar}],
  tracks:[["demo-drums","Bateria","drums"],["demo-bass","Baixo","bass"],["demo-keys","Teclado","keys"],["demo-lead","Melodia","vox"]].map(([id,name,kind])=>({id,name,kind,vol:0.85,pan:0,mute:false,solo:false,peaks:[],dur:50.5}))})}
function demoBuffers(sr){if(demoCache[sr])return demoCache[sr];demoCache[sr]=(async()=>{
  const bpm=80,beat=60/bpm,bars=16,dur=50.5,len=Math.ceil(dur*sr),chords=[[7,11,14],[0,4,7],[4,7,11],[2,6,9]],roots=[7,0,4,2];
  const render=async fn=>{const oc=new OfflineAudioContext(2,len,sr);fn(oc);return oc.startRendering()};
  const noise=oc=>{const b=oc.createBuffer(1,sr,sr),x=b.getChannelData(0);for(let i=0;i<x.length;i++)x[i]=Math.random()*2-1;return b};
  const drums=await render(oc=>{const nb=noise(oc),out=oc.createGain();out.gain.value=0.9;out.connect(oc.destination);
    const kick=t=>{const o=oc.createOscillator(),g=oc.createGain();o.frequency.setValueAtTime(140,t);o.frequency.exponentialRampToValueAtTime(42,t+0.12);g.gain.setValueAtTime(1,t);g.gain.exponentialRampToValueAtTime(0.001,t+0.35);o.connect(g).connect(out);o.start(t);o.stop(t+0.4)};
    const hit=(t,f,type,q,lv,dec)=>{const s=oc.createBufferSource();s.buffer=nb;const fl=oc.createBiquadFilter();fl.type=type;fl.frequency.value=f;fl.Q.value=q;const g=oc.createGain();g.gain.setValueAtTime(lv,t);g.gain.exponentialRampToValueAtTime(0.001,t+dec);s.connect(fl).connect(g).connect(out);s.start(t);s.stop(t+dec+0.02)};
    for(let bar=0;bar<bars;bar++)for(let b=0;b<4;b++){const t=(bar*4+b)*beat;if(bar>=4){if(b%2===0)kick(t);else hit(t,1900,"bandpass",0.8,0.8,0.18)}
      if(bar>=2){hit(t,8000,"highpass",0.7,0.22,0.05);if(bar>=8&&bar<12)hit(t+beat/2,8000,"highpass",0.7,0.16,0.05)}if((bar===8||bar===12)&&b===0)hit(t,5000,"highpass",0.5,0.5,1.4)}
    kick(bars*4*beat)});
  const bass=await render(oc=>{const out=oc.createGain();out.gain.value=0.55;const lp=oc.createBiquadFilter();lp.type="lowpass";lp.frequency.value=500;lp.connect(out).connect(oc.destination);
    for(let bar=4;bar<=bars;bar++){const r=roots[bar%4];for(let h=0;h<(bar===bars?1:2);h++){const t=(bar*4+h*2)*beat,o=oc.createOscillator(),g=oc.createGain();o.type="triangle";o.frequency.value=midiHz(36+r+(r>5?0:12));
      g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+0.01);g.gain.setTargetAtTime(0.5,t+0.05,0.3);g.gain.setTargetAtTime(0,t+beat*1.9,0.05);o.connect(g).connect(lp);o.start(t);o.stop(t+beat*2.2)}}});
  const keys=await render(oc=>{const out=oc.createGain();out.gain.value=0.5;const lp=oc.createBiquadFilter();lp.type="lowpass";lp.frequency.value=1600;lp.connect(out).connect(oc.destination);
    for(let bar=0;bar<=bars;bar++){const ch=chords[bar%4],t=bar*4*beat,end=t+4*beat*(bar===bars?1.6:1);ch.forEach((n,i)=>[-6,6].forEach(dt=>{const o=oc.createOscillator(),g=oc.createGain(),p=oc.createStereoPanner();o.type="sawtooth";o.frequency.value=midiHz(60+n);o.detune.value=dt;p.pan.value=(i-1)*0.4;
      g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07,t+0.06);g.gain.setValueAtTime(0.07,end-0.15);g.gain.linearRampToValueAtTime(0,end);o.connect(g).connect(p).connect(lp);o.start(t);o.stop(end+0.05)}))}});
  const lead=await render(oc=>{const out=oc.createGain();out.gain.value=0.35;out.connect(oc.destination);const mel=[14,12,11,12,9,7,9,11];
    for(let bar=8;bar<12;bar++)for(let n=0;n<2;n++){const t=(bar*4+n*2)*beat,o=oc.createOscillator(),g=oc.createGain();o.type="sine";o.frequency.value=midiHz(60+mel[(bar-8)*2+n]);
      g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.6,t+0.05);g.gain.setTargetAtTime(0,t+beat*1.7,0.08);o.connect(g).connect(out);o.start(t);o.stop(t+beat*2.2)}});
  return{"demo-drums":drums,"demo-bass":bass,"demo-keys":keys,"demo-lead":lead}})();return demoCache[sr]}
async function demoPeaks(song){const b=await demoBuffers(44100);song.tracks.forEach(t=>{const ab=b[t.id];if(!ab)return;const chans=[ab.getChannelData(0)];if(ab.numberOfChannels>1)chans.push(ab.getChannelData(1));const p=peaksOf(chans,900);t.peaks=p.peaks.map(v=>p.max?Math.round(v/p.max*100)/100:0);t.dur=ab.duration})}

/* ================= Importação de pacote ================= */
const IMP={stage:"pick",files:[],pkg:"",steps:[],res:null};
function openImport(){Object.assign(IMP,{stage:"pick",files:[],pkg:"",steps:[],res:null});$("#imp").hidden=false;renderImport()}
function closeImport(){if(IMP.stage==="analyzing")return;$("#imp").hidden=true;if(IMP.stage!=="review")dropTmp();if(IMP.stage==="link")IMP.stage="pick"}
function openLink(song){Object.assign(IMP,{stage:"link",song,files:[],matches:null,steps:[]});$("#imp").hidden=false;renderImport()}
async function linkFiles(list){const song=IMP.song;try{busy("Lendo arquivos",0.3);const {files}=await readAudioFiles(list);busy(null);
    const byName=new Map(files.map(f=>[normFile(f.name),f]));IMP.matches=song.tracks.map(t=>({t,f:byName.get(t.file||normFile(t.name))||byName.get(normFile(t.name))||null}));renderImport()}
  catch(e){busy(null);toast(e.message||"Não foi possível ler os arquivos.",6000)}}
async function saveLink(){const song=IMP.song,m=(IMP.matches||[]).filter(x=>x.f);if(!m.length)return;$("#imp").hidden=true;
  try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
  for(let i=0;i<m.length;i++){busy("Guardando áudios neste aparelho",i/m.length);const ok=await idb("stems","readwrite",st=>st.put(m[i].f.blob,m[i].t.id));if(!ok){busy(null);toast("Sem espaço neste aparelho para os áudios.",7000);return}S.have.add(m[i].t.id)}dropTmp();
  busy(null);IMP.stage="pick";toast(`Áudios de "${song.name}" vinculados: ${m.length} de ${song.tracks.length} faixas.`);await loadSong(song.id,{idx:curSet()?curSet().songIds.indexOf(song.id):-1})}
function renderImport(){const el=$("#impDlg");
  if(IMP.stage==="link"){const song=IMP.song,m=IMP.matches;
    el.innerHTML=`<button class="btn-ghost x" id="impX" aria-label="Fechar">✕</button><h2 id="impTitle">Vincular áudios</h2>
    <p class="muted" style="margin:0"><b style="color:var(--fg)">${esc(song.name)}</b> veio da nuvem com seções, tom e mix, mas os stems ficam em cada aparelho. Envie o mesmo pacote (.zip ou arquivos) usado na importação.</p>
    ${m?`<div class="trklist">${m.map(x=>`<div class="tk" style="--kc:var(${x.f?"--ok":"--danger"})"><i></i><span>${esc(x.t.name)}</span><span class="mono muted" style="text-align:right;font-size:12px">${x.f?"encontrado":"faltando"}</span></div>`).join("")}</div>
      <div class="row" style="justify-content:flex-end"><button class="btn-ghost" id="impAgain">Escolher outros arquivos</button><button class="btn-primary" id="lnkSave"${m.some(x=>x.f)?"":" disabled"}>Guardar ${m.filter(x=>x.f).length} de ${m.length} faixas</button></div>`
    :`<label class="drop" id="drop" for="impIn"><svg viewBox="0 0 48 48"><path d="M24 31V9m0 0l-8 8m8-8l8 8"/><path d="M8 29v8a4 4 0 004 4h24a4 4 0 004-4v-8"/></svg><b>Solte o pacote desta música</b><span class="muted">ou toque para escolher</span></label>`}
    <input type="file" id="impIn" multiple accept=".zip,audio/*,.mp3,.wav,.m4a,.aif,.aiff,.flac,.ogg" hidden>`;return}
  if(IMP.stage==="pick"){el.innerHTML=`<button class="btn-ghost x" id="impX" aria-label="Fechar">✕</button><h2 id="impTitle">Importar pacote</h2>
    <p class="muted" style="margin:0">Envie o .zip do multitrack, os stems, ou só o MP3 da música. O app alinha as faixas, encontra o BPM, o tom, as seções e a cifra que vai aparecendo enquanto toca.</p>
    <label class="drop" id="drop" for="impIn"><svg viewBox="0 0 48 48"><path d="M24 31V9m0 0l-8 8m8-8l8 8"/><path d="M8 29v8a4 4 0 004 4h24a4 4 0 004-4v-8"/></svg><b>Solte o .zip ou os arquivos aqui</b><span class="muted">ou toque para escolher · MP3, WAV, M4A, AIFF, FLAC</span></label>
    <input type="file" id="impIn" multiple accept=".zip,audio/*,.mp3,.wav,.m4a,.aif,.aiff,.flac,.ogg" hidden>`;return}
  if(IMP.stage==="analyzing"){el.innerHTML=`<h2 id="impTitle">Analisando ${esc(IMP.pkg)}</h2><ul class="steps">${IMP.steps.map(s=>`<li class="${s.st}"><span class="st"></span><span>${esc(s.label)}</span><span class="rs">${esc(s.res||"")}</span></li>`).join("")}</ul>`;return}
  const r=IMP.res;el.innerHTML=`<button class="btn-ghost x" id="impX" aria-label="Fechar">✕</button><h2 id="impTitle">Tudo pronto</h2>
    <ul class="steps">${IMP.steps.map(s=>`<li class="${s.st}"><span class="st"></span><span>${esc(s.label)}</span><span class="rs">${esc(s.res||"")}</span></li>`).join("")}</ul>
    <div class="found"><div><span>Faixas</span><b>${r.tracks.length}</b></div><div><span>BPM</span><b class="mono">${r.bpm}</b></div><div><span>Tom</span><b>${esc(r.key)}</b></div><div><span>Seções</span><b>${r.markers.length}</b></div></div>
    ${r.chords&&r.chords.length?`<p class="help" style="margin:0">Cifra detectada: <b class="mono" style="color:var(--fg)">${esc([...new Set(r.chords.map(c=>c.c))].slice(0,8).join(" · "))}</b>. Você pode corrigir em Ajustes depois.</p>`:""}
    <div class="group"><div class="field"><span>Música</span><input type="text" id="iName" value="${esc(r.name)}"></div>
    <div class="field"><span>Artista</span><input type="text" id="iArtist" value="${esc(r.artist)}"></div>
    <div class="field"><span>Tom</span><input type="text" id="iKey" value="${esc(r.key)}"></div>
    ${r.keyAlt?`<p class="help" style="margin:0">Tom estimado pelo áudio. Se não bater, a outra possibilidade é <b>${esc(r.keyAlt)}</b>.</p>`:""}
    <div class="field"><span>BPM</span><input type="number" id="iBpm" min="30" max="260" step="0.01" value="${r.bpm}"></div>
    <div class="field"><span>Compasso</span><select id="iSig">${[[4,"4/4"],[3,"3/4"],[6,"6/8"],[2,"2/4"]].map(([v,l])=>`<option value="${v}"${r.sig===v?" selected":""}>${l}</option>`).join("")}</select></div></div>
    <div class="group"><h3>Faixas</h3><div class="trklist">${r.tracks.map((t,i)=>`<div class="tk" style="--kc:var(${KIND[t.kind].v})"><i></i><input type="text" id="iT${i}" value="${esc(t.name)}" aria-label="Nome da faixa"><select id="iK${i}" aria-label="Tipo da faixa">${Object.entries(KIND).map(([k,v])=>`<option value="${k}"${k===t.kind?" selected":""}>${v.l}</option>`).join("")}</select></div>`).join("")}</div></div>
    <label class="row help"><input type="checkbox" id="iAdd" checked> Adicionar ao repertório "${esc(curSet()?curSet().name:"")}"</label>
    <div class="row" style="justify-content:flex-end"><button class="btn-ghost" id="impCancel">Cancelar</button><button class="btn-primary" id="impSave">Salvar e abrir</button></div>`}
$("#imp").addEventListener("click",e=>{if(e.target.id==="imp"||e.target.closest("#impX,#impCancel"))closeImport();if(e.target.closest("#impSave"))saveImport();if(e.target.closest("#lnkSave"))saveLink();if(e.target.closest("#impAgain")){IMP.matches=null;renderImport()}});
$("#imp").addEventListener("change",e=>{if(e.target.id==="impIn")gatherFiles([...e.target.files])});
$("#imp").addEventListener("dragover",e=>{e.preventDefault();const d=$("#drop");d&&d.classList.add("over")});
$("#imp").addEventListener("dragleave",()=>{const d=$("#drop");d&&d.classList.remove("over")});
$("#imp").addEventListener("drop",e=>{e.preventDefault();if(IMP.stage==="pick"||IMP.stage==="link")gatherFiles([...e.dataTransfer.files])});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("#imp").hidden)closeImport();if(e.key==="Escape")$("#bless").hidden=true});
function step(i,st,res){Object.assign(IMP.steps[i],{st,res});renderImport()}
/* Leitor de .zip leve: lê só o índice e depois uma faixa por vez (Blob.slice), sem carregar o pacote inteiro na memória.
   Cada faixa extraída vai direto para o armazenamento do aparelho e volta como arquivo em disco. Essencial no iPhone. */
function zipName(b,utf){if(utf)return new TextDecoder().decode(b);try{return new TextDecoder("utf-8",{fatal:true}).decode(b)}catch(e){return Array.from(b,c=>String.fromCharCode(c)).join("")}}
async function zipEntries(file){const sz=file.size,tl=Math.min(sz,65557),tail=new DataView(await file.slice(sz-tl).arrayBuffer());
  let e=-1;for(let i=tl-22;i>=0;i--)if(tail.getUint32(i,true)===0x06054b50){e=i;break}
  if(e<0)throw new Error("Este .zip parece incompleto ou corrompido. Baixe de novo e tente outra vez.");
  let n=tail.getUint16(e+10,true),cdSize=tail.getUint32(e+12,true),cdOff=tail.getUint32(e+16,true);
  if((cdOff===0xffffffff||n===0xffff||cdSize===0xffffffff)&&e>=20&&tail.getUint32(e-20,true)===0x07064b50){const o=Number(tail.getBigUint64(e-12,true)),z=new DataView(await file.slice(o,o+56).arrayBuffer());n=Number(z.getBigUint64(32,true));cdSize=Number(z.getBigUint64(40,true));cdOff=Number(z.getBigUint64(48,true))}
  const cd=new DataView(await file.slice(cdOff,cdOff+cdSize).arrayBuffer()),u8=new Uint8Array(cd.buffer),out=[];let q=0;
  for(let k=0;k<n&&q+46<=cd.byteLength&&cd.getUint32(q,true)===0x02014b50;k++){
    const flag=cd.getUint16(q+8,true),method=cd.getUint16(q+10,true),nl=cd.getUint16(q+28,true),xl=cd.getUint16(q+30,true),cl=cd.getUint16(q+32,true);
    let csize=cd.getUint32(q+20,true),usize=cd.getUint32(q+24,true),lho=cd.getUint32(q+42,true);const name=zipName(u8.subarray(q+46,q+46+nl),flag&0x800);
    let x=q+46+nl;const xe=x+xl;while(x+4<=xe){const id=cd.getUint16(x,true),ln=cd.getUint16(x+2,true);if(id===1){let r=x+4;if(usize===0xffffffff){usize=Number(cd.getBigUint64(r,true));r+=8}if(csize===0xffffffff){csize=Number(cd.getBigUint64(r,true));r+=8}if(lho===0xffffffff)lho=Number(cd.getBigUint64(r,true))}x+=4+ln}
    out.push({name,method,csize,usize,lho,enc:!!(flag&1),dir:name.endsWith("/")});q=xe+cl}
  return out}
async function zipEntryBlob(file,en){const h=new DataView(await file.slice(en.lho,en.lho+30).arrayBuffer());if(h.getUint32(0,true)!==0x04034b50)throw new Error("Este .zip parece corrompido.");
  const st=en.lho+30+h.getUint16(26,true)+h.getUint16(28,true),raw=file.slice(st,st+en.csize);
  if(en.enc)throw new Error("Este .zip tem senha. Descompacte e selecione os arquivos de áudio.");
  if(en.method===0)return new Blob([await raw.arrayBuffer()]);
  if(en.method===8){if(typeof DecompressionStream==="undefined")throw new Error("Este navegador não abre .zip grandes. Atualize o aparelho ou descompacte e selecione os arquivos.");
    return new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob()}
  throw new Error("Este .zip usa uma compressão diferente. Descompacte e selecione os arquivos de áudio.")}
/* guarda a faixa no aparelho e devolve a versão em disco (libera a memória) */
async function spillBlob(blob){if(!db)return{blob};const id="tmp_"+uid();const ok=await idb("stems","readwrite",s=>s.put(blob,id));if(!ok)throw new Error("Sem espaço neste aparelho para as faixas. Libere espaço e tente de novo.");
  const back=await idb("stems","readonly",s=>s.get(id));return{blob:back&&back!==true?back:blob,tmp:id}}
function dropTmp(){const ids=IMP.tmp||[];IMP.tmp=[];ids.forEach(id=>idb("stems","readwrite",s=>s.delete(id)))}
async function readAudioFiles(list,onProg){let files=[],pkg="";const zip=list.find(f=>/\.zip$/i.test(f.name));
  if(zip){const ents=(await zipEntries(zip)).filter(f=>!f.dir&&AUDIO_EXT.test(f.name)&&!/(^|\/)(__MACOSX|\.)/.test(f.name));
    IMP.tmp=IMP.tmp||[];
    for(let i=0;i<ents.length;i++){onProg&&onProg(i,ents.length);let b=await zipEntryBlob(zip,ents[i]);const s=await spillBlob(b);b=null;if(s.tmp)IMP.tmp.push(s.tmp);
      files.push({name:ents[i].name.split("/").pop(),blob:s.blob});await sleep(0)}
    pkg=zip.name}
  else{files=list.filter(f=>AUDIO_EXT.test(f.name)).map(f=>({name:f.name,blob:f}));pkg=(list[0].webkitRelativePath||"").split("/")[0]||list[0].name}
  if(!files.length)throw new Error("Não encontrei arquivos de áudio no que foi enviado.");return{files,pkg}}
const normFile=n=>String(n||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\.[a-z0-9]{2,4}$/,"").replace(/[_\s.\-]+/g," ").trim();
function missingTracks(song){if(!song||song.demo)return[];return song.tracks.filter(t=>!S.have.has(t.id))}
async function gatherFiles(list){if(!list.length)return;ensureCtx();
  // copia os arquivos para a memória antes de redesenhar a janela: alguns navegadores perdem o acesso quando o campo some
  const total=list.reduce((a,f)=>a+(f.size||0),0);
  try{if(total<40e6){busy("Lendo arquivos",0.1);list=await Promise.all(list.map(async f=>new File([await f.arrayBuffer()],f.name,{type:f.type||""})));busy(null)}}
  catch(e){busy(null);toast("Não consegui ler o arquivo escolhido. Tente escolher de novo.",6000);return}
  if(IMP.stage==="link")return linkFiles(list);
  let files=[],pkg="";const zip=list.find(f=>/\.zip$/i.test(f.name));
  IMP.steps=[{label:"Abrindo o pacote",st:"run"},{label:"Lendo as faixas",st:""},{label:"Sincronizando pelo ponto zero",st:""},{label:"BPM e compasso",st:""},{label:"Tom da música",st:""},{label:"Seções",st:""},{label:"Cifra (acordes)",st:""}];
  IMP.stage="analyzing";IMP.pkg=zip?zip.name.replace(/\.zip$/i,"").replace(/^\d{6,}_/,""):"faixas";renderImport();
  dropTmp();try{({files,pkg}=await readAudioFiles(list,(i,n)=>step(0,"run",`faixa ${i+1} de ${n}`)));
    step(0,"ok",files.length+" arquivos");await analyzePackage(files,pkg)}
  catch(err){dropTmp();IMP.stage="pick";renderImport();toast(err.message||"Não foi possível ler o pacote.",6000)}}
async function analyzePackage(files,pkg){const sr=E.SR,down=Math.max(1,Math.round(sr/11025)),asr=sr/down;
  const tracks=[];let clickMono=null,guides=[],chromas=[],dur=0,lastSound=0,mix=null;
  step(1,"run","0 de "+files.length);
  for(let i=0;i<files.length;i++){const f=files[i];let b;try{b=await decodeBlob(f.blob,sr)}catch(e){continue}
    const name=files.length===1?"Música completa":f.name.replace(/\.[^.]+$/,"").replace(/[_]+/g," ").trim(),kind=files.length===1?"other":detectKind(name);
    const chans=[b.getChannelData(0)];if(b.numberOfChannels>1)chans.push(b.getChannelData(1));
    const p=peaksOf(chans,900),first=p.peaks.findIndex(v=>v>0.01);
    const t={id:uid(),name,file:normFile(f.name),kind,vol:kind==="click"||kind==="guide"?0.8:0.85,pan:0,mute:false,solo:false,dur:b.duration,ch:isMonoBuf(b)?1:2,
      peaks:p.peaks.map(v=>p.max?Math.round(v/p.max*100)/100:0),first:first<0?null:first/900*b.duration,blob:f.blob};
    dur=Math.max(dur,b.duration);lastSound=Math.max(lastSound,p.lastSample/sr);
    if(kind==="click"&&!clickMono)clickMono=toMonoDown(chans,down);
    if(kind==="guide")guides.push({t,mono:toMonoDown(chans,down)});
    if(kind!=="click"&&kind!=="guide"){const m=toMonoDown(chans,down);if(!mix||mix.length<m.length){const nm=new Float32Array(m.length);if(mix)nm.set(mix);mix=nm}for(let j=0;j<m.length;j++)mix[j]+=m[j]}
    if(["bass","keys","gtr"].includes(kind)&&chromas.length<5){const m=toMonoDown(chans,down);chromas.push(chromaOf(m,asr,Math.min(15,b.duration*0.1),Math.min(b.duration,140)))}
    tracks.push(t);b=null;step(1,"run",(i+1)+" de "+files.length);await sleep(0)}
  if(!tracks.length)throw new Error("Nenhum arquivo de áudio pôde ser lido.");
  tracks.sort((a,b)=>KIND_ORDER[a.kind]-KIND_ORDER[b.kind]||a.name.localeCompare(b.name,"pt"));
  step(1,"ok",tracks.length+" faixas");
  step(2,"ok",`${tracks.length} faixas no mesmo ponto zero · ${fmt(dur)}`);
  step(3,"run");let bpm=120,offset=0,bpmOk=false,fromClick=false;
  const nmB=/(\d{2,3}(?:[.,]\d)?)\s?bpm/i.exec(pkg+" "+files.map(f=>f.name).join(" ")),nameBpm=nmB?parseFloat(nmB[1].replace(",",".")):0;
  const fixHalf=b=>{if(!nameBpm)return b;const r=b/nameBpm;return Math.abs(r-2)<0.06||Math.abs(r-0.5)<0.03||Math.abs(r-1)<0.03?nameBpm:b};
  if(clickMono){const c=detectClick(clickMono,asr);if(c){bpm=fixHalf(c.bpm);offset=c.offset;bpmOk=true;fromClick=true;step(3,"ok",bpm+" BPM pelo metrônomo"+(bpm!==c.bpm?" (confirmado pelo nome)":""))}}
  await sleep(0);let ana=null,gm=null;const guideMarks=(b,o)=>{if(!guides.length)return null;guides.sort((a,c)=>(a.t.first??1e9)-(c.t.first??1e9));const ms=detectSections(guides[0].mono,asr,b,o,4);return ms.length>1?ms:null};
  if(mix){try{if(fromClick){gm=guideMarks(bpm,offset);ana=analyzeMix(mix,asr,{bpm,offset,sig:4,bounds:gm&&gm.map(x=>x.t)})}
    else{ana=analyzeMix(mix,asr,null);if(ana&&fixHalf(ana.bpm)!==ana.bpm)ana=analyzeMix(mix,asr,{bpm:nameBpm,offset:ana.offset,sig:4})||ana;if(ana){gm=guideMarks(ana.bpm,ana.offset);if(gm)ana=analyzeMix(mix,asr,{bpm:ana.bpm,offset:ana.offset,sig:4,bounds:gm.map(x=>x.t)})}}}catch(e){console.warn(e)}}
  else if(fromClick)gm=guideMarks(bpm,offset);
  if(!bpmOk&&ana){bpm=ana.bpm;offset=ana.offset;bpmOk=true;step(3,"ok",bpm+" BPM pela batida")}
  if(!bpmOk){const m=/(\d{2,3}(?:[.,]\d)?)\s?bpm/i.exec(files.map(f=>f.name).join(" ")+" "+pkg);if(m){bpm=parseFloat(m[1].replace(",","."));bpmOk=true;step(3,"ok",bpm+" BPM (pelo nome)")}else step(3,"warn","não detectado · ajuste depois")}
  await sleep(0);step(4,"run");let key="—",keyAlt="";
  if(chromas.length){const k=detectKey(chromas);key=keyName(k.best.i,k.best.minor);keyAlt=keyName(k.alt.i,k.alt.minor);step(4,"ok",k.confidence>0.05?key:key+" ou "+keyAlt)}
  else if(ana){key=ana.key;keyAlt=ana.keyAlt;step(4,"ok",ana.keyConf>0.05?key:key+" ou "+keyAlt)}else step(4,"warn","não detectado");
  await sleep(0);step(5,"run");let markers=[{name:"Intro",t:0}];
  if(ana&&ana.sections.length>1){markers=renumberSections(ana.sections);step(5,"ok",markers.length+" partes com nome"+(gm?" (pela guia)":""))}
  else if(gm){markers=gm;step(5,"ok",gm.length+" partes pela guia")}
  if(markers.length<2)step(5,"warn","marque depois em Ajustes");
  const chords=ana?ana.chords:[];step(6,chords.length?"ok":"warn",chords.length?chords.length+" trocas de acorde":"não detectada");
  const nm=parsePackageName(pkg);
  IMP.res={name:nm.title||"Nova música",artist:nm.artist,key,keyAlt:key!==keyAlt?keyAlt:"",bpm,offset,sig:4,markers,tracks,dur,lastSound,hasClick:!!clickMono,chords};
  IMP.stage="review";renderImport()}
async function saveImport(){const r=IMP.res;if(!r)return;
  r.tracks.forEach((t,i)=>{t.name=($("#iT"+i).value||t.name).trim();t.kind=$("#iK"+i).value});
  const song=newSong({name:$("#iName").value.trim()||r.name,artist:$("#iArtist").value.trim(),key:$("#iKey").value.trim()||r.key,bpm:parseFloat($("#iBpm").value)||r.bpm,sig:parseInt($("#iSig").value)||4,
    beatOffset:r.offset,duration:r.dur,trimEnd:r.lastSound>0&&r.lastSound+1.5<r.dur?Math.round((r.lastSound+1.5)*100)/100:null,markers:r.markers,
    click:{on:!r.hasClick,sub:1,countIn:r.hasClick?0:1},chords:r.chords||[],tracks:r.tracks.map(({blob,first,...t})=>t)});
  const add=$("#iAdd").checked;$("#imp").hidden=true;busy("Salvando no aparelho",0);
  try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
  for(let i=0;i<r.tracks.length;i++){const ok=await idb("stems","readwrite",s=>s.put(r.tracks[i].blob,r.tracks[i].id));if(!ok){busy(null);toast("Sem espaço para salvar as faixas neste aparelho. Libere espaço e importe de novo.",7000);return}S.have.add(r.tracks[i].id);busy("Salvando no aparelho",(i+1)/r.tracks.length)}
  busy(null);IMP.res=null;dropTmp();S.songs.push(song);saveSong(song);
  const set=curSet();if(add&&set){set.songIds.push(song.id);saveSet(set)}
  toast(`"${song.name}" importada: ${song.tracks.length} faixas sincronizadas.`);
  const i=set?set.songIds.lastIndexOf(song.id):-1;if(!(E.cur&&E.cur.playing))await loadSong(song.id,{idx:i});else renderAll()}

/* ================= Interface ================= */
const PLAY='<path d="M8 5l12 7-12 7z"/>',PAUSE='<rect x="6" y="5" width="4.2" height="14" rx="1.2"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2"/>';
function renderAll(){renderSetPick();renderHero();renderTransport();renderSections();renderArr();renderSide();renderTime()}
function renderSetPick(){$("#setSel").innerHTML=S.sets.map(x=>`<option value="${x.id}"${x.id===S.currentSet?" selected":""}>${esc(x.name)}</option>`).join("")}
function renderHero(){const s=curSong(),set=curSet();
  $("#hTitle").textContent=s?cleanTitle(s.name):"DDS MultiTrack";$("#hArtist").textContent=s?(s.artist||""):"Importe o pacote de uma música para começar.";
  if(!s){$("#hChips").innerHTML="";return}
  const k=transposeKey(s.key,s.applied.semi),bpm=+(s.bpm*s.applied.tempo/100).toFixed(2);
  $("#hChips").innerHTML=`<span class="chip">Tom <b>${esc(k)}</b>${s.applied.semi?`<span class="mono">${s.applied.semi>0?"+":""}${s.applied.semi}</span>`:""}</span><span class="chip"><b>${bpm}</b> BPM</span><span class="chip"><b>${s.sig===6?"6/8":s.sig+"/4"}</b></span><span class="chip"><b>${s.tracks.length}</b> ${s.tracks.length>1?"faixas":"faixa"}</span>${s.demo?'<span class="chip warn">Exemplo</span>':""}${missingTracks(s).length?`<button class="chip warn" data-act="link">Áudios faltando neste aparelho · vincular</button>`:""}`;
  $("#mbTitle").textContent=s.name}
function renderTransport(){const d=E.cur,on=!!(d&&d.playing);document.querySelectorAll(".pi").forEach(x=>x.innerHTML=on?PAUSE:PLAY);
  $("#bPlay").setAttribute("aria-label",on?"Pausar":"Tocar");$("#mPlay").setAttribute("aria-label",on?"Pausar":"Tocar");
  const set=curSet(),eb=$("#hEyebrow");eb.classList.toggle("on",on);eb.querySelector("span").textContent=(on?"Tocando agora":"Pronto")+(set&&S.idx>=0?` · ${S.idx+1} de ${set.songIds.length}`:"");
  $("#tIem").classList.toggle("on",S.settings.iem);$("#tPad").classList.toggle("on",S.settings.padOn);const s=curSong();$("#tClick").classList.toggle("on",!!(s&&s.click.on));$("#mstVol").value=S.settings.master}
function songPosOrig(){const d=E.cur;if(!d||!d.song)return 0;return d.pos()*(d.ratio||1)}
let lastBeat=-1;
function renderTime(){const d=E.cur,s=curSong();let cur=0,tot=0;
  if(d&&d.song&&d.song===s&&d.loaded){cur=Math.max(0,d.pos()-d.startPos);tot=d.endPos-d.startPos}else if(s){const r=s.applied.tempo/100;tot=((s.trimEnd??s.duration)-(s.trimStart||0))/r}
  $("#tc").innerHTML=`${fmt(cur)}<small>/ ${fmt(tot)}</small>`;$("#mbTime").textContent=fmt(cur)+" / "+fmt(tot);$("#mbProg").style.width=(tot?clamp(cur/tot,0,1)*100:0)+"%";
  const sig=s?s.sig||4:4,beatsEl=$("#beats");if(beatsEl.children.length!==sig)beatsEl.innerHTML=Array.from({length:sig},(_,i)=>`<i class="${i===0?"one":""}"></i>`).join("");
  if(!s){$("#bb").textContent="Compasso —";$("#chordBox").hidden=true;return}
  const ch=s.chords||[];const cb=$("#chordBox");cb.hidden=!ch.length;
  if(ch.length){const po=d&&d.song===s?songPosOrig():(s.trimStart||0);let ci=-1;for(let i=0;i<ch.length;i++){if(ch[i].t<=po+0.05)ci=i;else break}
    const cur=transposeChord((ch[Math.max(0,ci)]||{}).c||"",s.applied.semi),nx=ch[ci+1]?transposeChord(ch[ci+1].c,s.applied.semi):"";
    if(cb.dataset.k!==cur+"|"+nx){cb.dataset.k=cur+"|"+nx;$("#chordNow").textContent=cur;$("#chordNext").textContent=nx?"→ "+nx:""}}
  const o=d&&d.song===s?songPosOrig():(s.trimStart||0),rel=o-(s.beatOffset||0),bi=Math.floor(rel/(60/s.bpm)+1e-6);
  const bar=rel<0?0:Math.floor(bi/sig)+1,beat=rel<0?0:(bi%sig)+1;$("#bb").textContent="Compasso "+bar+" · tempo "+(beat||"—");
  if(bi!==lastBeat){lastBeat=bi;[...beatsEl.children].forEach((x,i)=>x.classList.toggle("on",d&&d.playing&&i===beat-1))}}

/* Organizar partes de uma música já importada: detecta as que faltam e dá nome às genéricas */
const SEC_OPTS=["Intro","Verso","Pré-refrão","Refrão","Ponte","Instrumental","Interlúdio","Solo","Tag","Final"];
let organizing=false;
async function organizeSections(song){if(!song||organizing)return;organizing=true;ensureCtx();const sr=E.SR,down=Math.max(1,Math.round(sr/11025)),asr=sr/down;
  let mix=null,guide=null;busy("Organizando as partes",0.02);
  try{for(let i=0;i<song.tracks.length;i++){const t=song.tracks[i];let b=await stemBuffer(song,t);if(!b)continue;
      const chans=[b.getChannelData(0)];if(b.numberOfChannels>1)chans.push(b.getChannelData(1));const m=toMonoDown(chans,down);b=null;
      if(t.kind==="click"){}else if(t.kind==="guide"){if(!guide)guide=m}
      else{if(!mix||mix.length<m.length){const nm=new Float32Array(m.length);if(mix)nm.set(mix);mix=nm}for(let j=0;j<m.length;j++)mix[j]+=m[j]}
      busy("Organizando as partes",0.05+0.8*(i+1)/song.tracks.length);await sleep(0)}
    if(!mix){busy(null);toast("Os áudios desta música não estão neste aparelho. Vincule o pacote e tente de novo.",6000);return}
    const existing=[...song.markers].sort((a,b)=>a.t-b.t),hasReal=existing.length>2;let bounds=hasReal?existing.map(m=>m.t):null;
    if(!bounds&&guide){const g=detectSections(guide,asr,song.bpm,song.beatOffset||0,song.sig||4);if(g.length>1)bounds=g.map(x=>x.t)}
    busy("Organizando as partes",0.9);await sleep(0);
    const ana=analyzeMix(mix,asr,{bpm:song.bpm,offset:song.beatOffset||0,sig:song.sig||4,bounds});busy(null);
    if(!ana||ana.sections.length<2){toast("Não consegui identificar as partes desta música. Marque em Ajustes.",6000);return}
    const base=n=>n.replace(/\s+\d+$/,"").trim();let ms;
    if(hasReal)ms=existing.map(m=>{const auto=ana.sections.reduce((b,x)=>Math.abs(x.t-m.t)<Math.abs(b.t-m.t)?x:b,ana.sections[0]);return{name:GENERIC_SEC.test(m.name)?base(auto.name):base(m.name),t:m.t}});
    else ms=ana.sections.map(x=>({name:base(x.name),t:x.t}));
    song.markers=renumberSections(ms);let extra="";if(!(song.chords&&song.chords.length)&&ana.chords&&ana.chords.length){song.chords=ana.chords;extra=" e a cifra foi detectada"}
    E.vamp=null;E.queued=null;saveSong(song);renderAll();toast(`${song.markers.length} partes organizadas${extra}. Toque numa parte para ir até ela.`,5000)}
  catch(e){busy(null);console.warn(e);toast("Não foi possível organizar as partes: "+(e.message||e),6000)}
  finally{organizing=false}}
/* ---- edição das partes: mover por compasso, arrastar no mapa, incluir e excluir ---- */
function secBarLen(s){return(s.sig||4)*60/s.bpm}
function secSnap(s,t){const bl=secBarLen(s),o=s.beatOffset||0;return Math.max(0,o+Math.round((t-o)/bl)*bl)}
function secBarNo(s,t){return Math.max(1,Math.round((t-(s.beatOffset||0))/secBarLen(s))+1)}
function secSorted(s){return[...s.markers].sort((a,b)=>a.t-b.t)}
function secCommit(s,quiet){s.markers.sort((a,b)=>a.t-b.t);renumberSections(s.markers);if(!quiet)saveSong(s);E.vamp=null;E.queued=null;renderSections();drawArr();if(typeof Stage!=="undefined")Stage.render();if(S.side==="cfg")renderSide()}
function secLimits(s,m){const ms=secSorted(s),i=ms.indexOf(m),bl=secBarLen(s);return[i>0?ms[i-1].t+bl*0.99:0,i<ms.length-1?ms[i+1].t-bl*0.99:Math.max(0,s.duration-bl)]}
function secMove(s,i,dBars){const m=secSorted(s)[i];if(!m)return;const[lo,hi]=secLimits(s,m),t=m.t+dBars*secBarLen(s);
  if(t<lo-0.01||t>hi+0.01){toast(dBars<0?"Encostou na parte anterior.":"Encostou na próxima parte.");return}m.t=Math.max(0,t);secCommit(s)}
function secDrag(s,m,t){const[lo,hi]=secLimits(s,m);m.t=clamp(secSnap(s,t),lo,hi)}
function secDelete(s,i){const ms=secSorted(s);if(ms.length<=1){toast("A música precisa de pelo menos uma parte.");return}const m=ms[i];s.markers.splice(s.markers.indexOf(m),1);toast(`"${m.name}" removida.`);secCommit(s)}
function secAdd(s,t,name){t=secSnap(s,t);const bl=secBarLen(s);if(s.markers.some(m=>Math.abs(m.t-t)<bl*0.5)){toast("Já existe uma parte nesse compasso. Ande um pouco a música e tente de novo.");return}
  s.markers.push({name:name||"Verso",t});toast(`Nova parte no compasso ${secBarNo(s,t)}. Escolha o nome dela.`,3500);secCommit(s)}
function secEditHTML(s,cls){const ms=secSorted(s),bl=secBarLen(s),now=E.cur&&E.cur.song===s?songPosOrig():0;
  return ms.map((m,i)=>{const b=m.name.replace(/\s+\d+$/,""),opts=SEC_OPTS.includes(b)?SEC_OPTS:[b,...SEC_OPTS];
    return`<div class="${cls} sedit"><select data-secname="${i}" aria-label="Nome da parte ${i+1}">${opts.map(o=>`<option${o===b?" selected":""}>${esc(o)}</option>`).join("")}</select>
      <div class="secctl"><button data-secmove="${i}" data-d="-1" aria-label="Começar 1 compasso antes">‹</button><span>c ${secBarNo(s,m.t)}</span><button data-secmove="${i}" data-d="1" aria-label="Começar 1 compasso depois">›</button><button class="del" data-secdel="${i}" aria-label="Excluir ${esc(m.name)}">✕</button></div></div>`}).join("")+
    `<div class="secfoot"><button data-act="secadd">+ Nova parte aqui (c ${secBarNo(s,secSnap(s,now))})</button><button class="on" data-act="secdone">✓ Concluir</button><p>Toque em ‹ › para mover o início de cada parte. Também dá para arrastar as linhas brancas no mapa da música.</p></div>`}
function secEditClick(b){const s=curSong();if(!s)return false;
  if(b.dataset.secmove!=null){secMove(s,+b.dataset.secmove,+b.dataset.d);return true}
  if(b.dataset.secdel!=null){if(confirmArm(b,"Excluir?"))secDelete(s,+b.dataset.secdel);return true}
  if(b.dataset.act==="secadd"){secAdd(s,E.cur&&E.cur.song===s?songPosOrig():0);return true}
  if(b.dataset.act==="secdone"){E.secEdit=false;s.markers.sort((a,b)=>a.t-b.t);renderSections();drawArr();if(typeof Stage!=="undefined")Stage.render();return true}
  return false}
function confirmArm(b,label){if(b.dataset.armed)return true;b.dataset.armed=1;const old=b.textContent;b.textContent=label;b.classList.add("armed");setTimeout(()=>{if(b.isConnected){delete b.dataset.armed;b.textContent=old;b.classList.remove("armed")}},3000);return false}
/* tira do título o que é técnico (ex.: "-G 150.00", "120bpm") */
function cleanTitle(n){return String(n||"").replace(/[\s_-]+[A-G](?:#|b)?m?\s+\d{2,3}(?:[.,]\d+)?\s*$/,"").replace(/[\s_-]*\d{2,3}(?:[.,]\d+)?\s?bpm\b/ig,"").replace(/[\s-]+$/,"").trim()||n}
function renderSections(){const el=$("#secrail"),d=E.cur,s=curSong();if(!s){el.innerHTML="";return}
  const dd=d&&d.song===s?d:{song:s,ratio:s.applied.tempo/100,endPos:(s.trimEnd??s.duration)/(s.applied.tempo/100),pos:()=>(s.trimStart||0)/(s.applied.tempo/100)};
  const secs=sectionsOf(dd);const orgBtn=`<button class="vampbtn org" data-act="org" title="Detecta as partes e dá nome (Verso, Refrão, Ponte…)">✨ Organizar partes</button>`;
  if(secs.length<2&&!E.secEdit){el.innerHTML='<span class="hint">Esta música ainda não tem partes.</span>'+orgBtn;return}
  if(E.secEdit){el.innerHTML=secEditHTML(s,"sec");return}
  const generic=s.markers.some(m=>GENERIC_SEC.test(m.name));
  const ci=curSectionIdx(dd),bar=(s.sig||4)*60/s.bpm,r=dd.ratio;
  el.innerHTML=secs.map((x,i)=>`<button class="sec${i===ci?" cur":""}${isWaiting(i)?" queued":""}${E.vamp===i?" vamp":""}" data-sec="${i}" title="Tecla ${i+1} · toque duplo repete"><span class="nm">${esc(x.name)}</span><span class="sub">${E.vamp===i?"repetindo":"c "+(Math.round((x.start*r-(s.beatOffset||0))/bar)+1)}</span></button>`).join("")+
    `<button class="vampbtn${E.vamp!=null?" on":""}" id="bVamp" title="Repete a seção atual até soltar (V)"><svg class="icon" viewBox="0 0 24 24"><path d="M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z"/></svg>${E.vamp!=null?"Soltar":"Repetir seção"}</button>`+
    `<button class="vampbtn min${E.min?" on":""}" data-act="min" title="A banda vira fundo e repete a parte até você tocar onde quer entrar (M)">🎙 ${E.min?(E.min.entering?"Entrando…":E.min.next!=null?"Entrar agora":"Sair da ministração"):"Ministrar"}</button>`+
    (generic?orgBtn:"")+`<button class="vampbtn ghost" data-act="secedit" title="Renomear as partes">✎ Editar partes</button>`}
$("#secrail").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;if(b.id==="bVamp")return toggleVamp(E.vamp);
  if(b.dataset.act==="org")return organizeSections(curSong());if(b.dataset.act==="secedit"){E.secEdit=true;renderSections();drawArr();return}if(secEditClick(b))return;
  if(b.dataset.act==="min")return toggleMin();if(b.dataset.act==="stage")return Stage.open();
  if(b.dataset.sec!=null)sectionTap(+b.dataset.sec)});
$("#secrail").addEventListener("change",e=>{const t=e.target;if(t.dataset.secname==null)return;const s=curSong();if(!s)return;const sorted=[...s.markers].sort((a,b)=>a.t-b.t);
  sorted[+t.dataset.secname].name=t.value;renumberSections(s.markers);saveSong(s);renderSections();renderArr();renderSide()});
$("#secrail").addEventListener("dblclick",e=>{const b=e.target.closest("[data-sec]");if(b)toggleVamp(+b.dataset.sec)});

/* Faixas: cabeçalhos + onda alinhada */
const arrCanvas=document.createElement("canvas");arrCanvas.id="arr";arrCanvas.setAttribute("aria-label","Faixas sincronizadas; toque para ir ao ponto");
function renderArr(){const s=curSong(),body=$("#arrBody");
  if(!s){$("#arrInfo").textContent="";body.innerHTML=`<div class="empty-arr"><h3>Nenhuma música aberta</h3><span>Importe o .zip de uma música. As faixas aparecem aqui alinhadas, com mixer por faixa.</span><button class="btn-primary" data-act="import">+ Importar pacote</button></div>`;return}
  const miss=missingTracks(s).length;$("#arrInfo").innerHTML=miss?`<button class="chip warn" data-act="link">${miss} de ${s.tracks.length} faixas sem áudio aqui · vincular</button>`:esc(s.tracks.length>1?s.tracks.length+" faixas sincronizadas":"Música completa · cifra e seções automáticas");
  const anySolo=s.tracks.some(t=>t.solo);
  body.innerHTML=`<div class="arr-body"><div class="heads"><div class="rs"><span class="eyebrow">Faixa</span></div>${(s.chords||[]).length?'<div class="chh"><span class="eyebrow">Cifra</span></div>':""}${s.tracks.map(t=>`<div class="lh${t.mute||(anySolo&&!t.solo)?" dim":""}" style="--kc:var(${KIND[t.kind||"other"].v})">
      <div class="meta"><span class="nm" title="${esc(t.name)}">${esc(t.name)}</span><span class="kd">${KIND[t.kind||"other"].l}</span></div>
      <input type="range" min="0" max="1.25" step="0.01" value="${t.vol}" data-tid="${t.id}" aria-label="Volume ${esc(t.name)}" title="Volume (toque duplo volta ao padrão)">
      <div class="ms"><button class="m${t.mute?" on":""}" data-tid="${t.id}" data-f="mute" aria-label="Mudo ${esc(t.name)}">M</button><button class="s${t.solo?" on":""}" data-tid="${t.id}" data-f="solo" aria-label="Solo ${esc(t.name)}">S</button>${routeBtn(t)}</div></div>`).join("")}</div><div class="canvas-wrap" id="cvWrap"></div></div>`;
  $("#cvWrap").appendChild(arrCanvas);drawArr()}
$("#arrBody").addEventListener("input",e=>{const t=e.target;if(!t.dataset.tid)return;const s=curSong(),tr=s.tracks.find(x=>x.id===t.dataset.tid);tr.vol=+t.value;saveSong(s);applyTrackMix(E.cur)});
$("#arrBody").addEventListener("dblclick",e=>{const t=e.target;if(t.type==="range"&&t.dataset.tid){t.value=0.85;t.dispatchEvent(new Event("input",{bubbles:true}))}});
$("#arrBody").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.act==="import")return openImport();if(b.dataset.act==="link")return;
  const s=curSong(),tr=s&&s.tracks.find(x=>x.id===b.dataset.tid);if(!tr)return;if(b.dataset.route)return cycleRoute(s,tr);tr[b.dataset.f]=!tr[b.dataset.f];saveSong(s,{local:true});applyTrackMix(E.cur);renderArr()});
function drawArr(){const s=curSong();if(!s||!arrCanvas.isConnected)return;const wrap=arrCanvas.parentElement,dpr=window.devicePixelRatio||1,W=wrap.clientWidth;
  const LH=parseFloat(cv("--lane"))||50,RH0=parseFloat(cv("--ruler"))||30,CH=(s.chords||[]).length?(parseFloat(cv("--chordrow"))||26):0,RH=RH0+CH,H=RH+s.tracks.length*LH;if(!W)return;
  if(arrCanvas.width!==Math.round(W*dpr)||arrCanvas.height!==Math.round(H*dpr)){arrCanvas.width=Math.round(W*dpr);arrCanvas.height=Math.round(H*dpr);arrCanvas.style.height=H+"px"}
  const g=arrCanvas.getContext("2d");g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
  const total=s.duration||1,X=t=>t/total*W,d=E.cur,pos=d&&d.song===s&&d.loaded?songPosOrig():(d&&d.song===s?songPosOrig():(s.trimStart||0));
  const anySolo=s.tracks.some(t=>t.solo),r=s.applied.tempo/100,ms=[...s.markers].sort((a,b)=>a.t-b.t);
  // faixas alternadas
  g.fillStyle=cv("--surface");g.fillRect(0,0,W,H);
  ms.forEach((m,i)=>{if(i%2)return;const x0=X(m.t),x1=X(i+1<ms.length?ms[i+1].t:total);g.fillStyle="rgba(255,255,255,0.025)";g.fillRect(x0,RH,x1-x0,H-RH)});
  if(E.vamp!=null&&ms[E.vamp]){const x0=X(ms[E.vamp].t),x1=X(E.vamp+1<ms.length?ms[E.vamp+1].t:total);g.fillStyle="rgba(255,181,71,0.12)";g.fillRect(x0,0,x1-x0,H)}
  // ondas
  s.tracks.forEach((t,i)=>{const y0=RH+i*LH,mid=y0+LH/2,amp=LH/2-7,col=cv(KIND[t.kind||"other"].v),pk=t.peaks||[],P=pk.length,off=t.mute||(anySolo&&!t.solo);
    g.fillStyle=cv("--line");g.fillRect(0,y0+LH-1,W,1);if(!P)return;
    for(let x=0;x<W;x+=2){const tt=x/W*total;if(tt>t.dur)break;const v=pk[Math.min(P-1,Math.floor(tt/t.dur*P))];if(v<0.01)continue;const a=Math.max(0.8,v*amp);
      g.globalAlpha=off?0.18:(tt<pos?0.95:0.42);g.fillStyle=off?cv("--muted"):col;g.fillRect(x,mid-a,1.5,a*2)}
    g.globalAlpha=1;
    if(innerWidth<=760){/* no celular: nome da faixa dentro da própria onda */
      g.save();g.font="700 11px "+cv("--f-display");g.textBaseline="middle";const lb=t.name,tw=g.measureText(lb).width;
      g.globalAlpha=0.82;g.fillStyle=cv("--bg")||"#0b0d12";g.beginPath();(g.roundRect?g.roundRect(4,y0+4,tw+12,17,5):g.rect(4,y0+4,tw+12,17));g.fill();
      g.globalAlpha=off?0.5:1;g.fillStyle=col;g.fillText(lb,10,y0+12.5);g.restore()}});
  // corte de início/fim
  g.fillStyle="rgba(10,12,17,0.66)";if(s.trimStart>0)g.fillRect(0,RH,X(s.trimStart),H-RH);if(s.trimEnd!=null&&s.trimEnd<total)g.fillRect(X(s.trimEnd),RH,W-X(s.trimEnd),H-RH);
  // régua com compassos
  g.fillStyle=cv("--surface-2");g.fillRect(0,0,W,RH);g.fillStyle=cv("--line");g.fillRect(0,RH-1,W,1);
  if(CH){g.fillStyle=cv("--bg");g.fillRect(0,RH0,W,CH);g.fillStyle=cv("--line");g.fillRect(0,RH0-1,W,1);const chs=s.chords,semi=s.applied.semi;g.font="700 12px "+cv("--f-mono");g.textBaseline="middle";
    chs.forEach((c,i)=>{const x0=X(c.t),x1=X(chs[i+1]?chs[i+1].t:total),w=x1-x0;g.fillStyle=cv("--line-2");g.fillRect(Math.round(x0),RH0+3,1,CH-6);
      const name=transposeChord(c.c,semi),tw=g.measureText(name).width;if(w>tw+6){g.fillStyle=c.t<=pos&&(!chs[i+1]||chs[i+1].t>pos)?cv("--accent"):cv("--muted");g.fillText(name,x0+4,RH0+CH/2)}})}
  const RH_SAVE=RH;{const RH=RH0;
  const bar=(s.sig||4)*60/s.bpm,off=s.beatOffset||0,nb=Math.floor((total-off)/bar);let every=1;while(every*bar/total*W<34)every*=2;
  g.font="500 10px "+cv("--f-mono");g.textBaseline="middle";
  for(let b=0;b<=nb;b+=every){const x=Math.round(X(off+b*bar))+0.5;g.fillStyle=cv("--line-2");g.fillRect(x,RH-9,1,8);g.fillStyle=cv("--faint");g.fillText(String(b+1),x+3,RH-7)}}
  g.font="700 11px "+cv("--f-display");
  ms.forEach((m,i)=>{const x=Math.round(X(m.t))+0.5,x1=X(i+1<ms.length?ms[i+1].t:total);g.fillStyle=cv("--fg");g.globalAlpha=0.35;g.fillRect(x,RH,1,H-RH);g.globalAlpha=1;
    g.fillStyle=E.vamp===i?cv("--accent"):cv("--surface-3");const tw=Math.min(x1-x-3,g.measureText(m.name.toUpperCase()).width+12);if(tw>14){g.beginPath();g.roundRect?g.roundRect(x+1,3,tw,15,4):g.rect(x+1,3,tw,15);g.fill();
      g.fillStyle=E.vamp===i?cv("--accent-ink"):cv("--fg");g.save();g.beginPath();g.rect(x+1,3,tw,15);g.clip();g.fillText(m.name.toUpperCase(),x+7,11);g.restore()}});
  // cursor
  const px=Math.round(X(pos))+0.5;g.fillStyle=cv("--accent");g.fillRect(px-1,0,2,H);g.beginPath();g.moveTo(px-6,0);g.lineTo(px+6,0);g.lineTo(px,8);g.fill()}
arrCanvas.addEventListener("pointerdown",e=>{const s=curSong();if(!s)return;
  if(E.secEdit){const r=arrCanvas.getBoundingClientRect(),X=t=>t/s.duration*r.width,x=e.clientX-r.left;let best=null,bd=16;
    for(const m of s.markers){const dx=Math.abs(X(m.t)-x);if(dx<bd){bd=dx;best=m}}
    if(best){e.preventDefault();try{arrCanvas.setPointerCapture(e.pointerId)}catch(x){}const mv=ev=>{secDrag(s,best,clamp((ev.clientX-r.left)/r.width,0,1)*s.duration);drawArr();renderSections()};
      const up=()=>{arrCanvas.removeEventListener("pointermove",mv);arrCanvas.removeEventListener("pointerup",up);arrCanvas.removeEventListener("pointercancel",up);secCommit(s)};
      arrCanvas.addEventListener("pointermove",mv);arrCanvas.addEventListener("pointerup",up);arrCanvas.addEventListener("pointercancel",up);return}}
  ensureCtx();const r=arrCanvas.getBoundingClientRect(),o=clamp((e.clientX-r.left)/r.width,0,1)*s.duration;
  const d=E.cur;if(!d||d.song!==s){return}const rr=d.ratio||1,lo=(s.trimStart||0),hi=(s.trimEnd??s.duration)-0.2;E.queued=null;d.seek(clamp(o,lo,hi)/rr);drawArr();renderTime();renderSections()});
window.addEventListener("resize",()=>{cssCache={};drawArr()});

/* Painel lateral */
function storageInfo(){const el=$("#cStorage");if(!el)return;if(!navigator.storage||!navigator.storage.estimate){el.textContent="indisponível";return}
  navigator.storage.estimate().then(e=>{const gb=v=>(v/1073741824).toFixed(v>1073741824?1:2).replace(".",",")+" GB";el.textContent=`${gb(e.usage||0)} usados de ${gb(e.quota||0)}`}).catch(()=>{el.textContent="indisponível"})}
function renderSide(){document.querySelectorAll(".seg button").forEach(b=>b.classList.toggle("on",b.dataset.side===S.side));
  document.querySelectorAll(".mtabs button").forEach(b=>b.classList.toggle("on",b.dataset.tab===S.tab));document.body.dataset.tab=S.tab;
  const el=$("#sideBody");el.innerHTML=S.side==="cfg"?cfgHTML():setHTML();if(S.side==="cfg")storageInfo()}
function setHTML(){const set=curSet();if(!set)return"";const tr=set.trans||{mode:"stop",xfade:6,gap:2},avail=S.songs.filter(s=>!set.songIds.includes(s.id));
  const nxt=nextSong(),nk=nxt&&prepKey(nxt),ready=nk&&E.decks.some(d=>d.key===nk&&d.loaded);
  return`<div class="group"><h3>Repertório<span class="grow"></span><button class="btn-ghost" data-a="newset" style="padding:4px 8px">+ Novo</button></h3>
    ${S.sets.length>1?`<select id="setSel2" aria-label="Escolher repertório">${S.sets.map(x=>`<option value="${x.id}"${x.id===set.id?" selected":""}>${esc(x.name)}</option>`).join("")}</select>`:""}
    <input type="text" id="setName" value="${esc(set.name)}" aria-label="Nome do repertório">
    ${set.songIds.length?`<ol class="queue">${set.songIds.map((id,i)=>{const s=songById(id);if(!s)return"";const isCur=i===S.idx&&s.id===S.curSongId,playing=isCur&&E.cur&&E.cur.playing;
      return`<li class="qi${isCur?" cur":""}" data-i="${i}"><span class="n">${playing?'<span class="eq"><i></i><i></i><i></i></span>':i+1}</span><span style="min-width:0"><div class="t">${esc(s.name)}</div>
      <div class="s"><span>${esc(s.artist||"")}</span><span class="mono">${esc(transposeKey(s.key,s.applied.semi))} · ${+(s.bpm*s.applied.tempo/100).toFixed(1)}</span>${i===S.idx+1&&S.idx>=0?`<span class="tag ${ready?"ready":"next"}">${ready?"pronta":"a seguir"}</span>`:""}</div></span>
      <span class="acts"><button data-a="up" aria-label="Subir">↑</button><button data-a="down" aria-label="Descer">↓</button><button data-a="rm" aria-label="Tirar do repertório">✕</button></span></li>`}).join("")}</ol>`:'<p class="help" style="margin:0">Repertório vazio. Adicione músicas da biblioteca.</p>'}
    ${avail.length?`<div class="row"><select id="addSel" style="flex:1" aria-label="Música para adicionar">${avail.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select><button data-a="add">Adicionar</button></div>`:""}</div>
  <div class="group"><h3>Entre as músicas</h3>
    <select id="trMode"><option value="stop"${tr.mode==="stop"?" selected":""}>Parar e deixar a próxima pronta</option><option value="auto"${tr.mode==="auto"?" selected":""}>Emendar a próxima sozinha</option><option value="xfade"${tr.mode==="xfade"?" selected":""}>Crossfade para a próxima</option></select>
    ${tr.mode==="xfade"?`<div class="field"><span>Crossfade</span><div class="row"><input type="range" id="trX" min="1" max="16" step="0.5" value="${tr.xfade}" style="flex:1"><span class="mono">${tr.xfade}s</span></div></div>`:""}
    ${tr.mode==="auto"?`<div class="field"><span>Pausa</span><div class="row"><input type="range" id="trG" min="0" max="20" step="0.5" value="${tr.gap}" style="flex:1"><span class="mono">${tr.gap}s</span></div></div>`:""}</div>
  <div class="group"><h3>Biblioteca<span class="grow"></span><span class="mono" style="letter-spacing:0">${S.songs.length}</span></h3>
    <ol class="queue">${S.songs.map(s=>`<li class="qi${s.id===S.curSongId?" cur":""}" data-song="${s.id}"><span class="n">♪</span><span style="min-width:0"><div class="t">${esc(s.name)}</div><div class="s"><span>${esc(s.artist||"")}</span><span class="mono">${s.tracks.length} faixas · ${fmt(s.duration)}</span></div></span>
      <span class="acts"><button data-a="del" class="${S.confirm==="song:"+s.id?"btn-danger armed":""}" style="${S.confirm==="song:"+s.id?"width:auto;padding:0 8px;font-size:12px":""}" aria-label="Excluir música">${S.confirm==="song:"+s.id?"Excluir?":"🗑"}</button></span></li>`).join("")}</ol>
    <button class="btn-primary" data-a="import">+ Importar música</button></div>
  <div class="group"><div class="blesscard"><b>Abençoe o DDS MultiTrack</b><p>Gratuito para todas as igrejas. Oferte o valor que sentir no coração para manter o app no ar.</p>
    <div class="row"><button class="btn-primary" data-bless>Ofertar via Pix</button><button class="btn-ghost" data-bless>Tenho músicas autorais</button></div></div>
    ${S.sets.length>1?`<button class="btn-danger${S.confirm==="set:"+set.id?" armed":""}" data-a="delset">${S.confirm==="set:"+set.id?"Confirmar: excluir este repertório":"Excluir repertório"}</button>`:""}</div>`}
function cfgHTML(){const s=curSong();if(!s)return'<p class="help">Abra uma música para ajustar tom, andamento, click e seções.</p>';
  const pend=s.semi!==s.applied.semi||s.tempo!==s.applied.tempo,o=songPosOrig(),bar=(s.sig||4)*60/s.bpm,barAt=t=>Math.max(1,Math.floor((t-(s.beatOffset||0))/bar+1e-6)+1);
  return`<div class="group"><h3>Tom e andamento</h3>
    <div class="keyshift"><button data-a="kdown" aria-label="Meio tom abaixo">−</button><output>${esc(transposeKey(s.key,s.semi))}<small>${s.semi===0?"tom original":(s.semi>0?"+":"")+s.semi+" semitom"+(Math.abs(s.semi)>1?"s":"")}</small></output><button data-a="kup" aria-label="Meio tom acima">+</button></div>
    <div class="field"><span>Andamento</span><div class="row"><input type="range" id="cTempo" min="80" max="120" step="1" value="${s.tempo}" style="flex:1"><span class="mono" id="cTempoOut">${s.tempo}% · ${+(s.bpm*s.tempo/100).toFixed(1)}</span></div></div>
    ${pend?`<div class="callout"><span style="flex:1">O áudio será processado no novo tom e andamento.</span><button class="btn-primary" data-a="apply">Aplicar</button><button class="btn-ghost" data-a="undo">Desfazer</button></div>`:""}</div>
  <div class="group"><h3>Seções<span class="grow"></span><button class="btn-ghost" data-a="mkadd" style="padding:4px 8px">+ Marcar no c ${barAt(o)}</button></h3>
    <button data-a="org" style="align-self:flex-start">✨ Organizar partes automaticamente</button>
    ${[...s.markers].map((m,i)=>({m,i})).sort((a,b)=>a.m.t-b.m.t).map(({m,i})=>`<div class="mk"><input type="text" list="secNames" value="${esc(m.name)}" data-mk="${i}" aria-label="Nome da seção"><span class="mono">c ${barAt(m.t)} · ${fmt(m.t)}</span><button class="btn-ghost" data-a="mkdel" data-i="${i}" aria-label="Remover seção">✕</button></div>`).join("")||'<p class="help" style="margin:0">Toque a música e marque onde começa cada parte.</p>'}
    <p class="help" style="margin:0">Seções detectadas automaticamente podem vir com nomes genéricos. Renomeie como Verso, Refrão, Ponte.</p></div>
  <div class="group"><h3>Cifra<span class="grow"></span><span class="mono" style="letter-spacing:0">${(s.chords||[]).length}</span></h3>
    ${(s.chords||[]).length?`<div class="chordedit">${s.chords.map((c,i)=>`<label title="Em ${fmt(c.t)}"><span class="mono">${fmt(c.t)}</span><input type="text" value="${esc(c.c)}" data-ch="${i}" maxlength="10" aria-label="Acorde em ${fmt(c.t)}" autocapitalize="characters"></label>`).join("")}</div>`:'<p class="help" style="margin:0">Sem cifra. Toque a música e acrescente os acordes nos pontos certos.</p>'}
    <button class="btn-ghost" data-a="chadd" style="align-self:flex-start">+ Acorde no ponto atual</button>
    <p class="help" style="margin:0">Escreva no tom original. Ao mudar o tom, a cifra é transposta sozinha. Apague o texto para remover um acorde.</p></div>
  <div class="group"><h3>Click extra (gerado)</h3>
    <div class="field"><span>Ligado</span><div class="row"><button class="tog${s.click.on?" on":""}" data-a="clk"><i></i>${s.click.on?"Ligado":"Desligado"}</button></div></div>
    <div class="field"><span>Subdivisão</span><select id="cSub">${[[1,"Semínima"],[2,"Colcheia"],[3,"Tercina"],[4,"Semicolcheia"]].map(([v,l])=>`<option value="${v}"${s.click.sub===v?" selected":""}>${l}</option>`).join("")}</select></div>
    <div class="field"><span>Contagem</span><select id="cCount">${[0,1,2].map(v=>`<option value="${v}"${s.click.countIn===v?" selected":""}>${v?v+" compasso"+(v>1?"s":""):"Sem contagem"}</option>`).join("")}</select></div>
    <div class="field"><span>Volume</span><input type="range" id="cClickVol" min="0" max="1.25" step="0.01" value="${S.settings.clickVol}"></div></div>
  <div class="group"><h3>Música</h3>
    <div class="field"><span>Nome</span><input type="text" id="cName" value="${esc(s.name)}"></div>
    <div class="field"><span>Artista</span><input type="text" id="cArtist" value="${esc(s.artist||"")}"></div>
    <div class="field"><span>Tom original</span><input type="text" id="cKey" value="${esc(s.key)}"></div>
    <div class="field"><span>BPM</span><input type="number" id="cBpm" min="30" max="260" step="0.01" value="${s.bpm}"></div>
    <div class="field"><span>Compasso</span><select id="cSig">${[[4,"4/4"],[3,"3/4"],[6,"6/8"],[2,"2/4"]].map(([v,l])=>`<option value="${v}"${s.sig===v?" selected":""}>${l}</option>`).join("")}</select></div>
    <div class="field"><span>Início / fim</span><div class="row"><button data-a="tstart">Início aqui</button><button data-a="tend">Fim aqui</button><button class="btn-ghost" data-a="tclr">Limpar</button></div></div>
    <p class="help mono" style="margin:0">${fmt(s.trimStart||0)} → ${fmt(s.trimEnd??s.duration)} de ${fmt(s.duration)}</p></div>
  <div class="group"><h3>Faixas</h3>${s.tracks.map(t=>`<div class="tk" style="--kc:var(${KIND[t.kind||"other"].v})"><i></i><input type="text" value="${esc(t.name)}" data-tn="${t.id}" aria-label="Nome da faixa"><select data-tk="${t.id}" aria-label="Tipo">${Object.entries(KIND).map(([k,v])=>`<option value="${k}"${k===t.kind?" selected":""}>${v.l}</option>`).join("")}</select></div>`).join("")}
    <p class="help" style="margin:0">No modo Fones L/R, Click e Guia vão para a esquerda e o resto para a direita.</p></div>
  <div class="group"><h3>Saída e palco</h3>
    <div class="field"><span>Pad</span><input type="range" id="cPadVol" min="0" max="1.25" step="0.01" value="${S.settings.padVol}"></div>
    <div class="field"><span>Fundo da ministração</span><select id="cMinBg"><option value="keys"${S.settings.minBg!=="pad"?" selected":""}>Teclado + pad</option><option value="pad"${S.settings.minBg==="pad"?" selected":""}>Só o pad</option></select></div>
    <div class="field"><span>Trocar seção</span><select id="cJump"><option value="section"${S.settings.jumpMode==="section"?" selected":""}>No fim da parte atual</option><option value="bar"${S.settings.jumpMode==="bar"?" selected":""}>No próximo compasso</option><option value="now"${S.settings.jumpMode==="now"?" selected":""}>Imediatamente</option></select></div>
    <div class="field"><span>Próxima música</span><select id="cPre"><option value="always"${S.settings.preload==="always"?" selected":""}>Deixar carregada sempre</option><option value="end"${S.settings.preload==="end"?" selected":""}>Carregar no fim da atual (usa menos memória)</option></select></div>
    <div class="field"><span>Espaço</span><span class="mono muted" id="cStorage">calculando…</span></div>
    <p class="help" style="margin:0"><kbd>Espaço</kbd> tocar · <kbd>←</kbd><kbd>→</kbd> músicas · <kbd>1</kbd>–<kbd>9</kbd> seções · <kbd>V</kbd> repetir</p></div>`}
const sb=$("#sideBody");
sb.addEventListener("click",async e=>{const b=e.target.closest("button"),li=e.target.closest("li");const set=curSet(),s=curSong();const a=b&&b.dataset.a;
  if(a==="import")return openImport();
  if(a==="newset"){const ns={id:uid(),name:"Repertório "+(S.sets.length+1),songIds:[],trans:{mode:"stop",xfade:6,gap:2}};S.sets.push(ns);S.currentSet=ns.id;S.idx=-1;saveSet(ns);saveMeta();renderAll();setTimeout(()=>{const n=$("#setName");n&&n.select()},30);return}
  if(a==="add"){set.songIds.push($("#addSel").value);saveSet(set);renderSide();return}
  if(a==="delset"){if(S.confirm!=="set:"+set.id){S.confirm="set:"+set.id;renderSide();return}S.confirm=null;S.sets=S.sets.filter(x=>x!==set);idb("setlists","readwrite",st=>st.delete(set.id));Sync.tomb("mt_repertorios",set.id);S.currentSet=S.sets[0].id;S.idx=S.sets[0].songIds.indexOf(S.curSongId);saveMeta();renderAll();return}
  if(li&&li.dataset.song){const id=li.dataset.song;if(a==="del"){if(S.confirm!=="song:"+id){S.confirm="song:"+id;renderSide();return}S.confirm=null;return deleteSong(id)}
    if(E.cur&&E.cur.playing)pause();return loadSong(id,{idx:set?set.songIds.indexOf(id):-1})}
  if(li&&li.dataset.i!=null){const i=+li.dataset.i;
    if(a){if(a==="up"&&i>0){[set.songIds[i-1],set.songIds[i]]=[set.songIds[i],set.songIds[i-1]];if(S.idx===i)S.idx--;else if(S.idx===i-1)S.idx++}
      else if(a==="down"&&i<set.songIds.length-1){[set.songIds[i+1],set.songIds[i]]=[set.songIds[i],set.songIds[i+1]];if(S.idx===i)S.idx++;else if(S.idx===i+1)S.idx--}
      else if(a==="rm"){set.songIds.splice(i,1);if(S.idx===i)S.idx=-1;else if(S.idx>i)S.idx--}saveSet(set);renderAll();return}
    if(i===S.idx&&set.songIds[i]===S.curSongId)return;const was=E.cur&&E.cur.playing;if(was)pause();return loadSong(set.songIds[i],{idx:i})}
  if(!s)return;const d=E.cur;
  if(a==="kup"||a==="kdown"){s.semi=clamp(s.semi+(a==="kup"?1:-1),-6,6);saveSong(s);renderSide()}
  if(a==="undo"){s.semi=s.applied.semi;s.tempo=s.applied.tempo;saveSong(s);renderSide()}
  if(a==="apply"){ensureCtx();await E.ready;const was=d.playing,keep=songPosOrig();if(was)pause();s.applied={semi:s.semi,tempo:s.tempo};saveSong(s);
    E.decks.forEach(x=>{if(x.song&&x.song.id===s.id&&x!==d)x.unload()});
    try{busy("Processando tom e andamento",0);const ok=await loadIntoDeck(d,s,p=>busy("Processando tom e andamento",p));busy(null);if(!ok)return;d.anchorPos=clamp(keep/d.ratio,d.startPos,d.endPos);applyTrackMix(d);renderAll();padFollow(true);toast(`Pronto: ${transposeKey(s.key,s.applied.semi)} a ${+(s.bpm*s.applied.tempo/100).toFixed(1)} BPM.`)}
    catch(err){busy(null);s.applied={semi:0,tempo:100};s.semi=0;s.tempo=100;saveSong(s);toast(err.message||"Não foi possível processar.");renderAll()}}
  if(a==="clk"){s.click.on=!s.click.on;if(!s.click.on)cancelClicks();saveSong(s);renderSide();renderTransport()}
  if(a==="mkadd"){const bar=(s.sig||4)*60/s.bpm,off=s.beatOffset||0,o=songPosOrig(),t=Math.max(0,off+Math.round((o-off)/bar)*bar);s.markers.push({name:"Nova seção",t:Math.round(t*1000)/1000});saveSong(s);renderSide();renderSections();drawArr()}
  if(a==="org")return organizeSections(s);
  if(a==="chadd"){const beat=60/s.bpm,off=s.beatOffset||0,o=songPosOrig(),t=Math.max(0,off+Math.round((o-off)/beat)*beat);s.chords=s.chords||[];
    const prevC=[...s.chords].reverse().find(c=>c.t<=t);s.chords.push({t:Math.round(t*1000)/1000,c:prevC?prevC.c:(s.key&&s.key!=="—"?s.key:"C")});s.chords.sort((a,b)=>a.t-b.t);saveSong(s);renderSide();renderArr();renderTime()}
  if(a==="mkdel"){s.markers.splice(+b.dataset.i,1);E.vamp=null;saveSong(s);renderSide();renderSections();drawArr()}
  const loaded=d&&d.song===s&&d.loaded;
  if(a==="tstart"||a==="tend"||a==="tclr"){if(!loaded){toast("Abra e toque a música antes de marcar início ou fim.");return}const o=songPosOrig();
    if(a==="tstart"){s.trimStart=Math.max(0,Math.round(o*100)/100);if(s.trimEnd!=null&&s.trimEnd<=s.trimStart+1)s.trimEnd=null}
    if(a==="tend"){if(o<=(s.trimStart||0)+1){toast("O fim precisa ficar depois do início.");return}s.trimEnd=Math.round(o*100)/100}
    if(a==="tclr"){s.trimStart=0;s.trimEnd=null}
    saveSong(s);const was=d.playing;d.bounds();if(!was)d.anchorPos=clamp(d.anchorPos,d.startPos,d.endPos);d.endHandled=false;renderAll()}});
sb.addEventListener("change",e=>{const t=e.target,set=curSet(),s=curSong();
  if(t.id==="setSel2"){S.currentSet=t.value;S.idx=curSet().songIds.indexOf(S.curSongId);saveMeta();renderAll();return}
  if(t.id==="setName"){set.name=t.value.trim()||set.name;saveSet(set);renderSetPick();return}
  if(t.id==="trMode"){set.trans=Object.assign({xfade:6,gap:2},set.trans,{mode:t.value});saveSet(set);renderSide();return}
  if(t.id==="trX"){set.trans.xfade=+t.value;saveSet(set);renderSide();return}
  if(t.id==="trG"){set.trans.gap=+t.value;saveSet(set);renderSide();return}
  if(t.id==="cJump"){S.settings.jumpMode=t.value;saveMeta();return}
  if(t.id==="cMinBg"){S.settings.minBg=t.value;saveMeta();if(E.min)applyTrackMix(E.cur);return}
  if(t.id==="cPre"){S.settings.preload=t.value;saveMeta();freeIdle();return}
  if(!s)return;
  if(t.id==="cTempo"){s.tempo=+t.value;saveSong(s);renderSide();return}
  if(t.id==="cName")s.name=t.value.trim()||s.name;else if(t.id==="cArtist")s.artist=t.value.trim();else if(t.id==="cKey"){s.key=t.value.trim()||s.key;padFollow()}
  else if(t.id==="cBpm")s.bpm=clamp(+t.value||s.bpm,30,260);else if(t.id==="cSig")s.sig=+t.value;else if(t.id==="cSub")s.click.sub=+t.value;else if(t.id==="cCount")s.click.countIn=+t.value;
  else if(t.dataset.mk!=null){s.markers[+t.dataset.mk].name=(t.value.trim()||"Seção").replace(/\s+\d+$/,"");renumberSections(s.markers);setTimeout(renderSide,0)}
  else if(t.dataset.ch!=null){const v=t.value.trim().replace(/^([a-g])/,m=>m.toUpperCase());if(!v)s.chords.splice(+t.dataset.ch,1);else s.chords[+t.dataset.ch].c=v;saveSong(s);renderSide();renderArr();renderTime();return}
  else if(t.dataset.tn){s.tracks.find(x=>x.id===t.dataset.tn).name=t.value.trim()||"Faixa";renderArr()}
  else if(t.dataset.tk){s.tracks.find(x=>x.id===t.dataset.tk).kind=t.value;applyTrackMix(E.cur);renderArr()}
  if(["cBpm","cSig","cSub"].includes(t.id)&&E.cur&&E.cur.playing){cancelClicks();E.cur.clickFrom=E.ctx.currentTime}
  saveSong(s);renderHero();renderSections();drawArr();renderTime()});
sb.addEventListener("input",e=>{const t=e.target,s=curSong();
  if(t.id==="cTempo"&&s){$("#cTempoOut").textContent=t.value+"% · "+(+(s.bpm*t.value/100).toFixed(1))}
  if(t.id==="cClickVol"){S.settings.clickVol=+t.value;applyGlobalMix();saveMeta()}
  if(t.id==="cPadVol"){S.settings.padVol=+t.value;applyGlobalMix();saveMeta()}});
async function deleteSong(id){const s=songById(id);if(!s)return;E.decks.forEach(d=>{if(d.song&&d.song.id===id)d.unload()});if(S.curSongId===id){S.curSongId=null;cancelClicks()}
  S.songs=S.songs.filter(x=>x!==s);S.sets.forEach(x=>{const n=x.songIds.length;x.songIds=x.songIds.filter(y=>y!==id);if(x.songIds.length!==n)saveSet(x)});
  if(!s.demo)Sync.tomb("mt_musicas",id);
  await idb("songs","readwrite",st=>st.delete(id));for(const t of s.tracks){await idb("stems","readwrite",st=>st.delete(t.id));S.have.delete(t.id)}if(s.demo)idb("meta","readwrite",st=>st.put(true,"demoRemoved"));
  S.idx=curSet()?curSet().songIds.indexOf(S.curSongId):-1;toast(`"${s.name}" excluída.`);renderAll()}

/* Laço visual */
let lastSec=-2;
function frame(){const d=E.cur;if(d&&d.playing){drawArr();renderTime();const ci=curSectionIdx(d);if(ci!==lastSec){lastSec=ci;renderSections()}}requestAnimationFrame(frame)}
requestAnimationFrame(frame);

/* Controles fixos */
const togglePlay=()=>{ensureCtx();E.cur&&E.cur.playing?pause():startPlay()};
$("#bPlay").onclick=togglePlay;$("#mPlay").onclick=togglePlay;
$("#bStop").onclick=()=>{ensureCtx();stopToStart()};
const prev=()=>{ensureCtx();const d=E.cur;if(d&&d.playing&&d.pos()-d.startPos>3){d.seek(d.startPos);return}goNext(-1)};
$("#bPrev").onclick=prev;$("#mPrev").onclick=prev;$("#bNext").onclick=()=>goNext(1);$("#mNext").onclick=()=>goNext(1);
$("#bImport").onclick=openImport;try{$("#ano").textContent=new Date().getFullYear()}catch(e){}
/* Oferta (Pix) e convite para artistas */
const PIX_KEY="+5541991542931",PIX_CODE="00020101021126360014br.gov.bcb.pix0114+55419915429315204000053039865802BR5922Diogo Domingues Soares6009SAO PAULO622905251HGER0Y8YV0TYBV9ZT8FNSVJT630446F1";
function openBless(){$("#bless").hidden=false;$("#cpFallback").hidden=true}
function copyText(txt,label){const done=()=>toast(label+" copiado. Cole no app do seu banco.");
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt).then(done).catch(()=>fallback());else fallback();
  function fallback(){const i=$("#cpFallback");i.hidden=false;i.value=txt;i.focus();i.select();toast("Selecione e copie o código destacado.")}}
document.addEventListener("click",e=>{if(e.target.closest("[data-bless]"))openBless();if(e.target.id==="bless"||e.target.closest("[data-blclose]"))$("#bless").hidden=true});
$("#bBless").onclick=openBless;$("#cpKey").onclick=()=>copyText(PIX_KEY,"Chave Pix");$("#cpCode").onclick=()=>copyText(PIX_CODE,"Pix copia e cola");
$("#wClose").onclick=()=>{$("#welcome").hidden=true;try{localStorage.setItem("ddsmt-welcome","fechado")}catch(e){}};
try{if(localStorage.getItem("ddsmt-welcome")!=="fechado")$("#welcome").hidden=false}catch(e){$("#welcome").hidden=false}$("#bAcc").onclick=()=>openAccount();
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="link"]');if(b&&curSong())openLink(curSong())});
$("#bStage").onclick=()=>Stage.open();
$("#tIem").onclick=()=>{ensureCtx();S.settings.iem=!S.settings.iem;applyGlobalMix();saveMeta();renderTransport();renderArr();if(typeof Stage!=="undefined")Stage.sync();toast(S.settings.iem?"Fones L/R: esquerda = fone dos músicos, direita = público. Em cada faixa, o botão PA/🎧 escolhe a saída.":"Fones L/R desligado: todas as faixas nos dois lados.",6000)};
$("#tPad").onclick=()=>{ensureCtx();S.settings.padOn=!S.settings.padOn;padFollow(true);saveMeta();renderTransport()};
$("#tClick").onclick=()=>{const s=curSong();if(!s)return;ensureCtx();s.click.on=!s.click.on;if(!s.click.on)cancelClicks();saveSong(s);renderTransport();if(S.side==="cfg")renderSide()};
$("#mstVol").oninput=e=>{S.settings.master=+e.target.value;applyGlobalMix();saveMeta()};
$("#setSel").onchange=e=>{S.currentSet=e.target.value;S.idx=curSet().songIds.indexOf(S.curSongId);saveMeta();renderAll()};
document.querySelectorAll(".seg button").forEach(b=>b.onclick=()=>{S.side=b.dataset.side;renderSide()});
document.querySelectorAll(".mtabs button").forEach(b=>b.onclick=()=>{S.tab=b.dataset.tab;if(S.tab!=="tracks")S.side=S.tab;renderSide();if(S.tab==="tracks")requestAnimationFrame(drawArr)});
document.addEventListener("keydown",e=>{if(e.target.closest("input,select,textarea")||!$("#imp").hidden||!$("#acc").hidden||!$("#bless").hidden)return;
  if(e.code==="Space"){e.preventDefault();togglePlay()}else if(e.key==="ArrowRight")goNext(1);else if(e.key==="ArrowLeft")prev();
  else if(/^[1-9]$/.test(e.key))sectionTap(+e.key-1);else if(e.key==="m"||e.key==="M")toggleMin();else if(e.key==="v"||e.key==="V")toggleVamp(E.vamp)});
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&E.cur&&E.cur.playing)keepAwake(true)});

/* ================= Início ================= */
(async function boot(){
  db=await idbOpen();
  const songs=(await idb("songs","readonly",s=>s.getAll()))||[],sets=(await idb("setlists","readonly",s=>s.getAll()))||[];
  const meta=await idb("meta","readonly",s=>s.get("state")),demoGone=await idb("meta","readonly",s=>s.get("demoRemoved"));
  if(meta&&meta.settings&&meta.settings!==true)Object.assign(S.settings,meta.settings);
  if(!S.settings.v2){S.settings.v2=1;S.settings.jumpMode="section";S.settings.minBg="pad";saveMeta()}
  S.songs=Array.isArray(songs)?songs:[];let demo=S.songs.find(s=>s.id==="demo");
  if(!demo&&demoGone!==true){demo=demoSong();S.songs.unshift(demo)}
  if(demo&&!(demo.tracks[0].peaks||[]).length){try{await demoPeaks(demo);saveSong(demo)}catch(e){}}
  S.sets=Array.isArray(sets)&&sets.length?sets:[{id:uid(),name:"Culto de domingo",auto:true,songIds:demo?["demo"]:[],trans:{mode:"stop",xfade:6,gap:2}}];
  if(!(Array.isArray(sets)&&sets.length))S.sets.forEach(x=>saveSet(x,{local:true}));
  let keys=(await idb("stems","readonly",s=>s.getAllKeys()))||[];if(!Array.isArray(keys))keys=[];
  keys.filter(k=>String(k).startsWith("tmp_")).forEach(k=>idb("stems","readwrite",s=>s.delete(k)));S.have=new Set(keys.filter(k=>!String(k).startsWith("tmp_")));
  S.currentSet=meta&&S.sets.some(x=>x.id===meta.currentSet)?meta.currentSet:S.sets[0].id;
  const set=curSet(),first=(meta&&meta.lastSong&&songById(meta.lastSong)&&meta.lastSong)||set.songIds.find(id=>songById(id))||(S.songs[0]&&S.songs[0].id);
  if(first){S.curSongId=first;S.idx=set.songIds.indexOf(first)}
  renderAll();
  if(!db)toast("Este navegador não permite guardar arquivos. As músicas importadas ficam só até fechar a página.",7000);
  Sync.init();
  if("serviceWorker" in navigator&&location.protocol==="https:"){navigator.serviceWorker.register("sw.js").then(reg=>{reg.addEventListener("updatefound",()=>{const w=reg.installing;w&&w.addEventListener("statechange",()=>{if(w.state==="installed"&&navigator.serviceWorker.controller)toast("Nova versão do app baixada. Ela entra na próxima vez que você abrir o app.",6000)})})}).catch(()=>{})}
})();

/* modo edição: linhas brancas com alça em cada início de parte, no mapa das faixas */
const _drawArrBase=drawArr;
drawArr=function(){_drawArrBase();const s=curSong();if(!E.secEdit||!s||!arrCanvas.isConnected)return;const dpr=window.devicePixelRatio||1,W=arrCanvas.width/dpr,H=arrCanvas.height/dpr,g=arrCanvas.getContext("2d");
  g.setTransform(dpr,0,0,dpr,0,0);s.markers.forEach(m=>{const x=m.t/s.duration*W;g.fillStyle="#fff";g.globalAlpha=0.9;g.fillRect(x-1,0,2,H);g.beginPath();g.arc(x,11,7,0,Math.PI*2);g.fill();g.globalAlpha=1;g.fillStyle="#0a0c11";g.fillRect(x-2.5,8,1.2,6);g.fillRect(x+1.3,8,1.2,6)})};

/* ================= Nuvem: conta (e-mail e senha) e sincronização da biblioteca =================
   Os áudios ficam em cada aparelho. Músicas e repertórios de cada pessoa vão para o Supabase
   e aparecem em todos os aparelhos dela. Funciona offline e envia quando a internet volta. */
const SUPA_URL="https://arffptuclrrzuzdrcmuc.supabase.co";
const SUPA_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFyZmZwdHVjbHJyenV6ZHJjbXVjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU3MTcxMDAsImV4cCI6MjEwMTI5MzEwMH0.n3AqYrMwv2ayVa4la6vesVJOfd_LkdmY-ikp8P8uFAg";
const LOCAL_ONLY=["applied","dirty","syncedAt","updatedAt","auto"];
const Sync={sb:null,user:null,uid:null,nome:"",checked:false,member:false,status:"off",lastPull:null,lastOk:0,lastUid:null,tombs:{mt_musicas:[],mt_repertorios:[]},
  busy:false,again:false,timer:null,tab:"entrar",msg:"",channel:null,
  async init(){
    try{const m=await idb("meta","readonly",s=>s.get("sync"));if(m&&m!==true){this.lastPull=m.lastPull||null;this.lastUid=m.lastUid||null;this.tombs=Object.assign(this.tombs,m.tombs||{})}}catch(e){}
    if(!window.supabase||!window.supabase.createClient){this.set("off");return}
    this.sb=window.supabase.createClient(SUPA_URL,SUPA_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:"ddsmt-auth"}});
    this.sb.auth.onAuthStateChange((ev,session)=>{setTimeout(()=>this.onSession(session),0)});
    try{const {data}=await this.sb.auth.getSession();await this.onSession(data&&data.session)}catch(e){this.set(navigator.onLine?"erro":"offline")}
    window.addEventListener("online",()=>{this.syncNow();Live.reconnect()});window.addEventListener("offline",()=>this.set(this.user?"offline":"off"));
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)this.syncNow()});
    setInterval(()=>this.syncNow(),60000)},
  saveMeta(){idb("meta","readwrite",s=>s.put({lastPull:this.lastPull,lastUid:this.lastUid,tombs:this.tombs},"sync"))},
  set(st){this.status=st;renderAccount()},
  async onSession(session){const u=session&&session.user;const uid=u?u.id:null;
    if(uid&&uid===this.uid&&this.checked)return;
    this.uid=uid;this.user=u&&u.email?u.email.toLowerCase():null;this.nome=(u&&u.user_metadata&&u.user_metadata.nome)||(this.user?this.user.split("@")[0]:"");
    this.checked=!!uid;this.member=!!uid;
    if(!uid){this.set("off");this.unsubscribe();Live.onLogout();return}
    if(this.lastUid!==uid){this.lastPull=null;this.lastUid=uid;this.saveMeta();
      S.songs.forEach(x=>{if(!x.demo){x.dirty=true;x.updatedAt=Date.now();saveSong(x,{local:true})}});S.sets.forEach(x=>{if(!x.auto){x.dirty=true;x.updatedAt=Date.now();saveSet(x,{local:true})}})}
    if(!$("#acc").hidden&&this.tab!=="perfil")setTimeout(closeAccount,700);
    this.subscribe();Live.onLogin();
    if(!navigator.onLine){this.set("offline");return}await this.syncNow()},
  subscribe(){if(this.channel||!this.sb)return;try{this.channel=this.sb.channel("ddsmt-lib-"+this.uid)
      .on("postgres_changes",{event:"*",schema:"public",table:"mt_musicas",filter:"dono=eq."+this.uid},()=>this.soon(700))
      .on("postgres_changes",{event:"*",schema:"public",table:"mt_repertorios",filter:"dono=eq."+this.uid},()=>this.soon(700)).subscribe()}catch(e){}},
  unsubscribe(){if(this.channel){try{this.sb.removeChannel(this.channel)}catch(e){}this.channel=null}},
  soon(ms){clearTimeout(this.timer);this.timer=setTimeout(()=>this.syncNow(),ms||1500)},
  tomb(tbl,id){if(!this.tombs[tbl].includes(id))this.tombs[tbl].push(id);this.saveMeta();this.soon()},
  async syncNow(){if(!this.sb||!this.uid)return;if(!navigator.onLine){this.set("offline");return}
    if(this.busy){this.again=true;return}this.busy=true;this.set("syncing");
    try{await this.push();await this.pull();this.lastOk=Date.now();this.set("ok")}
    catch(e){console.warn("sync",e);this.set(navigator.onLine?"erro":"offline")}
    this.busy=false;if(this.again){this.again=false;this.soon(300)}},
  clean(x){const c=JSON.parse(JSON.stringify(x));LOCAL_ONLY.forEach(k=>delete c[k]);if(c.tracks)c.tracks.forEach(t=>{delete t.mute;delete t.solo});return c},
  async push(){const t0=Date.now();
    const plan=[["mt_musicas",S.songs.filter(x=>x.dirty&&!x.demo),saveSong],["mt_repertorios",S.sets.filter(x=>x.dirty&&!x.auto),saveSet]];
    for(const [tbl,list,save] of plan){if(!list.length)continue;
      const {data,error}=await this.sb.from(tbl).upsert(list.map(x=>({id:x.id,dados:this.clean(x),excluida:false,dono:this.uid}))).select("id,atualizado_em");if(error)throw error;
      const at=new Map((data||[]).map(r=>[r.id,r.atualizado_em]));list.forEach(x=>{if(!at.has(x.id))return;x.syncedAt=at.get(x.id);if(!(x.updatedAt>t0))x.dirty=false;save(x,{local:true})})}
    for(const tbl of ["mt_musicas","mt_repertorios"]){const ids=this.tombs[tbl];if(!ids.length)continue;
      const {error}=await this.sb.from(tbl).update({excluida:true}).in("id",ids);if(error)throw error;this.tombs[tbl]=[];this.saveMeta()}},
  async pull(){const since=this.lastPull?new Date(new Date(this.lastPull).getTime()-15000).toISOString():"1970-01-01T00:00:00Z";let max=this.lastPull,changed=false;
    for(const tbl of ["mt_musicas","mt_repertorios"]){for(let from=0;;from+=500){
      const {data,error}=await this.sb.from(tbl).select("id,dados,atualizado_em,excluida").gt("atualizado_em",since).order("atualizado_em").range(from,from+499);if(error)throw error;
      for(const r of data){if(!max||new Date(r.atualizado_em)>new Date(max))max=r.atualizado_em;if(this.apply(tbl,r))changed=true}
      if(data.length<500)break}}
    if(changed){if(S.sets.some(x=>!x.auto)){const drop=S.sets.filter(x=>x.auto);if(drop.length&&S.sets.length>drop.length){drop.forEach(x=>idb("setlists","readwrite",st=>st.delete(x.id)));S.sets=S.sets.filter(x=>!x.auto);if(!S.sets.some(x=>x.id===S.currentSet)){S.currentSet=S.sets[0].id;saveMeta()}}}
      S.idx=curSet()?curSet().songIds.indexOf(S.curSongId):-1;if(S.curSongId&&!songById(S.curSongId))S.curSongId=null;refreshAfterSync()}
    this.lastPull=max;this.saveMeta()},
  apply(tbl,r){
    if(tbl==="mt_musicas"){const loc=songById(r.id);
      if(r.excluida){if(!loc||loc.dirty)return false;E.decks&&E.decks.forEach(d=>{if(d.song===loc)d.unload()});S.songs=S.songs.filter(x=>x!==loc);idb("songs","readwrite",st=>st.delete(loc.id));
        loc.tracks.forEach(t=>{idb("stems","readwrite",st=>st.delete(t.id));S.have.delete(t.id)});return true}
      if(loc&&(loc.dirty||loc.syncedAt===r.atualizado_em))return false;
      const d=r.dados||{};d.id=r.id;d.tracks=d.tracks||[];
      if(loc){const keep=new Map(loc.tracks.map(t=>[t.id,t])),applied=loc.applied||{semi:0,tempo:100};
        d.tracks.forEach(t=>{const o=keep.get(t.id);t.mute=o?!!o.mute:false;t.solo=o?!!o.solo:false});
        Object.keys(loc).forEach(k=>delete loc[k]);Object.assign(loc,d,{applied,dirty:false,syncedAt:r.atualizado_em});
        (E.decks||[]).forEach(dk=>{if(dk.song===loc&&dk.loaded){dk.bounds();applyTrackMix(dk)}});saveSong(loc,{local:true})}
      else{d.tracks.forEach(t=>{t.mute=false;t.solo=false});Object.assign(d,{applied:{semi:0,tempo:100},dirty:false,syncedAt:r.atualizado_em});S.songs.push(d);saveSong(d,{local:true})}
      return true}
    const loc=S.sets.find(x=>x.id===r.id);
    if(r.excluida){if(!loc||loc.dirty||S.sets.length<2)return false;S.sets=S.sets.filter(x=>x!==loc);idb("setlists","readwrite",st=>st.delete(loc.id));if(S.currentSet===loc.id){S.currentSet=S.sets[0].id;saveMeta()}return true}
    if(loc&&(loc.dirty||loc.syncedAt===r.atualizado_em))return false;
    const d=Object.assign(r.dados||{},{id:r.id,dirty:false,syncedAt:r.atualizado_em,auto:false});d.songIds=d.songIds||[];
    if(loc){Object.keys(loc).forEach(k=>delete loc[k]);Object.assign(loc,d);saveSet(loc,{local:true})}else{S.sets.push(d);saveSet(d,{local:true})}
    return true},
  /* Conta: e-mail e senha */
  errMsg(e){const m=(e&&e.message)||"";
    if(/invalid login|invalid credentials/i.test(m))return"E-mail ou senha incorretos.";
    if(/already registered|already exists/i.test(m))return"Esse e-mail já tem conta. Use a aba Entrar.";
    if(/password.*(6|short|least)/i.test(m))return"A senha precisa ter pelo menos 6 caracteres.";
    if(/rate|too many/i.test(m))return"Muitas tentativas seguidas. Espere um minuto e tente de novo.";
    if(/network|fetch/i.test(m))return"Sem conexão com o servidor. Verifique a internet.";
    return"Não foi possível: "+m},
  async signIn(email,senha){email=(email||"").trim().toLowerCase();if(!email||!senha){this.msg="Preencha e-mail e senha.";return accHTML()}
    if(!navigator.onLine){this.msg="Sem internet. Conecte para entrar.";return accHTML()}
    this.msg="Entrando…";accHTML();const {error}=await this.sb.auth.signInWithPassword({email,password:senha});
    this.msg=error?this.errMsg(error):"";if(error)accHTML()},
  async signUp(f){const email=(f.email||"").trim().toLowerCase(),email2=(f.email2||"").trim().toLowerCase();
    if(!f.nome.trim()){this.msg="Digite seu nome.";return accHTML()}
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){this.msg="Digite um e-mail válido.";return accHTML()}
    if(email!==email2){this.msg="Os dois e-mails não são iguais.";return accHTML()}
    if((f.senha||"").length<6){this.msg="A senha precisa ter pelo menos 6 caracteres.";return accHTML()}
    if(f.senha!==f.senha2){this.msg="As duas senhas não são iguais.";return accHTML()}
    if(!navigator.onLine){this.msg="Sem internet. Conecte para criar a conta.";return accHTML()}
    this.msg="Criando sua conta…";accHTML();
    const {data,error}=await this.sb.auth.signUp({email,password:f.senha,options:{data:{nome:f.nome.trim().slice(0,60)}}});
    if(error){this.msg=this.errMsg(error);return accHTML()}
    if(!data.session){const r=await this.sb.auth.signInWithPassword({email,password:f.senha});if(r.error){this.msg="Conta criada. Entre com seu e-mail e senha.";this.tab="entrar";return accHTML()}}
    this.msg="";toast("Conta criada. Bem-vindo, "+f.nome.trim().split(" ")[0]+"!")},
  async signOut(){Live.stopAll();await this.sb.auth.signOut();this.tab="entrar";this.set("off")}
};
function refreshAfterSync(){const f=document.activeElement;renderSetPick();renderHero();renderTransport();renderSections();renderArr();renderTime();
  if(!(f&&f.closest&&f.closest("#sideBody")))renderSide()}
const STATUS={off:["Entrar","",""],ok:["Sincronizado","ok","Biblioteca salva na nuvem"],syncing:["Sincronizando","run","Enviando e recebendo mudanças"],offline:["Sem internet","off","Mudanças ficam no aparelho e sobem quando a internet voltar"],erro:["Erro ao sincronizar","bad","Tentaremos de novo automaticamente"]};
function renderAccount(){const b=$("#bAcc");if(!b)return;const st=STATUS[Sync.status]||STATUS.off;
  b.innerHTML=Sync.user?`<i class="sdot ${st[1]}"></i><span class="acc-l">${esc(Sync.nome||st[0])}</span><span class="avatar">${esc((Sync.nome||Sync.user)[0].toUpperCase())}</span>`:`<svg class="icon" viewBox="0 0 24 24"><path d="M12 12a4.5 4.5 0 100-9 4.5 4.5 0 000 9zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5z"/></svg><span class="acc-l">Entrar</span>`;
  b.title=Sync.user?(Sync.user+" · "+st[2]):"Entrar ou criar conta";
  if(!$("#acc").hidden)accHTML();renderLiveChip()}
function openAccount(tab){Sync.tab=tab||(Sync.user?"perfil":"entrar");Sync.msg="";$("#acc").hidden=false;accHTML();setTimeout(()=>{const i=$("#acc input");i&&i.focus()},40)}
function closeAccount(){$("#acc").hidden=true}
function accHTML(){const el=$("#accDlg"),st=STATUS[Sync.status]||STATUS.off,msg=Sync.msg?`<p class="help" style="margin:0;color:var(--accent)" role="status">${esc(Sync.msg)}</p>`:"";
  if(!Sync.sb){el.innerHTML=`<button class="btn-ghost x" data-acc="close" aria-label="Fechar">✕</button><h2>Conta</h2><p class="muted">Não consegui carregar o módulo da nuvem. Recarregue o app com internet.</p>`;return}
  if(!Sync.user){const up=Sync.tab==="criar";
    el.innerHTML=`<button class="btn-ghost x" data-acc="close" aria-label="Fechar">✕</button><h2>${up?"Criar conta":"Entrar"}</h2>
    <div class="seg2"><button data-acc="tab-entrar" class="${up?"":"on"}">Entrar</button><button data-acc="tab-criar" class="${up?"on":""}">Criar conta</button></div>
    ${up?`<form class="stack" data-acc="criar" autocomplete="on">
        <input type="text" id="suNome" placeholder="Seu nome" autocomplete="name" maxlength="60">
        <input type="email" id="suEmail" placeholder="E-mail" autocomplete="email">
        <input type="email" id="suEmail2" placeholder="Repita o e-mail" autocomplete="off">
        <input type="password" id="suSenha" placeholder="Senha (mínimo 6 caracteres)" autocomplete="new-password">
        <input type="password" id="suSenha2" placeholder="Repita a senha" autocomplete="new-password">
        <button class="btn-primary">Criar conta</button></form>${msg}
        <p class="help" style="margin:0">Com a conta, sua biblioteca aparece em todos os seus aparelhos e você pode criar ou entrar na sala do ministério.</p>`
    :`<form class="stack" data-acc="entrar" autocomplete="on">
        <input type="email" id="liEmail" placeholder="E-mail" autocomplete="username">
        <input type="password" id="liSenha" placeholder="Senha" autocomplete="current-password">
        <button class="btn-primary">Entrar</button></form>${msg}
        <p class="help" style="margin:0">Esqueceu a senha? Fale com o suporte no <a href="https://wa.me/5541991542931?text=Ol%C3%A1!%20Esqueci%20minha%20senha%20do%20DDS%20MultiTrack." target="_blank" rel="noopener" style="color:var(--accent)">WhatsApp</a>.</p>`}
    <p class="help" style="margin:0">Não precisa de conta para tocar: o app funciona sem cadastro neste aparelho.</p>`;return}
  el.innerHTML=`<button class="btn-ghost x" data-acc="close" aria-label="Fechar">✕</button><h2>Sua conta</h2>
    <div class="mem"><span class="avatar big">${esc((Sync.nome||Sync.user)[0].toUpperCase())}</span><span style="min-width:0"><b>${esc(Sync.nome)}</b><span class="muted">${esc(Sync.user)}</span></span></div>
    <div class="callout" style="border-color:${Sync.status==="ok"?"var(--ok)":Sync.status==="erro"?"var(--danger)":"var(--line-2)"};background:transparent"><i class="sdot ${st[1]}"></i><span style="flex:1"><b>${esc(st[0])}</b><br><span class="muted">${esc(st[2])}${Sync.lastOk?" · última vez às "+new Date(Sync.lastOk).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}):""}</span></span><button data-acc="sync">Sincronizar agora</button></div>
    <p class="help" style="margin:0">Músicas e repertórios ficam iguais em todos os seus aparelhos. Os áudios (stems) ficam guardados em cada aparelho.</p>
    <div class="row" style="justify-content:space-between"><button data-acc="sala">Sala do ministério</button><button class="btn-ghost" data-acc="out">Sair desta conta</button></div>`}
$("#acc").addEventListener("click",e=>{if(e.target.id==="acc")return closeAccount();const b=e.target.closest("[data-acc]");if(!b||b.tagName==="FORM")return;const a=b.dataset.acc;
  if(a==="close")closeAccount();if(a==="tab-entrar"||a==="tab-criar"){Sync.tab=a.slice(4);Sync.msg="";accHTML()}
  if(a==="sync")Sync.syncNow();if(a==="out")Sync.signOut();if(a==="sala"){closeAccount();openSala()}});
$("#acc").addEventListener("submit",e=>{e.preventDefault();const a=e.target.dataset.acc;
  if(a==="entrar")Sync.signIn($("#liEmail").value,$("#liSenha").value);
  if(a==="criar")Sync.signUp({nome:$("#suNome").value,email:$("#suEmail").value,email2:$("#suEmail2").value,senha:$("#suSenha").value,senha2:$("#suSenha2").value})});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("#acc").hidden)closeAccount()});

/* ================= Sala do ministério e modo Acompanhar =================
   O líder cria a sala e passa o código. Quando ele toca, o app publica o estado (música, posição,
   seção, fila de salto, repetição, repertório) na linha da sala. A equipe acompanha ao vivo,
   calculando a posição pelo relógio do servidor. */
const Live={salas:[],cur:null,papel:null,chan:null,presence:[],membros:[],offset:0,following:false,lastSent:null,lastPush:0,hbAt:0,
  transmit:true,pollT:null,raf:0,msg:"",confirm:null,pendingCode:null,lastIdx:-9,lastChordIdx:-9,lastBeat:-9,
  async onLogin(){try{await this.clock()}catch(e){}await this.load();if(this.pendingCode){const c=this.pendingCode;this.pendingCode=null;this.entrar(c)}},
  onLogout(){this.stopAll();this.salas=[];this.cur=null;this.papel=null;renderLive()},
  stopAll(){this.closeFollow();this.leaveChannel()},
  reconnect(){if(this.cur&&Sync.sb){this.leaveChannel();this.joinChannel();this.clock().catch(()=>{})}},
  async clock(){if(!Sync.sb)return;let best=1e9;for(let i=0;i<3;i++){const t0=Date.now();const {data,error}=await Sync.sb.rpc("mt_agora");const t1=Date.now();if(error)return;if(t1-t0<best){best=t1-t0;this.offset=Number(data)-(t0+t1)/2}}},
  now(){return Date.now()+this.offset},
  async load(){if(!Sync.sb||!Sync.uid)return;const {data,error}=await Sync.sb.from("mt_salas").select("id,codigo,nome,lider,lider_nome,estado,estado_em").order("criado_em");if(error)return;
    this.salas=data||[];let keep=null;try{keep=localStorage.getItem("ddsmt-sala")}catch(e){}
    this.select(this.salas.find(x=>x.id===keep)||this.salas.find(x=>x.lider===Sync.uid)||this.salas[0]||null)},
  select(s){if(this.cur&&s&&this.cur.id===s.id){Object.assign(this.cur,s);return renderLive()}
    this.closeFollow();this.leaveChannel();this.cur=s;this.papel=s?(s.lider===Sync.uid?"lider":"membro"):null;this.lastSent=null;this.membros=[];
    try{localStorage.setItem("ddsmt-sala",s?s.id:"")}catch(e){}if(s){this.joinChannel();if(this.papel==="lider")this.loadMembros()}renderLive()},
  joinChannel(){const s=this.cur;if(!s||!Sync.sb)return;try{
    this.chan=Sync.sb.channel("mt-sala-"+s.id,{config:{presence:{key:Sync.uid}}})
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"mt_salas",filter:"id=eq."+s.id},p=>this.onRow(p.new))
      .on("postgres_changes",{event:"DELETE",schema:"public",table:"mt_salas",filter:"id=eq."+s.id},()=>this.gone())
      .on("postgres_changes",{event:"*",schema:"public",table:"mt_sala_membros",filter:"sala_id=eq."+s.id},()=>{if(this.papel==="lider")this.loadMembros()})
      .on("presence",{event:"sync"},()=>{const st=this.chan?this.chan.presenceState():{};this.presence=Object.values(st).map(a=>a[0]).filter(Boolean);renderLive()})
      .subscribe(st=>{if(st==="SUBSCRIBED")this.track()})}catch(e){}},
  track(){try{return this.chan&&this.chan.track({nome:Sync.nome,papel:this.papel,seguindo:this.following})}catch(e){}},
  leaveChannel(){if(this.chan){try{Sync.sb.removeChannel(this.chan)}catch(e){}this.chan=null;this.presence=[]}},
  gone(){if(!this.cur)return;toast("A sala \""+this.cur.nome+"\" foi encerrada pelo líder.");const id=this.cur.id;this.salas=this.salas.filter(x=>x.id!==id);this.cur=null;this.select(this.salas[0]||null)},
  onRow(r){if(!this.cur||!r||r.id!==this.cur.id)return;Object.assign(this.cur,r);if(this.following)this.renderFollow(true);renderLiveChip()},
  err(e){const m=(e&&e.message)||"";if(/codigo_invalido/.test(m))return"Código não encontrado. Confira com o líder.";if(/precisa_entrar/.test(m))return"Entre na sua conta primeiro.";
    if(/limite_de_salas/.test(m))return"Você já tem muitas salas. Exclua uma para criar outra.";if(/so_o_lider/.test(m))return"Só o líder pode fazer isso.";return"Não foi possível: "+m},
  async criar(nome){if(!Sync.uid)return openAccount("criar");this.msg="Criando…";renderLive();
    const {data,error}=await Sync.sb.rpc("mt_criar_sala",{p_nome:(nome||"").trim()||"Ministério de Louvor",p_lider_nome:Sync.nome});
    if(error){this.msg=this.err(error);return renderLive()}this.msg="";this.salas.push(data);this.select(data);toast("Sala criada. Passe o código "+fmtCode(data.codigo)+" para a equipe.")},
  async entrar(cod){if(!Sync.uid){this.pendingCode=cod;return openAccount("criar")}cod=(cod||"").replace(/[^a-z0-9]/gi,"").toUpperCase();if(cod.length<6){this.msg="O código tem 6 letras e números.";return renderLive()}
    this.msg="Entrando…";renderLive();const {data,error}=await Sync.sb.rpc("mt_entrar_sala",{p_codigo:cod,p_nome:Sync.nome});
    if(error){this.msg=this.err(error);return renderLive()}this.msg="";if(!this.salas.some(x=>x.id===data.id))this.salas.push(data);this.select(this.salas.find(x=>x.id===data.id));
    toast("Você entrou na sala \""+data.nome+"\".");if(data.lider!==Sync.uid){closeSala();this.openFollow()}},
  async sair(){const s=this.cur;if(!s)return;const {error}=await Sync.sb.from("mt_sala_membros").delete().eq("sala_id",s.id).eq("usuario",Sync.uid);if(error){toast(this.err(error));return}
    this.salas=this.salas.filter(x=>x.id!==s.id);this.cur=null;this.select(this.salas[0]||null);toast("Você saiu da sala.")},
  async excluir(){const s=this.cur;if(!s)return;const {error}=await Sync.sb.from("mt_salas").delete().eq("id",s.id);if(error){toast(this.err(error));return}
    this.salas=this.salas.filter(x=>x.id!==s.id);this.cur=null;this.select(this.salas[0]||null);toast("Sala excluída.")},
  async novoCodigo(){const {data,error}=await Sync.sb.rpc("mt_novo_codigo",{p_sala:this.cur.id});if(error){toast(this.err(error));return}this.cur.codigo=data;renderLive();toast("Novo código: "+fmtCode(data)+". O antigo deixou de funcionar.")},
  async loadMembros(){if(!this.cur)return;const {data}=await Sync.sb.from("mt_sala_membros").select("usuario,nome,entrou_em").eq("sala_id",this.cur.id).order("entrou_em");this.membros=data||[];renderLive()},
  async remover(uid){const {error}=await Sync.sb.from("mt_sala_membros").delete().eq("sala_id",this.cur.id).eq("usuario",uid);if(error){toast(this.err(error));return}this.confirm=null;this.loadMembros()},
  /* Líder: publica o estado quando algo muda e um sinal de vida periódico */
  snapshot(){const d=E.cur,s=curSong(),set=curSet();const playing=!!(d&&d.playing&&!d.handoff&&d.song===s);
    const pos=s&&d&&d.song===s?songPosOrig():(s?(s.trimStart||0):0),rate=(d&&d.song===s&&d.ratio)||1;
    const mus=s?{id:s.id,nome:s.name,artista:s.artist||"",tom:transposeKey(s.key,s.applied.semi),bpm:+(s.bpm*(s.applied.tempo/100)).toFixed(2),bpmOrig:s.bpm,sig:s.sig||4,off:s.beatOffset||0,
      dur:s.duration,ini:s.trimStart||0,fim:s.trimEnd??s.duration,secoes:[...s.markers].sort((a,b)=>a.t-b.t).map(m=>({n:m.name,t:m.t})),
      cifra:(s.chords||[]).map(c=>[Math.round(c.t*100)/100,transposeChord(c.c,s.applied.semi)])}:null;
    const fila=E.queued&&E.ctx?{i:E.queued.idx,at:Math.round(this.now()+(E.queued.time-E.ctx.currentTime)*1000)}:null;
    const rep=set?{nome:set.name,i:S.idx,itens:set.songIds.map(id=>songById(id)).filter(Boolean).map(x=>({n:x.name,tom:transposeKey(x.key,x.applied.semi)}))}:null;
    const st={v:1,at:Math.round(this.now()),tocando:playing,pos:+pos.toFixed(3),rate,musica:mus,vamp:E.vamp,fila,rep,lider:Sync.nome};
    const sig=JSON.stringify([playing,mus&&[mus.id,mus.tom,mus.bpm,mus.ini,mus.fim,mus.secoes,mus.cifra.length],E.vamp,fila&&fila.i,rep&&[rep.nome,rep.i,rep.itens]]);
    return{st,sig}},
  tick(){if(!this.cur||this.papel!=="lider"||!this.transmit||!Sync.sb||!navigator.onLine)return;const t=Date.now();if(t-this.lastPush<250)return;
    const {st,sig}=this.snapshot(),lp=this.lastSent;let need=!lp||lp.sig!==sig;
    if(!need&&st.tocando){const pred=lp.pos+(st.at-lp.at)/1000*lp.rate;if(Math.abs(pred-st.pos)>0.12)need=true}
    if(!need&&t-this.hbAt>(st.tocando?10000:30000))need=true;if(!need)return;
    this.lastPush=t;this.hbAt=t;this.lastSent={pos:st.pos,at:st.at,rate:st.rate,sig};this.cur.estado=st;
    Sync.sb.from("mt_salas").update({estado:st}).eq("id",this.cur.id).then(({error})=>{if(error){console.warn("sala",error);this.lastSent=null}});renderLiveChip()},
  /* Equipe: tela de acompanhar */
  openFollow(){if(!this.cur)return openSala();this.following=true;$("#follow").hidden=false;document.body.classList.add("following");keepAwake(true);this.track();
    this.lastIdx=this.lastChordIdx=this.lastBeat=-9;this.renderFollow(true);cancelAnimationFrame(this.raf);const f=()=>{if(!this.following)return;this.renderFollow(false);this.raf=requestAnimationFrame(f)};this.raf=requestAnimationFrame(f);
    clearInterval(this.pollT);this.pollT=setInterval(()=>this.poll(),4000);this.clock().catch(()=>{})},
  closeFollow(){if(!this.following)return;this.following=false;$("#follow").hidden=true;document.body.classList.remove("following");clearInterval(this.pollT);cancelAnimationFrame(this.raf);this.track();if(!(E.cur&&E.cur.playing))keepAwake(false)},
  async poll(){if(!this.cur||!Sync.sb||!navigator.onLine)return;const {data}=await Sync.sb.from("mt_salas").select("id,estado,estado_em,nome,codigo").eq("id",this.cur.id).maybeSingle();
    if(!data){if(this.following)this.gone();return}const changed=JSON.stringify(data.estado)!==JSON.stringify(this.cur.estado);Object.assign(this.cur,data);if(changed)this.renderFollow(true)},
  posNow(st){const m=st.musica;let p=st.pos||0;const n=this.now();if(st.tocando)p+=(n-st.at)/1000*(st.rate||1);if(!m)return p;
    if(st.fila&&n>=st.fila.at){const sec=m.secoes[st.fila.i];if(sec)p=sec.t+(st.tocando?(n-st.fila.at)/1000*(st.rate||1):0)}
    if(st.vamp!=null){const a=m.secoes[st.vamp],b=m.secoes[st.vamp+1],end=b?b.t:m.fim;if(a&&p>=end){const L=end-a.t;if(L>0)p=a.t+((p-a.t)%L)}}
    return Math.max(0,Math.min(p,m.fim))},
  renderFollow(full){const el=$("#fwBody"),s=this.cur;if(!el||!s)return;const st=s.estado||{},m=st.musica;
    if(full){$("#fwSala").textContent=s.nome;$("#fwLider").textContent="Líder: "+(st.lider||s.lider_nome||"—");this.lastIdx=this.lastChordIdx=this.lastBeat=-9;
      if(!m){el.innerHTML=`<div class="fw-wait"><b>Aguardando o líder</b><span class="muted">Assim que o líder abrir uma música, ela aparece aqui.</span></div>${repHTML(st.rep)}`;return}
      const segs=m.secoes.map((x,i)=>{const end=i+1<m.secoes.length?m.secoes[i+1].t:m.fim;return`<i style="left:${(x.t-m.ini)/(m.fim-m.ini)*100}%;width:${Math.max(0,(end-x.t)/(m.fim-m.ini)*100)}%"></i>`}).join("");
      el.innerHTML=`<header class="fw-head"><div style="min-width:0"><h2>${esc(m.nome)}</h2><span class="muted">${esc(m.artista)}</span></div>
          <div class="chips"><span class="chip">Tom <b>${esc(m.tom)}</b></span><span class="chip"><b>${m.bpm}</b> BPM</span><span class="chip"><b>${m.sig===6?"6/8":m.sig+"/4"}</b></span></div></header>
        <div class="fw-status" id="fwStatus"></div>
        <div class="fw-grid">
          <div class="fw-card fw-sec"><span class="eyebrow">Agora</span><b id="fwSecNow">—</b><span id="fwSecNext" class="muted"></span></div>
          <div class="fw-card fw-chord"><span class="eyebrow">Acorde</span><b id="fwChord">${m.cifra.length?"—":"sem cifra"}</b><span id="fwChordNext" class="muted"></span></div>
          <div class="fw-card fw-bar"><span class="eyebrow">Compasso</span><b id="fwBar">—</b><span class="fw-beats" id="fwBeats">${Array.from({length:m.sig},(_,i)=>`<i class="${i?"":"one"}"></i>`).join("")}</span></div>
        </div>
        <div class="fw-prog"><div class="segs">${segs}</div><span id="fwHead"></span></div>
        <div class="row" style="justify-content:space-between"><span class="mono" id="fwTime">0:00</span><span class="mono muted">${fmt(m.fim-m.ini)}</span></div>
        <div class="fw-secs" id="fwSecs">${m.secoes.map((x,i)=>`<span data-i="${i}">${esc(x.n)}</span>`).join("")}</div>${repHTML(st.rep)}`;}
    if(!m)return;const p=this.posNow(st),n=this.now();
    let si=-1;m.secoes.forEach((x,i)=>{if(p>=x.t-0.02)si=i});
    if(si!==this.lastIdx){this.lastIdx=si;$("#fwSecNow").textContent=si>=0?m.secoes[si].n:"Início";
      document.querySelectorAll("#fwSecs span").forEach(x=>x.classList.toggle("on",+x.dataset.i===si))}
    const nx=st.fila&&n<st.fila.at?`Indo para ${m.secoes[st.fila.i]?m.secoes[st.fila.i].n:"—"} em seguida (em ${Math.max(1,Math.ceil((st.fila.at-n)/1000))} s)`:st.vamp!=null?`Repetindo ${m.secoes[st.vamp]?m.secoes[st.vamp].n:""}`:(m.secoes[si+1]?"Depois: "+m.secoes[si+1].n:"Última parte");
    const nxEl=$("#fwSecNext");if(nxEl.textContent!==nx){nxEl.textContent=nx;nxEl.classList.toggle("hot",!!(st.fila&&n<st.fila.at)||st.vamp!=null)}
    if(m.cifra.length){let ci=-1;for(let i=0;i<m.cifra.length;i++){if(m.cifra[i][0]<=p+0.05)ci=i;else break}
      if(ci!==this.lastChordIdx){this.lastChordIdx=ci;$("#fwChord").textContent=ci>=0?m.cifra[ci][1]:m.cifra[0][1];$("#fwChordNext").textContent=m.cifra[ci+1]?"→ "+m.cifra[ci+1][1]:""}}
    const beat=60/m.bpmOrig,rel=p-m.off,bi=Math.floor(rel/beat+1e-6),bar=rel<0?0:Math.floor(bi/m.sig)+1,bt=rel<0?0:(bi%m.sig)+1;
    if(bi!==this.lastBeat){this.lastBeat=bi;$("#fwBar").textContent=bar?bar+" · "+bt:"—";[...$("#fwBeats").children].forEach((x,i)=>x.classList.toggle("on",!!st.tocando&&i===bt-1))}
    $("#fwHead").style.left=clamp((p-m.ini)/(m.fim-m.ini),0,1)*100+"%";$("#fwTime").textContent=fmt(p-m.ini);
    const age=(n-st.at)/1000,stEl=$("#fwStatus"),txt=!st.tocando?"Pausado pelo líder":age>25?"Sem sinal do líder há "+Math.round(age)+" s":"Tocando ao vivo";
    if(stEl.textContent!==txt){stEl.textContent=txt;stEl.className="fw-status "+(!st.tocando?"":age>25?"bad":"ok")}}
};
function repHTML(rep){if(!rep||!rep.itens||!rep.itens.length)return"";return`<div class="fw-rep"><span class="eyebrow">Repertório · ${esc(rep.nome)}</span><ol>${rep.itens.map((x,i)=>`<li class="${i===rep.i?"on":""}"><span>${esc(x.n)}</span><span class="mono muted">${esc(x.tom)}</span></li>`).join("")}</ol></div>`}
const fmtCode=c=>(c||"").replace(/^(.{3})(.{3})$/,"$1-$2");
function renderLiveChip(){const b=$("#bSala");if(!b)return;const s=Live.cur;let lbl="Sala",cls="";
  if(s&&Live.papel==="lider"){const seg=Live.presence.filter(x=>x.papel!=="lider").length;lbl=fmtCode(s.codigo)+(seg?" · "+seg+" na sala":"");cls=E.cur&&E.cur.playing?"live":""}
  else if(s){lbl="Acompanhar";cls=s.estado&&s.estado.tocando&&(Live.now()-s.estado.at)<25000?"live":""}
  b.className="sala-btn "+cls;b.querySelector("span").textContent=lbl}
function renderLive(){renderLiveChip();if(!$("#sala").hidden)salaHTML()}
function openSala(){$("#sala").hidden=false;Live.msg="";if(Live.papel==="lider")Live.loadMembros();salaHTML()}
function closeSala(){$("#sala").hidden=true}
function salaHTML(){const el=$("#salaDlg"),s=Live.cur,msg=Live.msg?`<p class="help" style="margin:0;color:var(--accent)" role="status">${esc(Live.msg)}</p>`:"";
  const head=`<button class="btn-ghost x" data-sl="close" aria-label="Fechar">✕</button><span class="eyebrow">Sala do ministério</span>`;
  if(!Sync.user){el.innerHTML=`${head}<h2>Toque junto com a equipe</h2><p class="muted" style="margin:0">O líder cria a sala e passa um código. Quem entra acompanha ao vivo, no próprio celular, a música, a seção, o compasso e o acorde que o líder está tocando.</p>
    <div class="row"><button class="btn-primary" data-sl="conta-criar">Criar conta</button><button data-sl="conta-entrar">Já tenho conta</button></div><p class="help" style="margin:0">É grátis. Só precisa de e-mail e senha.</p>`;return}
  const others=Live.salas.length>1?`<select id="salaSel" aria-label="Escolher sala">${Live.salas.map(x=>`<option value="${x.id}"${s&&x.id===s.id?" selected":""}>${esc(x.nome)}${x.lider===Sync.uid?" (líder)":""}</option>`).join("")}</select>`:"";
  const joinForm=`<form class="row" data-sl="entrar"><input type="text" id="salaCod" placeholder="Código da sala (ex.: K7M-42P)" maxlength="8" autocapitalize="characters" style="flex:1;font-family:var(--f-mono);letter-spacing:.12em;text-transform:uppercase"><button class="btn-primary">Entrar</button></form>`;
  const createForm=`<form class="row" data-sl="criar"><input type="text" id="salaNome" placeholder="Nome do ministério (ex.: Louvor IEQ Vila Real)" maxlength="80" style="flex:1"><button>Criar sala</button></form>`;
  if(!s){el.innerHTML=`${head}<h2>Sala do ministério</h2>
    <div class="sl-opt"><b>Sou da equipe</b><span class="muted">Digite o código que o líder passou.</span>${joinForm}</div>
    <div class="sl-opt"><b>Sou o líder</b><span class="muted">Crie a sala e passe o código para a equipe. Ela vale para todos os cultos.</span>${createForm}</div>${msg}`;return}
  if(Live.papel==="lider"){const online=Live.presence.filter(x=>x.papel!=="lider");const share=`Entre na sala "${s.nome}" no DDS MultiTrack para acompanhar o louvor ao vivo.\nCódigo: ${fmtCode(s.codigo)}\nhttps://www.ddsinovacao.com.br/multitrack/#sala-${s.codigo}`;
    el.innerHTML=`${head}<h2>${esc(s.nome)}</h2>${others}
      <div class="sl-code"><span class="eyebrow">Código da sala</span><b class="mono">${esc(fmtCode(s.codigo))}</b>
        <div class="row" style="justify-content:center"><button class="btn-primary" data-sl="copiar">Copiar código</button><a class="wa" href="https://wa.me/?text=${encodeURIComponent(share)}" target="_blank" rel="noopener">Enviar no WhatsApp</a></div></div>
      <label class="row help"><input type="checkbox" id="slTx"${Live.transmit?" checked":""}> Transmitir ao vivo o que eu tocar</label>
      <div class="group"><h3>Na sala agora<span class="grow"></span><span class="mono" style="letter-spacing:0">${online.length}</span></h3>
        ${online.length?online.map(x=>`<div class="mem"><span class="avatar">${esc((x.nome||"?")[0].toUpperCase())}</span><span><b>${esc(x.nome||"Sem nome")}</b><span class="muted">${x.seguindo?"acompanhando ao vivo":"com o app aberto"}</span></span><i class="sdot ok"></i></div>`).join(""):'<p class="help" style="margin:0">Ninguém conectado agora.</p>'}</div>
      <div class="group"><h3>Equipe<span class="grow"></span><span class="mono" style="letter-spacing:0">${Live.membros.length}</span></h3>
        ${Live.membros.map(x=>`<div class="mem"><span class="avatar">${esc((x.nome||"?")[0].toUpperCase())}</span><span><b>${esc(x.nome||"Sem nome")}</b><span class="muted">entrou em ${new Date(x.entrou_em).toLocaleDateString("pt-BR")}</span></span>
          <button class="btn-danger${Live.confirm===x.usuario?" armed":""}" data-sl="rm" data-u="${x.usuario}">${Live.confirm===x.usuario?"Remover?":"✕"}</button></div>`).join("")||'<p class="help" style="margin:0">Ninguém entrou ainda. Passe o código.</p>'}</div>
      <div class="row" style="justify-content:space-between"><button class="btn-ghost" data-sl="novo">Gerar novo código</button><button class="btn-danger${Live.confirm==="sala"?" armed":""}" data-sl="excluir">${Live.confirm==="sala"?"Confirmar: excluir a sala":"Excluir sala"}</button></div>
      <details class="sl-more"><summary>Entrar em outra sala</summary>${joinForm}</details>${msg}`;return}
  const st=s.estado||{},liderOn=Live.presence.some(x=>x.papel==="lider")||(st.at&&Live.now()-st.at<35000);
  el.innerHTML=`${head}<h2>${esc(s.nome)}</h2>${others}
    <div class="callout" style="background:transparent"><i class="sdot ${liderOn?"ok":""}"></i><span style="flex:1"><b>Líder: ${esc(st.lider||s.lider_nome||"—")}</b><br><span class="muted">${liderOn?(st.tocando&&st.musica?"Tocando "+esc(st.musica.nome):"Conectado"):"Desconectado no momento"}</span></span></div>
    <button class="btn-primary big" data-sl="seguir">Acompanhar ao vivo</button>
    <p class="help" style="margin:0">Você vê a música, a seção, o compasso e o acorde que o líder está tocando, em tempo real. Deixe a tela ligada durante o culto.</p>
    <div class="row" style="justify-content:space-between"><details class="sl-more"><summary>Entrar em outra sala</summary>${joinForm}</details><button class="btn-ghost" data-sl="sair">Sair desta sala</button></div>${msg}`}
$("#sala").addEventListener("click",e=>{if(e.target.id==="sala")return closeSala();const b=e.target.closest("[data-sl]");if(!b||b.tagName==="FORM")return;const a=b.dataset.sl;
  if(a==="close")closeSala();if(a==="conta-criar"){closeSala();openAccount("criar")}if(a==="conta-entrar"){closeSala();openAccount("entrar")}
  if(a==="seguir"){closeSala();Live.openFollow()}if(a==="sair")Live.sair();if(a==="novo")Live.novoCodigo();
  if(a==="copiar"){const c=fmtCode(Live.cur.codigo);try{navigator.clipboard.writeText(c).then(()=>toast("Código "+c+" copiado."),()=>toast("Código: "+c))}catch(err){toast("Código: "+c)}}
  if(a==="excluir"){if(Live.confirm!=="sala"){Live.confirm="sala";return salaHTML()}Live.confirm=null;Live.excluir()}
  if(a==="rm"){const u=b.dataset.u;if(Live.confirm!==u){Live.confirm=u;return salaHTML()}Live.remover(u)}});
$("#sala").addEventListener("submit",e=>{e.preventDefault();const a=e.target.dataset.sl;if(a==="entrar")Live.entrar($("#salaCod").value);if(a==="criar")Live.criar($("#salaNome").value)});
$("#sala").addEventListener("change",e=>{if(e.target.id==="salaSel"){Live.select(Live.salas.find(x=>x.id===e.target.value))}if(e.target.id==="slTx"){Live.transmit=e.target.checked;Live.lastSent=null;if(!Live.transmit&&Live.cur){const st=Object.assign({},Live.cur.estado||{},{tocando:false,at:Math.round(Live.now())});Sync.sb.from("mt_salas").update({estado:st}).eq("id",Live.cur.id)}renderLiveChip()}});
$("#fwExit").onclick=()=>Live.closeFollow();
$("#bSala").onclick=()=>{if(Live.cur&&Live.papel==="membro")return Live.openFollow();openSala()};
document.addEventListener("keydown",e=>{if(e.key==="Escape"){if(!$("#sala").hidden)closeSala();else if(Live.following)Live.closeFollow()}});
(function deepLink(){const m=/^#sala-([A-Za-z0-9]{6})$/.exec(location.hash||"");if(!m)return;Live.pendingCode=m[1].toUpperCase();try{history.replaceState(null,"",location.pathname+location.search)}catch(e){}
  setTimeout(()=>{if(Sync.uid&&Live.pendingCode){const c=Live.pendingCode;Live.pendingCode=null;Live.entrar(c)}else if(!Sync.uid){openAccount("criar");toast("Crie sua conta ou entre para acompanhar a sala.",6000)}},1800)})();

/* ================= Pad em camadas (sons próprios, sintetizados no aparelho) =================
   Timbres sustentados + camadas rítmicas no BPM da música, ambiente (reverb), brilho, oitava e maior/menor/5ª. */
const PAD_LAYERS=[
  {id:"warm",l:"Warm",d:"Pad quente e encorpado"},
  {id:"strings",l:"Cordas",d:"Orquestra suave"},
  {id:"shimmer",l:"Shimmer",d:"Brilho agudo, etéreo"},
  {id:"angels",l:"Vozes angelicais",d:"Coral etéreo e agudo"},
  {id:"choir",l:"Coral",d:"Vozes em \"aah\""},
  {id:"organ",l:"Órgão",d:"Órgão de igreja"},
  {id:"sub",l:"Grave",d:"Sustenta o fundo"},
  {id:"air",l:"Atmosfera",d:"Ar e textura"}];
const PAD_RHYTHM=[
  {id:"kick",l:"Bumbo",d:"Pulso nos tempos 1 e 3"},
  {id:"toms",l:"Tons",d:"Viradas a cada 2 compassos"},
  {id:"cymbal",l:"Pratos",d:"Crescendo e prato no início da frase"},
  {id:"ride",l:"Prato contínuo",d:"Brilho de prato o tempo todo"},
  {id:"piano",l:"Piano",d:"Arpejo no tempo"}];
const PAD_PRESETS={
  "Celestial":{angels:.8,shimmer:.45,warm:.5,sub:.35,cymbal:.55},
  "Worship":{warm:.8,shimmer:.55,sub:.4},
  "Catedral":{organ:.7,choir:.6,sub:.45},
  "Cinemático":{strings:.75,warm:.5,sub:.55,cymbal:.5},
  "Íntimo":{warm:.6,piano:.55,air:.35},
  "Pulsante":{warm:.7,shimmer:.4,kick:.55,cymbal:.4,piano:.4}};
const PAD_DEF={layers:{warm:.8},mode:"auto",oct:0,bright:.45,amb:.45,fade:3,bpm:72,harm:"one",prog:0,bars:2};
function padCfg(){const st=S.settings;if(!st.pad||typeof st.pad!=="object")st.pad=JSON.parse(JSON.stringify(PAD_DEF));const c=st.pad;for(const k in PAD_DEF)if(c[k]==null)c[k]=JSON.parse(JSON.stringify(PAD_DEF[k]));return c}
function padIR(c){const sr=c.sampleRate,len=Math.floor(sr*3.4),b=c.createBuffer(2,len,sr);
  for(let ch=0;ch<2;ch++){const d=b.getChannelData(ch);let lp=0;for(let i=0;i<len;i++){const t=i/sr,n=Math.random()*2-1;lp+=(n-lp)*(0.35+0.4*Math.exp(-t*2));d[i]=lp*Math.pow(1-i/len,2.2)*(t<0.012?t/0.012:1)}}return b}
function padSetup(c){E.padIn=c.createGain();E.padTone=c.createBiquadFilter();E.padTone.type="lowpass";E.padTone.Q.value=0.5;
  E.padLfo=c.createOscillator();E.padLfoG=c.createGain();E.padLfo.frequency.value=0.07;E.padLfo.connect(E.padLfoG).connect(E.padTone.frequency);E.padLfo.start();
  E.padAir=c.createGain();E.padRhy=c.createGain();E.padDry=c.createGain();E.padConv=c.createConvolver();E.padConv.buffer=padIR(c);E.padWet=c.createGain();
  E.padGain=c.createGain();E.padPan=c.createStereoPanner();
  E.padIn.connect(E.padTone);E.padTone.connect(E.padDry);E.padAir.connect(E.padDry);E.padRhy.connect(E.padDry);
  E.padTone.connect(E.padConv);E.padAir.connect(E.padConv);E.padRhy.connect(E.padConv);E.padConv.connect(E.padWet);
  E.padDry.connect(E.padGain);E.padWet.connect(E.padGain);E.padGain.connect(E.padPan).connect(E.master);
  E.padFilter=E.padIn;padTone()}
function padTone(){if(!E.ctx||!E.padTone)return;const c=padCfg(),t=E.ctx.currentTime,f=260+Math.pow(c.bright,2)*5200;
  E.padTone.frequency.setTargetAtTime(f,t,0.2);E.padLfoG.gain.setTargetAtTime(f*0.3,t,0.2);
  E.padWet.gain.setTargetAtTime(c.amb*1.1,t,0.2);E.padDry.gain.setTargetAtTime(1-c.amb*0.45,t,0.2)}
let padNoiseBuf=null;
function padNoise(c){if(padNoiseBuf&&padNoiseBuf.sampleRate===c.sampleRate)return padNoiseBuf;const n=c.sampleRate*2,b=c.createBuffer(1,n,c.sampleRate),d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1;return padNoiseBuf=b}
/* notas do acorde: tônica, quinta, terça (maior/menor) ou nenhuma (só 5ª) */
function padChord(p){const c=padCfg();let third=p.minor?3:4;
  if(c.mode==="5")third=null;else if(!p.deg){if(c.mode==="maj")third=4;else if(c.mode==="min")third=3;else if(c.mode==="auto"&&p.neutral)third=null}
  const r=48+p.i+12*c.oct;return{r,f:r+7,t:third==null?null:r+third}}
function osc(c,type,m,det,dest,lv,srcs){const o=c.createOscillator();o.type=type;o.frequency.value=midiHz(m);o.detune.value=det||0;const g=c.createGain();g.gain.value=lv;o.connect(g).connect(dest);o.start();srcs.push(o);return o}
function buildLayer(id,ch,out){const c=E.ctx,srcs=[],add=(...a)=>osc(c,...a,srcs);const T=ch.t;
  if(id==="warm"){const g=c.createGain();g.connect(out);[[ch.r-12,.5],[ch.r,.55],[ch.f,.4],[ch.r+12,.35],[T!=null?T+12:ch.f+12,.22]].forEach(([m,l])=>[-8,8].forEach((dt,j)=>{const pn=c.createStereoPanner();pn.pan.value=j?.4:-.4;pn.connect(g);add("sawtooth",m,dt,pn,l*0.045)}))}
  else if(id==="strings"){const hp=c.createBiquadFilter();hp.type="highpass";hp.frequency.value=180;const lp=c.createBiquadFilter();lp.type="lowpass";lp.frequency.value=3200;hp.connect(lp).connect(out);
    const vib=c.createOscillator(),vg=c.createGain();vib.frequency.value=5.2;vg.gain.value=7;vib.connect(vg);vib.start();srcs.push(vib);
    [ch.r,T!=null?T+12:ch.f+12,ch.f,ch.r+12].forEach((m,i)=>[-14,0,13].forEach(dt=>{const o=add("sawtooth",m,dt+(i*3),hp,0.03);vg.connect(o.detune)}))}
  else if(id==="shimmer"){const g=c.createGain();g.connect(out);const trem=c.createOscillator(),tg=c.createGain();trem.frequency.value=5.5;tg.gain.value=0.35;trem.connect(tg).connect(g.gain);trem.start();srcs.push(trem);g.gain.value=0.65;
    [ch.r+24,ch.f+24,ch.r+36,T!=null?T+36:ch.f+36].forEach((m,i)=>{add("triangle",m,i%2?6:-6,g,0.05);add("sine",m+12,0,g,0.018)})}
  else if(id==="choir"){const src=c.createGain();[[700,8,1],[1150,9,.6],[2800,10,.35]].forEach(([f,q,l])=>{const bp=c.createBiquadFilter();bp.type="bandpass";bp.frequency.value=f;bp.Q.value=q;const gg=c.createGain();gg.gain.value=l*2.2;src.connect(bp).connect(gg).connect(out)});
    const vib=c.createOscillator(),vg=c.createGain();vib.frequency.value=4.6;vg.gain.value=9;vib.connect(vg);vib.start();srcs.push(vib);
    [ch.r,ch.f,ch.r+12,T!=null?T+12:null].filter(x=>x!=null).forEach((m,i)=>[-10,10].forEach(dt=>{const o=add("sawtooth",m,dt+i*2,src,0.06);vg.connect(o.detune)}))}
  else if(id==="angels"){/* vozes "ooh" agudas: serras desafinadas em filtros de formante, vibrato lento, sopro e respiração de volume */
    const src=c.createGain(),swell=c.createGain();swell.gain.value=0.8;swell.connect(out);
    const sw=c.createOscillator(),sg=c.createGain();sw.frequency.value=0.09;sg.gain.value=0.2;sw.connect(sg).connect(swell.gain);sw.start();srcs.push(sw);
    [[380,7,1],[960,9,.55],[2500,12,.22],[3400,14,.12]].forEach(([f,q,l])=>{const bp=c.createBiquadFilter();bp.type="bandpass";bp.frequency.value=f;bp.Q.value=q;const gg=c.createGain();gg.gain.value=l*3;src.connect(bp).connect(gg).connect(swell)});
    const vib=c.createOscillator(),vg=c.createGain();vib.frequency.value=4.4;vg.gain.value=11;vib.connect(vg);vib.start();srcs.push(vib);
    const vib2=c.createOscillator(),vg2=c.createGain();vib2.frequency.value=0.23;vg2.gain.value=6;vib2.connect(vg2);vib2.start();srcs.push(vib2);
    [ch.r+12,ch.f+12,ch.r+24,T!=null?T+24:ch.f+24].forEach((m,i)=>[-13,-4,5,14].forEach((dt,j)=>{const o=add(j%2?"sawtooth":"triangle",m,dt+i*1.5,src,0.035);vg.connect(o.detune);if(j%2)vg2.connect(o.detune)}));
    const n=c.createBufferSource();n.buffer=padNoise(c);n.loop=true;const nb=c.createBiquadFilter();nb.type="bandpass";nb.frequency.value=midiHz(ch.r+36);nb.Q.value=3;const ng=c.createGain();ng.gain.value=0.05;n.connect(nb).connect(ng).connect(swell);n.start();srcs.push(n)}
  else if(id==="ride"){/* brilho metálico contínuo: parciais inarmônicas + ruído agudo, com respiração lenta */
    const g=c.createGain();g.gain.value=0.6;g.connect(out);const hp=c.createBiquadFilter();hp.type="highpass";hp.frequency.value=6500;hp.connect(g);
    [205.3,304.4,369.6,522.7,540,800].forEach(f=>{const o=c.createOscillator();o.type="square";o.frequency.value=f*7.1;const og=c.createGain();og.gain.value=0.012;o.connect(og).connect(hp);o.start();srcs.push(o)});
    const n=c.createBufferSource();n.buffer=padNoise(c);n.loop=true;const ng=c.createGain();ng.gain.value=0.08;n.connect(ng).connect(hp);n.start();srcs.push(n);
    const lf=c.createOscillator(),lg=c.createGain();lf.frequency.value=0.11;lg.gain.value=0.3;lf.connect(lg).connect(g.gain);lf.start();srcs.push(lf)}
  else if(id==="organ"){const g=c.createGain();g.connect(out);[[ch.r,1],[ch.f,.7],[T!=null?T:ch.r+12,.55]].forEach(([m,l])=>[[0,.5],[12,.4],[19,.22],[24,.18],[-12,.3]].forEach(([h,hl])=>add("sine",m+h,0,g,0.04*l*hl)))}
  else if(id==="sub"){const g=c.createGain();g.connect(out);add("sine",ch.r-24,0,g,0.22);add("sine",ch.r-12,0,g,0.12);add("triangle",ch.f-12,0,g,0.04)}
  else if(id==="air"){const g=c.createGain();g.connect(out);[ch.r+36,ch.f+36,ch.r+24].forEach((m,i)=>{const n=c.createBufferSource();n.buffer=padNoise(c);n.loop=true;n.loopStart=Math.random();const bp=c.createBiquadFilter();bp.type="bandpass";bp.frequency.value=midiHz(m);bp.Q.value=28;
      const gg=c.createGain();gg.gain.value=0.5;const lf=c.createOscillator(),lg=c.createGain();lf.frequency.value=0.05+i*0.03;lg.gain.value=0.35;lf.connect(lg).connect(gg.gain);lf.start();srcs.push(lf);
      n.connect(bp).connect(gg).connect(g);n.start();srcs.push(n)})}
  else if(id==="mine"){mineLayer(ch,out,srcs)}
  return{srcs}}
const PAD_MK={warm:25,strings:6,shimmer:9,choir:9,organ:11,sub:1.6,air:8,kick:3,toms:3.5,cymbal:4,piano:2.8,angels:3.6,ride:7,mine:1};  /* equaliza o volume entre as camadas */
const PAD_AIR=new Set(["shimmer","air","angels","ride","mine"]);  /* camadas agudas: passam fora do filtro de brilho, direto para o ambiente */
function makePadVoice(p,xf){const c=E.ctx,t=c.currentTime,cfg=padCfg(),fade=Math.max(0.3,xf||cfg.fade),g=c.createGain(),ga=c.createGain();
  [g,ga].forEach(x=>{x.gain.setValueAtTime(0,t);x.gain.linearRampToValueAtTime(1,t+fade)});g.connect(E.padIn);ga.connect(E.padAir);
  const ch=padChord(p),v={g,ga,ch,layers:{},oscs:[]};for(const L of padLayersList()){const lv=cfg.layers[L.id];if(lv>0)padAddLayer(v,L.id,lv,0.01)}
  if(!Object.keys(v.layers).length)padAddLayer(v,"warm",0.8,0.01);return v}
function padAddLayer(v,id,lv,fade){const c=E.ctx,t=c.currentTime,lg=c.createGain();lg.gain.setValueAtTime(0,t);lg.gain.linearRampToValueAtTime(lv*PAD_MK[id],t+fade);lg.connect(PAD_AIR.has(id)?v.ga:v.g);
  const r=buildLayer(id,v.ch,lg);v.layers[id]={lg,srcs:r.srcs};v.oscs.push(...r.srcs)}
function padDropLayer(v,id,sec){const L=v.layers[id];if(!L)return;const t=E.ctx.currentTime;L.lg.gain.cancelScheduledValues(t);L.lg.gain.setValueAtTime(L.lg.gain.value,t);L.lg.gain.linearRampToValueAtTime(0,t+sec);L.srcs.forEach(o=>{try{o.stop(t+sec+0.1)}catch(e){}});delete v.layers[id]}
function fadeOutVoice(v,sec){const t=E.ctx.currentTime;[v.g,v.ga].forEach(x=>{x.gain.cancelScheduledValues(t);x.gain.setValueAtTime(x.gain.value,t);x.gain.linearRampToValueAtTime(0,t+sec)});
  for(const id in v.layers){const L=v.layers[id];L.lg.gain.cancelScheduledValues(t);L.lg.gain.setValueAtTime(L.lg.gain.value,t);L.lg.gain.linearRampToValueAtTime(0,t+sec)}
  v.oscs.forEach(o=>{try{o.stop(t+sec+0.1)}catch(e){}})}
/* ---- harmonia: uma nota, sequência sugerida no tom, ou acordes tocados à mão ---- */
const DEG_MAJ=[{n:"I",s:0,m:false},{n:"ii",s:2,m:true},{n:"iii",s:4,m:true},{n:"IV",s:5,m:false},{n:"V",s:7,m:false},{n:"vi",s:9,m:true}];
const DEG_MIN=[{n:"i",s:0,m:true},{n:"III",s:3,m:false},{n:"iv",s:5,m:true},{n:"v",s:7,m:true},{n:"VI",s:8,m:false},{n:"VII",s:10,m:false}];
const PROGS_MAJ=[[0,4,5,3],[0,3],[5,3,0,4],[0,5,3,4],[3,0,4,5],[0,3,5,4]],PROGS_MIN=[[0,4,1,5],[0,2],[0,5,4,5],[0,4,2,3],[4,5,0,0]];
function padBase(){const s=curSong(),c=padCfg();if(S.settings.padKey!=null)return{i:S.settings.padKey,minor:c.mode==="min",neutral:c.mode==="auto"};
  const k=s&&parseKey(transposeKey(s.key,s.applied.semi));if(!k)return null;if(c.mode==="maj")k.minor=false;else if(c.mode==="min")k.minor=true;return k}
const padDegs=b=>b&&b.minor?DEG_MIN:DEG_MAJ,padProgs=b=>b&&b.minor?PROGS_MIN:PROGS_MAJ;
function degChord(b,di){const d=padDegs(b)[di];return{i:(b.i+d.s)%12,minor:d.m,deg:true}}
/* nomes dos acordes da harmonia com bemóis ou sustenidos conforme o tom (Láb usa Réb, não Dó#) */
const NM_FL=["C","Db","D","Eb","E","F","Gb","G","Ab","A","Bb","B"],NM_SH=["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
const chordLabel=(b,di)=>{const x=degChord(b,di),flat=b.minor?[2,7,0,5,10,3].includes(b.i):[5,10,3,8,1,6].includes(b.i),sharp=b.minor?[4,11,6,1,8].includes(b.i):[7,2,9,4,11,6].includes(b.i);
  return(flat?NM_FL:sharp?NM_SH:NM_FL)[x.i]+(x.minor?"m":"")};
function padKeyNow(){const b=padBase();if(!b)return null;if(E.padDeg!=null&&padCfg().harm!=="one")return degChord(b,E.padDeg);return b}
let seqTimer=null,seqStep=-1;
function padSeq(){const c=padCfg(),want=E.ctx&&S.settings.padOn&&c.harm==="seq";
  if(want&&!seqTimer){seqStep=-1;if(!rhyTimer)rhyT0=E.ctx.currentTime+0.05;seqTimer=setInterval(seqTick,40);seqTick()}else if(!want&&seqTimer){clearInterval(seqTimer);seqTimer=null}}
function seqTick(){const c=padCfg(),b=padBase();if(!b||!E.padVoice&&!S.settings.padOn)return;const k=rhyClock(),bars=Math.max(1,c.bars||2),prog=padProgs(b)[c.prog||0]||padProgs(b)[0];
  const bar=Math.floor((E.ctx.currentTime+0.03-k.t0)/(k.beat*k.sig)),st=((Math.floor(bar/bars)%prog.length)+prog.length)%prog.length;
  if(st!==seqStep){seqStep=st;E.padDeg=prog[st];padFollow(false,Math.min(c.fade,k.beat*k.sig*0.5));if(typeof Stage!=="undefined")Stage.padMark();if(typeof PadMode!=="undefined"&&PadMode.isOpen)document.querySelectorAll("#pmDegs [data-deg]").forEach(x=>x.classList.toggle("on",+x.dataset.deg===E.padDeg))}}
function padFollow(force,xf){if(!E.ctx)return;if(window.pmChordUpd)window.pmChordUpd();const p=padKeyNow(),cfg=padCfg();padSeq();
  if(!S.settings.padOn||!p){if(E.padVoice){fadeOutVoice(E.padVoice,Math.max(1,cfg.fade));E.padVoice=null;E.padKey=null}padRhythm();return}
  const ch=padChord(p),kn=ch.r+"|"+ch.t;if(!force&&E.padVoice&&E.padKey===kn){padRhythm();return}
  const old=E.padVoice;E.padVoice=makePadVoice(p,old?xf:null);E.padKey=kn;if(old)fadeOutVoice(old,Math.max(0.6,xf||cfg.fade));padRhythm()}
/* liga/desliga ou muda o volume de uma camada sem reiniciar o pad */
function padLayer(id,lv){const cfg=padCfg();cfg.layers[id]=lv;saveMeta();if(PAD_RHYTHM.some(r=>r.id===id)){padRhythm();return}
  const v=E.padVoice;if(!v||!E.ctx)return;const L=v.layers[id],t=E.ctx.currentTime;
  if(lv>0&&L){L.lg.gain.setTargetAtTime(lv*PAD_MK[id],t,0.08)}else if(lv>0){padAddLayer(v,id,lv,1.2)}else if(L)padDropLayer(v,id,1.2)}

/* ---- camadas rítmicas: seguem o tempo da música (ou um BPM livre) ---- */
let rhyTimer=null,rhyLast=-1,rhyT0=0;
function rhyOn(){const l=padCfg().layers;return PAD_RHYTHM.some(r=>l[r.id]>0)}
function padRhythm(){const want=E.ctx&&S.settings.padOn&&rhyOn();if(want&&!rhyTimer){rhyLast=-1;rhyT0=E.ctx.currentTime+0.1;rhyTimer=setInterval(rhyTick,30)}else if(!want&&rhyTimer){clearInterval(rhyTimer);rhyTimer=null}}
function rhyClock(){const d=E.cur,s=curSong(),cfg=padCfg();
  if(d&&d.playing&&d.song){const beat=60/(d.song.bpm*d.ratio),off=(d.song.beatOffset||0)/d.ratio;d.pos();return{beat,t0:d.anchorTime-d.anchorPos+off,sig:d.song.sig||4,live:true}}
  const bpm=s&&s.bpm&&!s.demo?s.bpm*(s.applied.tempo/100):cfg.bpm;return{beat:60/bpm,t0:rhyT0,sig:(s&&s.sig)||4,live:false}}
function rhyTick(){const c=E.ctx;if(!c||!E.padVoice)return;const now=c.currentTime,k=rhyClock(),cfg=padCfg(),L=cfg.layers,ch=E.padVoice.ch;
  const first=Math.ceil((now+0.02-k.t0)/k.beat);if(rhyLast<first-1||rhyLast>first+8)rhyLast=first-1;
  for(let n=rhyLast+1;k.t0+n*k.beat<now+0.16;n++){rhyLast=n;const t=k.t0+n*k.beat;if(t<now)continue;const j=((n%k.sig)+k.sig)%k.sig,bar=Math.floor(n/k.sig);
    const M=PAD_MK;
    if(L.kick>0&&(j===0||j===Math.floor(k.sig/2)))hitKick(t,M.kick*L.kick*(j===0?1:0.65));
    if(L.toms>0&&((bar%2)+2)%2===1&&j===k.sig-1)[0,1,2].forEach(q=>hitTom(t+q*k.beat/3,[150,118,92][q],M.toms*L.toms));
    if(L.cymbal>0&&((bar%4)+4)%4===3&&j===0)hitSwell(t,k.beat*k.sig,M.cymbal*L.cymbal);
    if(L.piano>0){const notes=[ch.r+12,ch.f+12,ch.t!=null?ch.t+12:ch.r+24,ch.f+12];hitPiano(t,notes[j%4],M.piano*L.piano*(j===0?1:0.75));if(j===0)hitPiano(t,ch.r,M.piano*L.piano*0.6)}}}
function rhyOut(lv){const g=E.ctx.createGain();g.gain.value=lv;g.connect(E.padRhy);return g}
function hitKick(t,lv){const c=E.ctx,o=c.createOscillator(),g=c.createGain();o.frequency.setValueAtTime(130,t);o.frequency.exponentialRampToValueAtTime(42,t+0.14);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.9,t+0.006);g.gain.exponentialRampToValueAtTime(0.001,t+0.55);o.connect(g).connect(rhyOut(lv));o.start(t);o.stop(t+0.6)}
function hitTom(t,f,lv){const c=E.ctx,o=c.createOscillator(),g=c.createGain();o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(f*0.6,t+0.3);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.55,t+0.005);g.gain.exponentialRampToValueAtTime(0.001,t+0.45);o.connect(g).connect(rhyOut(lv));o.start(t);o.stop(t+0.5)}
function cymbalSrc(c,t,stop,out){/* ruído + parciais metálicas (estilo prato), em filtro agudo */
  const hp=c.createBiquadFilter();hp.type="highpass";hp.frequency.value=4200;const pk=c.createBiquadFilter();pk.type="peaking";pk.frequency.value=8500;pk.gain.value=7;pk.Q.value=0.8;hp.connect(pk).connect(out);
  const n=c.createBufferSource();n.buffer=padNoise(c);n.loop=true;n.loopStart=Math.random();const ng=c.createGain();ng.gain.value=0.75;n.connect(ng).connect(hp);n.start(t);n.stop(stop);
  [205.3,304.4,369.6,522.7,540,800].forEach((f,i)=>{const o=c.createOscillator();o.type="square";o.frequency.value=f*(5.3+i*0.07);const og=c.createGain();og.gain.value=0.05;o.connect(og).connect(hp);o.start(t);o.stop(stop)})}
function hitSwell(t,dur,lv){const c=E.ctx,out=rhyOut(lv);
  const g=c.createGain();g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(0.2,t+dur);g.gain.linearRampToValueAtTime(0.0001,t+dur+0.04);g.connect(out);cymbalSrc(c,t,t+dur+0.1,g);
  const h=t+dur,g2=c.createGain();g2.gain.setValueAtTime(0.0001,h);g2.gain.linearRampToValueAtTime(0.34,h+0.01);g2.gain.exponentialRampToValueAtTime(0.0006,h+5.5);g2.connect(out);cymbalSrc(c,h,h+5.6,g2)}
function hitPiano(t,m,lv){const c=E.ctx,f=midiHz(m),g=c.createGain(),lp=c.createBiquadFilter();lp.type="lowpass";lp.frequency.setValueAtTime(Math.min(9000,f*9),t);lp.frequency.exponentialRampToValueAtTime(Math.max(400,f*2),t+1.4);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.16,t+0.004);g.gain.exponentialRampToValueAtTime(0.001,t+2.2);g.connect(lp).connect(rhyOut(lv));
  [[1,"triangle",1],[2,"sine",.35],[3,"sine",.12]].forEach(([h,ty,l])=>{const o=c.createOscillator();o.type=ty;o.frequency.value=f*h;o.detune.value=(h-1)*3;const og=c.createGain();og.gain.value=l;o.connect(og).connect(g);o.start(t);o.stop(t+2.3)})}
function padPreset(name){const p=PAD_PRESETS[name];if(!p)return;const cfg=padCfg();cfg.layers={};for(const k in p)cfg.layers[k]=p[k];cfg.preset=name;saveMeta();if(E.ctx&&S.settings.padOn)padFollow(true);else padRhythm()}

/* ================= Meus pads: arquivos de áudio do usuário (um por tom, ou um só que o app transpõe) ================= */
const MINE_LAYER={id:"mine",l:"Meus pads",d:"Seus arquivos de pad"};
function mineCfg(){const c=padCfg();if(!c.mine||!Array.isArray(c.mine.sets))c.mine={sets:[],active:null};return c.mine}
function mineSet(){const m=mineCfg();return m.sets.find(x=>x.id===m.active)||m.sets[0]||null}
function padLayersList(){return mineSet()?[MINE_LAYER,...PAD_LAYERS]:PAD_LAYERS}
const NOTE_PT={do:0,re:2,mi:4,fa:5,sol:7,la:9,si:11};
function keyFromName(n){n=String(n).replace(/\.[a-z0-9]{2,4}$/i,"").replace(/[_]+/g," ");
  let m=/(?:^|[^A-Za-z#♯♭])([A-G])(#|♯|b|♭|sharp|flat|s(?=[^a-z]|$))?(?=$|[^a-zà-ú]|m(?:aj|in|aior|enor)?\b|maior|menor|major|minor)/.exec(n);
  if(m){let i=KEYS.indexOf(m[1]);const a=m[2]||"";if(/^(#|♯|sharp|s)$/.test(a))i++;else if(/^(b|♭|flat)$/.test(a))i--;return((i%12)+12)%12}
  m=/(?:^|[^a-zà-ú])(do|ré|re|mi|fá|fa|sol|lá|la|si)(#|♯|b|♭| sustenido| bemol)?(?=$|[^a-zà-ú])/i.exec(n.toLowerCase());
  if(m){let i=NOTE_PT[m[1].normalize("NFD").replace(/[\u0300-\u036f]/g,"")];const a=(m[2]||"").trim();if(/^(#|♯|sustenido)$/.test(a))i++;else if(/^(b|♭|bemol)$/.test(a))i--;return((i%12)+12)%12}
  return null}
async function importMinePads(list){list=[...list].filter(f=>/\.(wav|mp3|m4a|aac|ogg|flac|aif|aiff)$/i.test(f.name)||/^audio\//.test(f.type));if(!list.length){toast("Escolha arquivos de áudio (mp3, wav, m4a…).");return}
  ensureCtx();const id=uid(),keys={};let root=null;busy("Guardando seus pads",0);
  try{for(let i=0;i<list.length;i++){const f=list[i];let k=keyFromName(f.name);
      if(k==null){/* sem tom no nome: descobre pelo som */const b=await decodeBlob(f,E.SR);const ch=[b.getChannelData(0)];if(b.numberOfChannels>1)ch.push(b.getChannelData(1));const down=Math.max(1,Math.round(E.SR/11025)),mono=toMonoDown(ch,down);
        k=detectKey([chromaOf(mono,E.SR/down,0,Math.min(b.duration,60))]).best.i}
      const blob=new Blob([await f.arrayBuffer()],{type:f.type||"audio/mpeg"}),bk="pad_"+id+"_"+k;
      const ok=await idb("stems","readwrite",s=>s.put(blob,bk));if(!ok)throw new Error("Sem espaço neste aparelho para os pads.");keys[k]=bk;if(root==null)root=k;busy("Guardando seus pads",(i+1)/list.length)}
    busy(null);const m=mineCfg(),n=Object.keys(keys).length;const nm=(list.length===1?list[0].name.replace(/\.[^.]+$/,""):"Meus pads "+(m.sets.length+1)).slice(0,40);
    m.sets.push({id,name:nm,keys,root});m.active=id;const c=padCfg();c.layers.mine=c.layers.mine||0.85;c.preset=null;saveMeta();mineCache.clear();
    toast(n>=12?"Pads importados nos 12 tons.":`Pads importados (${n} ${n>1?"tons":"tom"}). Nos outros tons o app transpõe automaticamente.`,5000);
    if(!S.settings.padOn){S.settings.padOn=true;renderTransport()}padFollow(true);if(typeof Stage!=="undefined")Stage.render()}
  catch(e){busy(null);toast(e.message||"Não consegui ler esses arquivos.",6000)}}
function deleteMineSet(id){const m=mineCfg(),x=m.sets.find(s=>s.id===id);if(!x)return;Object.values(x.keys).forEach(k=>idb("stems","readwrite",s=>s.delete(k)));
  m.sets=m.sets.filter(s=>s.id!==id);if(m.active===id)m.active=m.sets[0]?m.sets[0].id:null;if(!m.sets.length)delete padCfg().layers.mine;mineCache.clear();saveMeta();padFollow(true)}
const mineCache=new Map();
async function mineBuffer(bk){if(mineCache.has(bk))return mineCache.get(bk);const blob=await idb("stems","readonly",s=>s.get(bk));if(!blob||blob===true)return null;
  const b=await decodeBlob(blob,E.SR);mineCache.set(bk,b);while(mineCache.size>2)mineCache.delete(mineCache.keys().next().value);return b}
/* toca o arquivo do tom mais próximo, transpondo pela velocidade, em loop com cruzamento suave para não "pular" */
function mineLayer(ch,out,srcs){const set=mineSet();if(!set)return;const c=E.ctx,want=((ch.r%12)+12)%12,keys=Object.keys(set.keys).map(Number);
  let best=keys[0],bd=99;for(const k of keys){let d=want-k;d=((d+6)%12+12)%12-6;if(Math.abs(d)<Math.abs(bd)){bd=d;best=k}}
  const oct=padCfg().oct||0,rate=Math.pow(2,(bd+12*oct)/12);const live={on:true,nodes:[],timer:null};
  srcs.push({stop(t){live.on=false;clearTimeout(live.timer);live.nodes.forEach(n=>{try{n.stop(t)}catch(e){}})}});
  mineBuffer(set.keys[best]).then(buf=>{if(!buf||!live.on)return;const len=buf.duration/rate,xf=Math.min(4,len*0.25);
    const play=at=>{if(!live.on)return;const s=c.createBufferSource();s.buffer=buf;s.playbackRate.value=rate;const g=c.createGain();
      g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(1,at+xf);g.gain.setValueAtTime(1,at+len-xf);g.gain.linearRampToValueAtTime(0,at+len);
      s.connect(g).connect(out);s.start(at);s.stop(at+len+0.05);live.nodes.push(s);if(live.nodes.length>4)live.nodes.shift();
      live.timer=setTimeout(()=>play(at+len-xf),Math.max(0,(at+len-xf-c.currentTime-1.5)*1000))};
    play(c.currentTime+0.02)}).catch(e=>console.warn(e))}

/* ================= Modo palco: tela de operação (transporte, mapa da música, mixer, repertório, pad) ================= */
const SEC_COLORS=[[/^intro/i,"#4fc3dc"],[/^verso/i,"#e3d34a"],[/^pr[eé]/i,"#f0a35e"],[/^refr/i,"#ff5f7e"],[/^ponte/i,"#b48cff"],[/^(instrumental|interl|solo)/i,"#5aa9ff"],[/^tag/i,"#9aa3b5"],[/^final/i,"#3fd0a8"]];
const secColor=n=>{for(const [r,c] of SEC_COLORS)if(r.test(n))return c;return"#8fa0b8"};
function secShort(n){const m=/^(.*?)(?:\s+(\d+))?$/.exec(n),b=m[1].toLowerCase(),k=m[2]||"";
  const map=[[/^intro/,"In"],[/^verso/,"V"],[/^pr[eé]/,"PR"],[/^refr/,"R"],[/^ponte/,"P"],[/^instrumental/,"Ins"],[/^interl/,"It"],[/^solo/,"So"],[/^tag/,"Tag"],[/^final/,"F"]];
  for(const [r,s] of map)if(r.test(b))return s+k;return n.slice(0,3)}
const PAD_KEYS=["C","D♭","D","E♭","E","F","G♭","G","A♭","A","B♭","B"];
const Stage={isOpen:false,pane:null,sig:"",cv:null,
  open(){ensureCtx();this.isOpen=true;$("#stage").hidden=false;document.body.classList.add("stage-on");if(!this.pane)this.pane=innerWidth<700?"parts":"mix";
    try{const o=screen.orientation;if(o&&o.lock&&innerWidth<700)o.lock("landscape").catch(()=>{})}catch(e){}
    this.render()},
  close(){this.isOpen=false;$("#stage").hidden=true;document.body.classList.remove("stage-on");try{screen.orientation&&screen.orientation.unlock&&screen.orientation.unlock()}catch(e){}renderAll()},
  sync(){if(this.isOpen)this.render()},
  state(){const d=E.cur,s=curSong();const ci=d&&d.song?curSectionIdx(d):-1;
    return[s&&s.id,s&&s.markers.length,s&&s.markers.map(m=>m.name+m.t.toFixed(2)).join(),ci,E.vamp,E.queued&&E.queued.idx,E.min?(E.min.entering?2:"1"+E.min.next):0,d&&d.playing,S.idx,S.settings.padOn,S.settings.iem,E.secEdit,S.settings.padKey,this.pane,
      s&&s.tracks.map(t=>(t.mute?1:0)+""+(t.solo?1:0)+trackRoute(t)).join("")].join("|")},
  render(){if(!this.isOpen)return;const s=curSong(),d=E.cur;this.sig=this.state();
    const k=s?transposeKey(s.key,s.applied.semi):"—",bpm=s?+(s.bpm*s.applied.tempo/100).toFixed(1):"—";
    $("#sgKey").textContent=k;$("#sgBpm").textContent=bpm;$("#sgName").textContent=s?s.name:"Nenhuma música";
    $("#sgVamp").classList.toggle("on",E.vamp!=null);
    const mb=$("#sgMin");mb.classList.toggle("on",!!E.min);const nx=E.min&&E.min.next!=null&&E.cur?sectionsOf(E.cur)[E.min.next]:null;mb.querySelector("span").textContent=E.min?(E.min.entering?"Entrando…":nx?"Entrar: "+nx.name:"Ministrando"):"Ministrar";
    $("#sgHint").textContent=E.min?(E.min.entering?"A banda entra no próximo compasso":nx?`"${nx.name}" em espera · desligue Ministrar para entrar`:"Escolha a parte em que a banda vai entrar"):E.queued&&E.cur&&sectionsOf(E.cur)[E.queued.idx]?`Próxima: ${sectionsOf(E.cur)[E.queued.idx].name} (toque de novo para cancelar)`:"";
    document.querySelectorAll("#stage .st-nav button").forEach(b=>b.classList.toggle("on",b.dataset.pane===this.pane));
    const pn=$("#sgPane");pn.className="st-pane p-"+this.pane;
    /* mantém a rolagem (ex.: mixer arrastado até as vozes) ao redesenhar */
    const same=this.lastPane===this.pane,mx=pn.querySelector(".st-mix"),sx=same&&mx?mx.scrollLeft:0,sy=same?pn.scrollTop:0;this.lastPane=this.pane;
    pn.innerHTML=this.pane==="mix"?this.mixHTML():this.pane==="set"?this.setHTML():this.pane==="pad"?this.padHTML():this.partsHTML();
    if(same){pn.scrollTop=sy;const m2=pn.querySelector(".st-mix");if(m2)m2.scrollLeft=sx}
    this.draw();this.time()},
  partsHTML(){const d=E.cur,s=curSong();if(!s)return'<p class="st-empty">Abra uma música.</p>';
    const dd=d&&d.song===s?d:null;const secs=dd?sectionsOf(dd):[...s.markers].sort((a,b)=>a.t-b.t).map(m=>({name:m.name}));const ci=dd?curSectionIdx(dd):-1;
    if(secs.length<2)return`<p class="st-empty">Esta música ainda não tem partes. <button data-act="org">✨ Organizar partes</button></p>`;
    if(E.secEdit)return`<div class="st-parts edit">${secEditHTML(s,"sp")}</div>`;
    const nx=E.min&&E.min.next!=null?secs[E.min.next]:null;
    return`<div class="st-parts">${secs.map((x,i)=>`<button class="sp${i===ci?" cur":""}${isWaiting(i)?" queued":""}${E.vamp===i?" vamp":""}" data-sec="${i}" style="--sc:${secColor(x.name)}"><b>${esc(secShort(x.name))}</b><span>${esc(x.name)}</span></button>`).join("")}</div>
      <div class="st-acts">
        <button class="${E.vamp!=null?"on":""}" data-act="vamp"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z"/></svg>${E.vamp!=null?"Soltar repetição":"Repetir seção"}</button>
        <button class="min${E.min?" on":""}" data-act="min"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-2.1A7 7 0 0 0 19 12z"/></svg>${E.min?(E.min.entering?"Entrando…":nx?"Entrar: "+esc(nx.name):"Sair da ministração"):"Ministrar"}</button>
        <button data-act="secedit"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 17.2V21h3.8l11-11-3.8-3.8zM20.7 7a1 1 0 0 0 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8 3.8 3.8z"/></svg>Editar partes</button>
      </div>`},
  mixHTML(){const s=curSong();if(!s)return'<p class="st-empty">Abra uma música.</p>';const anySolo=s.tracks.some(t=>t.solo);
    const fader=(id,v,col,label,dim)=>`<div class="fd${dim?" dim":""}" data-fd="${id}" style="--fc:${col}" role="slider" aria-label="Volume ${esc(label)}" aria-valuemin="0" aria-valuemax="125" aria-valuenow="${Math.round(v*100)}" tabindex="0"><i style="height:${Math.min(100,v/1.25*100)}%"></i></div>`;
    return`<div class="st-mix"><div class="ch mst"><span class="cn">Master</span>${fader("master",S.settings.master,"#f2f4f8","Master")}<div class="ms"><button data-act="clickt" class="${s.click.on?"on":""}" title="Click gerado pelo app">Click</button></div></div>`+
      s.tracks.map(t=>{const dim=t.mute||(anySolo&&!t.solo);const col=cv(KIND[t.kind||"other"].v);
        return`<div class="ch"><span class="cn" title="${esc(t.name)}" style="color:${col}">${esc(t.name)}</span>${fader(t.id,t.vol,col,t.name,dim)}<div class="ms"><button class="m${t.mute?" on":""}" data-tid="${t.id}" data-f="mute">M</button><button class="s${t.solo?" on":""}" data-tid="${t.id}" data-f="solo">S</button></div>${routeBtn(t)}</div>`}).join("")+`</div>`},
  setHTML(){const set=curSet();if(!set)return'<p class="st-empty">Sem repertório.</p>';
    return`<div class="st-set"><div class="st-sethd">${esc(set.name)}</div>${set.songIds.map((id,i)=>{const x=songById(id);if(!x)return"";
      return`<button class="ss${i===S.idx?" cur":""}" data-song="${i}"><span class="n">${i===S.idx&&E.cur&&E.cur.playing?"▶":i+1}</span><span class="t"><b>${esc(x.name)}</b><small>${esc(transposeKey(x.key,x.applied.semi))} · ${+(x.bpm*x.applied.tempo/100).toFixed(1)} BPM${x.artist?" · "+esc(x.artist):""}</small></span></button>`}).join("")||'<p class="st-empty">Repertório vazio.</p>'}</div>`},
  padHTML(){const st=S.settings,p=padKeyNow(),auto=st.padKey==null,c=padCfg(),ch=p?padChord(p):null;
    const qual=!ch?"":ch.t==null?" (5ª)":ch.t-ch.r===3?" menor":" maior";
    const card=(L)=>{const v=c.layers[L.id]||0;return`<div class="pl${v>0?" on":""}"><button data-pl="${L.id}"><b>${L.l}</b><small>${L.d}</small></button>${v>0?`<input type="range" min="0.05" max="1" step="0.01" value="${v}" data-plv="${L.id}" aria-label="Volume ${L.l}">`:""}</div>`};
    const seg=(k,opts)=>`<div class="pseg">${opts.map(([v,l])=>`<button class="${String(c[k])===String(v)?"on":""}" data-pc="${k}" data-v="${v}">${l}</button>`).join("")}</div>`;
    const s=curSong(),live=E.cur&&E.cur.playing,bpmTxt=s&&!s.demo?+(s.bpm*s.applied.tempo/100).toFixed(1)+" BPM da música":c.bpm+" BPM";
    return`<div class="st-pad"><div class="pad-body">
      <div class="pad-top"><button class="pw${st.padOn?" on":""}" data-act="padpow" aria-label="Ligar ou desligar o pad">⏻</button>
        <div class="pad-info"><small>Pad${c.preset?" · "+esc(c.preset):""}</small><b>${p?(auto&&s?transposeKey(s.key,s.applied.semi):PAD_KEYS[p.i])+qual:"escolha o tom"}</b><small>${st.padOn?"tocando":"desligado"} · ${auto?"segue o tom da música":"tom fixo"}</small></div>
        <button class="pa${auto?" on":""}" data-act="padauto">Tom da música</button></div>
      <div class="pad-keys">${PAD_KEYS.map((k,i)=>{const bb=padBase();return`<button class="${bb&&bb.i===i?(st.padOn?"on":"sel"):""}" data-padkey="${i}">${k}</button>`}).join("")}</div>
      <div class="pad-row">${seg("mode",[["auto","Auto"],["maj","Maior"],["min","Menor"],["5","Só 5ª"]])}${seg("oct",[[-1,"Oitava −"],[0,"Normal"],[1,"Oitava +"]])}</div>
      ${this.harmHTML()}
      ${this.mineHTML()}
      <h4>Camadas <span>junte várias para dar corpo</span></h4><div class="pls">${padLayersList().map(card).join("")}</div>
      <h4>Ritmo no tempo <span>${live?"seguindo a música tocando":bpmTxt}</span></h4><div class="pls">${PAD_RHYTHM.map(card).join("")}</div>
      ${!(s&&!s.demo)?`<label class="pctl"><span>BPM livre</span><input type="number" min="40" max="200" value="${c.bpm}" data-pcn="bpm" inputmode="numeric"></label>`:""}
      <div class="pctls"><label class="pctl"><span>Brilho</span><input type="range" min="0" max="1" step="0.01" value="${c.bright}" data-pcr="bright"></label>
        <label class="pctl"><span>Ambiente</span><input type="range" min="0" max="1" step="0.01" value="${c.amb}" data-pcr="amb"></label>
        <label class="pctl"><span>Entrada / saída</span><input type="range" min="0.5" max="10" step="0.5" value="${c.fade}" data-pcr="fade"><em>${c.fade}s</em></label></div>
      <button class="pm-open" data-act="padmode">⊞ Abrir o Modo Pad (tons grandes, bateria, metrônomo, MIDI)</button>
      <h4>Prontos</h4><div class="pres">${Object.keys(PAD_PRESETS).map(n=>`<button class="${c.preset===n?"on":""}" data-pp="${esc(n)}">${esc(n)}</button>`).join("")}</div>
    </div>
    <div class="pad-vol"><div class="fd" data-fd="pad" style="--fc:var(--k-pad)" role="slider" aria-label="Volume do pad" tabindex="0"><i style="height:${Math.min(100,st.padVol/1.25*100)}%"></i></div></div></div>`},
  harmHTML(){const c=padCfg(),b=padBase();if(!b)return"";const seg=(k,opts)=>`<div class="pseg">${opts.map(([v,l])=>`<button class="${String(c[k])===String(v)?"on":""}" data-pc="${k}" data-v="${v}">${l}</button>`).join("")}</div>`;
    const degs=padDegs(b).map((d,i)=>`<button class="dg${c.harm!=="one"&&E.padDeg===i?" on":""}" data-deg="${i}"><b>${chordLabel(b,i)}</b><small>${d.n}</small></button>`).join("");
    return`<h4>Harmonia <span>${c.harm==="one"?"o pad fica no acorde do tom":c.harm==="seq"?"troca de acorde sozinho, no tempo":"toque no acorde e o pad segue"}</span></h4>
      <div class="pad-row">${seg("harm",[["one","Uma nota"],["seq","Sequência"],["man","Manual"]])}${c.harm==="seq"?seg("bars",[[1,"1 compasso"],[2,"2"],[4,"4"]]):""}</div>
      ${c.harm==="seq"?`<div class="pres">${padProgs(b).map((pr,i)=>`<button class="${(c.prog||0)===i?"on":""}" data-prog="${i}">${pr.map(d=>chordLabel(b,d)).join(" – ")}</button>`).join("")}</div>`:""}
      ${c.harm!=="one"?`<div class="degs" id="padDegs">${degs}</div>`:""}`},
  mineHTML(){const m=mineCfg(),cur=mineSet();
    return`<h4>Meus pads <span>use pads gravados que você tem direito de usar</span></h4>
      <div class="mine">${m.sets.map(x=>{const n=Object.keys(x.keys).length;return`<div class="ms1${cur&&cur.id===x.id?" on":""}"><button data-mine="${x.id}"><b>${esc(x.name)}</b><small>${n>=12?"12 tons":n+(n>1?" tons":" tom")+" · transpõe o resto"}</small></button><button class="x" data-minedel="${x.id}" aria-label="Apagar ${esc(x.name)}">✕</button></div>`}).join("")}
        <label class="mineadd"><input type="file" id="padFiles" accept="audio/*,.wav,.mp3,.m4a,.aif,.aiff,.flac,.ogg" multiple hidden><b>+ Importar pads</b><small>um arquivo por tom (ex.: "Pad C.mp3", "Pad D#.wav") ou um só</small></label></div>`},
  padMark(){document.querySelectorAll("#padDegs .dg").forEach((x,i)=>x.classList.toggle("on",E.padDeg===i))},
  time(){const d=E.cur;const cur=d&&d.song?Math.max(0,d.pos()-d.startPos):0,tot=d&&d.song?Math.max(0,d.endPos-d.startPos):0;$("#sgTime").innerHTML=`${fmt(cur)}<small>/ ${fmt(tot)}</small>`},
  frame(){if(!this.isOpen)return;if(this.state()!==this.sig)this.render();else{this.draw();this.time()}},
  draw(){const cv0=$("#sgCv"),s=curSong(),d=E.cur;if(!cv0)return;const wrap=cv0.parentElement,W=wrap.clientWidth,H=wrap.clientHeight,dpr=devicePixelRatio||1;
    if(cv0.width!==Math.round(W*dpr)||cv0.height!==Math.round(H*dpr)){cv0.width=Math.round(W*dpr);cv0.height=Math.round(H*dpr);cv0.style.width=W+"px";cv0.style.height=H+"px"}
    const g=cv0.getContext("2d");g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);if(!s||!W)return;
    const dd=d&&d.song===s?d:null,r=dd?dd.ratio:s.applied.tempo/100,total=dd?dd.endPos:(s.trimEnd??s.duration)/r;if(!(total>0))return;
    const secs=dd?sectionsOf(dd):[...s.markers].sort((a,b)=>a.t-b.t).map((m,i,a)=>({name:m.name,start:m.t/r,end:a[i+1]?a[i+1].t/r:total}));
    const X=t=>t/total*W,pos=dd?dd.pos():0;this.blocks=[];
    /* onda da mistura (sem click e guia) */
    const tr=s.tracks.filter(t=>t.kind!=="click"&&t.kind!=="guide"&&(t.peaks||[]).length),N=Math.max(1,Math.floor(W/2)),env=new Float32Array(N);
    tr.forEach(t=>{const pk=t.peaks,P=pk.length,du=(t.dur||s.duration)/r;for(let x=0;x<N;x++){const tt=x/N*total;if(tt>du)break;env[x]=Math.max(env[x],pk[Math.min(P-1,Math.floor(tt/du*P))]||0)}});
    const top=6,bh=H-12,mid=top+bh/2;
    const list=secs.length?secs:[{name:"",start:0,end:total}];
    list.forEach((x,i)=>{const x0=X(x.start),x1=X(Math.min(x.end,total)),col=x.name?secColor(x.name):"#8fa0b8";this.blocks.push({i,x0,x1});
      g.globalAlpha=0.16;g.fillStyle=col;g.fillRect(x0,top,x1-x0,bh);g.globalAlpha=1;
      for(let px=Math.floor(x0/2);px<Math.min(N,Math.ceil(x1/2));px++){const a=Math.max(0.6,env[px]*(bh/2-4));g.globalAlpha=px*2/W*total<pos?1:0.55;g.fillStyle=col;g.fillRect(px*2,mid-a,1.5,a*2)}
      g.globalAlpha=1;g.fillStyle="rgba(10,12,17,.9)";g.fillRect(x0,top,1.5,bh);
      if(E.vamp===i||isWaiting(i)){g.strokeStyle=E.vamp===i?"#ffb547":"#ffffff";g.lineWidth=2;g.setLineDash(E.vamp===i?[]:[5,4]);g.strokeRect(x0+1,top+1,x1-x0-2,bh-2);g.setLineDash([])}
      if(x.name&&x1-x0>16){const lb=x1-x0>90?x.name:secShort(x.name);g.font="700 13px "+cv("--f-display");const tw=Math.min(g.measureText(lb).width,x1-x0-14);
        g.fillStyle="rgba(10,12,17,.85)";g.beginPath();(g.roundRect?g.roundRect(x0+5,top+5,tw+12,22,6):g.rect(x0+5,top+5,tw+12,22));g.fill();
        g.save();g.beginPath();g.rect(x0+5,top+5,x1-x0-8,22);g.clip();g.fillStyle=col;g.textBaseline="middle";g.fillText(lb,x0+11,top+16.5);g.restore()}});
    g.save();g.beginPath();(g.roundRect?g.roundRect(0,top,W,bh,10):g.rect(0,top,W,bh));g.strokeStyle="rgba(255,255,255,.08)";g.lineWidth=1;g.stroke();g.restore();
    if(E.secEdit)list.forEach((x,i)=>{const x0=X(x.start);g.fillStyle="#fff";g.globalAlpha=.95;g.fillRect(x0-1,top,2,bh);g.beginPath();g.arc(Math.max(7,x0),top+bh-12,8,0,Math.PI*2);g.fill();g.globalAlpha=1});
    const px=X(Math.min(pos,total));g.fillStyle="#ff4d5e";g.fillRect(px-1,top-4,2.5,bh+8);g.beginPath();g.moveTo(px-6,top-4);g.lineTo(px+7,top-4);g.lineTo(px+.5,top+4);g.fill()},
  dragStart(e){if(!E.secEdit)return false;const s=curSong(),cvs=$("#sgCv");if(!s)return false;const r=cvs.getBoundingClientRect(),x=e.clientX-r.left,d=E.cur,rr=d&&d.song===s?d.ratio:s.applied.tempo/100;
    const total=(d&&d.song===s?d.endPos:(s.trimEnd??s.duration)/rr)*rr;let best=null,bd=18;for(const m of s.markers){const dx=Math.abs(m.t/total*r.width-x);if(dx<bd){bd=dx;best=m}}
    if(!best)return false;e.preventDefault();try{cvs.setPointerCapture(e.pointerId)}catch(z){}
    const mv=ev=>{secDrag(s,best,clamp((ev.clientX-r.left)/r.width,0,1)*total);this.draw();renderSections()},up=()=>{cvs.removeEventListener("pointermove",mv);cvs.removeEventListener("pointerup",up);cvs.removeEventListener("pointercancel",up);this.suppress=Date.now();secCommit(s)};
    cvs.addEventListener("pointermove",mv);cvs.addEventListener("pointerup",up);cvs.addEventListener("pointercancel",up);return true},
  tapOverview(e){if(E.secEdit||Date.now()-(this.suppress||0)<400)return;const r=$("#sgCv").getBoundingClientRect(),x=e.clientX-r.left;const b=(this.blocks||[]).find(b=>x>=b.x0&&x<b.x1);if(!b)return;
    const s=curSong();if(!s||s.markers.length<2){const d=E.cur;if(d&&d.song){const t=x/r.width*d.endPos;d.seek?d.playing?d.seek(t):(d.anchorPos=t):0}return}
    sectionTap(b.i)},
  setFader(el,v){const id=el.dataset.fd,s=curSong();v=clamp(v,0,1.25);el.querySelector("i").style.height=Math.min(100,v/1.25*100)+"%";el.setAttribute("aria-valuenow",Math.round(v*100));
    if(id==="master"){S.settings.master=v;applyGlobalMix();saveMeta()}else if(id==="pad"){S.settings.padVol=v;applyGlobalMix();saveMeta()}
    else{const t=s&&s.tracks.find(x=>x.id===id);if(t){t.vol=v;applyTrackMix(E.cur);saveSong(s,{local:true})}}},
  getFader(el){const id=el.dataset.fd,s=curSong();if(id==="master")return S.settings.master;if(id==="pad")return S.settings.padVol;const t=s&&s.tracks.find(x=>x.id===id);return t?t.vol:0},
  fader(el,e){const s=curSong(),r=el.getBoundingClientRect(),at=ev=>this.setFader(el,(1-(ev.clientY-r.top)/r.height)*1.25);
    const now=Date.now();if(now-(el._t||0)<300){el._t=0;return this.setFader(el,el.dataset.fd==="master"?0.9:el.dataset.fd==="pad"?0.45:0.85)}el._t=now;
    at(e);try{el.setPointerCapture(e.pointerId)}catch(x){}const mv=ev=>at(ev),up=()=>{el.removeEventListener("pointermove",mv);el.removeEventListener("pointerup",up);el.removeEventListener("pointercancel",up);if(s)saveSong(s)};
    el.addEventListener("pointermove",mv);el.addEventListener("pointerup",up);el.addEventListener("pointercancel",up)},
  click(e){const b=e.target.closest("button");if(!b)return;const s=curSong();
    if(b.dataset.pane){this.pane=b.dataset.pane;return this.render()}
    if(b.dataset.sec!=null)return sectionTap(+b.dataset.sec);
    if(b.dataset.song!=null){const set=curSet(),i=+b.dataset.song;if(i===S.idx)return;const was=E.cur&&E.cur.playing;if(was&&!E.min){crossfadeTo(i,2)}else{pause();loadSong(set.songIds[i],{idx:i,play:false})}return}
    if(b.dataset.pl){ensureCtx();const c=padCfg(),id=b.dataset.pl,v=c.layers[id]||0;c.mem=c.mem||{};if(v>0){c.mem[id]=v;padLayer(id,0)}else{padLayer(id,c.mem[id]||0.6);if(!S.settings.padOn){S.settings.padOn=true;padFollow();renderTransport()}}c.preset=null;saveMeta();return this.render()}
    if(b.dataset.pc){ensureCtx();const c=padCfg(),k=b.dataset.pc;c[k]=(k==="oct"||k==="bars")?+b.dataset.v:b.dataset.v;
      if(k==="harm"){E.padDeg=c.harm==="one"?null:(E.padDeg??0);if(c.harm!=="one"&&!S.settings.padOn){S.settings.padOn=true;renderTransport()}}
      saveMeta();if(k==="bars"){seqStep=-1;padSeq();return this.render()}padFollow(k!=="harm");return this.render()}
    if(b.dataset.prog!=null){ensureCtx();const c=padCfg();c.prog=+b.dataset.prog;seqStep=-1;saveMeta();if(!S.settings.padOn){S.settings.padOn=true;renderTransport()}padFollow();seqTick();return this.render()}
    if(b.dataset.mine){const m=mineCfg();m.active=b.dataset.mine;mineCache.clear();const c=padCfg();if(!(c.layers.mine>0))c.layers.mine=0.85;saveMeta();ensureCtx();if(!S.settings.padOn){S.settings.padOn=true;renderTransport()}padFollow(true);return this.render()}
    if(b.dataset.minedel){const m=mineCfg(),x=m.sets.find(z=>z.id===b.dataset.minedel);if(x&&confirmTwice(b,"Apagar?")){deleteMineSet(x.id);return this.render()}return}
    if(b.dataset.deg!=null){ensureCtx();const c=padCfg();if(c.harm==="seq"){c.harm="man";if(seqTimer){clearInterval(seqTimer);seqTimer=null}}E.padDeg=+b.dataset.deg;saveMeta();
      if(!S.settings.padOn){S.settings.padOn=true;renderTransport()}padFollow(false,Math.min(1.2,c.fade));return this.render()}
    if(b.dataset.pp){ensureCtx();padPreset(b.dataset.pp);if(!S.settings.padOn){S.settings.padOn=true;padFollow(true);renderTransport()}return this.render()}
    if(b.dataset.padkey!=null){const k=+b.dataset.padkey;ensureCtx();if(S.settings.padOn&&S.settings.padKey===k){S.settings.padOn=false}else{S.settings.padKey=k;S.settings.padOn=true}padFollow(true);saveMeta();renderTransport();return this.render()}
    const a=b.dataset.act;
    if(a==="padmode"){this.close();return PadMode.open()}
    if(a==="vamp"){toggleVamp(E.vamp);return this.render()}
    if(a==="min"){toggleMin();return}
    if(a==="secedit"){E.secEdit=true;renderSections();drawArr();return this.render()}
    if(secEditClick(b))return;
    if(a==="padpow"){ensureCtx();S.settings.padOn=!S.settings.padOn;padFollow(true);saveMeta();renderTransport();return this.render()}
    if(a==="padauto"){S.settings.padKey=null;ensureCtx();padFollow(true);saveMeta();return this.render()}
    if(a==="org")return organizeSections(s);
    if(a==="clickt"&&s){ensureCtx();s.click.on=!s.click.on;if(!s.click.on)cancelClicks();saveSong(s);return this.render()}
    if(b.dataset.tid&&s){const tr=s.tracks.find(x=>x.id===b.dataset.tid);if(!tr)return;if(b.dataset.route)return cycleRoute(s,tr);tr[b.dataset.f]=!tr[b.dataset.f];saveSong(s,{local:true});applyTrackMix(E.cur);renderArr();return this.render()}}};
$("#sgExit").onclick=()=>Stage.close();
$("#sgPlay").onclick=()=>{ensureCtx();const d=E.cur;if(d&&d.playing)pause();else startPlay()};
$("#sgStop").onclick=()=>{ensureCtx();stopToStart()};
$("#sgPrev").onclick=()=>{const d=E.cur;if(d&&d.song&&d.pos()-d.startPos>3){d.seek(d.startPos);return}goNext(-1)};
$("#sgNext").onclick=()=>goNext(1);
$("#sgVamp").onclick=()=>toggleVamp(E.vamp);
$("#sgMin").onclick=()=>toggleMin();
$("#stage").addEventListener("click",e=>{if(e.target.closest(".st-top"))return;Stage.click(e)});
$("#sgCv").addEventListener("click",e=>Stage.tapOverview(e));
$("#sgCv").addEventListener("pointerdown",e=>{Stage.dragStart(e)});
$("#sgCv").addEventListener("dblclick",e=>{const r=$("#sgCv").getBoundingClientRect(),b=(Stage.blocks||[]).find(b=>e.clientX-r.left>=b.x0&&e.clientX-r.left<b.x1);if(b)toggleVamp(b.i)});
$("#sgPane").addEventListener("pointerdown",e=>{const f=e.target.closest(".fd");if(f){e.preventDefault();Stage.fader(f,e)}});
$("#sgPane").addEventListener("keydown",e=>{const f=e.target.closest(".fd");if(!f||!/Arrow(Up|Down)/.test(e.key))return;e.preventDefault();e.stopPropagation();Stage.setFader(f,Stage.getFader(f)+(e.key==="ArrowUp"?0.05:-0.05))});
function confirmTwice(b,label){if(b.dataset.armed){return true}b.dataset.armed=1;const old=b.textContent;b.textContent=label;setTimeout(()=>{if(b.isConnected){delete b.dataset.armed;b.textContent=old}},3000);return false}
$("#sgPane").addEventListener("change",e=>{const t=e.target;if(t.id==="padFiles"&&t.files.length){const fl=[...t.files];t.value="";importMinePads(fl);return}
  if(t.dataset.secname!=null){const s=curSong();if(!s)return;const sorted=[...s.markers].sort((a,b)=>a.t-b.t);sorted[+t.dataset.secname].name=t.value;renumberSections(s.markers);saveSong(s);renderSections();drawArr();Stage.render()}});
$("#sgPane").addEventListener("input",e=>{const t=e.target,c=padCfg();
  if(t.dataset.plv){padLayer(t.dataset.plv,+t.value);c.preset=null}
  else if(t.dataset.pcr){c[t.dataset.pcr]=+t.value;padTone();const em=t.parentElement.querySelector("em");if(em)em.textContent=t.value+"s";saveMeta()}
  else if(t.dataset.pcn){const v=clamp(+t.value||72,40,200);c.bpm=v;saveMeta()}});
document.addEventListener("keydown",e=>{if(Stage.isOpen&&e.key==="Escape")Stage.close()});
addEventListener("resize",()=>{if(Stage.isOpen)Stage.draw()});
(function stageLoop(){Stage.frame();requestAnimationFrame(stageLoop)})();


/* ================= Modo Pad avulso: tons, bateria de pads, metrônomo, MIDI e preset por música ================= */
const PT_NOTES=["Dó","Dó♯","Ré","Mi♭","Mi","Fá","Fá♯","Sol","Lá♭","Lá","Si♭","Si"];

/* ---------- metrônomo ---------- */
const Metro={on:false,bpm:72,sig:4,t0:0,last:-1,timer:null,taps:[],
  sync(){const c=padCfg();this.bpm=clamp(Math.round(c.bpm||72),30,240);this.sig=c.msig||4},
  start(){ensureCtx();this.sync();this.on=true;this.t0=E.ctx.currentTime+0.06;this.last=-1;rhyT0=this.t0;rhyLast=-1;if(typeof seqStep!=="undefined")seqStep=-1;
    clearInterval(this.timer);this.timer=setInterval(()=>this.tick(),25);this.tick();PadMode.render()},
  stop(){this.on=false;clearInterval(this.timer);this.timer=null;PadMode.render()},
  toggle(){this.on?this.stop():this.start()},
  beatLen(){return(this.sig===6?20:60)/this.bpm},  /* em 6/8 o BPM conta a semínima pontuada e o clique marca as 6 colcheias */
  setBpm(v){v=clamp(Math.round(+v||72),30,240);const c=padCfg();c.bpm=v;saveMeta();
    if(this.on){const now=E.ctx.currentTime,old=this.beatLen(),n=Math.ceil((now-this.t0)/old);const nextAt=this.t0+n*old;this.bpm=v;this.t0=nextAt-n*this.beatLen();this.last=n-1;rhyT0=this.t0;rhyLast=-1}
    else this.bpm=v},
  setSig(v){const c=padCfg();c.msig=+v;this.sig=+v;saveMeta()},
  tap(){const now=performance.now();this.taps=this.taps.filter(t=>now-t<2500);this.taps.push(now);
    if(this.taps.length>=2){const iv=[];for(let i=1;i<this.taps.length;i++)iv.push(this.taps[i]-this.taps[i-1]);const avg=iv.reduce((a,b)=>a+b,0)/iv.length;this.setBpm(60000/avg)}
    PadMode.render()},
  tick(){const c=E.ctx;if(!c||!this.on)return;const bl=this.beatLen(),now=c.currentTime;
    for(let n=Math.max(this.last+1,Math.ceil((now-0.01-this.t0)/bl));this.t0+n*bl<now+0.12;n++){this.last=n;const t=this.t0+n*bl;if(t<now-0.01)continue;
      const j=((n%this.sig)+this.sig)%this.sig,acc=j===0?2:(this.sig===6&&j===3)?1:0;metroClick(t,acc)}}};
function metroClick(t,acc){const c=E.ctx,o=c.createOscillator(),g=c.createGain();o.type="square";o.frequency.value=acc===2?1760:acc===1?1320:1046;
  const lv=(S.settings.metroVol??0.8)*(acc===2?0.55:0.38);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(lv,t+0.002);g.gain.exponentialRampToValueAtTime(0.0008,t+0.05);
  o.connect(g).connect(E.clickGain);o.start(t);o.stop(t+0.06)}
/* o ritmo e a sequência do pad seguem o metrônomo quando ele está ligado */
const _rhyClockBase=rhyClock;
rhyClock=function(){const d=E.cur;if(!(d&&d.playing&&d.song)&&Metro.on)return{beat:60/Metro.bpm,t0:Metro.t0,sig:Metro.sig===6?2:Metro.sig,live:true};return _rhyClockBase()};

/* ---------- bateria de pads ---------- */
const DRUMS=[
  {id:"kick",l:"Bumbo",c:"#41d6c3"},{id:"snare",l:"Caixa",c:"#ffb547"},{id:"hat",l:"Chimbal",c:"#e3d34a"},{id:"tomdry",l:"Tom seco",c:"#ff9a52"},
  {id:"tomlo",l:"Tom grave",c:"#8c96ff"},{id:"tomhi",l:"Tom agudo",c:"#5aa9ff"},{id:"crash",l:"Prato",c:"#f4e25c"},{id:"swell",l:"Swell",c:"#b58cff"},
  {id:"boom",l:"Impacto",c:"#ff5f7e"},{id:"riser",l:"Subida",c:"#ff7cc8"},{id:"drop",l:"Sub drop",c:"#3fd0a8"},{id:"rev",l:"Reverso",c:"#9aa3b5"}];
function drumCfg(){const st=S.settings;if(!st.drums||typeof st.drums!=="object")st.drums={vol:1,pads:{}};if(!st.drums.pads)st.drums.pads={};if(!st.drums.v2){st.drums.v2=1;if(st.drums.vol<1)st.drums.vol=1}return st.drums}
function drumBus(){const c=E.ctx;if(!E.drumGain){/* cadeia linear (sem saturação nem compressor): o volume de cada pad fica igual, e o limitador geral só segura picos */
    E.drumGain=c.createGain();E.drumDrive=E.drumGain;E.drumOut=c.createGain();E.drumOut.gain.value=1;E.drumPan=c.createStereoPanner();
    E.drumGain.connect(E.drumOut).connect(E.drumPan).connect(E.master);
    E.drumSend=c.createGain();E.drumSend.gain.value=0.12;E.drumGain.connect(E.drumSend);if(E.padConv)E.drumSend.connect(E.padConv);
    E.kitIn=c.createGain();E.kitIn.connect(E.drumOut)}
  E.drumGain.gain.value=drumCfg().vol;E.drumPan.pan.value=S.settings.iem?1:0;return E.drumGain}
const drumCache=new Map();
/* kit gravado (CC0: Virtuosity Drums, Versilian Studios + Karoryfer; TR-808 Fischer; body percussion) com tratamento de palco */
const KIT_VER="202612061200",kitCache=new Map(),kitLoading=new Map();
function drumStyle(){return drumCfg().style||"real"}
const KIT_SRC={tomdry:"tomlo"};  /* tom seco usa o tom grave gravado, mais curto e sem sobra */
function kitBuffer(id){id=KIT_SRC[id]||id;if(kitCache.has(id))return Promise.resolve(kitCache.get(id));if(kitLoading.has(id))return kitLoading.get(id);
  const p=fetch(`kit/${id}.m4a?v=${KIT_VER}`).then(r=>{if(!r.ok)throw new Error(r.status);return r.blob()}).then(b=>decodeBlob(b,E.SR)).then(b=>{kitCache.set(id,b);kitLoading.delete(id);return b}).catch(()=>{kitLoading.delete(id);return null});
  kitLoading.set(id,p);return p}
function kitPreload(){if(drumStyle()!=="real")return;ensureCtx();DRUMS.forEach(d=>kitBuffer(d.id))}
/* equalizador por pad: volume, grave, médio, agudo, afinação, duração e lado */
const DEQ0={vol:1,low:0,mid:0,high:0,tune:0,dec:1,pan:0};
const DLEN={kick:0.6,snare:0.32,hat:0.16,tomdry:0.32,tomlo:0.8,tomhi:0.6,crash:3.6,swell:2.3,boom:2.7,riser:3.1,drop:1.7,rev:1.6};
function deq(i){const e=(drumCfg().eq||{})[i];return e?{...DEQ0,...e}:DEQ0}
function deqOn(i){const e=deq(i);return Object.keys(DEQ0).some(k=>Math.abs(e[k]-DEQ0[k])>1e-3)}
function deqRate(i){return Math.pow(2,deq(i).tune/12)}
/* devolve o nó de entrada da cadeia do pad, que termina em dest; len = duração natural do som em segundos */
function padFxIn(i,dest,len){if(!deqOn(i))return dest;const c=E.ctx,e=deq(i),t=c.currentTime;
  const g=c.createGain(),lo=c.createBiquadFilter(),mi=c.createBiquadFilter(),hi=c.createBiquadFilter(),env=c.createGain(),p=c.createStereoPanner();
  g.gain.value=e.vol;lo.type="lowshelf";lo.frequency.value=110;lo.gain.value=e.low;mi.type="peaking";mi.frequency.value=900;mi.Q.value=0.8;mi.gain.value=e.mid;hi.type="highshelf";hi.frequency.value=4500;hi.gain.value=e.high;p.pan.value=e.pan;
  if(e.dec<0.999&&len){const end=t+Math.max(0.03,len*e.dec),f=Math.min(0.12,Math.max(0.03,len*e.dec*0.3));env.gain.setValueAtTime(1,t);env.gain.setValueAtTime(1,end-f);env.gain.linearRampToValueAtTime(0.0001,end)}
  g.connect(lo).connect(mi).connect(hi).connect(env).connect(p).connect(dest);return g}
function kitPlay(b,vel,i){const c=E.ctx;drumBus();const s=c.createBufferSource(),g=c.createGain(),f=c.createBiquadFilter();s.buffer=b;const R=deqRate(i);s.playbackRate.value=R;const kd=E.kitIn;
  /* toque mais fraco = mais baixo e mais escuro, como num pad de verdade */
  f.type="lowpass";f.frequency.value=1800+18000*Math.pow(vel,1.4);f.Q.value=0.5;const id=DRUMS[i].id;g.gain.value=Math.pow(vel,1.6)*drumCfg().vol*1.25*(KIT_TRIM[id]||1);
  if(DRUMS[i].id==="hat"){if(E.hatSrc)try{E.hatSrc.stop()}catch(e){}E.hatSrc=s}
  const kin=padFxIn(i,kd,id==="tomdry"?0.35:b.duration/R);
  if(id==="tomdry"){/* tom seco: mais grave, sem cauda e sem brilho */s.playbackRate.value=0.9*R;f.frequency.value=Math.min(f.frequency.value,3800);const t=c.currentTime,e=c.createGain();e.gain.setValueAtTime(1,t);e.gain.setValueAtTime(1,t+0.12);e.gain.exponentialRampToValueAtTime(0.001,t+0.32);
    s.connect(f).connect(e).connect(g).connect(kin);lowEnh(g,kin,0.18);s.start();s.stop(t+0.35);return}
  s.connect(f).connect(g).connect(kin);if(LOW_IDS.has(id))lowEnh(g,kin,0.18);s.start()}
async function drumBuffer(i){const k="drum_"+i;if(drumCache.has(k))return drumCache.get(k);const blob=await idb("stems","readonly",s=>s.get(k));if(!blob||blob===true)return null;
  const b=await decodeBlob(blob,E.SR);drumCache.set(k,b);while(drumCache.size>12)drumCache.delete(drumCache.keys().next().value);return b}
const DRUM_TRIM={kick:0.404,snare:0.575,hat:1.374,tomdry:0.246,tomlo:0.381,tomhi:0.395,crash:0.142,swell:0.19,boom:0.136,riser:0.383,drop:0.199,rev:0.158};  /* eletrônico: mesma sensação de volume */
const KIT_TRIM={kick:0.171,snare:0.922,hat:2.301,tomdry:0.74,tomlo:0.715,tomhi:0.459,crash:0.463,swell:0.448,boom:0.118,riser:0.58,drop:0.174,rev:0.483};
/* sons graves ganham harmônicos (cópia saturada e sem sub) para aparecerem em celular, tablet e caixas pequenas */
const LOW_IDS=new Set(["kick","tomlo","tomdry","drop","boom"]);let enhCurve=null;
function lowEnh(src,dest,amt){const c=E.ctx;if(!enhCurve){const n=1024;enhCurve=new Float32Array(n);for(let i=0;i<n;i++){const x=i/(n-1)*2-1;enhCurve[i]=Math.tanh(x*1.8)/Math.tanh(1.8)}}
  const pre=c.createGain(),ws=c.createWaveShaper(),hp=c.createBiquadFilter(),hp2=c.createBiquadFilter(),lp=c.createBiquadFilter(),g=c.createGain();pre.gain.value=1;ws.curve=enhCurve;
  hp.type=hp2.type="highpass";hp.frequency.value=hp2.frequency.value=200;lp.type="lowpass";lp.frequency.value=1600;g.gain.value=amt;src.connect(pre).connect(ws).connect(hp).connect(hp2).connect(lp).connect(g).connect(dest)}  /* kit real: mesma sensação de volume */
function drumHit(i,vel){ensureCtx();const c=E.ctx,out=drumBus(),d=DRUMS[i];if(!d)return;vel=vel==null?1:vel;const t=c.currentTime+0.005,pc=drumCfg().pads[i];
  PadMode.flash(i);
  if(!(pc&&pc.sample)&&drumStyle()==="real"){const kb=kitCache.get(KIT_SRC[d.id]||d.id);if(kb)return kitPlay(kb,vel,i);
    const t0=performance.now();kitBuffer(d.id).then(b=>{if(b&&performance.now()-t0<150)kitPlay(b,vel,i)});kitPreload();if(kitLoading.size||kitCache.size)return}
  if(pc&&pc.sample){drumBuffer(i).then(b=>{if(!b)return;const s=c.createBufferSource(),g=c.createGain();s.buffer=b;const R=deqRate(i);s.playbackRate.value=R;g.gain.value=vel*drumCfg().vol*1.4;s.connect(g).connect(padFxIn(i,E.drumPan,b.duration/R));s.start()});return}
  const R=deqRate(i),fin=padFxIn(i,d.id==="tomdry"?E.drumOut:out,DLEN[d.id]);
  const g=c.createGain();g.gain.value=vel*(DRUM_TRIM[d.id]||1)*(d.id==="tomdry"?drumCfg().vol:1);g.connect(fin);if(LOW_IDS.has(d.id))lowEnh(g,fin,0.15);const noise=()=>{const n=c.createBufferSource();n.buffer=padNoise(c);n.loop=true;n.loopStart=Math.random();return n};
  const env=(node,a,peak,dec,start=t)=>{node.gain.setValueAtTime(0.0001,start);node.gain.linearRampToValueAtTime(peak,start+a);node.gain.exponentialRampToValueAtTime(0.0008,start+a+dec)};
  const osc=(type,f0,f1,dur,peak,start=t)=>{const o=c.createOscillator(),og=c.createGain();o.type=type;o.frequency.setValueAtTime(f0*R,start);if(f1)o.frequency.exponentialRampToValueAtTime(f1*R,start+dur*0.6);env(og,0.003,peak,dur,start);o.connect(og).connect(g);o.start(start);o.stop(start+dur+0.1);return o};
  const nz=(hp,lp,a,peak,dec,start=t)=>{const n=noise(),f1=c.createBiquadFilter(),f2=c.createBiquadFilter(),ng=c.createGain();f1.type="highpass";f1.frequency.value=Math.min(18000,hp*R);f2.type="lowpass";f2.frequency.value=Math.min(20000,lp*R);env(ng,a,peak,dec,start);n.connect(f1).connect(f2).connect(ng).connect(g);n.start(start);n.stop(start+a+dec+0.1);return ng};
  const click=(peak,start=t)=>{const n=noise(),f=c.createBiquadFilter(),ng=c.createGain();f.type="highpass";f.frequency.value=2500;ng.gain.setValueAtTime(peak,start);ng.gain.exponentialRampToValueAtTime(0.001,start+0.012);n.connect(f).connect(ng).connect(g);n.start(start);n.stop(start+0.03)};
  const metal=(peak,dec,start=t)=>{const cg=c.createGain();cg.connect(g);env(cg,0.003,peak,dec,start);cymbalSrc(c,start,start+dec+0.2,cg)};
  /* tom acústico: pele com modos inarmônicos, ataque de baqueta e ressonância do casco */
  const tom=f0=>{const f=f0*R,st=c.createBiquadFilter(),sg=c.createGain(),n0=noise();st.type="bandpass";st.frequency.value=3200;st.Q.value=0.8;sg.gain.setValueAtTime(0.9,t);sg.gain.exponentialRampToValueAtTime(0.001,t+0.025);n0.connect(st).connect(sg).connect(g);n0.start(t);n0.stop(t+0.04);
    [[1,1,0.75],[1.59,0.35,0.28],[2.14,0.22,0.18],[2.3,0.16,0.14]].forEach(([r,pk,dec])=>{const o=c.createOscillator(),og=c.createGain();o.type="sine";o.frequency.setValueAtTime(f*r*1.18,t);o.frequency.exponentialRampToValueAtTime(f*r,t+0.06);
      og.gain.setValueAtTime(0.0001,t);og.gain.linearRampToValueAtTime(pk,t+0.002);og.gain.exponentialRampToValueAtTime(0.0008,t+dec);o.connect(og).connect(g);o.start(t);o.stop(t+dec+0.05)});
    const n=noise(),bp=c.createBiquadFilter(),ng=c.createGain();bp.type="bandpass";bp.frequency.value=f*1.6;bp.Q.value=3;ng.gain.setValueAtTime(0.5,t);ng.gain.exponentialRampToValueAtTime(0.001,t+0.35);n.connect(bp).connect(ng).connect(g);n.start(t);n.stop(t+0.4)};
  switch(d.id){
    case"kick":click(0.9);osc("sine",190,46,0.55,1.2);osc("sine",95,46,0.35,0.5);osc("triangle",900,120,0.03,0.5);break;
    case"snare":click(0.6);osc("triangle",230,170,0.14,0.9);osc("sine",330,250,0.08,0.4);nz(1800,10000,0.001,1.1,0.26);nz(400,2500,0.001,0.5,0.08);break;
    case"hat":nz(8000,17000,0.001,0.9,0.06);metal(0.35,0.08);break;
    case"tomdry":{click(0.6);const o=c.createOscillator(),og=c.createGain();o.type="sine";o.frequency.setValueAtTime(120*R,t);o.frequency.exponentialRampToValueAtTime(82*R,t+0.05);
      og.gain.setValueAtTime(0.0001,t);og.gain.linearRampToValueAtTime(1.2,t+0.002);og.gain.setValueAtTime(1.1,t+0.08);og.gain.exponentialRampToValueAtTime(0.001,t+0.24);o.connect(og).connect(g);o.start(t);o.stop(t+0.3);
      const o2=c.createOscillator(),o2g=c.createGain();o2.type="sine";o2.frequency.setValueAtTime(205*R,t);o2.frequency.exponentialRampToValueAtTime(150*R,t+0.04);o2g.gain.setValueAtTime(0.4,t);o2g.gain.exponentialRampToValueAtTime(0.001,t+0.09);o2.connect(o2g).connect(g);o2.start(t);o2.stop(t+0.12);break}
    case"tomlo":tom(98);break;
    case"tomhi":tom(165);break;
    case"crash":nz(3000,14000,0.002,0.8,0.35);metal(1.3,3.4);break;
    case"swell":{const cg=c.createGain();cg.connect(g);cg.gain.setValueAtTime(0.0001,t);cg.gain.exponentialRampToValueAtTime(1.2,t+2.2);cg.gain.linearRampToValueAtTime(0.0001,t+2.26);cymbalSrc(c,t,t+2.3,cg);break}
    case"boom":click(1);osc("sine",90,28,2.6,1.4);osc("sine",55,30,1.2,0.6);nz(30,900,0.004,1.1,1.6);metal(0.6,3);break;
    case"riser":{const n=noise(),bp=c.createBiquadFilter(),ng=c.createGain();bp.type="bandpass";bp.Q.value=3;bp.frequency.setValueAtTime(300,t);bp.frequency.exponentialRampToValueAtTime(10000,t+3);
      ng.gain.setValueAtTime(0.0001,t);ng.gain.exponentialRampToValueAtTime(1.3,t+2.95);ng.gain.linearRampToValueAtTime(0.0001,t+3.05);n.connect(bp).connect(ng).connect(g);n.start(t);n.stop(t+3.1);
      const o=c.createOscillator(),og=c.createGain(),lp=c.createBiquadFilter();o.type="sawtooth";o.frequency.setValueAtTime(110,t);o.frequency.exponentialRampToValueAtTime(880,t+3);lp.type="lowpass";lp.frequency.setValueAtTime(400,t);lp.frequency.exponentialRampToValueAtTime(6000,t+3);
      og.gain.setValueAtTime(0.0001,t);og.gain.exponentialRampToValueAtTime(0.35,t+2.95);og.gain.linearRampToValueAtTime(0.0001,t+3.05);o.connect(lp).connect(og).connect(g);o.start(t);o.stop(t+3.1);break}
    case"drop":{/* queda grave com harmônicos para aparecer também em caixas e celulares pequenos */
      click(0.8);osc("sine",240,30,1.8,1.4);
      const o=c.createOscillator(),og=c.createGain(),lp=c.createBiquadFilter();o.type="sawtooth";o.frequency.setValueAtTime(240,t);o.frequency.exponentialRampToValueAtTime(30,t+1.1);lp.type="lowpass";lp.frequency.setValueAtTime(2500,t);lp.frequency.exponentialRampToValueAtTime(180,t+1.2);
      og.gain.setValueAtTime(0.0001,t);og.gain.linearRampToValueAtTime(0.7,t+0.004);og.gain.exponentialRampToValueAtTime(0.001,t+1.6);o.connect(lp).connect(og).connect(g);o.start(t);o.stop(t+1.7);
      const n=noise(),bp=c.createBiquadFilter(),ng=c.createGain();bp.type="bandpass";bp.Q.value=2;bp.frequency.setValueAtTime(3000,t);bp.frequency.exponentialRampToValueAtTime(200,t+1);ng.gain.setValueAtTime(0.5,t);ng.gain.exponentialRampToValueAtTime(0.001,t+1.1);n.connect(bp).connect(ng).connect(g);n.start(t);n.stop(t+1.2);break}
    case"rev":{const cg=c.createGain();cg.connect(g);cg.gain.setValueAtTime(0.0001,t);cg.gain.exponentialRampToValueAtTime(1.2,t+1.5);cg.gain.linearRampToValueAtTime(0.0001,t+1.54);cymbalSrc(c,t,t+1.6,cg);
      const n=noise(),hp=c.createBiquadFilter(),ng=c.createGain();hp.type="highpass";hp.frequency.value=4000;ng.gain.setValueAtTime(0.0001,t);ng.gain.exponentialRampToValueAtTime(0.7,t+1.5);ng.gain.linearRampToValueAtTime(0.0001,t+1.54);n.connect(hp).connect(ng).connect(g);n.start(t);n.stop(t+1.6);break}}}
async function drumImport(i,file){if(!file)return;if(file.size>8e6){toast("Use um som curto (até 8 MB). Para fundo longo, use Meus pads.",5000);return}ensureCtx();busy("Guardando o som",0.3);
  try{const blob=new Blob([await file.arrayBuffer()],{type:file.type||"audio/wav"});const b=await decodeBlob(blob,E.SR);if(b.duration>20){busy(null);toast("Esse som tem mais de 20 s. Use um som curto para os drum pads.",5000);return}
    await idb("stems","readwrite",s=>s.put(blob,"drum_"+i));drumCache.set("drum_"+i,b);const dc=drumCfg();dc.pads[i]={sample:true,name:file.name.replace(/\.[^.]+$/,"").slice(0,18)};saveMeta();busy(null);
    toast(`"${dc.pads[i].name}" no pad ${DRUMS[i].l}.`,3000);PadMode.render()}catch(e){busy(null);toast("Não consegui ler esse áudio. Tente mp3, wav ou m4a.",5000)}}
function drumReset(i){const dc=drumCfg();delete dc.pads[i];drumCache.delete("drum_"+i);idb("stems","readwrite",s=>s.delete("drum_"+i));saveMeta();PadMode.render()}

/* ---------- MIDI (teclado ou controlador USB) ---------- */
const Midi={acc:null,on:false,split:60,last:"",
  async connect(){if(!navigator.requestMIDIAccess){toast("Este navegador não tem MIDI. No iPhone e iPad não funciona; use o Chrome ou Edge no computador ou no Android.",7000);return}
    try{this.acc=await navigator.requestMIDIAccess();this.split=S.settings.midiSplit||60;this.bind();this.acc.onstatechange=()=>{this.bind();PadMode.render()};this.on=true;
      const n=this.inputs().length;toast(n?`MIDI conectado: ${this.inputs().map(x=>x.name).join(", ")}`:"MIDI liberado. Conecte o teclado no USB e ele aparece aqui.",5000);PadMode.render()}
    catch(e){toast("O navegador não liberou o MIDI. Permita o acesso a dispositivos MIDI e tente de novo.",6000)}},
  inputs(){return this.acc?[...this.acc.inputs.values()].filter(i=>i.state!=="disconnected"):[]},
  bind(){this.inputs().forEach(inp=>{inp.onmidimessage=m=>this.msg(m.data)})},
  msg(d){const st=d[0]&0xf0,ch=d[0]&0x0f,note=d[1],vel=d[2];if(st!==0x90||!vel)return;ensureCtx();
    if(ch===9){const i=note%12;drumHit(i,0.35+vel/127*0.65);this.last=`Canal 10 · ${DRUMS[i].l}`}
    else if(note<this.split){const k=note%12;padSetKey(k,true);this.last=`${KEYS[k]}${Math.floor(note/12)-1} · pad em ${PT_NOTES[k]}`}
    else{const i=(note-this.split)%12;drumHit(i,0.35+vel/127*0.65);this.last=`${KEYS[note%12]}${Math.floor(note/12)-1} · ${DRUMS[i].l}`}
    PadMode.renderMidi()}};

/* ---------- tom do pad pelo toque, MIDI ou tela ---------- */
function padSetKey(k,fromMidi){ensureCtx();const st=S.settings,c=padCfg();
  if(!fromMidi&&st.padOn&&st.padKey===k){st.padOn=false;padFollow(false,c.fade);saveMeta();renderTransport();PadMode.render();return}
  st.padKey=k;st.padOn=true;if(c.harm!=="one"&&E.padDeg==null)E.padDeg=0;padFollow(false,c.fade);minePreload();saveMeta();renderTransport();PadMode.render()}
/* memória: só o tom ativo e o próximo ficam carregados (Meus pads) */
function minePreload(){const set=typeof mineSet==="function"&&mineSet();if(!set||!(padCfg().layers.mine>0))return;const b=padBase();if(!b)return;const c=padCfg();let nxt=null;
  if(c.harm==="seq"){const prog=padProgs(b)[c.prog||0]||padProgs(b)[0],i=prog.indexOf(E.padDeg??prog[0]);nxt=degChord(b,prog[(i+1)%prog.length]).i}
  if(nxt==null)return;const keys=Object.keys(set.keys).map(Number);let best=keys[0],bd=99;for(const k of keys){let d=nxt-k;d=((d+6)%12+12)%12-6;if(Math.abs(d)<Math.abs(bd)){bd=d;best=k}}
  const bk=set.keys[best];if(!mineCache.has(bk))mineBuffer(bk).catch(()=>{})}
let padIdleT=null;
function padMemWatch(){clearTimeout(padIdleT);if(!S.settings.padOn)padIdleT=setTimeout(()=>{if(!S.settings.padOn){mineCache.clear();drumCache.clear()}},60000)}

/* ---------- preset do pad por música (vai junto com a música para a nuvem) ---------- */
function padPresetOf(){const c=padCfg();return{cfg:JSON.parse(JSON.stringify({layers:c.layers,mode:c.mode,oct:c.oct,bright:c.bright,amb:c.amb,fade:c.fade,harm:c.harm,prog:c.prog,bars:c.bars,preset:c.preset||null,msig:c.msig||4})),
  key:S.settings.padKey,vol:S.settings.padVol,bpm:Metro.bpm||c.bpm,mine:typeof mineCfg==="function"?mineCfg().active:null}}
function savePadToSong(){const s=curSong();if(!s||s.demo){toast("Abra uma música sua para guardar o pad nela.");return}s.padPreset=padPresetOf();saveSong(s);toast(`Pad guardado em "${cleanTitle(s.name)}". Ele volta sempre que abrir essa música.`,4500);PadMode.render()}
function clearPadFromSong(){const s=curSong();if(!s||!s.padPreset)return;delete s.padPreset;saveSong(s);toast("Preset de pad removido desta música.");PadMode.render()}
function applySongPad(s){if(!s||!s.padPreset)return;const p=s.padPreset,c=padCfg();Object.assign(c,JSON.parse(JSON.stringify(p.cfg||{})));if(p.bpm)c.bpm=p.bpm;
  S.settings.padKey=p.key??null;if(p.vol!=null)S.settings.padVol=p.vol;if(p.mine&&typeof mineCfg==="function"&&mineCfg().sets.some(x=>x.id===p.mine))mineCfg().active=p.mine;
  Metro.sync();if(E.ctx){applyGlobalMix();padTone()}saveMeta()}

/* ---------- tela ---------- */
const DEQF={vol:v=>v<=0.001?"mudo":(v>=1?"+":"")+(20*Math.log10(v)).toFixed(1)+" dB",db:v=>(v>0?"+":"")+(+v).toFixed(1)+" dB",st:v=>v==0?"original":(v>0?"+":"")+v+" semitom"+(Math.abs(v)>1?"s":""),
  pct:v=>v>=0.999?"inteira":Math.round(v*100)+"%",pan:v=>Math.abs(v)<0.03?"centro":(v<0?"esq. ":"dir. ")+Math.round(Math.abs(v)*100)+"%"};
const PadMode={isOpen:false,tab:"tons",edit:false,
  open(){ensureCtx();Metro.sync();kitPreload();this.isOpen=true;$("#padMode").hidden=false;document.body.classList.add("stage-on");this.render()},
  close(){this.isOpen=false;$("#padMode").hidden=true;if(!(typeof Stage!=="undefined"&&Stage.isOpen))document.body.classList.remove("stage-on");this.edit=false;padMemWatch();renderAll()},
  flash(i){const b=document.querySelector(`#pmDrums [data-drum="${i}"]`);if(!b)return;b.classList.remove("hit");void b.offsetWidth;b.classList.add("hit")},
  renderMidi(){const m=$("#pmMidi");if(!m)return;const n=Midi.inputs().length;m.classList.toggle("on",Midi.on&&n>0);m.querySelector("span").textContent=Midi.on?(n?(Midi.last||Midi.inputs()[0].name):"Conecte o teclado"):"Conectar MIDI"},
  render(){if(!this.isOpen)return;const st=S.settings,c=padCfg(),b=padBase(),s=curSong(),dc=drumCfg(),cur=st.padKey,hasSong=s&&!s.demo;
    const songKey=hasSong?parseKey(transposeKey(s.key,s.applied.semi)):null,onKey=st.padOn&&b?b.i:null;
    const seg=(attr,cur,opts)=>`<div class="pseg">${opts.map(([v,l])=>`<button class="${String(cur)===String(v)?"on":""}" data-${attr}="${v}">${l}</button>`).join("")}</div>`;
    const qual=b?(c.mode==="5"?" (só 5ª)":b.minor?" menor":" maior"):"";
    const chordNow=b&&c.harm!=="one"&&E.padDeg!=null?chordLabel(b,E.padDeg):"";
    const stTxt=st.padOn&&b?`${PT_NOTES[b.i]}${qual}${chordNow?` <span class="pm-ch" id="pmCh">acorde ${chordNow}</span>`:""}`:"Pad desligado";
    const stSub=st.padOn?`${c.preset?esc(c.preset)+" · ":""}${cur==null&&hasSong?"segue o tom da música":"tom fixo"} · toque no tom de novo para desligar`:"Toque num tom abaixo para começar";
    /* 1 · tom do pad */
    $("#pmTons").innerHTML=`
      <div class="pm-h"><span class="pm-step">1</span><b>Tom do pad</b></div>
      <div class="pm-now${st.padOn?" on":""}"><button class="pm-pow${st.padOn?" on":""}" data-act="pow" aria-label="${st.padOn?"Desligar":"Ligar"} o pad">⏻</button>
        <div class="pm-st"><b>${stTxt}</b><small>${stSub}</small></div>
        <label class="pm-sl"><span>Volume</span><input type="range" min="0" max="1.25" step="0.01" value="${st.padVol}" data-c="vol" aria-label="Volume do pad"></label></div>
      <div class="pm-keys">${PT_NOTES.map((n,i)=>`<button class="${onKey===i?"on":""}${songKey&&songKey.i===i?" song":""}" data-key="${i}" aria-pressed="${onKey===i}"><b>${n}</b><small>${KEYS[i]}</small></button>`).join("")}</div>
      ${songKey?`<p class="pm-help">A borda roxa marca o tom da música aberta (${esc(transposeKey(s.key,s.applied.semi))}).</p>`:""}
      <div class="pm-h"><span class="pm-step">2</span><b>Acordes</b><small>${c.harm==="one"?"o pad fica parado no acorde do tom":c.harm==="seq"?`troca sozinho no BPM do metrônomo; escolha a ordem dos acordes`:"toque no acorde e o pad muda para ele"}</small></div>
      <div class="pm-row">${seg("harm",c.harm||"one",[["one","Uma nota"],["seq","Sequência"],["man","Manual"]])}
        ${c.harm==="seq"?`<span class="pm-bars"><span class="pm-lbl">a cada</span>${seg("bars",c.bars||2,[[1,"1"],[2,"2"],[4,"4"]])}<span class="pm-lbl">comp.</span></span>`:""}</div>
      ${b&&c.harm==="seq"?`<div class="pm-progs">${padProgs(b).map((pr,i)=>`<button class="pm-chip${(c.prog||0)===i?" on":""}" data-prog="${i}">${pr.map(x=>chordLabel(b,x)).join(" – ")}</button>`).join("")}</div>`:""}
      ${b&&c.harm!=="one"?`<div class="pm-degs" id="pmDegs">${padDegs(b).map((d,i)=>`<button class="${E.padDeg===i?"on":""}" data-deg="${i}"><b>${chordLabel(b,i)}</b><small>${d.n}</small></button>`).join("")}</div>`:""}
      ${!b&&c.harm!=="one"?`<p class="pm-help">Escolha um tom acima para ver os acordes.</p>`:""}`;
    /* bateria */
    $("#pmDrums").innerHTML=`<div class="pm-h"><span class="pm-step">3</span><b>Bateria</b><small>${this.eq?"toque no pad que quer ajustar":this.edit?"toque no pad para trocar o som":"toque para tocar"}</small>
        <span class="pm-hr">${seg("dstyle",drumStyle(),[["real","Kit real"],["synth","Eletrônico"]])}</span></div>
      <div class="pm-pads${this.eq?" eqm":""}">${DRUMS.map((d,i)=>{const pc=dc.pads[i];return`<button class="pm-pad${this.edit?" edit":""}${this.eq&&this.sel===i?" sel":""}" data-drum="${i}" style="--c:${d.c}"><b>${esc(pc&&pc.name||d.l)}</b><small>${pc&&pc.sample?"seu som":this.edit?"trocar":""}${deqOn(i)?(pc&&pc.sample||this.edit?" · ":"")+"ajustado":""}</small></button>`}).join("")}</div>
      <div class="pm-row"><label class="pm-sl"><span>Volume</span><input type="range" min="0" max="1.25" step="0.01" value="${dc.vol}" data-c="dvol" aria-label="Volume da bateria"></label>
        <button class="pm-chip${this.eq?" on":""}" data-act="deq">${this.eq?"✓ Concluir":"Equalizar"}</button>
        <button class="pm-chip${this.edit?" on":""}" data-act="dedit">${this.edit?"✓ Concluir":"Trocar sons"}</button></div>
      ${this.eq?this.eqPanel():""}
      ${this.edit?`<p class="pm-help">Toque num pad para importar um som seu (mp3, wav ou m4a, até 20 s). Para voltar ao som do app, use ↺.</p><div class="pm-resets">${DRUMS.map((d,i)=>dc.pads[i]?`<button class="pm-chip" data-dreset="${i}">↺ ${esc(dc.pads[i].name)}</button>`:"").join("")}</div>`:""}`;
    /* metrônomo: uma faixa */
    const beats=Array.from({length:Metro.sig},(_,i)=>`<i class="${i===0?"a":""}"></i>`).join("");
    $("#pmMetro").innerHTML=`<div class="pm-h"><span class="pm-step">4</span><b>Metrônomo</b><small>o ritmo e a sequência do pad seguem este BPM</small></div>
      <div class="pm-mrow"><button class="pm-play${Metro.on?" on":""}" data-act="metro" aria-label="${Metro.on?"Parar":"Tocar"} metrônomo">${Metro.on?"■":"▶"}</button>
        <div class="pm-bpm"><button data-bpm="-5">−5</button><button data-bpm="-1">−1</button><label><input type="number" inputmode="numeric" min="30" max="240" value="${Metro.bpm}" id="pmBpm" aria-label="BPM"><span>BPM</span></label><button data-bpm="1">+1</button><button data-bpm="5">+5</button></div>
        <button class="pm-chip" data-act="tap">Tap</button>
        <div class="pm-beats" id="pmBeats">${beats}</div></div>
      <div class="pm-row">${seg("sig",Metro.sig,[[2,"2/4"],[3,"3/4"],[4,"4/4"],[6,"6/8"]])}<label class="pm-sl"><span>Volume</span><input type="range" min="0" max="1.25" step="0.01" value="${S.settings.metroVol??0.8}" data-c="mvol" aria-label="Volume do metrônomo"></label></div>`;
    /* ajustes do som, na mesma página */
    const card=L=>{const v=c.layers[L.id]||0;return`<div class="pl${v>0?" on":""}"><button data-pl="${L.id}"><b>${L.l}</b><small>${L.d}</small></button>${v>0?`<input type="range" min="0.05" max="1" step="0.01" value="${v}" data-plv="${L.id}" aria-label="Volume ${L.l}">`:""}</div>`};
    const m=mineCfg(),ms=mineSet();
    $("#pmAdj").innerHTML=`<details class="pm-adj"${this.adjOpen?" open":""}><summary><span class="pm-step">5</span><b>Som do pad</b><small>sons prontos, camadas, ritmo, brilho e guardar na música</small></summary>
      <div class="pm-adjb">
        <h4>Sons prontos <span>um toque troca tudo</span></h4>
        <div class="pres">${Object.keys(PAD_PRESETS).map(n=>`<button class="${c.preset===n?"on":""}" data-pp="${esc(n)}">${esc(n)}</button>`).join("")}</div>
        <h4>Acorde</h4>
        <div class="pm-row">${seg("mode",c.mode,[["auto","Auto"],["maj","Maior"],["min","Menor"],["5","Só 5ª"]])}${seg("oct",c.oct||0,[[-1,"Oitava −"],[0,"Normal"],[1,"Oitava +"]])}</div>
        <h4>Camadas <span>ligue várias para dar corpo; o controle regula cada uma</span></h4>
        <div class="pls">${padLayersList().map(card).join("")}</div>
        <h4>Ritmo no tempo <span>segue o BPM</span></h4>
        <div class="pls">${PAD_RHYTHM.map(card).join("")}</div>
        <div class="pctls"><label class="pctl"><span>Brilho</span><input type="range" min="0" max="1" step="0.01" value="${c.bright}" data-pcr="bright"></label>
          <label class="pctl"><span>Ambiente</span><input type="range" min="0" max="1" step="0.01" value="${c.amb}" data-pcr="amb"></label>
          <label class="pctl"><span>Transição</span><input type="range" min="0.2" max="10" step="0.1" value="${c.fade}" data-pcr="fade"><em>${(+c.fade).toFixed(1)}s</em></label></div>
        <h4>Meus pads <span>pads gravados que você tem direito de usar</span></h4>
        <div class="pres">${m.sets.map(x=>`<button class="${ms&&ms.id===x.id&&c.layers.mine>0?"on":""}" data-mine="${x.id}">${esc(x.name)}</button>`).join("")}<button data-act="mineimp">+ Importar</button></div>
        <div class="pm-song">${hasSong?`<span>Música aberta: <b>${esc(cleanTitle(s.name))}</b>${s.padPreset?" · tem pad guardado":""}</span>
          <button data-act="save">${s.padPreset?"Atualizar pad desta música":"Guardar este pad na música"}</button>${s.padPreset?`<button class="ghost" data-act="unsave">Remover</button>`:""}`:`<span>Abra uma música para guardar este som nela.</span>`}</div>
      </div></details>`;
    this.renderMidi()},
  eqPanel(){const i=this.sel??0,e=deq(i),d=DRUMS[i],pc=drumCfg().pads[i];
    const sl=(k,l,min,max,step,fmt)=>`<label class="pm-sl"><span>${l}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${e[k]}" data-e="${k}"><em>${fmt(e[k])}</em></label>`;
    return`<div class="pm-eq" style="--c:${d.c}"><div class="pm-row"><b class="pm-lbl">Equalizar: <span style="color:var(--c)">${esc(pc&&pc.name||d.l)}</span></b>
        <button class="pm-chip" data-act="eqplay">▶ Ouvir</button><button class="pm-chip ghost" data-act="eqreset">Zerar este</button>${DRUMS.some((_,j)=>deqOn(j))?`<button class="pm-chip ghost" data-act="eqall">Zerar todos</button>`:""}</div>
      <p class="pm-help">Toque em outro pad acima para editar ele. Os ajustes valem para o kit real, o eletrônico e os sons importados.</p>
      ${sl("vol","Volume",0,2,0.01,DEQF.vol)}${sl("low","Grave",-12,12,0.5,DEQF.db)}${sl("mid","Médio (corpo)",-12,12,0.5,DEQF.db)}${sl("high","Agudo (brilho)",-12,12,0.5,DEQF.db)}
      ${sl("tune","Afinação (timbre)",-12,12,1,DEQF.st)}${sl("dec","Duração",0.1,1,0.01,DEQF.pct)}${sl("pan","Lado",-1,1,0.05,DEQF.pan)}</div>`},
  setStyle(v){if(drumCfg().style===v&&this._st&&Date.now()-this._st<600)return;this._st=Date.now();drumCfg().style=v;saveMeta();this.render();
    if(v==="real"){ensureCtx();kitPreload();Promise.all(DRUMS.map(d=>kitBuffer(d.id))).then(bs=>{const n=bs.filter(Boolean).length;
      if(n<DRUMS.length)toast(n?`Kit real: ${DRUMS.length-n} som(ns) não carregaram. Verifique a internet e toque em Kit real de novo.`:"Não consegui baixar o Kit real. Verifique a internet e tente de novo.",6000);else toast("Kit real pronto.",1800)})}
    else toast("Kit eletrônico.",1500)},
  beatLoop(){if(this.isOpen&&Metro.on&&E.ctx){const bl=Metro.beatLen(),n=Math.floor((E.ctx.currentTime-Metro.t0)/bl),j=((n%Metro.sig)+Metro.sig)%Metro.sig;
      document.querySelectorAll("#pmBeats i").forEach((x,i)=>x.classList.toggle("lit",i===j&&n>=0))}requestAnimationFrame(()=>this.beatLoop())},
  click(e){const b=e.target.closest("button");if(!b)return;const st=S.settings,c=padCfg();
    if(b.dataset.pl){ensureCtx();const id=b.dataset.pl,v=c.layers[id]||0;c.mem=c.mem||{};if(v>0){c.mem[id]=v;padLayer(id,0)}else{padLayer(id,c.mem[id]||0.6);if(!st.padOn){st.padOn=true;if(!padBase())st.padKey=0;padFollow(true);renderTransport()}}c.preset=null;saveMeta();return this.render()}
    if(b.dataset.oct!=null){ensureCtx();c.oct=+b.dataset.oct;saveMeta();padFollow(true);return this.render()}
    if(b.dataset.mine){const m=mineCfg(),was=c.layers.mine>0&&mineSet()&&mineSet().id===b.dataset.mine;m.active=b.dataset.mine;mineCache.clear();c.layers.mine=was?0:0.85;saveMeta();ensureCtx();if(!st.padOn){st.padOn=true;if(!padBase())st.padKey=0;renderTransport()}padFollow(true);return this.render()}
    if(b.dataset.key!=null)return padSetKey(+b.dataset.key);
    if(b.dataset.drum!=null){const i=+b.dataset.drum;if(this.eq&&!this.edit){if(e.detail===0)drumHit(i,1);if(this.sel!==i){this.sel=i;this.render()}return}if(this.edit){const inp=$("#pmDrumFile");inp.dataset.i=i;inp.click();return}if(e.detail===0)drumHit(i,1);return}
    if(b.dataset.dreset!=null)return drumReset(+b.dataset.dreset);
    if(b.dataset.dstyle)return this.setStyle(b.dataset.dstyle);
    if(b.dataset.mode){ensureCtx();c.mode=b.dataset.mode;saveMeta();padFollow(true);return this.render()}
    if(b.dataset.pp){ensureCtx();padPreset(b.dataset.pp);if(!st.padOn){st.padOn=true;if(st.padKey==null&&!padBase())st.padKey=0;padFollow(true);renderTransport()}return this.render()}
    if(b.dataset.harm){ensureCtx();c.harm=b.dataset.harm;E.padDeg=c.harm==="one"?null:(E.padDeg??0);seqStep=-1;saveMeta();if(!st.padOn){st.padOn=true;if(!padBase())st.padKey=0;renderTransport()}padFollow(false,Math.min(1.5,c.fade));padSeq();if(c.harm==="seq")seqTick();return this.render()}
    if(b.dataset.prog!=null){ensureCtx();c.prog=+b.dataset.prog;seqStep=-1;saveMeta();padSeq();seqTick();return this.render()}
    if(b.dataset.bars){c.bars=+b.dataset.bars;seqStep=-1;saveMeta();padSeq();seqTick();return this.render()}
    if(b.dataset.deg!=null){ensureCtx();if(c.harm==="seq"){c.harm="man";padSeq()}E.padDeg=+b.dataset.deg;padFollow(false,Math.min(1.2,c.fade));return this.render()}
    if(b.dataset.bpm){Metro.setBpm(Metro.bpm+(+b.dataset.bpm));return this.render()}
    if(b.dataset.sig){Metro.setSig(b.dataset.sig);if(Metro.on)Metro.start();return this.render()}
    const a=b.dataset.act;
    if(a==="close")return this.close();
    if(a==="midi")return Midi.connect();
    if(a==="pow"){ensureCtx();st.padOn=!st.padOn;if(st.padOn&&!padBase())st.padKey=0;padFollow(true);saveMeta();renderTransport();padMemWatch();return this.render()}
    if(a==="mine"){padLayer("mine",c.layers.mine>0?0:0.85);if(!st.padOn){st.padOn=true;if(!padBase())st.padKey=0;padFollow(true)}return this.render()}
    if(a==="fino"){this.close();Stage.open();Stage.pane="pad";return Stage.render()}
    if(a==="mineimp")return $("#pmPadFiles").click();
    if(a==="save")return savePadToSong();
    if(a==="unsave")return clearPadFromSong();
    if(a==="dedit"){this.edit=!this.edit;if(this.edit)this.eq=false;return this.render()}
    if(a==="deq"){this.eq=!this.eq;if(this.eq){this.edit=false;this.sel=this.sel??0}this.render();if(this.eq){const p=$(".pm-eq");if(p)p.scrollIntoView({behavior:"smooth",block:"end"})}return}
    if(a==="eqplay")return drumHit(this.sel??0,1);
    if(a==="eqreset"){const q=drumCfg().eq;if(q)delete q[this.sel??0];saveMeta();drumHit(this.sel??0,1);return this.render()}
    if(a==="eqall"){drumCfg().eq={};saveMeta();toast("Equalização de todos os pads zerada.",1800);return this.render()}
    if(a==="metro")return Metro.toggle();
    if(a==="tap")return Metro.tap()},
  input(e){const t=e.target,c=padCfg(),st=S.settings;
    if(t.dataset.e){const k=t.dataset.e,v=+t.value,i=this.sel??0,dc=drumCfg();dc.eq=dc.eq||{};dc.eq[i]={...deq(i),[k]:v};
      const em=t.parentElement.querySelector("em");if(em)em.textContent=(k==="vol"?DEQF.vol:k==="tune"?DEQF.st:k==="dec"?DEQF.pct:k==="pan"?DEQF.pan:DEQF.db)(v);
      clearTimeout(this._eqT);this._eqT=setTimeout(()=>{saveMeta();const sm=document.querySelector(`#pmDrums [data-drum="${i}"] small`);if(sm&&!/ajustado/.test(sm.textContent)&&deqOn(i))sm.textContent+=" · ajustado";drumHit(i,0.9)},260);return}
    if(t.id==="pmBpm"){Metro.setBpm(t.value);return}
    if(t.dataset.plv){padLayer(t.dataset.plv,+t.value);c.preset=null;return}
    if(t.dataset.pcr){c[t.dataset.pcr]=+t.value;padTone();const em=t.parentElement.querySelector("em");if(em)em.textContent=(+t.value).toFixed(1)+"s";saveMeta();return}
    const k=t.dataset.c;if(!k)return;const v=+t.value;
    if(k==="fade"){c.fade=v;const em=t.parentElement.querySelector("em");if(em)em.textContent=v.toFixed(1)+" s"}
    else if(k==="vol"){st.padVol=v;applyGlobalMix()}
    else if(k==="dvol"){drumCfg().vol=v;if(E.ctx)drumBus()}
    else if(k==="mvol"){st.metroVol=v}
    saveMeta()}};
$("#padMode").addEventListener("click",e=>PadMode.click(e));
$("#padMode").addEventListener("pointerup",e=>{const k=e.target.closest("[data-dstyle]");if(!k)return;e.preventDefault();PadMode.setStyle(k.dataset.dstyle)});
$("#padMode").addEventListener("pointerdown",e=>{const b=e.target.closest("[data-drum]");if(!b||PadMode.edit)return;e.preventDefault();drumHit(+b.dataset.drum,1)});
$("#padMode").addEventListener("input",e=>PadMode.input(e));
$("#padMode").addEventListener("change",e=>{if(e.target.id==="pmBpm")e.target.value=Metro.bpm});
window.pmChordUpd=()=>{if(!PadMode.isOpen)return;const ch=$("#pmCh"),bb=padBase();if(ch&&bb&&E.padDeg!=null)ch.textContent="acorde "+chordLabel(bb,E.padDeg)};
$("#padMode").addEventListener("toggle",e=>{if(e.target.matches(".pm-adj"))PadMode.adjOpen=e.target.open},true);
$("#pmPadFiles").addEventListener("change",async e=>{const fl=[...e.target.files];e.target.value="";if(fl.length){await importMinePads(fl);PadMode.render()}});
$("#pmDrumFile").addEventListener("change",e=>{const f=e.target.files[0],i=+e.target.dataset.i;e.target.value="";drumImport(i,f)});
$("#bPadMode").onclick=()=>PadMode.open();
document.addEventListener("keydown",e=>{if(!PadMode.isOpen)return;if(e.key==="Escape")return PadMode.close();if(e.target.matches("input,select,textarea"))return;
  const k=e.key.toLowerCase(),stop=()=>{e.preventDefault();e.stopImmediatePropagation()};let i="qwertyuiop[]".indexOf(k);if(i>=0){stop();return padSetKey(i)}
  i="zxcvbnm,./".indexOf(k);if(i>=0){stop();return drumHit(i,1)}if(e.key===" "){stop();Metro.toggle()}},true);
PadMode.beatLoop();

/* ================= Menu principal (dock) e folha "Mais" ================= */
const MORE_ROWS=[["imp", "Importar música", "Pacote .zip, faixas soltas ou só o MP3", "M11 4h2v8.2l3.3-3.3 1.4 1.4L12 16l-5.7-5.7 1.4-1.4 3.3 3.3zM5 18h14v2H5z"], ["sala", "Sala do ministério", "A equipe acompanha ao vivo o que o líder toca", "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7 0a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM3 19c0-3 3-5 6-5s6 2 6 5zm13 0c0-1.6-.6-3-1.7-4 2.6.1 5.7 1.5 5.7 4z"], ["conta", "Minha conta", "Entre para guardar o repertório na nuvem", "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 8c0-3.3 3.6-6 8-6s8 2.7 8 6z"], ["aj", "Ajustes da música", "Tom, andamento, partes, cifra e click", "M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4zM13 15a3 3 0 1 1 0-6 3 3 0 0 1 0 6z"], ["bless", "Abençoar o projeto", "Oferta voluntária por Pix para manter o app grátis", "M12 21s-7-4.4-9.3-9A5 5 0 0 1 12 6a5 5 0 0 1 9.3 6c-2.3 4.6-9.3 9-9.3 9z"], ["help", "Como usar", "O que cada botão do menu faz", "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 16h-2v-2h2zm2-7.3c-.6.8-1.6 1.2-2 2v.8h-2v-1c0-1.6 1.5-2.2 2-2.8.5-.6.3-1.7-1-1.7-1 0-1.5.7-1.6 1.4L8.5 9C8.8 7.3 10.2 6 12.1 6c2.6 0 3.9 2.6 2.9 4.7z"], ["web", "Conhecer o VS", "Página de apresentação do DDS MultiTrack", "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-2.9a15 15 0 0 0-1.4-3.6A8 8 0 0 1 18.9 8zM12 4c.8 1.1 1.5 2.5 1.9 4h-3.8c.4-1.5 1.1-2.9 1.9-4zM4.3 14a8 8 0 0 1 0-4h3.4a16 16 0 0 0 0 4zm.8 2h2.9c.3 1.3.8 2.5 1.4 3.6A8 8 0 0 1 5.1 16zM8 8H5.1a8 8 0 0 1 4.3-3.6C8.8 5.5 8.3 6.7 8 8zm4 12c-.8-1.1-1.5-2.5-1.9-4h3.8c-.4 1.5-1.1 2.9-1.9 4zm2.3-6H9.7a14 14 0 0 1 0-4h4.6a14 14 0 0 1 0 4zm.3 5.6c.6-1.1 1.1-2.3 1.4-3.6h2.9a8 8 0 0 1-4.3 3.6zm1.7-5.6a16 16 0 0 0 0-4h3.4a8 8 0 0 1 0 4z"]];
const Dock={
  go(k){const more=$("#more");if(k==="mais"){this.openMore();return}more.hidden=true;
    if(k==="palco"){if(PadMode.isOpen)PadMode.close();if(!Stage.isOpen)Stage.open();return this.mark()}
    if(k==="pad"){if(Stage.isOpen)Stage.close();if(!PadMode.isOpen)PadMode.open();return this.mark()}
    if(Stage.isOpen)Stage.close();if(PadMode.isOpen)PadMode.close();
    S.tab=k==="set"?"set":"tracks";if(k==="set")S.side="set";renderSide();scrollTo({top:0,behavior:"smooth"});if(S.tab==="tracks")requestAnimationFrame(drawArr);this.mark()},
  cur(){if(!$("#more").hidden)return"mais";if(Stage.isOpen)return"palco";if(PadMode.isOpen)return"pad";return S.tab==="set"?"set":S.tab==="cfg"?"mais":"tocar"},
  mark(){const c=this.cur();document.querySelectorAll("#dock button").forEach(b=>{b.classList.toggle("on",b.dataset.go===c);b.setAttribute("aria-current",b.dataset.go===c?"page":"false")});
    const lv=$("#dockLive");if(lv)lv.hidden=!(typeof Live!=="undefined"&&Live.cur)},
  openMore(){const user=typeof Sync!=="undefined"&&Sync.user,live=typeof Live!=="undefined"&&Live.cur;
    $("#moreList").innerHTML=MORE_ROWS.map(([k,t,d,ic])=>{let tt=t,dd=d,tag="";
      if(k==="conta"&&user){tt="Minha conta";dd=(Sync.user.email||"Conectado")+" · repertório sincronizado"}
      if(k==="sala"&&live){dd="Você está na sala "+esc(Live.cur.nome||"")+(Live.papel==="lider"?" como líder":"");tag='<span class="tag">ao vivo</span>'}
      if(k==="aj"&&!curSong())return"";
      return`<button data-more="${k}"><span class="ic"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ic}"/></svg></span><span><b>${esc(tt)}</b><small>${dd}</small></span>${tag}</button>`}).join("");
    $("#ano2").textContent=new Date().getFullYear();$("#more").hidden=false;this.mark()},
  more(k){$("#more").hidden=true;
    if(k==="imp"){if(Stage.isOpen)Stage.close();if(PadMode.isOpen)PadMode.close();$("#bImport").click()}
    else if(k==="sala")$("#bSala").click();
    else if(k==="conta")openAccount();
    else if(k==="aj"){if(Stage.isOpen)Stage.close();if(PadMode.isOpen)PadMode.close();S.tab="cfg";S.side="cfg";renderSide();scrollTo({top:0,behavior:"smooth"})}
    else if(k==="bless")openBless();
    else if(k==="help")$("#tour").hidden=false;
    else if(k==="web")location.href="../";
    this.mark()}};
$("#dock").addEventListener("click",e=>{const b=e.target.closest("button[data-go]");if(b)Dock.go(b.dataset.go)});
$("#more").addEventListener("click",e=>{if(e.target===$("#more")||e.target.closest("[data-moreclose]")){$("#more").hidden=true;return Dock.mark()}const b=e.target.closest("[data-more]");if(b)Dock.more(b.dataset.more)});
$("#tour").addEventListener("click",e=>{if(e.target===$("#tour")||e.target.closest("[data-tourok]")){$("#tour").hidden=true;try{localStorage.setItem("ddsmt-tour","1")}catch(x){}}});
document.addEventListener("keydown",e=>{if(e.key==="Escape"){if(!$("#more").hidden){$("#more").hidden=true;Dock.mark()}if(!$("#tour").hidden)$("#tour").hidden=true}});
/* mantém o menu em dia quando as telas abrem ou fecham por outros caminhos */
["open","close"].forEach(fn=>{const s0=Stage[fn].bind(Stage);Stage[fn]=function(...x){const r=s0(...x);Dock.mark();return r};const p0=PadMode[fn].bind(PadMode);PadMode[fn]=function(...x){const r=p0(...x);Dock.mark();return r}});
const _renderSideDock=renderSide;renderSide=function(...x){const r=_renderSideDock(...x);Dock.mark();return r};
setInterval(()=>Dock.mark(),2000);
try{if(!localStorage.getItem("ddsmt-tour"))setTimeout(()=>{if($("#imp").hidden&&$("#follow").hidden)$("#tour").hidden=false},1200)}catch(e){}
Dock.mark();

