
const WALK=75;            // metros por minuto a pé
const MAXWALK=800;        // distância máxima até o ponto
const TRANSFER=300;       // caminhada máxima na baldeação
function distM(a,b){const R=6371e3,r=Math.PI/180,x=(b[0]-a[0])*r,y=(b[1]-a[1])*r;const h=Math.sin(x/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(y/2)**2;return 2*R*Math.asin(Math.sqrt(h))}
function splitQ(s){const o=[];let c='',q=false;for(let i=0;i<s.length;i++){const ch=s[i];if(q){if(ch==='"'){if(s[i+1]==='"'){c+='"';i++}else q=false}else c+=ch}else if(ch==='"')q=true;else if(ch===','){o.push(c);c=''}else c+=ch}o.push(c);return o}
function eachRow(text,cb){
  if(!text)return;
  if(text.charCodeAt(0)===0xFEFF)text=text.slice(1);
  let p=0,H=null;const n=text.length;
  while(p<n){let e=text.indexOf('\n',p);if(e<0)e=n;let l=text.slice(p,e);p=e+1;
    if(l.endsWith('\r'))l=l.slice(0,-1);if(!l)continue;
    const f=l.indexOf('"')<0?l.split(','):splitQ(l);
    if(!H){H={};f.forEach((k,i)=>H[k.trim()]=i);continue}
    cb(f,H);}
}
const hms=s=>{if(!s)return NaN;const a=s.trim().split(':');return a.length<2?NaN:(+a[0])*60+(+a[1])+(+(a[2]||0))/60};

// files = {'stops.txt': texto, ...}  →  dados compactos
function buildData(files){
  const stops=[],sIdx=new Map();
  eachRow(files['stops.txt'],(f,H)=>{const lt=(f[H.location_type]||'').trim();if(lt&&lt!=='0')return;
    const lat=+f[H.stop_lat],lng=+f[H.stop_lon];if(!isFinite(lat)||!isFinite(lng)||!lat)return;
    sIdx.set(f[H.stop_id],stops.length);stops.push([(f[H.stop_name]||'Ponto').trim(),lat,lng])});
  const routes=[],rIdx=new Map();
  eachRow(files['routes.txt'],(f,H)=>{rIdx.set(f[H.route_id],routes.length);
    routes.push([(f[H.route_short_name]||'').trim(),(f[H.route_long_name]||'').trim(),(f[H.route_color]||'').trim()])});
  const pats=[],key=new Map(),chosen=new Map(),tripPat=new Map();
  eachRow(files['trips.txt'],(f,H)=>{const r=rIdx.get(f[H.route_id]);if(r==null)return;
    const k=f[H.route_id]+'|'+(f[H.direction_id]||'')+'|'+(f[H.shape_id]||f[H.trip_headsign]||'');
    let pi=key.get(k);
    if(pi==null){pi=pats.length;key.set(k,pi);pats.push({r,h:(f[H.trip_headsign]||'').trim(),s:[],t:[],f:[]});chosen.set(f[H.trip_id],pi)}
    tripPat.set(f[H.trip_id],pi)});
  const tmp=[];
  eachRow(files['stop_times.txt'],(f,H)=>{const pi=chosen.get(f[H.trip_id]);if(pi==null)return;
    const si=sIdx.get(f[H.stop_id]);if(si==null)return;
    (tmp[pi]||(tmp[pi]=[])).push([+f[H.stop_sequence],si,hms(f[H.arrival_time]||f[H.departure_time])])});
  eachRow(files['frequencies.txt'],(f,H)=>{const pi=tripPat.get(f[H.trip_id]);if(pi==null)return;
    const P=pats[pi];if(P.f.length<48)P.f.push([Math.round(hms(f[H.start_time])),Math.round(hms(f[H.end_time])),Math.max(1,Math.round(+f[H.headway_secs]/60))])});
  const out=[];
  pats.forEach((P,pi)=>{const a=tmp[pi];if(!a||a.length<2)return;a.sort((x,y)=>x[0]-y[0]);
    P.s=a.map(x=>x[1]);
    const t0=a[0][2];let ok=a.every(x=>isFinite(x[2]))&&a[a.length-1][2]>t0;
    if(ok)P.t=a.map(x=>Math.round((x[2]-t0)*10)/10);
    else{let c=0;P.t=[0];for(let i=1;i<P.s.length;i++){c+=distM(stops[P.s[i-1]].slice(1),stops[P.s[i]].slice(1))*1.25/300;P.t.push(Math.round(c*10)/10)}} // 18 km/h
    out.push(P)});
  return{v:2,made:Date.now(),stops,routes,pats:out};
}

// Índices em memória
let D=null,SP=null,GRID=null;
const CELL=0.005;
function index(data){
  D=data;SP=D.stops.map(()=>[]);GRID=new Map();
  D.pats.forEach((P,p)=>P.s.forEach((s,pos)=>SP[s].push([p,pos])));
  D.stops.forEach((s,i)=>{const k=Math.floor(s[1]/CELL)+','+Math.floor(s[2]/CELL);(GRID.get(k)||GRID.set(k,[]).get(k)).push(i)});
}
function near(pt,r){const a=Math.floor(pt[0]/CELL),b=Math.floor(pt[1]/CELL),n=Math.ceil(r/500)+1,o=[];
  for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++){const c=GRID.get((a+i)+','+(b+j));if(c)for(const s of c){if(!SP[s].length)continue;const d=distM(pt,D.stops[s].slice(1));if(d<=r)o.push({i:s,d})}}
  return o.sort((x,y)=>x.d-y.d)}
function headway(P,now){for(const [a,b,h] of P.f){if((now>=a&&now<b)||(now+1440>=a&&now+1440<b))return h}return P.f.length?30:15}

// Planeja rotas: direto ou com 1 baldeação
function plan(O,Dst,now){
  const oS=near(O,MAXWALK).slice(0,60),dS=near(Dst,MAXWALK).slice(0,60);
  const reach=new Map();
  for(const x of dS)for(const [p,pos] of SP[x.i])(reach.get(p)||reach.set(p,[]).get(p)).push({pos,d:x.d,i:x.i});
  const best=new Map(),tcache=new Map();
  const add=(legs,tot,w1,w2)=>{const k=legs.map(l=>D.routes[D.pats[l.p].r][0]).join('>');const c=best.get(k);if(!c||c.tot>tot)best.set(k,{legs,tot,w1,w2})};
  const tr=s=>{let v=tcache.get(s);if(!v){v=near(D.stops[s].slice(1),TRANSFER).slice(0,12);tcache.set(s,v)}return v};
  for(const o of oS)for(const [p,i] of SP[o.i]){
    const P=D.pats[p],w1=o.d/WALK,wt1=headway(P,now)/2;
    const rr=reach.get(p);
    if(rr)for(const x of rr)if(x.pos>i)add([{p,a:i,b:x.pos}],w1+wt1+(P.t[x.pos]-P.t[i])+x.d/WALK,o.d,x.d);
    for(let k=i+1;k<P.s.length;k++){const r1=P.t[k]-P.t[i];if(r1>100)break;
      for(const t of tr(P.s[k]))for(const [q,m] of SP[t.i]){const Q=D.pats[q];if(Q.r===P.r)continue;const rq=reach.get(q);if(!rq)continue;
        for(const x of rq)if(x.pos>m)add([{p,a:i,b:k},{p:q,a:m,b:x.pos,tw:t.d}],w1+wt1+r1+t.d/WALK+headway(Q,now)/2+(Q.t[x.pos]-Q.t[m])+x.d/WALK+5,o.d,x.d)}}
  }
  const res=[...best.values()].sort((a,b)=>a.tot-b.tot);
  const dw=distM(O,Dst)*1.3;
  if(dw<2000)res.push({legs:[],tot:dw/WALK,w1:dw,w2:0});
  res.sort((a,b)=>a.tot-b.tot);
  // remove opções muito piores que a melhor
  const min=res.length?res[0].tot:0;
  return res.filter(r=>r.tot<=min*2+10).slice(0,6);
}
if(typeof module!=='undefined')module.exports={buildData};
