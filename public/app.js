let cat='ram',data=[];
const $=id=>document.getElementById(id);
const labels={suspicious:'Too cheap?',good:'Good deal',fair:'Fair',overpriced:'Overpriced',unknown:'No ref',legacy:'Old part'};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const pct=r=>{const p=Math.round((r-1)*100);return (p>0?'▲ +':p<0?'▼ ':'■ ')+p+'%'};
const cls=r=>r<0.98?'up':r>1.02?'down':'flat';
function ts(v){if(!v)return null;const d=new Date(isNaN(v)?v:Number(v));return isNaN(d)?null:d}
function ago(d){const m=(Date.now()-d)/60000;
  if(m<60)return Math.max(1,Math.round(m))+'m ago';if(m<1440)return Math.round(m/60)+'h ago';
  const days=Math.round(m/1440);return days<30?days+'d ago':d.toLocaleDateString()}
let fetchedAt=0,loading=false;
async function load(force,merge){
  merge=merge||force;loading=true;
  $('status').textContent='FETCHING FEED… (first load ~30s)';
  if(!(merge&&data.length))$('list').innerHTML='<div class="skeleton"></div>'.repeat(5);
  const q=new URLSearchParams({category:cat});
  if($('rate').value)q.set('rate',$('rate').value);if(force)q.set('refresh',1);
  try{
    const j=await (await fetch('/api/offers?'+q)).json();
    if(j.error){$('status').textContent='ERROR';$('list').innerHTML=`<p class="empty">Error: ${esc(j.error)}</p>`;return}
    const had=data.length>0;rate=j.rate;$('rate').value=j.rate;data=j.offers;fetchedAt=j.fetchedAt;
    $('status').textContent=`LIVE · ${data.length} LISTINGS · ${new Date(j.fetchedAt).toLocaleTimeString()}`;
    render(!!merge&&had);onData();afterLoad();
  }catch(e){$('status').textContent='OFFLINE';$('list').innerHTML=`<p class="empty">Error: ${esc(e.message)}</p>`}
  finally{loading=false}
}
function stats(){
  const k=data.filter(o=>o.ratio!=null&&o.verdict!=='legacy'),g=data.filter(o=>o.verdict==='good');
  $('s1').textContent=data.length;$('s1b').textContent=`${data.filter(o=>o.verdict==='unknown').length} unpriced`;
  $('s2').textContent=g.length;$('s2b').textContent=`${data.filter(o=>o.verdict==='suspicious').length} flagged too cheap`;
  const best=[...k].filter(o=>o.verdict==='good').sort((a,b)=>a.ratio-b.ratio)[0];
  $('s3').textContent=best?pct(best.ratio):'–';$('s3b').textContent=best?best.title:'no good deals yet';
  const avg=k.length?k.reduce((a,o)=>a+o.ratio,0)/k.length:null;
  $('s4').textContent=avg?pct(avg):'–';$('s4b').textContent=`${k.length} priced vs MSRP`;
  const t=data.filter(o=>o.ratio!=null).sort((a,b)=>a.priceUSD-b.priceUSD).slice(0,40);
  const html=t.map(o=>`<span>${esc(o.refName)} <b>$${o.priceUSD}</b> <em class="${cls(o.ratio)}" style="font-style:normal">${pct(o.ratio)}</em></span>`).join('');
  $('ticker').innerHTML=html?html+html:'No priced listings yet';
}
const LS={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}}};
const seen=new Set(JSON.parse(LS.get('seen')||'[]'));
const persistSeen=()=>{LS.set('seen',JSON.stringify([...seen].slice(-3000)));titleBadge()};
function ageTag(v){
  const d=ts(v);if(!d)return '';
  const days=Math.floor((Date.now()-d)/864e5);
  return days>=60?`<span class="agetag vold" title="Posted ${days} days ago">VERY OLD</span>`:days>=30?`<span class="agetag old" title="Posted ${days} days ago">OLD</span>`:'';
}
let newClearedAt=Number(LS.get('newClearedAt'))||0;
const isNew=o=>!!o.firstSeen&&o.firstSeen>newClearedAt&&Date.now()-o.firstSeen<48*36e5&&!seen.has(o.id);
const BASE_TITLE=document.title;   /* tab title shows how many NEW listings you haven't looked at yet, e.g. (3) PART//TRACKER */
function titleBadge(){const n=data.filter(isNew).length;document.title=n?`(${n}) ${BASE_TITLE}`:BASE_TITLE}
function risk(o){
  if(o.ratio==null||o.verdict==='legacy')return null;
  let r=o.ratio<.35?60:o.ratio<.5?45:o.ratio<.65?25:o.ratio<.8?10:0;
  const dt=ts(o.createdAt);if(r&&dt&&Date.now()-dt<3*36e5)r+=10;
  if(r&&!o.image)r+=10;if(r&&o.wasDZD&&o.priceDZD<o.wasDZD*.6)r+=10;if(r&&o.priceUSD<15)r+=10;
  return Math.min(100,r);
}
function gauge(sc){
  const a=(180-sc*1.8)*Math.PI/180,x=35+22*Math.cos(a),y=34-22*Math.sin(a);
  const lbl=sc>=75?'SKETCHY':sc>=50?'RISKY':sc>=25?'CAUTION':'SAFE';
  return `<span class="risk" title="Scam risk ${sc}/100"><svg viewBox="0 0 70 40"><defs><linearGradient id="rg"><stop offset="0" stop-color="#39ff88"/><stop offset=".5" stop-color="#ffb703"/><stop offset="1" stop-color="#ff2bd6"/></linearGradient></defs><path d="M7 34A28 28 0 0 1 63 34" fill="none" stroke="url(#rg)" stroke-width="6" stroke-linecap="round"/><line x1="35" y1="34" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/><circle cx="35" cy="34" r="3.5" fill="#fff"/></svg><b style="color:${sc>=50?'var(--pink)':'var(--amber)'}">${lbl} ${sc}</b></span>`;
}
function spark(pts,w,hh,col){
  if(!pts||pts.length<2)return '';
  const v=pts.map(p=>p[1]),mn=Math.min(...v),mx=Math.max(...v),rg=(mx-mn)||1;
  const d=v.map((y,i)=>`${(i/(v.length-1)*w).toFixed(1)},${(hh-2-(y-mn)/rg*(hh-4)).toFixed(1)}`).join(' ');
  return `<svg class="spark" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}" preserveAspectRatio="none" style="color:${col}"><polyline points="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" style="vector-effect:non-scaling-stroke"/></svg>`;
}
function cardHTML(o){
  const dt=ts(o.createdAt);
  const img=o.image?`<img class="thumb" loading="lazy" referrerpolicy="no-referrer" src="${esc(o.image)}" alt="" onerror="this.outerHTML='<div class=&quot;thumb noimg&quot;>NO IMG</div>'">`:'<div class="thumb noimg">NO IMG</div>';
  const w=o.ratio!=null?Math.min(100,o.ratio/1.5*100):0;
  const ref=o.refUSD?`<span class="delta ${cls(o.ratio)}">${pct(o.ratio)}</span><div class="gauge"><i style="width:${w}%"></i><u></u></div>${o.verdict==='legacy'?'launch ':'ref '}${esc(o.refName)} · $${o.refUSD}`:'<span class="mute">no reference price</span>';
  const was=o.wasDZD?`<span class="${o.wasDZD>o.priceDZD?'up':'down'}">${o.wasDZD>o.priceDZD?'▼ from':'▲ from'} $${(o.wasDZD/rate).toFixed(0)}</span>`:'';
  const sp=o.prices?spark(o.prices,56,16,o.prices[o.prices.length-1][1]<=o.prices[0][1]?'var(--green)':'var(--red)'):'';
  const rk=o.verdict==='suspicious'?risk(o):null;
  const flag=rk!=null?gauge(rk):`<span class="badge">${labels[o.verdict]}</span>`;
  return `${img}<div class="body">
    <div class="top"><a class="title" href="${esc(o.url)}" target="_blank" rel="noopener">${esc(o.title)}</a><span class="tr">${ageTag(o.createdAt)}${isNew(o)?'<span class="newtag">NEW</span>':''}<button class="pin" data-id="${esc(o.id)}" title="Compare">⇄</button><button class="star" data-id="${esc(o.id)}" title="Save to tracker">☆</button>${flag}</span></div>
    <div class="meta"><span>${esc(o.city||'')}</span>${dt?`<span title="${dt.toLocaleString()}">⏱ ${ago(dt)}</span>`:''}${was}${sp}</div>
    <div class="row"><div><span class="price">$${o.priceUSD}</span><span class="dza">${o.priceDZD.toLocaleString()} DA</span></div><div class="ref">${ref}</div></div></div>`;
}
/* merge the new list into the existing cards */
function sync(d,animate){
  const list=$('list');
  [...list.children].forEach(n=>{if(!n.dataset.id)n.remove()});
  const have=new Map([...list.children].filter(n=>!n.classList.contains('leave')).map(n=>[n.dataset.id,n]));
  const keep=new Set(d.map(o=>o.id));
  have.forEach((n,id)=>{if(keep.has(id))return;
    if(animate){n.classList.add('leave');n.addEventListener('animationend',()=>n.remove(),{once:true});setTimeout(()=>n.remove(),900)}else n.remove()});
  let newGood=false;
  d.forEach(o=>{
    const sig=JSON.stringify([o.priceDZD,o.priceUSD,o.verdict,o.ratio,o.title,o.image,o.wasDZD,o.createdAt,isNew(o),(o.prices||[]).length]);
    let n=have.get(o.id);
    if(!n){n=document.createElement('div');n.dataset.id=o.id;
      if(animate){n.classList.add('enter');n.addEventListener('animationend',()=>n.classList.remove('enter'),{once:true});if(o.verdict==='good')newGood=true}}
    if(n._sig!==sig){n._sig=sig;n.innerHTML=cardHTML(o)}
    n.className=n.className.replace(/\b(good|suspicious|fair|overpriced|legacy|unknown|hit)\b/g,'').replace(/^\s*(card)?/,'card ')+' '+o.verdict+(watchHit(o)?' hit':'');
    list.appendChild(n);if(isNew(o))io.observe(n);
  });
  if(newGood)SFX.chirp();
  markStars();markPins();
}

const norm=t=>String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();

/* Background starts here. Entirely AI generated i'm not ashamed to admit */

function render(animate){
  stats();
  const s=$('sort').value,f=$('filter').value;
  $('list').classList.toggle('noimgs',!$('imgs').checked);
  const unit=$('punit').value,lo=parseFloat($('pmin').value),hi=parseFloat($('pmax').value);
  const words=norm($('q').value).split(/\s+/).filter(Boolean);
  const d=data.filter(o=>{
    if(words.length){const hay=norm([o.title,o.city,o.refName].join(' '));if(!words.every(w=>hay.includes(w)))return false}
    if(f!=='all'&&!(f==='known'?o.verdict!=='unknown':o.verdict===f))return false;
    const p=unit==='DA'?o.priceDZD:o.priceUSD;
    return !((!isNaN(lo)&&p<lo)||(!isNaN(hi)&&p>hi));
  });
  d.sort((a,b)=>s==='usd'?a.priceUSD-b.priceUSD:s==='new'?(ts(b.createdAt)||0)-(ts(a.createdAt)||0):(a.ratio??99)-(b.ratio??99));
  sync(d,animate===true);renderMovers();
  titleBadge();
  $('empty').hidden=d.length>0;$('empty').textContent=words.length?`NO SIGNAL \u2014 nothing matches \u201c${$('q').value.trim()}\u201d.`:'NO SIGNAL \u2014 nothing matches.';
}
(async()=>{
  const cats=await (await fetch('/api/categories')).json();
  $('tabs').innerHTML=cats.map(c=>`<button data-c="${c}" class="${c===cat?'on':''}">${c.toUpperCase()}</button>`).join('');
  $('tabs').onclick=e=>{const c=e.target.dataset.c;if(!c)return;cat=c;data=[];{const L=$('list');L.classList.remove('glitch');void L.offsetWidth;L.classList.add('glitch')}
    [...$('tabs').children].forEach(b=>b.classList.toggle('on',b.dataset.c===c));load()};
  ['sort','filter','imgs','punit'].forEach(i=>$(i).onchange=render);['pmin','pmax','q'].forEach(i=>$(i).oninput=render);
  addEventListener('keydown',e=>{   /* / focuses search, Esc clears it */
    const t=e.target,typing=t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if(e.key==='/'&&!typing&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();$('q').focus();$('q').select()}
    else if(e.key==='Escape'&&t===$('q')){if($('q').value){$('q').value='';render()}else $('q').blur()}
  });
  $('refresh').onclick=async()=>{SFX.refresh();const b=$('refresh');b.classList.add('spin','ping');setTimeout(()=>b.classList.remove('ping'),700);checkSaved();await load(true);b.classList.remove('spin')};$('rate').onchange=()=>load();
  load();
})();


(function(){
  const cv=document.getElementById('bg'),c=cv.getContext('2d');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DN={mode:'cycle',cycleSeconds:180,startHour:18};   
  fetch('/api/ui').then(r=>r.json()).then(j=>Object.assign(DN,j.dayNight||{})).catch(()=>{});
  const hex=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16));
  const KF=[
    {h:0, c:['#04010d','#090421','#14083a','#3a0e66'],s:['#f2fbff','#7ad7ff','#6b5cff'],st:1,lift:-1.05},
    {h:6, c:['#1a0a4a','#5a2480','#c43a9f','#ff9a5a'],s:['#ffe9a0','#ff9a5a','#ff2bd6'],st:.3,lift:.05},
    {h:12,c:['#2a1a7a','#5a2bb0','#c44ad0','#ff9be0'],s:['#fff6b0','#ffb703','#ff6a3d'],st:0,lift:.85},
    {h:18,c:['#04010d','#1a0838','#5a1070','#c4189f'],s:['#ffe14d','#ff5fa2','#a020f0'],st:.5,lift:0},
    {h:24,c:['#04010d','#090421','#14083a','#3a0e66'],s:['#f2fbff','#7ad7ff','#6b5cff'],st:1,lift:-1.05}
  ].map(k=>({h:k.h,c:k.c.map(hex),s:k.s.map(hex),st:k.st,lift:k.lift}));
  const mix=(a,b,f)=>a.map((v,i)=>Math.round(v+(b[i]-v)*f));
  const rgb=a=>`rgb(${a[0]},${a[1]},${a[2]})`;
  function skyAt(h){
    let i=0;while(i<KF.length-2&&h>=KF[i+1].h)i++;
    const A=KF[i],B=KF[i+1];let f=(h-A.h)/(B.h-A.h);f=f*f*(3-2*f);
    return{c:A.c.map((x,n)=>mix(x,B.c[n],f)),s:A.s.map((x,n)=>mix(x,B.s[n],f)),st:A.st+(B.st-A.st)*f,lift:A.lift+(B.lift-A.lift)*f};
  }
  function hourNow(){
    if(DN.mode==='realtime'){const d=new Date();return d.getHours()+d.getMinutes()/60+d.getSeconds()/3600}
    const cs=Math.max(5,Number(DN.cycleSeconds)||180);
    return ((Number(DN.startHour??18))+performance.now()/1000/cs*24)%24;
  }
  let W,H,hz,k,fore,starsC,vg,sp,D,q,Nv,R,off=0,last=0;
  const rnd=seed=>()=>(seed=(seed*16807)%2147483647)/2147483647;
  function layer(){const l=document.createElement('canvas');l.width=cv.width;l.height=cv.height;const g=l.getContext('2d');g.scale(k,k);return[l,g]}
  function build(){
    const dpr=Math.min(devicePixelRatio||1,1.5);
    W=innerWidth;H=innerHeight;hz=Math.round(H*.6);
    sp=W/16*.75;D=H-hz;Nv=28;q=1/(1-.4*sp/D);R=Math.min(W,H)*.2;
    cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);k=cv.width/W;
    let g;[starsC,g]=layer();
    const r=rnd(42);
    for(let i=0;i<150;i++){const x=r()*W,y=r()*hz*.75,a=(.25+r()*.75)*(1-y/(hz*.85));g.fillStyle=`rgba(255,255,255,${a})`;const z=r()<.1?2:1;g.fillRect(x,y,z,z)}
    let s;[fore,s]=layer();
    function mount(seed,amp,fill,edge){
      const q2=rnd(seed),n=28,p=[];
      for(let i=0;i<=n;i++)p.push([i/n*W,hz-(.15+q2()*.85)*amp*(.45+.55*Math.abs(Math.sin(i*.8+seed)))]);
      s.beginPath();s.moveTo(0,hz+2);p.forEach(a=>s.lineTo(a[0],a[1]));s.lineTo(W,hz+2);s.closePath();s.fillStyle=fill;s.fill();
      s.beginPath();p.forEach((a,i)=>i?s.lineTo(a[0],a[1]):s.moveTo(a[0],a[1]));s.strokeStyle=edge;s.lineWidth=1.5;s.stroke();
    }
    mount(7,H*.1,'#1a0733','rgba(255,43,214,.55)');
    mount(19,H*.065,'#10041f','rgba(0,240,255,.6)');
    const fl=s.createLinearGradient(0,hz,0,H);fl.addColorStop(0,'#1c0640');fl.addColorStop(1,'#0b0618');
    s.fillStyle=fl;s.fillRect(0,hz,W,H-hz);
    const hg=s.createLinearGradient(0,hz-26,0,hz+26);
    hg.addColorStop(0,'rgba(255,43,214,0)');hg.addColorStop(.5,'rgba(255,90,230,.65)');hg.addColorStop(1,'rgba(255,43,214,0)');
    s.fillStyle=hg;s.fillRect(0,hz-26,W,52);
    vg=c.createLinearGradient(0,hz,0,H);
    vg.addColorStop(0,'rgba(255,43,214,0)');vg.addColorStop(.35,'rgba(255,43,214,.2)');vg.addColorStop(.7,'rgba(255,43,214,.65)');vg.addColorStop(1,'rgba(255,43,214,.9)');
  }
  
  let ss=null,ssNext=performance.now()+3000+Math.random()*6000;
  const rr=(a,b)=>a+Math.random()*(b-a);
  function spawnStar(){const T=performance.now(),dir=Math.random()<.5?1:-1;
    ss={t0:T,dur:rr(750,1100),x:rr(.15,.85)*W,y:rr(.03,.34)*hz,vx:dir*rr(650,950),vy:rr(240,420)}}
  function drawShoot(T){
    if(!ss)return;const age=(T-ss.t0)/1000,p=age*1000/ss.dur;
    if(p>=1){ss=null;ssNext=T+rr(7000,20000);return}
    const hx=ss.x+ss.vx*age,hy=ss.y+ss.vy*age,tx=hx-ss.vx*.17,ty=hy-ss.vy*.17,a=Math.sin(Math.PI*Math.min(1,p));
    const g=c.createLinearGradient(hx,hy,tx,ty);g.addColorStop(0,`rgba(255,255,255,${a})`);g.addColorStop(.3,`rgba(160,230,255,${a*.6})`);g.addColorStop(1,'rgba(255,43,214,0)');
    c.strokeStyle=g;c.lineWidth=2;c.lineCap='round';c.beginPath();c.moveTo(hx,hy);c.lineTo(tx,ty);c.stroke();
    c.fillStyle=`rgba(255,255,255,${a})`;c.shadowColor='#7ad7ff';c.shadowBlur=10;c.beginPath();c.arc(hx,hy,1.8,0,6.2832);c.fill();c.shadowBlur=0;
  }
  function palm(x,base,h,lean,T,seed){
    const sw=reduce?0:Math.sin(T/1700+seed*1.7),tx=x+lean+sw*h*.012,ty=base-h,cx=x+lean*.15,cy=base-h*.55,w0=h*.04,w1=h*.016,rot=sw*.045;
    c.fillStyle='#06020e';
    c.beginPath();c.moveTo(x-w0,base);c.quadraticCurveTo(cx-w0*.7,cy,tx-w1,ty);c.lineTo(tx+w1,ty);c.quadraticCurveTo(cx+w0*.7,cy,x+w0,base);c.closePath();c.fill();
    const n=9,L=h*.44;
    for(let i=0;i<n;i++){
      const a=-Math.PI*.96+(i/(n-1))*Math.PI*.92+rot,dx=Math.cos(a),dy=Math.sin(a),len=L*(.82+.18*Math.sin(i*2.3+seed));
      const kx=tx+dx*len*.55,ky=ty+dy*len*.75-len*.18,ex=tx+dx*len,ey=ty+dy*len*.5+len*.22;
      c.beginPath();c.moveTo(tx,ty);c.quadraticCurveTo(kx,ky,ex,ey);c.quadraticCurveTo(kx,ky+len*.17,tx,ty);c.fill();
      c.strokeStyle='rgba(255,70,220,.5)';c.lineWidth=1;c.beginPath();c.moveTo(tx,ty);c.quadraticCurveTo(kx,ky,ex,ey);c.stroke();
    }
    c.beginPath();c.arc(tx,ty+w1*1.5,w1*1.6,0,6.2832);c.fill();
  }
  function drawPalms(T){
    const u=Math.min(H,W*.85);
    [[.035,.30,-.02,1],[.088,.2,.016,2],[.965,.31,.02,3],[.912,.19,-.016,4]].forEach(([fx,fh,ln,sd])=>{const h=u*fh;palm(W*fx,hz+h*.06,h,ln*u,T,sd)});
  }
  window.BG={star:spawnStar};
  function frame(){
    const T=performance.now(),S=skyAt(hourNow());
    if(!reduce){if(!ss&&T>ssNext&&S.st>.35)spawnStar()}
    c.setTransform(k,0,0,k,0,0);
    const sky=c.createLinearGradient(0,0,0,hz);
    [0,.5,.82,1].forEach((p,i)=>sky.addColorStop(p,rgb(S.c[i])));
    c.fillStyle=sky;c.fillRect(0,0,W,hz+2);
    if(S.st>.01){c.globalAlpha=S.st;c.drawImage(starsC,0,0,W,H);c.globalAlpha=1}
    const cx=W/2,cy=hz-R*.1-S.lift*R;
    if(cy-R<hz){
      const ga=.4*Math.max(0,Math.min(1,(S.lift+.9)/.9)),m=S.s[1];
      const glow=c.createRadialGradient(cx,cy,R*.7,cx,cy,R*2.4);
      glow.addColorStop(0,`rgba(${m[0]},${m[1]},${m[2]},${ga})`);glow.addColorStop(1,`rgba(${m[0]},${m[1]},${m[2]},0)`);
      c.fillStyle=glow;c.fillRect(0,0,W,hz+2);
      c.save();c.beginPath();c.arc(cx,cy,R,0,6.2832);c.clip();
      const sg=c.createLinearGradient(0,cy-R,0,cy+R);
      sg.addColorStop(0,rgb(S.s[0]));sg.addColorStop(.5,rgb(S.s[1]));sg.addColorStop(1,rgb(S.s[2]));
      c.fillStyle=sg;c.fillRect(cx-R,cy-R,2*R,2*R);
      c.fillStyle=sky;
      for(let i=0;i<8;i++)c.fillRect(cx-R,cy+R*.05+i*R*.13,2*R,2+i*1.6);
      c.restore();
    }
    drawShoot(T);
    c.drawImage(fore,0,0,W,H);
    const e=1.08;
    c.strokeStyle=vg;c.lineWidth=1.2;c.beginPath();
    for(let i=-Nv;i<=Nv;i++){c.moveTo(W/2,hz);c.lineTo(W/2+i*sp*e,hz+D*e)}
    c.stroke();
    for(let j=0;;j++){
      const fr=Math.pow(q,off-j);
      if(fr<.03)break;
      const y=hz+D*fr;
      if(y>H+2)continue;
      const half=Nv*sp*fr,x0=Math.max(0,W/2-half),x1=Math.min(W,W/2+half);
      c.strokeStyle=`rgba(0,240,255,${Math.pow(Math.min(1,fr*1.25),1.4)*.9})`;c.lineWidth=.8+fr*1.8;
      c.beginPath();c.moveTo(x0,y);c.lineTo(x1,y);c.stroke();
    }
    drawPalms(T);
  }
  function loop(t){const dt=Math.min(50,t-last);last=t;off=(off+dt/1000*.35)%1;frame();requestAnimationFrame(loop)}
  build();frame();
  if(!reduce)requestAnimationFrame(t=>{last=t;loop(t)});
  setInterval(()=>{if(reduce)frame()},30000);
  let rt;addEventListener('resize',()=>{clearTimeout(rt);rt=setTimeout(()=>{build();frame()},120)});
})();

/* Background ends here */

/* ===== simple synthwave background audio, generated in-browser because i'd rather not ship mp3 files */
const Music=(()=>{
  let ctx,out,noise,master,delay,dsend,timer,step=0,next=0,on=false,vol=.6;
  const BPM=104,S=60/BPM/4,LOOK=1.2;
  const f=m=>440*Math.pow(2,(m-69)/12);
  const CH=[{r:45,t:[57,60,64]},{r:41,t:[53,57,60]},{r:48,t:[60,64,67]},{r:43,t:[55,59,62]}];
  const PENT=[69,72,74,76,79,81,84],ARP=[0,1,2,1,2,1,0,2];
  function boot(){
    ctx=new(window.AudioContext||window.webkitAudioContext)();
    out=ctx.createGain();out.gain.value=vol*.5;
    const comp=ctx.createDynamicsCompressor();out.connect(comp);comp.connect(ctx.destination);
    noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
    const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  }
  function session(){
    master=ctx.createGain();master.connect(out);
    delay=ctx.createDelay(1);delay.delayTime.value=S*3;
    const fb=ctx.createGain();fb.gain.value=.38;
    const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=2600;
    dsend=ctx.createGain();dsend.connect(delay);delay.connect(lp);lp.connect(fb);fb.connect(delay);lp.connect(master);
  }
  function tone(type,fr,t,dur,o={}){
    const {gain=.2,cutoff=2000,send=0,attack=.005,detune=0,sweep=0}=o;
    const osc=ctx.createOscillator(),g=ctx.createGain(),lp=ctx.createBiquadFilter();
    osc.type=type;osc.frequency.value=fr;osc.detune.value=detune;
    lp.type='lowpass';lp.frequency.setValueAtTime(cutoff,t);
    if(sweep)lp.frequency.exponentialRampToValueAtTime(Math.max(120,cutoff*sweep),t+dur);
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(gain,t+attack);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    osc.connect(lp);lp.connect(g);g.connect(master);
    if(send){const sg=ctx.createGain();sg.gain.value=send;g.connect(sg);sg.connect(dsend)}
    osc.start(t);osc.stop(t+dur+.05);
  }
  function pad(notes,t){
    const dur=S*16;
    notes.forEach(n=>[-7,7].forEach(dt=>{
      const osc=ctx.createOscillator(),g=ctx.createGain(),lp=ctx.createBiquadFilter();
      osc.type='sawtooth';osc.frequency.value=f(n);osc.detune.value=dt;
      lp.type='lowpass';lp.frequency.value=900;
      g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.05,t+.9);
      g.gain.setValueAtTime(.05,t+dur-.5);g.gain.exponentialRampToValueAtTime(.0001,t+dur+.4);
      osc.connect(lp);lp.connect(g);g.connect(master);osc.start(t);osc.stop(t+dur+.5);
    }));
  }
  function kick(t){
    const osc=ctx.createOscillator(),g=ctx.createGain();osc.type='sine';
    osc.frequency.setValueAtTime(150,t);osc.frequency.exponentialRampToValueAtTime(40,t+.12);
    g.gain.setValueAtTime(.9,t);g.gain.exponentialRampToValueAtTime(.001,t+.3);
    osc.connect(g);g.connect(master);osc.start(t);osc.stop(t+.35);
  }
  function hit(t,dur,hp,gain){
    const n=ctx.createBufferSource();n.buffer=noise;
    const fl=ctx.createBiquadFilter();fl.type='highpass';fl.frequency.value=hp;
    const g=ctx.createGain();g.gain.setValueAtTime(gain,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);
    n.connect(fl);fl.connect(g);g.connect(master);n.start(t);n.stop(t+dur+.02);
  }
  const snare=t=>{hit(t,.2,1400,.4);tone('triangle',190,t,.1,{gain:.25,cutoff:3000})};
  function play(st,t){
    const ch=CH[(st>>4)%4],s=st%16;
    if(s===0)pad(ch.t,t);
    if(s%4===0)kick(t);
    if(s===4||s===12)snare(t);
    if(s%2===0){const open=s%4===2;hit(t,open?.14:.04,7000,open?.1:.07);
      tone('sawtooth',f(ch.r+(s%8===6?12:0)),t,S*1.8,{gain:.22,cutoff:700,sweep:.4})}
    tone('square',f(ch.t[ARP[s%8]]+12),t,S*1.5,{gain:.045,cutoff:2600,sweep:.35,send:.55});
    if(st>=32&&s%2===0&&Math.random()<.4){
      const n=PENT[Math.floor(Math.random()*PENT.length)];
      [-9,9].forEach(dt=>tone('sawtooth',f(n),t,S*3,{gain:.035,cutoff:3200,sweep:.5,send:.6,detune:dt,attack:.02}));
    }
  }
  function schedule(){while(next<ctx.currentTime+LOOK){play(step,next);next+=S;step=(step+1)%64}}
  let starting=false;
  async function start(){
    if(on||starting)return on;
    starting=true;
    try{
      if(!ctx)boot();
      await Promise.race([ctx.resume(),new Promise(r=>setTimeout(r,300))]);
      if(ctx.state!=='running')return false;
      session();
      master.gain.setValueAtTime(0,ctx.currentTime);master.gain.linearRampToValueAtTime(1,ctx.currentTime+.6);
      step=0;next=ctx.currentTime+.08;on=true;schedule();timer=setInterval(schedule,200);
    }finally{starting=false}
    return on;
  }
  function stop(){
    on=false;clearInterval(timer);const m=master;
    m.gain.cancelScheduledValues(ctx.currentTime);m.gain.setTargetAtTime(0,ctx.currentTime,.08);
    setTimeout(()=>{try{m.disconnect()}catch(e){}},700);
  }
  return{
    start,stop,
    setVol:v=>{vol=v;if(out)out.gain.setTargetAtTime(v*.5,ctx.currentTime,.05)},
    get on(){return on}
  };
})();
var ytPlaying=false;   /* set by the integrated player: true while a video is playing its own audio */
const mb=$('music');let wantMusic=true;
function musicUI(){
  mb.classList.toggle('on',Music.on);
  mb.textContent=Music.on?'\u266A MUSIC ON':ytPlaying&&wantMusic?'\u266A PAUSED FOR VIDEO':wantMusic?'\u266A CLICK ANYWHERE TO START':'\u266A MUSIC OFF';
}
async function tryStart(){
  if(!wantMusic||Music.on||ytPlaying)return;
  try{await Music.start()}catch(e){}
  musicUI();
}
mb.onclick=async()=>{
  if(Music.on){Music.stop();wantMusic=false}else{wantMusic=true;if(ytPlaying)Deck.yieldToMusic();await tryStart()}
  musicUI();
};
/* browsers only allow sound after a user gesture, so autoplay tries immediately, then on the first click/key/tap */
const gestures=['pointerdown','keydown','touchstart'];
function firstGesture(e){
  if(mb.contains(e.target)||$('yt').contains(e.target))return;
  tryStart().then(()=>{if(Music.on||!wantMusic)gestures.forEach(g=>removeEventListener(g,firstGesture,true))});
}
gestures.forEach(g=>addEventListener(g,firstGesture,true));
musicUI();tryStart();
$('vol').oninput=e=>{Music.setVol(e.target.value/100);SFX.setVol(e.target.value/100);Deck.setVol(e.target.value)};

/* ===== news feed ===== */
const JOKES=[
 'BREAKING: Local man closes 47 browser tabs, discovers the RAM he forgot he had.',
 'Study finds 9 in 10 PC builders say "last upgrade, I promise". The 10th is lying.',
 'Fun fact: the first computer mouse, built in 1964, had a wooden shell.',
 'Fun fact: IBM\u2019s first 1 GB hard drive, in 1980, weighed over 200 kg.',
 'Forecast: 100% chance of "is the price negotiable?" in your inbox.',
 'PSA: thermal paste is not a personality. Pea-sized dot. Done.',
 'Scientists confirm RGB adds +15 FPS. (Scientists could not be reached for comment.)',
 'Tip: if the listing photo is a stock image, ask for a live photo with today\u2019s date.',
 'Tip: test used RAM and GPUs before paying. Meet in person if you can.',
 'Overheard: "it\u2019s not hoarding, it\u2019s a spare parts collection."',
 'Local GPU spotted at suspiciously low price. Seller "only replies on WhatsApp". Stay sharp.',
 'Cable management expert sighted: everything behind the side panel remains a mystery.',
 'The best time to buy parts was last year. The second best is when you have the budget.'];
let news={headlines:[],weather:null},dealsIn=false;
const pick=a=>a[Math.floor(Math.random()*a.length)];
function dealBlurbs(){
  const o=[],g=data.filter(x=>x.verdict==='good').sort((a,b)=>a.ratio-b.ratio)[0],
        sus=data.filter(x=>x.verdict==='suspicious').length;
  if(g)o.push({tag:'DEAL WATCH',blurb:`${g.title} at $${g.priceUSD} (${pct(g.ratio)} vs reference)`,link:g.url});
  if(sus)o.push({tag:'SCAM WATCH',blurb:`${sus} ${cat.toUpperCase()} listing${sus>1?'s':''} priced under half of market. Verify before paying.`});
  return o;
}
function buildNews(){
  const items=[];let wx=false;
  const blurb=()=>{
    const pool=JOKES.map(t=>({tag:'RANDOM',blurb:t})).concat(dealBlurbs());
    if(news.weather&&!wx)pool.push({tag:'WEATHER',blurb:news.weather},{tag:'WEATHER',blurb:news.weather});
    const b=pick(pool);if(b.tag==='WEATHER')wx=true;return b;
  };
  news.headlines.forEach(h=>{items.push(h);if(Math.random()<.25)items.push(blurb())});
  if(!items.length){if(news.weather){items.push({tag:'WEATHER',blurb:news.weather});wx=true}
    for(let i=0;i<6;i++)items.push(blurb())}
  const one=items.map(i=>{
    const inner=i.source?`<b>${esc(i.source)}</b>${esc(i.title)}`:`<b>${i.tag}</b>${esc(i.blurb)}`;
    const href=i.link?` href="${esc(i.link)}" target="_blank" rel="noopener"`:'';
    return `<${i.link?'a':'span'} class="ni${i.source?'':' blurb'}"${href}>${inner}</${i.link?'a':'span'}><span class="sep">\u2726</span>`;
  }).join('');
  const t=$('ntrack'),vw=t.parentElement.clientWidth||innerWidth;
  t.style.animation='none';t.innerHTML=one;
  const w=t.scrollWidth||1,m=Math.max(1,Math.ceil(vw/w));
  const half=one.repeat(m);t.innerHTML=half+half;
  t.style.animation='';t.style.animationDuration=Math.max(20,(t.scrollWidth/2)/70)+'s';
}
async function loadNews(){
  try{const j=await (await fetch('/api/news')).json();if(j&&j.headlines)news=j}catch(e){}
  buildNews();
}
function onData(){if(!dealsIn){dealsIn=true;buildNews()}}
loadNews();setInterval(loadNews,15*60000);

/* sound effects (independent of the music toggle) */
let rate=240,saved=[],savedIds=new Set();
const SFX=(()=>{
  let ctx,vol=.6;
  const c=()=>{if(!ctx)ctx=new(window.AudioContext||window.webkitAudioContext)();if(ctx.state==='suspended')ctx.resume();return ctx};
  function osc(type,f0,f1,dur,g,t0=0){
    const a=c(),t=a.currentTime+t0,o=a.createOscillator(),n=a.createGain();
    o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+dur);
    n.gain.setValueAtTime(g*vol,t);n.gain.exponentialRampToValueAtTime(.001,t+dur);
    o.connect(n);n.connect(a.destination);o.start(t);o.stop(t+dur+.02);
  }
  function noise(dur,f0,f1,g){
    const a=c(),t=a.currentTime,b=a.createBuffer(1,Math.floor(a.sampleRate*dur),a.sampleRate),d=b.getChannelData(0);
    for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
    const s=a.createBufferSource();s.buffer=b;
    const fl=a.createBiquadFilter();fl.type='lowpass';fl.frequency.setValueAtTime(f0,t);fl.frequency.exponentialRampToValueAtTime(f1,t+dur);
    const n=a.createGain();n.gain.setValueAtTime(g*vol,t);n.gain.exponentialRampToValueAtTime(.001,t+dur);
    s.connect(fl);fl.connect(n);n.connect(a.destination);s.start(t);
  }
  const safe=fn=>(...a)=>{try{fn(...a)}catch(e){}};
  return{
    setVol:v=>{vol=v},
    refresh:safe(()=>{osc('sawtooth',220,1400,.28,.18);osc('triangle',880,1760,.15,.12,.18);osc('triangle',1320,2640,.15,.1,.3)}),
    chirp:safe(()=>{osc('square',660,660,.07,.1);osc('square',990,990,.1,.1,.08);osc('square',1320,1320,.14,.08,.16)}),
    save:safe(()=>{osc('triangle',1040,1560,.12,.2)}),
    stat:safe(()=>{noise(.32,9000,1400,.2);osc('sawtooth',70,38,.28,.07)}),
    explode:safe(()=>{noise(.7,6000,80,.9);osc('sine',140,28,.5,.9);osc('sawtooth',900,60,.45,.18)})
  };
})();

/* particle explosion animation on removal */
const fx=$('fx'),fc=fx.getContext('2d');let P=[],RG=[],fxOn=false;
function fxSize(){fx.width=innerWidth;fx.height=innerHeight}
fxSize();addEventListener('resize',fxSize);
function burst(r){
  const cols=['#ff2bd6','#00f0ff','#39ff88','#8b5cff','#ffb703','#ffffff'];
  for(let i=0;i<120;i++){const a=Math.random()*6.283,s=2+Math.random()*9;
    P.push({x:r.left+Math.random()*r.width,y:r.top+Math.random()*r.height,vx:Math.cos(a)*s,vy:Math.sin(a)*s-2,life:1,d:.012+Math.random()*.015,z:2+Math.random()*4,c:cols[i%cols.length]})}
  RG.push({x:r.left+r.width/2,y:r.top+r.height/2,r:10,a:1});
  if(!fxOn){fxOn=true;requestAnimationFrame(fxLoop)}
}
function fxLoop(){
  fc.clearRect(0,0,fx.width,fx.height);fc.globalCompositeOperation='lighter';
  P=P.filter(p=>p.life>0);
  P.forEach(p=>{p.x+=p.vx;p.y+=p.vy;p.vy+=.25;p.vx*=.985;p.life-=p.d;fc.globalAlpha=Math.max(0,p.life);fc.fillStyle=p.c;fc.fillRect(p.x,p.y,p.z,p.z)});
  RG=RG.filter(g=>g.a>0);
  RG.forEach(g=>{g.r+=14;g.a-=.04;fc.globalAlpha=Math.max(0,g.a);fc.strokeStyle='#00f0ff';fc.lineWidth=3;fc.beginPath();fc.arc(g.x,g.y,g.r,0,6.283);fc.stroke()});
  fc.globalAlpha=1;fc.globalCompositeOperation='source-over';
  if(P.length||RG.length)requestAnimationFrame(fxLoop);else{fxOn=false;fc.clearRect(0,0,fx.width,fx.height)}
}

/* tracker (saved deals, kept on the server so they persist after restarts)  */
function markStars(){document.querySelectorAll('#list .star').forEach(b=>{const on=savedIds.has(b.dataset.id);b.classList.toggle('on',on);b.textContent=on?'\u2605':'\u2606'})}
function miniHTML(s){
  const now=s.nowDZD||s.priceDZD,ch=s.nowDZD&&s.nowDZD!==s.priceDZD,gone=s.status==='gone';
  return `<div class="mini${gone?' gone':''}" data-id="${esc(s.id)}">
    ${s.image?`<img src="${esc(s.image)}" referrerpolicy="no-referrer" alt="" onerror="this.style.visibility='hidden'">`:'<div class="mimg"></div>'}
    <div class="mb"><a class="mt" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>
    <div class="mp"><b>$${(now/rate).toFixed(2)}</b> <span class="mute">${Math.round(now).toLocaleString()} DA</span>${ch?` <em class="${now<s.priceDZD?'up':'down'}" style="font-style:normal">${now<s.priceDZD?'\u25BC':'\u25B2'} was ${Math.round(s.priceDZD).toLocaleString()}</em>`:''}</div>
    <input class="note" data-id="${esc(s.id)}" placeholder="note…" value="${esc(s.note||'')}"><div class="mr"><span class="chip ${gone?'gone':'ok'}">${gone?'GONE':'ACTIVE'}</span>${ageTag(s.createdAt)}<button class="del" data-id="${esc(s.id)}">\u2715 DELETE</button></div></div></div>`;
}
function renderSaved(){
  savedIds=new Set(saved.map(s=>s.id));
  $('tcount').textContent=`(${saved.length})`;
  $('tgrid').innerHTML=saved.map(miniHTML).join('')||'<p class="mute" style="margin:6px 0">No saved deals yet. Hit \u2606 on a listing to track it.</p>';
  markStars();
}
async function loadSaved(){try{const j=await (await fetch('/api/saved')).json();if(Array.isArray(j))saved=j}catch(e){}renderSaved()}
async function checkSaved(){
  const t=$('tracker');
  if(!saved.length||t.classList.contains('locked'))return;
  t.classList.add('locked');
  try{
    const [r]=await Promise.all([fetch('/api/saved/check',{method:'POST'}),new Promise(res=>setTimeout(res,1200))]);
    const j=await r.json();if(Array.isArray(j))saved=j;
  }catch(e){}
  t.classList.remove('locked');renderSaved();
}
async function saveOffer(o){
  try{
    const r=await fetch('/api/saved',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...o,category:cat})});
    const j=await r.json();if(Array.isArray(j)){saved=j;SFX.save();renderSaved()}
  }catch(e){}
}
$('list').onclick=e=>{
  const st=e.target.closest('.star'),pn=e.target.closest('.pin'),id=((st||pn)||{dataset:{}}).dataset.id;
  if(!id)return;const o=data.find(x=>x.id===id);if(!o)return;
  if(st&&!savedIds.has(id))saveOffer(o);
  if(pn){const i=pins.findIndex(p=>p.id===id);if(i>=0)pins.splice(i,1);else{if(pins.length>=4)pins.shift();pins.push({...o})}pinSave();markPins()}
};
$('tgrid').onclick=e=>{
  const b=e.target.closest('.del');if(!b)return;
  const card=b.closest('.mini'),id=b.dataset.id;if(!card||card.classList.contains('fuse'))return;card.classList.add('fuse');
  setTimeout(()=>{
    burst(card.getBoundingClientRect());SFX.explode();card.style.visibility='hidden';
    saved=saved.filter(s=>s.id!==id);
    fetch('/api/saved/'+encodeURIComponent(id),{method:'DELETE'}).catch(()=>{});
    setTimeout(renderSaved,80);
  },180);
};
$('tcheck').onclick=checkSaved;
loadSaved().then(checkSaved);

/* new-listing tag */
const io=new IntersectionObserver(es=>es.forEach(e=>{
  const n=e.target;
  if(e.isIntersecting&&!n._t){n._t=setTimeout(()=>{seen.add(n.dataset.id);persistSeen();const t=n.querySelector('.newtag');if(t){t.classList.add('fade');setTimeout(()=>t.remove(),600)}io.unobserve(n)},2000)}
  else if(!e.isIntersecting&&n._t){clearTimeout(n._t);n._t=0}
}),{threshold:.6});
$('clrnew').onclick=()=>{
  const n=document.querySelectorAll('#list .newtag').length;
  newClearedAt=Date.now()+(typeof skew==='number'?skew:0);LS.set('newClearedAt',String(newClearedAt));
  data.forEach(o=>seen.add(o.id));persistSeen();
  document.querySelectorAll('.newtag').forEach(t=>t.classList.add('fade'));
  SFX.save();showBanner(n?`CLEARED ${n} NEW TAG${n>1?'S':''}`:'NO NEW TAGS TO CLEAR');
  setTimeout(()=>render(),620);
};
function seedSeen(){if(LS.get('seen')===null){data.forEach(o=>seen.add(o.id));persistSeen();render()}}

/* top movers (best deals, essentially) */
function renderMovers(){
  const rec=o=>Date.now()-(ts(o.createdAt)||o.firstSeen||0)<864e5;
  let c=data.filter(o=>o.ratio!=null&&o.verdict!=='legacy');
  const r=c.filter(rec),day=r.length>=3;if(day)c=r;
  c=c.sort((a,b)=>a.ratio-b.ratio).slice(0,8);
  $('movers').innerHTML='<h3>\u25BC TOP MOVERS \u00B7 '+(day?'24H':'ALL')+'</h3>'+(c.map((o,i)=>`<a class="mv" href="${esc(o.url)}" target="_blank" rel="noopener"><span class="rk">${i+1}</span><span class="nm">${esc(o.title)}</span><span class="pc">$${o.priceUSD}</span><span class="${cls(o.ratio)}">${pct(o.ratio)}</span></a>`).join('')||'<p class="mute">No priced listings yet.</p>');
}

/* market index (median price vs reference, stored by the server at every scrape) */
let IDX={};
async function loadIndex(){try{IDX=await (await fetch('/api/index')).json()}catch(e){}renderIndex()}
function renderIndex(){
  const cats=[...$('tabs').children].map(b=>b.dataset.c);
  $('idx').innerHTML=cats.map(c=>{
    const s=IDX[c]||[];
    if(!s.length)return `<div class="tile" data-c="${c}"><label>${c.toUpperCase()} INDEX</label><div class="lv">--</div><div class="sub">collecting data\u2026</div></div>`;
    const lv=s.map(p=>[p[0],p[1]/s[0][1]*100]),last=lv[lv.length-1][1],prev=lv.length>1?lv[lv.length-2][1]:last,ch=(last-prev)/prev*100;
    const cl=ch<0?'up':ch>0?'down':'flat';
    return `<div class="tile" data-c="${c}"><label>${c.toUpperCase()} INDEX</label><div class="lv">${last.toFixed(1)} <small class="${cl}">${ch<0?'\u25BC':ch>0?'\u25B2':'\u25A0'} ${Math.abs(ch).toFixed(1)}%</small></div>${spark(lv,200,38,ch<=0?'var(--green)':'var(--red)')||'<div style="height:42px"></div>'}<div class="sub">median ${Math.round(s[s.length-1][1]/rate*100)}% of ref \u00B7 ${s[s.length-1][2]} listings</div></div>`;
  }).join('');
}
$('idx').onclick=e=>{const t=e.target.closest('.tile');const b=t&&document.querySelector(`#tabs [data-c="${t.dataset.c}"]`);if(b)b.click()};

/* watchlist  */
let watch=[];const alerted=new Set(JSON.parse(LS.get('alerted')||'[]'));
const sq=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
const watchHit=o=>watch.some(w=>o.priceUSD<=w.maxUSD&&(sq(o.title)+sq(o.refName||'')).includes(sq(w.part)));
function showBanner(t){const b=$('banner');b.textContent=t;b.classList.add('show');SFX.chirp();setTimeout(()=>b.classList.remove('show'),6000)}
function renderWatch(){
  $('wcount').textContent=`(${watch.length})`;
  $('wlist').innerHTML=watch.map(w=>`<span class="wtag">${esc(w.part)} \u2264 $${w.maxUSD}<button data-id="${esc(w.id)}">\u2715</button></span>`).join('');
  render();
}
function checkWatch(){
  const hits=data.filter(o=>watchHit(o)&&!alerted.has(o.id));
  if(!hits.length)return;
  hits.forEach(o=>alerted.add(o.id));LS.set('alerted',JSON.stringify([...alerted].slice(-2000)));
  showBanner(`WATCHLIST HIT: ${hits[0].title} \u00B7 $${hits[0].priceUSD}${hits.length>1?` (+${hits.length-1} more)`:''}`);
}
async function loadWatch(){try{const j=await (await fetch('/api/watch')).json();if(Array.isArray(j))watch=j}catch(e){}renderWatch()}
$('wadd').onclick=async()=>{
  const part=$('wpart').value.trim(),maxUSD=Number($('wmax').value);if(!part||!(maxUSD>0))return;
  try{const j=await (await fetch('/api/watch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({part,maxUSD})})).json();if(Array.isArray(j)){watch=j;$('wpart').value='';$('wmax').value='';SFX.save();renderWatch();checkWatch()}}catch(e){}
};
$('wlist').onclick=async e=>{const b=e.target.closest('button');if(!b)return;
  try{const j=await (await fetch('/api/watch/'+encodeURIComponent(b.dataset.id),{method:'DELETE'})).json();if(Array.isArray(j)){watch=j;renderWatch()}}catch(err){}};

/* compare/notes */
let pins=[];try{pins=JSON.parse(LS.get('pins')||'[]')}catch(e){}
const pinSave=()=>LS.set('pins',JSON.stringify(pins));
function markPins(){document.querySelectorAll('#list .pin').forEach(b=>b.classList.toggle('on',pins.some(p=>p.id===b.dataset.id)));$('ccount').textContent=pins.length;$('cbar').classList.toggle('on',pins.length>0)}
function openCompare(){
  $('ccols').innerHTML=pins.map(p=>{
    const sv=saved.find(s=>s.id===p.id),rk=risk(p),usd=p.priceDZD/rate;
    return `<div class="ccol"><button class="del" data-id="${esc(p.id)}" style="align-self:flex-end">\u2715</button>${p.image?`<img src="${esc(p.image)}" referrerpolicy="no-referrer" alt="">`:''}
    <a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.title)}</a>
    <div class="p">$${usd.toFixed(2)}</div><div class="mute">${Math.round(p.priceDZD).toLocaleString()} DA</div>
    <div>${p.refUSD?`vs ${esc(p.refName)} $${p.refUSD}: <b class="${cls(usd/p.refUSD)}">${pct(usd/p.refUSD)}</b>`:'no reference'}</div>
    <div>Scam risk: ${rk==null?'n/a':rk+'/100'}</div><div>${esc(p.city||'')} ${ts(p.createdAt)?'\u00B7 '+ago(ts(p.createdAt)):''}</div>
    ${p.prices?spark(p.prices,180,30,'var(--cyan)'):''}${sv&&sv.note?`<div class="mute">NOTE: ${esc(sv.note)}</div>`:''}</div>`}).join('')||'<p class="mute" style="text-align:center">Pin listings with \u21C4 to compare them.</p>';
  $('cmp').classList.add('on');
}
$('copen').onclick=openCompare;$('cclose').onclick=()=>$('cmp').classList.remove('on');
addEventListener('keydown',e=>{if(e.key==='Escape')$('cmp').classList.remove('on')});
$('ccols').onclick=e=>{
  const b=e.target.closest('.del');if(!b)return;
  const col=b.closest('.ccol'),id=b.dataset.id;if(!col||col.classList.contains('fuse'))return;
  col.classList.add('fuse');
  setTimeout(()=>{
    burst(col.getBoundingClientRect());SFX.explode();col.style.visibility='hidden';
    pins=pins.filter(p=>p.id!==id);pinSave();markPins();
    setTimeout(()=>{if($('cmp').classList.contains('on'))openCompare()},80);
  },180);
};
$('ccopy').onclick=()=>{
  const t=pins.map(p=>`${p.title}\n  $${(p.priceDZD/rate).toFixed(2)} (${Math.round(p.priceDZD).toLocaleString()} DA)${p.refUSD?` | ${pct(p.priceDZD/rate/p.refUSD)} vs ${p.refName}`:''}\n  ${p.url}`).join('\n\n');
  try{navigator.clipboard.writeText(t);showBanner('COPIED TO CLIPBOARD')}catch(e){}
};
$('tgrid').addEventListener('change',e=>{
  const n=e.target.closest('.note');if(!n)return;
  fetch('/api/saved/'+encodeURIComponent(n.dataset.id)+'/note',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({note:n.value})}).then(r=>r.json()).then(j=>{if(Array.isArray(j))saved=j}).catch(()=>{});
});
$('texp').onclick=()=>{
  const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
  const rows=[['title','category','status','priceDZD','nowDZD','priceUSD','url','note','saved']].concat(saved.map(s=>[s.title,s.category,s.status,s.priceDZD,s.nowDZD||s.priceDZD,((s.nowDZD||s.priceDZD)/rate).toFixed(2),s.url,s.note||'',new Date(s.savedAt).toISOString()]));
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(q).join(',')).join('\n')],{type:'text/csv'}));a.download='shortlist.csv';a.click();
};

/* countdown to the next scheduled scrape */
let stt={nextAt:0,last:{}},skew=0;
async function pollStatus(){
  try{const j=await (await fetch('/api/status')).json();skew=j.now-Date.now();stt=j;
    if(fetchedAt&&(j.last[cat]||0)>fetchedAt&&!loading)load(false,true)}catch(e){}
}
setInterval(pollStatus,15000);pollStatus();
setInterval(()=>{
  const ms=stt.nextAt-(Date.now()+skew);
  $('cd').textContent=!stt.nextAt?'--:--':ms>0?String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0'):'SYNCING\u2026';
},1000);

/* boot screen */
const bootEl=$('boot');let bootGone=false;
function bootOff(){if(bootGone)return;bootGone=true;bootEl.classList.add('off');setTimeout(()=>bootEl.remove(),700)}
bootEl.onclick=bootOff;setTimeout(bootOff,5500);
function afterLoad(){loadIndex();checkWatch();seedSeen();setTimeout(bootOff,Math.max(0,2300-performance.now()))}
loadWatch();markPins();

/* in-app browser */
let wtabs=[],wact=-1;
const wOK=u=>/^https:\/\/(www\.)?ouedkniss\.com\//.test(u);
const wKnown=u=>data.find(o=>o.url===u)||saved.find(s=>s.url===u)||pins.find(p=>p.url===u)||null;
function openViewer(url){
  let i=wtabs.findIndex(t=>t.url===url);
  if(i<0){if(wtabs.length>=5)wtabs.shift();wtabs.push({url,state:'load',view:'reader',img:0});i=wtabs.length-1;loadTab(wtabs[i])}
  wact=i;$('web').classList.add('on');renderWeb();
}
function closeViewer(){$('web').classList.remove('on')}
async function loadTab(t,refresh){
  t.state='load';renderWeb();
  try{const j=await (await fetch('/api/listing?url='+encodeURIComponent(t.url)+(refresh?'&refresh=1':''))).json();if(j.error)throw new Error(j.error);t.d=j;t.state='ok'}
  catch(e){t.state='err';t.err=e.message}
  renderWeb();
}
function renderWeb(){
  const t=wtabs[wact];if(!t){closeViewer();return}
  const k=wKnown(t.url),d=t.d||{};
  const title=d.title||(k&&k.title)||'Loading\u2026';
  let body='';
  if(t.state==='load')body='<div class="wload"><b>LOADING PAGE\u2026</b><i></i><p class="mute" style="font-family:var(--mono);font-size:.72rem;margin-top:14px">fetching the listing (10\u201320s the first time)</p></div>';
  else if(t.state==='err')body=`<div class="wload"><b style="animation:none">COULD NOT LOAD</b><p class="mute" style="font-family:var(--mono)">${esc(t.err||'')}</p><p class="mute">Try \u21BB reload, or open the original.</p></div>`;
  else if(t.view==='snap')body=d.shot?`<div class="snap"><img src="/api/listing/shot?url=${encodeURIComponent(t.url)}&t=${d.fetchedAt}" alt="page snapshot"></div>`:'<p class="mute">No snapshot available for this page.</p>';
  else{
    const imgs=d.images&&d.images.length?d.images:(k&&k.image?[k.image]:[]);
    const priceDZD=k?(k.nowDZD||k.priceDZD):null,usd=priceDZD?priceDZD/rate:null;
    const ratio=k&&k.refUSD&&usd?usd/k.refUSD:null;
    const o=k&&k.ratio!=null?k:null,rk=o?risk(o):null;
    const dt=ts(d.createdAt||(k&&k.createdAt));
    body=`<div class="rd"><div>${imgs.length?`<img id="wmain" referrerpolicy="no-referrer" src="${esc(imgs[Math.min(t.img,imgs.length-1)])}" alt="">`:'<div class="thumb noimg" style="width:100%;height:240px">NO IMAGES FOUND</div>'}
      <div class="wthumbs">${imgs.length>1?imgs.map((u,i)=>`<img class="${i===t.img?'on':''}" data-i="${i}" referrerpolicy="no-referrer" src="${esc(u)}" alt="">`).join(''):''}</div></div>
      <div><h1>${esc(title)}</h1>
      ${usd?`<div class="wprice">$${usd.toFixed(2)} <small>${Math.round(priceDZD).toLocaleString()} DA</small></div>`:'<p class="mute">Price not available from this page.</p>'}
      ${ratio!=null?`<div class="wmeta"><span class="${cls(ratio)}">${pct(ratio)}</span><span>vs ${esc(k.refName)} $${k.refUSD}</span>${o?`<span class="badge" style="background:var(--c,var(--violet));color:#0b0618;--c:${{good:'var(--green)',suspicious:'var(--pink)',fair:'var(--cyan)',overpriced:'var(--amber)'}[o.verdict]||'var(--violet)'}">${labels[o.verdict]}</span>`:''}</span></div>`:''}
      ${rk!=null&&o.verdict==='suspicious'?gauge(rk):''}
      <div class="wmeta">${(d.city||(k&&k.city))?`<span>\u{1F4CD} ${esc(d.city||k.city)}</span>`:''}${dt?`<span>\u23F1 ${ago(dt)} ${ageTag(dt.toISOString())}</span>`:''}${d.seller?`<span>\u{1F464} ${esc(d.seller)}</span>`:''}</div>
      ${k&&k.prices?`<div class="wmeta">price history ${spark(k.prices,120,22,'var(--cyan)')}</div>`:''}
      <h4>DESCRIPTION</h4><p class="desc">${esc(d.description||'No description found.')}</p></div></div>`;
  }
  const canAct=data.find(x=>x.url===t.url);
  $('web').innerHTML=`<div class="wbar"><div class="dots"><i></i><i></i><i></i></div>
    <div class="wtabs">${wtabs.map((x,i)=>`<div class="wtab${i===wact?' on':''}" data-tab="${i}"><span>${esc((x.d&&x.d.title)||(wKnown(x.url)||{}).title||'Loading\u2026')}</span><b data-close="${i}">\u2715</b></div>`).join('')}</div></div>
    <div class="wtool"><button class="btn" data-act="reload">\u21BB</button><div class="waddr"><em>\u{1F512}</em>${esc(t.url)}</div>
      ${canAct?`<button class="btn" data-act="save">\u2606 SAVE</button><button class="btn" data-act="pin">\u21C4 PIN</button>`:''}
      <a class="btn orig" href="${esc(t.url)}" target="_blank" rel="noopener">\u2197 ORIGINAL</a><button class="btn" data-act="close">\u2715 CLOSE</button></div>
    <div class="wsw"><button data-view="reader" class="${t.view==='reader'?'on':''}">READER</button><button data-view="snap" class="${t.view==='snap'?'on':''}">SNAPSHOT (real page)</button></div>
    <div class="wbody">${body}</div>`;
}
$('web').onclick=e=>{
  const t=wtabs[wact];if(!t)return;
  const x=e.target.closest('[data-close]');
  if(x){wtabs.splice(+x.dataset.close,1);wact=Math.min(wact,wtabs.length-1);if(!wtabs.length)closeViewer();else renderWeb();return}
  const tb=e.target.closest('[data-tab]');if(tb){wact=+tb.dataset.tab;renderWeb();return}
  const v=e.target.closest('[data-view]');if(v){t.view=v.dataset.view;renderWeb();return}
  const th=e.target.closest('.wthumbs img');
  if(th){t.img=+th.dataset.i;const m=$('wmain');if(m)m.src=th.src;document.querySelectorAll('.wthumbs img').forEach(i=>i.classList.toggle('on',i===th));return}
  const a=e.target.closest('[data-act]');if(!a)return;
  const act=a.dataset.act,o=data.find(q=>q.url===t.url);
  if(act==='close')closeViewer();
  if(act==='reload')loadTab(t,true);
  if(act==='save'&&o&&!savedIds.has(o.id))saveOffer(o);
  if(act==='pin'&&o){if(!pins.some(p=>p.id===o.id)){if(pins.length>=4)pins.shift();pins.push({...o});pinSave();markPins();showBanner('PINNED FOR COMPARE')}}
};
document.addEventListener('click',e=>{
  const a=e.target.closest('a[href]');
  if(!a||a.classList.contains('orig')||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||!wOK(a.href))return;
  e.preventDefault();openViewer(a.href);
});
addEventListener('keydown',e=>{if(e.key==='Escape')closeViewer()});

/* little youtube player */
const Deck=(()=>{
  const el=$('yt'),panel=$('ypanel');
  let st={open:false,q:[],cur:-1},p=null,ready=null,resumeMusic=false,endT=0,wd=0,seeking=false;
  try{const s=JSON.parse(LS.get('yt')||'{}');
    if(s&&Array.isArray(s.q))st={open:!!s.open,cur:-1,q:s.q.filter(e=>e&&(e.k==='v'||e.k==='l')&&/^[\w-]+$/.test(e.id)).slice(0,50)
      .map(e=>({k:e.k,id:e.id,title:typeof e.title==='string'?e.title.slice(0,120):''}))}}catch(e){}
  const save=()=>LS.set('yt',JSON.stringify({open:st.open,q:st.q}));
  const fmt=s=>{s=Math.max(0,Math.floor(s||0));const h=Math.floor(s/3600),m=Math.floor(s%3600/60),r=String(s%60).padStart(2,'0');return h?`${h}:${String(m).padStart(2,'0')}:${r}`:`${m}:${r}`};

  /* accepts watch / youtu.be / shorts / embed / live / music.youtube.com / playlist links or a bare 11-char id */
  function parse(s){
    s=String(s||'').trim();
    if(/^[\w-]{11}$/.test(s))return{v:s};
    let u;try{u=new URL(/^https?:\/\//i.test(s)?s:'https://'+s)}catch(e){return null}
    const h=u.hostname.replace(/^(www|m|music)\./,'');let v=null,l=u.searchParams.get('list');
    if(h==='youtu.be')v=u.pathname.slice(1).split('/')[0];
    else if(h==='youtube.com'||h==='youtube-nocookie.com'){
      v=u.searchParams.get('v');const m=u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/);if(m)v=m[1];
    }else return null;
    if(v&&!/^[\w-]{11}$/.test(v))v=null;
    if(l&&!/^[\w-]+$/.test(l))l=null;
    return v?{v}:l?{l}:null;   /* a video link instead of its &list= (auto-mixes can't be embedded anyway) */
  }

  function setOpen(o){
    st.open=o;el.classList.toggle('open',o);document.body.classList.toggle('ydock',o);panel.toggleAttribute('inert',!o);
    $('yhandle').setAttribute('aria-expanded',o);
    if(!o&&panel.contains(document.activeElement))$('yhandle').focus();
    if(o){el.classList.remove('ping');void el.offsetWidth;el.classList.add('ping')}
    save();
  }

  /* one audio source at a time */
  function setPlaying(b){
    ytPlaying=b;el.classList.toggle('playing',b);$('yplay').classList.toggle('on',b);
    if(b){if(Music.on){Music.stop();resumeMusic=true}}
    else if(resumeMusic){resumeMusic=false;if(wantMusic)tryStart()}
    musicUI();
  }
  function yieldToMusic(){resumeMusic=false;try{p&&p.pauseVideo&&p.pauseVideo()}catch(e){}setPlaying(false)}

  function api(){
    if(ready)return ready;
    ready=new Promise((res,rej)=>{
      const make=()=>{p=new YT.Player('ytp',{width:'100%',height:'100%',
        playerVars:{playsinline:1,rel:0,modestbranding:1,controls:0,disablekb:1,fs:0,iv_load_policy:3},
        events:{onReady:()=>{try{p.setVolume(+$('vol').value)}catch(e){}res(p)},onStateChange:onState,onError:onErr}})};
      if(window.YT&&YT.Player)return make();
      const prev=window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady=()=>{if(prev)prev();make()};
      const s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';
      s.onerror=()=>{ready=null;s.remove();rej(new Error('offline'))};document.head.appendChild(s);
    });
    return ready;
  }

  function setTitle(t,a){$('ytitle').textContent=t;$('yauthor').textContent=a||'\u00A0'}
  function meta(){
    try{const d=p.getVideoData(),e=st.q[st.cur];
      if(d&&d.title){setTitle(d.title,d.author);
        if(e&&(e.k==='v'?e.title!==d.title:!e.title)){e.title=d.title;save();renderQ()}}}catch(x){}
  }
  function renderQ(){
    $('ycount').textContent=`(${st.q.length})`;
    $('yq').innerHTML=st.q.map((e,i)=>`<div class="yqi${i===st.cur?' on':''}" data-i="${i}"><span>${e.k==='l'?'<span class="chip pl">LIST</span>':''}${esc(e.title||(e.k==='l'?'playlist ':'video ')+e.id)}</span><button class="del" data-i="${i}" title="Remove">\u2715</button></div>`).join('')
      ||'<p class="mute">Queue is empty. Paste a link above.</p>';
  }

  let vhsT=0;
  function vhs(){   /* tracking glitch on the video + title whenever the track changes */
    if(!st.open)return;
    const ns=[el.querySelector('.yvid'),el.querySelector('.ynow')];
    ns.forEach(n=>{n.classList.remove('vhs');void n.offsetWidth;n.classList.add('vhs')});
    clearTimeout(vhsT);vhsT=setTimeout(()=>ns.forEach(n=>n.classList.remove('vhs')),900);SFX.stat();
  }
  async function playIdx(i){
    const e=st.q[i];if(!e)return;
    st.cur=i;clearTimeout(endT);renderQ();el.classList.add('loaded');vhs();
    setTitle(e.title||'Loading\u2026','');setPlaying(true);   /* claim the audio now so the synth never overlaps */
    try{await api()}catch(err){el.classList.remove('loaded');setPlaying(false);showBanner('COULD NOT REACH YOUTUBE');return}
    if(st.cur!==i)return;
    if(e.k==='l')p.loadPlaylist({list:e.id,listType:'playlist',index:0});else p.loadVideoById(e.id);
    clearTimeout(wd);   /* autoplay blocked or stalled? give the audio back */
    wd=setTimeout(()=>{try{const s=p.getPlayerState();if(s!==1&&s!==3)setPlaying(false)}catch(x){}},8000);
  }
  function advance(){if(st.cur+1<st.q.length)playIdx(st.cur+1);else setPlaying(false)}
  function onState(ev){
    const s=ev.data;clearTimeout(endT);
    if(s===1||s===3)clearTimeout(wd);
    if(s===1){setPlaying(true);meta()}
    else if(s===2)setPlaying(false);
    else if(s===0)endT=setTimeout(()=>{try{if(p.getPlayerState()===0)advance()}catch(x){}},700);
  }
  function onErr(ev){
    const c=ev.data;setPlaying(false);
    showBanner(c===101||c===150||c===153?'THIS VIDEO CAN\u2019T BE EMBEDDED':'VIDEO UNAVAILABLE');
    const n=st.cur+1;if(n<st.q.length)setTimeout(()=>{if(st.cur+1===n)playIdx(n)},1500);
  }

  function toggle(){
    if(!p||st.cur<0){if(st.q.length)playIdx(Math.max(0,st.cur));return}
    const s=p.getPlayerState();
    if(s===1||s===3){p.pauseVideo();setPlaying(false)}else{setPlaying(true);p.playVideo()}
  }
  function inList(){const e=st.q[st.cur];return !!(e&&e.k==='l'&&p&&p.getPlaylist)}
  function next(){
    if(inList()){try{if(p.getPlaylistIndex()<p.getPlaylist().length-1){vhs();p.nextVideo();return}}catch(x){}}
    if(st.cur+1<st.q.length)playIdx(st.cur+1);else if(st.cur<0&&st.q.length)playIdx(0);
  }
  function prev(){
    try{if(p&&p.getCurrentTime()>3){p.seekTo(0,true);return}}catch(x){}
    if(inList()){try{if(p.getPlaylistIndex()>0){vhs();p.previousVideo();return}}catch(x){}}
    if(st.cur>0)playIdx(st.cur-1);
  }
  function add(raw,now){
    const r=parse(raw);if(!r){showBanner('NOT A YOUTUBE LINK');return false}
    const k=r.v?'v':'l',id=r.v||r.l;let i=st.q.findIndex(e=>e.k===k&&e.id===id);
    if(i<0){if(st.q.length>=50){showBanner('QUEUE FULL (50)');return false}st.q.push({k,id,title:''});i=st.q.length-1;save()}
    renderQ();if(now)playIdx(i);else SFX.save();
    return true;
  }
  function remove(i){
    const was=i===st.cur;st.q.splice(i,1);
    if(i<st.cur)st.cur--;
    else if(was){st.cur=-1;clearTimeout(endT);try{p&&p.stopVideo&&p.stopVideo()}catch(e){}setPlaying(false);el.classList.remove('loaded');setTitle('Nothing loaded','')}
    save();renderQ();
  }

  /* progress bar */
  setInterval(()=>{
    if(!st.open||seeking||!p||typeof p.getDuration!=='function')return;
    try{const d=p.getDuration(),c=p.getCurrentTime();
      $('ycur').textContent=fmt(c);$('ydur').textContent=d?fmt(d):'LIVE';$('yseek').value=d?c/d*1000:0}catch(e){}
  },500);
  const sk=$('yseek');
  sk.oninput=()=>{seeking=true;try{$('ycur').textContent=fmt(sk.value/1000*p.getDuration())}catch(e){}};
  sk.onchange=()=>{try{p.seekTo(sk.value/1000*p.getDuration(),true)}catch(e){}seeking=false};

  $('yhandle').onclick=()=>setOpen(!st.open);
  $('yhide').onclick=()=>setOpen(false);
  $('yplay').onclick=toggle;$('ynext').onclick=next;$('yprev').onclick=prev;
  const submit=now=>{const i=$('yurl');if(add(i.value,now))i.value=''};
  $('yurl').onkeydown=e=>{if(e.key==='Enter')submit(true)};
  $('ygo').onclick=()=>submit(true);$('yq1').onclick=()=>submit(false);
  $('yq').onclick=e=>{
    const d=e.target.closest('.del');if(d){remove(+d.dataset.i);return}
    const r=e.target.closest('.yqi');if(r)playIdx(+r.dataset.i);
  };

  renderQ();
  if(st.open){el.classList.add('open');document.body.classList.add('ydock');panel.removeAttribute('inert');$('yhandle').setAttribute('aria-expanded','true')}
  return{setVol:v=>{try{p&&p.setVolume&&p.setVolume(+v)}catch(e){}},yieldToMusic,open:()=>setOpen(true),close:()=>setOpen(false)};
})();

/* holo sheen on good deals */
$('list').addEventListener('pointermove',e=>{
  const c=e.target.closest('.card.good');if(!c)return;
  const r=c.getBoundingClientRect();
  c.style.setProperty('--mx',((e.clientX-r.left)/r.width*100).toFixed(1)+'%');
  c.style.setProperty('--my',((e.clientY-r.top)/r.height*100).toFixed(1)+'%');
});

/* neon cursor trail */
(function(){
  if(!matchMedia('(pointer:fine)').matches||!matchMedia('(hover:hover)').matches)return;
  const root=document.documentElement,xh=$('xh'),cv=$('trail'),g=cv.getContext('2d'),reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const HOT='a,button,select,label,summary,[role=button],.tile,.yqi,.wtab,input[type=range],input[type=checkbox],#boot';
  const TEXT='input:not([type=range]):not([type=checkbox]),textarea';
  const LIFE=210;let pts=[],run=false,dpr=1;
  function size(){dpr=Math.min(devicePixelRatio||1,2);cv.width=innerWidth*dpr;cv.height=innerHeight*dpr;g.setTransform(dpr,0,0,dpr,0,0)}
  size();addEventListener('resize',size);
  root.classList.add('nocur');
  const hide=()=>{xh.classList.remove('show');pts=[]};
  function loop(){
    const now=performance.now();pts=pts.filter(p=>now-p.t<LIFE);
    g.clearRect(0,0,innerWidth,innerHeight);g.globalCompositeOperation='lighter';g.lineCap='round';
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i],f=(now-b.t)/LIFE,al=1-f;
      g.strokeStyle=`rgba(${Math.round(255*f)},${Math.round(240-197*f)},${Math.round(255-41*f)},${(al*.9).toFixed(3)})`;
      g.lineWidth=1+3.5*al;g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke();
    }
    g.globalCompositeOperation='source-over';
    if(pts.length>1)requestAnimationFrame(loop);else{run=false;g.clearRect(0,0,innerWidth,innerHeight)}
  }
  addEventListener('pointermove',e=>{
    if(e.pointerType==='touch')return;
    const t=e.target;
    if(t.closest&&t.closest(TEXT)){hide();return}
    xh.style.transform=`translate3d(${e.clientX}px,${e.clientY}px,0)`;
    xh.classList.add('show');xh.classList.toggle('hot',!!(t.closest&&t.closest(HOT)));
    if(reduce)return;
    const l=pts[pts.length-1];if(l&&Math.hypot(e.clientX-l.x,e.clientY-l.y)<3)return;
    pts.push({x:e.clientX,y:e.clientY,t:performance.now()});if(pts.length>14)pts.shift();
    if(!run){run=true;requestAnimationFrame(loop)}
  },{passive:true});
  addEventListener('pointerdown',()=>xh.classList.add('down'),true);
  addEventListener('pointerup',()=>xh.classList.remove('down'),true);
  document.addEventListener('pointerover',e=>{if(e.target.tagName==='IFRAME')hide()});
  root.addEventListener('pointerleave',hide);addEventListener('blur',hide);
})();
