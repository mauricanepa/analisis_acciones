// ===== Configuración y datos (los inserta build.ps1) =====
const DATA = {D:/*DIARIO*/, W:/*SEMANAL*/};
const CFG = /*CFG*/;
const MES=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const fmt=(x,d=2)=>x==null||isNaN(x)?'–':x.toLocaleString('es-AR',{minimumFractionDigits:d,maximumFractionDigits:d});
const pct=x=>(x>=0?'+':'')+fmt(x*100,1)+'%';
const fdate=s=>{const [y,m,d]=s.split('-');return `${+d}/${+m}/${y}`;};
const fp=(sym,v)=>fmt(v,v<100?2:0);

function sma(c,p){return c.map((_,i)=>{if(i<p-1)return null;let s=0;for(let k=i-p+1;k<=i;k++)s+=c[k];return s/p;});}
function ema(c,p){const m=2/(p+1);const e=[c[0]];for(let i=1;i<c.length;i++)e.push(c[i]*m+e[i-1]*(1-m));return e;}
function rsi(c,p=14){const r=Array(c.length).fill(null);let g=0,l=0;for(let i=1;i<=p;i++){const d=c[i]-c[i-1];d>0?g+=d:l-=d;}let ag=g/p,al=l/p;r[p]=100-100/(1+ag/Math.max(al,1e-9));
  for(let i=p+1;i<c.length;i++){const d=c[i]-c[i-1];ag=(ag*(p-1)+Math.max(d,0))/p;al=(al*(p-1)+Math.max(-d,0))/p;r[i]=100-100/(1+ag/Math.max(al,1e-9));}return r;}

const S={};
for(const tf of ['D','W'])for(const sym of CFG.syms){
  const rows=DATA[tf][sym].map(r=>({d:r[0],o:r[1],h:r[2],l:r[3],c:r[4],v:r[5]}));
  const c=rows.map(r=>r.c);
  const e12=ema(c,12),e26=ema(c,26),macd=c.map((_,i)=>e12[i]-e26[i]),sig=ema(macd,9);
  S[tf+'|'+sym]={rows,c,sma20:sma(c,20),sma50:sma(c,50),sma100:sma(c,100),sma200:sma(c,200),rsi:rsi(c),macd,sig,hist:macd.map((m,i)=>m-sig[i])};
}
const SD=sym=>S['D|'+sym];

// ===== Resumen e indicadores (diario) =====
function stats(sym){
  const s=SD(sym),n=s.c.length-1,c=s.c,r=s.rows;
  const m20=s.sma20[n];let ss=0;for(let k=n-19;k<=n;k++)ss+=(c[k]-m20)**2;const sd=Math.sqrt(ss/20);
  let tr=0;for(let i=n-13;i<=n;i++)tr+=Math.max(r[i].h-r[i].l,Math.abs(r[i].h-c[i-1]),Math.abs(r[i].l-c[i-1]));const atr=tr/14;
  const hh=Math.max(...r.slice(n-13).map(x=>x.h)),ll=Math.min(...r.slice(n-13).map(x=>x.l));
  return {n,last:c[n],m20,sd,atr,stoch:(c[n]-ll)/(hh-ll)*100,ret:p=>c[n]/c[n-p]-1};
}
const [SYM_US,SYM_AR]=CFG.syms;
{const d=SD(SYM_US).rows.at(-1).d;document.getElementById('asof').textContent=fdate(d)+' ('+['domingo','lunes','martes','miércoles','jueves','viernes','sábado'][new Date(d+'T12:00:00Z').getUTCDay()]+')';}
const sumEl=document.getElementById('summary'),indEl=document.getElementById('indTables');
for(const sym of CFG.syms){
  const s=SD(sym),st=stats(sym),cf=CFG[sym],n=st.n,d=cf.dec;
  sumEl.insertAdjacentHTML('beforeend',`<div class="card">
    <div style="display:flex;justify-content:space-between;align-items:baseline"><h3 style="margin:0">${cf.name}</h3><span class="badge bear">${CFG.badge}</span></div>
    <div style="font-size:30px;font-weight:650;margin-top:6px">${cf.cur} ${fmt(st.last,d)}</div>
    <div class="tiles">
      <div class="tile"><div class="k">1 mes</div><div class="v ${st.ret(20)<0?'bear':'bull'}">${pct(st.ret(20))}</div></div>
      <div class="tile"><div class="k">6 meses</div><div class="v ${st.ret(120)<0?'bear':'bull'}">${pct(st.ret(120))}</div></div>
      <div class="tile"><div class="k">vs SMA 200</div><div class="v ${st.last<s.sma200[n]?'bear':'bull'}">${pct(st.last/s.sma200[n]-1)}</div></div>
      <div class="tile"><div class="k">RSI 14</div><div class="v">${fmt(s.rsi[n],1)}</div></div>
    </div></div>`);
  const row=(k,v,x='')=>`<tr><td>${k}</td><td class="n">${v}</td><td>${x}</td></tr>`;
  const smaRow=p=>row('SMA '+p,fmt(s['sma'+p][n],d),`precio ${pct(st.last/s['sma'+p][n]-1)}`);
  indEl.insertAdjacentHTML('beforeend',`<div class="card"><h3>${cf.name} (${cf.cur})</h3><table>
    <tr><th>Indicador</th><th style="text-align:right">Valor</th><th>Lectura</th></tr>
    ${row('Cierre',fmt(st.last,d),'')}
    ${smaRow(20)}${smaRow(50)}${smaRow(100)}${smaRow(200)}
    ${row('Pendiente SMA 50 (20 ruedas)',pct(s.sma50[n]/s.sma50[n-20]-1),'sigue cayendo')}
    ${row('RSI 14',fmt(s.rsi[n],1),`hace 20 ruedas: ${fmt(s.rsi[n-20],1)}`)}
    ${row('MACD / señal',`${fmt(s.macd[n],d)} / ${fmt(s.sig[n],d)}`,'cruce alcista bajo cero')}
    ${row('Histograma MACD',fmt(s.hist[n],d),`hace 5 ruedas: ${fmt(s.hist[n-5],d)}`)}
    ${row('Bollinger 20 (inf / sup)',`${fmt(st.m20-2*st.sd,d)} / ${fmt(st.m20+2*st.sd,d)}`,`ancho ${fmt(4*st.sd/st.m20*100,1)}%`)}
    ${row('ATR 14',fmt(st.atr,d),`${fmt(st.atr/st.last*100,1)}% diario`)}
    ${row('Estocástico %K 14',fmt(st.stoch,1),CFG.stochNote)}
    ${row('Rendimiento 3 meses',pct(st.ret(60)),'')}
    ${row('Rendimiento 1 año',pct(st.ret(250)),'')}
  </table></div>`);
}
const ccl=SD(SYM_AR).c.at(-1)*CFG.ratio/SD(SYM_US).c.at(-1);
document.getElementById('ccl').textContent=`${fmt(SD(SYM_AR).c.at(-1),1)} × ${CFG.ratio} / ${fmt(SD(SYM_US).c.at(-1),2)} ≈ $ ${fmt(ccl,0)}`;

// ===== Motor de ondas de Elliott =====
// Escala: diario aritmética; semanal logarítmica (10 años, movimientos de varias veces el precio).
const EW_THR={D:[0.10,0.15,0.20,0.30,0.45],W:[0.15,0.25,0.35,0.50,0.75,1.00]};
function zigzag(rows,pct){
  const piv=[];let dir=0,extI=0,hiI=0,loI=0;
  for(let i=1;i<rows.length;i++){
    if(dir===0){
      if(rows[i].h>rows[hiI].h)hiI=i; if(rows[i].l<rows[loI].l)loI=i;
      if(rows[hiI].h/rows[loI].l-1>=pct){ if(loI<hiI){piv.push({i:loI,p:rows[loI].l});dir=1;extI=hiI;} else {piv.push({i:hiI,p:rows[hiI].h});dir=-1;extI=loI;} }
      continue;
    }
    if(dir===1){ if(rows[i].h>=rows[extI].h)extI=i; else if(rows[extI].h/rows[i].l-1>=pct){piv.push({i:extI,p:rows[extI].h});dir=-1;extI=i;} }
    else { if(rows[i].l<=rows[extI].l)extI=i; else if(rows[i].h/rows[extI].l-1>=pct){piv.push({i:extI,p:rows[extI].l});dir=1;extI=i;} }
  }
  if(dir!==0)piv.push({i:extI,p:dir===1?rows[extI].h:rows[extI].l,tent:true});
  return piv;
}
const FAM={
  IMP:{labels:['1','2','3','4','5'],kmin:3,kmax:5,name:'Impulso'},
  IMPABC:{labels:['1','2','3','4','5','A','B','C'],kmin:6,kmax:8,name:'Impulso + corrección A-B-C'},
  ABC:{labels:['A','B','C'],kmin:3,kmax:3,name:'Corrección A-B-C'},
  ABCIMP:{labels:['A','B','C','1','2','3','4','5'],kmin:4,kmax:8,name:'Corrección A-B-C + nuevo impulso'}
};
function fibScore(r,targets){let b=0;for(const t of targets)b=Math.max(b,Math.exp(-(Math.log(r/t)**2)/(2*0.12**2)));return b;}
function ewCount(tf,sym,thr,variant,pts,fam){
  const LOG=tf==='W', V=p=>LOG?Math.log(p):p, IV=v=>LOG?Math.exp(v):v;
  const k=pts.length-1, F=FAM[fam], labels=F.labels.slice(0,k);
  const seg=[];for(let j=0;j<k;j++)seg.push({a:V(pts[j].p),b:V(pts[j+1].p),L:Math.abs(V(pts[j+1].p)-V(pts[j].p)),lab:labels[j]});
  const up0=pts[1].p>pts[0].p;
  const rules=[],guides=[];let invalid=false;
  const rule=(name,state)=>{rules.push({name,state});if(state===false)invalid=true;};
  const live=k-1; // índice del segmento en curso
  const impStart=fam==='ABCIMP'?3:0;
  const hasImp=fam!=='ABC'&&k>impStart;
  // --- reglas del impulso ---
  if(hasImp){
    const s=j=>seg[impStart+j], n=k-impStart, bull=fam==='ABCIMP'?!up0:up0, beyond=(x,y)=>bull?x>y:x<y;
    if(n>=2) rule('Onda 2 no retrocede más del 100% de la onda 1', s(1).L<s(0).L);
    if(n>=3){ const ok=beyond(s(2).b,s(1).a); rule('Onda 3 supera el final de la onda 1', ok?true:(impStart+2===live?'pend':false)); }
    if(n>=4) rule('Onda 4 no se superpone con la onda 1', beyond(s(3).b,s(0).b));
    if(n>=5){
      const L1=s(0).L,L3=s(2).L,L5=s(4).L, isLive=impStart+4===live;
      if(L3<L1) rule('Onda 3 no es la más corta', L5<L3?(isLive?'pend':true):false); else rule('Onda 3 no es la más corta', true);
      const trunc=beyond(s(4).b,s(2).b); if(!isLive)rule('Onda 5 supera el final de la onda 3 (sin truncamiento)', trunc?true:'warn'); else rule('Onda 5 supera el final de la onda 3 (sin truncamiento)', trunc?true:'pend');
    }
    // pautas Fibonacci
    if(n>=3) guides.push({name:'Retroceso onda 2 (ideal 50–61,8%)',r:s(1).L/s(0).L,sc:fibScore(s(1).L/s(0).L,[0.5,0.618])});
    if(n>=4) guides.push({name:'Onda 3 / onda 1 (ideal 1,618 o 2,618)',r:s(2).L/s(0).L,sc:fibScore(s(2).L/s(0).L,[1.618,2.618])});
    if(n>=5){ guides.push({name:'Retroceso onda 4 (ideal 23,6–38,2%)',r:s(3).L/s(2).L,sc:fibScore(s(3).L/s(2).L,[0.236,0.382])});
      const a2=s(1).L/s(0).L,a4=s(3).L/s(2).L; guides.push({name:'Alternancia ondas 2 y 4 (profundidad distinta)',r:a2/a4,sc:Math.min(1,Math.abs(a2-a4)/0.3)}); }
    if(n>=6) guides.push({name:'Onda 5 / onda 1 (ideal 0,618, 1 o 1,618)',r:s(4).L/s(0).L,sc:fibScore(s(4).L/s(0).L,[0.618,1,1.618])});
  }
  // --- reglas de la corrección ---
  const cStart=fam==='IMPABC'?5:(fam==='ABC'||fam==='ABCIMP')?0:-1;
  let ctype='';
  if(cStart>=0&&k>cStart+1){
    const A=seg[cStart],B=seg[cStart+1],rb=B.L/A.L,bLive=cStart+1===live;
    if(rb>1.382) rule('Onda B no retrocede más del 138,2% de A', bLive?false:false);
    else rule('Onda B no retrocede más del 138,2% de A', true);
    ctype=rb<0.9?'zigzag':rb<=1?'plana regular':'plana expandida';
    if(k>cStart+2){
      const C=seg[cStart+2],cLive=cStart+2===live,dirA=A.b<A.a, pastA=dirA?C.b<A.b:C.b>A.b;
      if(ctype==='zigzag') rule('Onda C supera el final de A (zigzag)', pastA?true:(cLive?'pend':false));
      if(!cLive||fam==='ABCIMP') guides.push({name:'Onda C / onda A (ideal 1 o 1,618)',r:C.L/A.L,sc:fibScore(C.L/A.L,[1,1.618,0.618])});
    }
    if(!bLive) guides.push({name:ctype==='zigzag'?'Retroceso onda B (ideal 50–61,8%)':'Onda B / onda A (plana: 90–138%)',r:rb,sc:ctype==='zigzag'?fibScore(rb,[0.5,0.618]):1});
    if(fam==='ABC'){ // contexto: el tramo que corrige
      const prev=pts.prev; if(prev){const Pm=Math.abs(V(pts[0].p)-V(prev.p)), endC=k>2?seg[2].b:seg[k-1].b, ret=Math.abs(endC-V(pts[0].p))/Pm;
        rule('La corrección no supera el inicio del tramo que corrige', ret<1); }
    }
  }
  // regla de extremo: el inicio del patrón debe ser el extremo del rango que cubre
  const allP=pts.map(p=>p.p), st=pts[0].p, isMax=st>=Math.max(...allP), isMin=st<=Math.min(...allP);
  rule('El inicio del patrón es el extremo de todo el recorrido', (fam==='IMP'||fam==='IMPABC')?(up0?isMin:isMax):(fam==='ABC'||fam==='ABCIMP')?(up0?isMin:isMax)||fam==='ABCIMP':true);
  // --- objetivos e invalidación para la onda en curso ---
  const cur=seg[live], curLab=cur.lab, bullCur=cur.b>cur.a;
  const tgt=[];let inval=null;const P=(base,dist,sign)=>IV(base+sign*dist);
  const sg=j=>seg[j];
  if(curLab==='2'){const w1=sg(live-1);[0.5,0.618].forEach(r=>tgt.push({r:`${fmt(r*100,1)}% de la 1`,p:P(w1.b,r*w1.L,w1.b>w1.a?-1:1)}));inval=pts[live-1].p;}
  if(curLab==='3'){const w1=sg(live-2);[1,1.618].forEach(r=>tgt.push({r:`${fmt(r,3)} × onda 1`,p:P(cur.a,r*w1.L,w1.b>w1.a?1:-1)}));inval=pts[live-2].p;}
  if(curLab==='4'){const w3=sg(live-1);[0.236,0.382,0.5].forEach(r=>tgt.push({r:`${fmt(r*100,1)}% de la 3`,p:P(w3.b,r*w3.L,w3.b>w3.a?-1:1)}));inval=pts[live-2].p;}
  if(curLab==='5'){const w1=sg(live-4),w3=sg(live-2),d=w1.b>w1.a?1:-1;tgt.push({r:'onda 5 = 0,618 × onda 1',p:P(cur.a,0.618*w1.L,d)});tgt.push({r:'onda 5 = onda 1',p:P(cur.a,w1.L,d)});inval=pts[live-3].p;}
  if(curLab==='A'&&fam==='IMPABC'){const tot=Math.abs(seg[4].b-seg[0].a),d=seg[4].b>seg[0].a?-1:1;[0.382,0.5,0.618].forEach(r=>tgt.push({r:`${fmt(r*100,1)}% del impulso`,p:P(seg[4].b,r*tot,d)}));}
  if(curLab==='B'){const A=sg(live-1),d=A.b>A.a?-1:1;[0.5,0.618].forEach(r=>tgt.push({r:`${fmt(r*100,1)}% de A`,p:P(A.b,r*A.L,d)}));inval=IV(A.b+d*1.382*A.L);}
  if(curLab==='C'){const A=sg(live-2),d=A.b>A.a?1:-1;[1,1.618].forEach(r=>tgt.push({r:`C = ${fmt(r,3)} × A`,p:P(cur.a,r*A.L,d)}));const B=sg(live-1);inval=IV(B.a+(B.b>B.a?1:-1)*1.382*A.L);}
  if(curLab==='1'){inval=pts[live].p; if(fam==='ABCIMP'){const tot=Math.abs(seg[2].b-seg[0].a),d=seg[2].b>seg[0].a?-1:1;[0.382,0.5,0.618].forEach(r=>tgt.push({r:`${fmt(r*100,1)}% de toda la A-B-C`,p:P(seg[2].b,r*tot,d)}));}}
  for(let j=tgt.length-1;j>=0;j--)if(!(tgt[j].p>0))tgt.splice(j,1);
  // puntaje: promedio de pautas, con bonus por cubrir más ondas
  const gAvg=guides.length?guides.reduce((a,g)=>a+g.sc,0)/guides.length:0.4;
  const warn=rules.filter(r=>r.state==='warn').length;
  const score=invalid?0:Math.max(0,Math.min(1,gAvg*(0.55+0.09*Math.min(guides.length,5))-0.1*warn));
  const dirTxt=(fam==='ABCIMP'?!up0:up0)?'alcista':'bajista';
  const pattern=fam==='IMP'?`Impulso ${dirTxt}`:fam==='IMPABC'?`Impulso ${dirTxt} completo + corrección`:fam==='ABC'?`Corrección A-B-C ${up0?'alcista':'bajista'}${ctype?' ('+ctype+')':''}`:`Corrección A-B-C${ctype?' ('+ctype+')':''} + nuevo impulso ${dirTxt}`;
  const rowsTF=S[tf+'|'+sym].rows;
  return {tf,sym,thr,variant,fam,pattern,ctype,k,
    points:pts.map((p,j)=>({i:p.i,p:p.p,label:j===0?(fam==='ABC'||fam==='ABCIMP'?'':'0'):labels[j-1],d:rowsTF[p.i].d})),
    cur:curLab,curDir:bullCur?'sube':'baja',rules,guides,valid:!invalid,score,targets:tgt,inval,
    from:rowsTF[pts[0].i].d,to:rowsTF[pts.at(-1).i].d};
}
function ewRun(tf,sym){
  const rows=S[tf+'|'+sym].rows,last=rows.length-1,out=[],seen=new Map();
  for(const thr of EW_THR[tf]){
    const piv=zigzag(rows,thr);if(piv.length<3)continue;
    const variants=[{name:'sigue',pts:piv}];
    const tp=piv.at(-1);
    if(tp.i<last){const nowP=rows[last].c;variants.push({name:'giró',pts:piv.concat([{i:last,p:nowP,now:true}])});}
    for(const v of variants){const P=v.pts,m=P.length;
      for(let s=Math.max(0,m-9);s<=m-4;s++){const k=m-1-s;
        for(const fam of Object.keys(FAM)){const F=FAM[fam];if(k<F.kmin||k>F.kmax)continue;
          const pts=P.slice(s).map(p=>({...p}));pts.prev=s>0?P[s-1]:null;
          const key=fam+'|'+pts.map(p=>p.i).join(',');
          if(seen.has(key)){seen.get(key).thrs.push(thr);continue;}
          const c=ewCount(tf,sym,thr,v.name,pts,fam);c.thrs=[thr];seen.set(key,c);out.push(c);}
      }}
  }
  out.sort((a,b)=>b.score-a.score);
  return out;
}
const EW={};for(const tf of ['D','W'])for(const sym of CFG.syms)EW[tf+'|'+sym]=ewRun(tf,sym);
window.EW=EW;

// ===== Gráfico =====
const RANGES={D:[['3M',63],['6M',126],['1A',252],['2A',9999]],W:[['1A',52],['3A',156],['5A',260],['10A',9999]]};
let cur={sym:SYM_US,tf:'D',n:126};let ewSel=null;
const svg=document.getElementById('chart'),tip=document.getElementById('tip'),box=document.getElementById('chartbox');
const NS='http://www.w3.org/2000/svg';
function el(tag,attrs,parent){const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);(parent||svg).appendChild(e);return e;}
function niceTicks(min,max,count){const span=max-min,step0=span/count,mag=10**Math.floor(Math.log10(step0)),err=step0/mag;const step=(err>=7.5?10:err>=3.5?5:err>=1.5?2:1)*mag;const t=[];for(let v=Math.ceil(min/step)*step;v<=max+1e-9;v+=step)t.push(v);return t;}
function renderRangeButtons(){const g=document.getElementById('rngSeg');g.innerHTML=RANGES[cur.tf].map(([l,n])=>`<button data-n="${n}" aria-pressed="${n===cur.n}">${l}</button>`).join('');}

function render(){
  const s=S[cur.tf+'|'+cur.sym],cf=CFG[cur.sym],N=s.c.length,start=Math.max(0,N-cur.n),idx=[];for(let i=start;i<N;i++)idx.push(i);
  const W=box.clientWidth,mL=8,mR=64,H1=380,H2=100,H3=110,gap=18,top=8,bot=26;
  const H=top+H1+gap+H2+gap+H3+bot;
  svg.setAttribute('width',W);svg.setAttribute('height',H);svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.innerHTML='';
  const pw=W-mL-mR,bw=pw/idx.length,x=i=>mL+(i-start+0.5)*bw;
  const showEW=ewSel&&ewSel.sym===cur.sym&&ewSel.tf===cur.tf;
  const LOGY=cur.tf==='W';
  let lo=Infinity,hi=-Infinity;
  for(const i of idx){lo=Math.min(lo,s.rows[i].l);hi=Math.max(hi,s.rows[i].h);for(const k of ['sma20','sma50','sma200'])if(s[k][i]!=null){lo=Math.min(lo,s[k][i]);hi=Math.max(hi,s[k][i]);}}
  const lv=showEW||cur.tf==='W'?[]:cf.levels.filter(l=>l.v>=lo*0.97&&l.v<=hi*1.03);for(const l of lv){lo=Math.min(lo,l.v);hi=Math.max(hi,l.v);}
  const ewLines=[];
  if(showEW){const span=hi-lo;for(const t of ewSel.targets)if(t.p>lo-span*0.6&&t.p<hi+span*0.6)ewLines.push({v:t.p,kind:'T'});
    if(ewSel.inval!=null&&ewSel.inval>lo-span*0.6&&ewSel.inval<hi+span*0.6)ewLines.push({v:ewSel.inval,kind:'X'});
    for(const l of ewLines){lo=Math.min(lo,l.v);hi=Math.max(hi,l.v);}}
  const tY=v=>LOGY?Math.log(v):v;let tlo=tY(lo),thi=tY(hi);const pad=(thi-tlo)*0.05;tlo-=pad;thi+=pad;
  const y1=v=>top+H1-(tY(v)-tlo)/(thi-tlo)*H1;
  const p2=top+H1+gap,y2=v=>p2+H2-v/100*H2;
  const p3=p2+H2+gap;let mx=0;for(const i of idx)mx=Math.max(mx,Math.abs(s.macd[i]),Math.abs(s.sig[i]),Math.abs(s.hist[i]));mx*=1.1;
  const y3=v=>p3+H3/2-v/mx*(H3/2);
  const yt=LOGY?(()=>{const a=[];const lo2=Math.exp(tlo),hi2=Math.exp(thi);for(let e=Math.floor(Math.log10(lo2));e<=Math.ceil(Math.log10(hi2));e++)for(const m of [1,2,5]){const v=m*10**e;if(v>=lo2&&v<=hi2)a.push(v);}return a.length>=3?a:niceTicks(lo2,hi2,5);})():niceTicks(tlo,thi,6);
  for(const t of yt){el('line',{x1:mL,x2:mL+pw,y1:y1(t),y2:y1(t),stroke:'var(--grid)'});el('text',{x:mL+pw+6,y:y1(t)+4,class:'gl'}).textContent=fmt(t,t<10&&t%1?1:0);}
  for(const t of [30,50,70]){el('line',{x1:mL,x2:mL+pw,y1:y2(t),y2:y2(t),stroke:t===50?'var(--grid)':'var(--axis)','stroke-dasharray':t===50?'':'3 3'});el('text',{x:mL+pw+6,y:y2(t)+4}).textContent=t;}
  el('line',{x1:mL,x2:mL+pw,y1:y3(0),y2:y3(0),stroke:'var(--axis)'});
  el('text',{x:mL+4,y:p2+11}).textContent='RSI 14';el('text',{x:mL+4,y:p3+11}).textContent='MACD 12/26/9';
  if(LOGY)el('text',{x:mL+4,y:top+12}).textContent='Escala logarítmica · velas semanales';
  // marcas de tiempo
  const months=idx.length*(cur.tf==='W'?12/52:12/252),every=months>60?12:months>30?6:months>14?3:months>7?2:1;
  let pm='';for(const i of idx){const m=s.rows[i].d.slice(0,7);if(m!==pm&&i!==start){const mm=+m.slice(5,7);if((mm-1)%every===0){el('line',{x1:x(i),x2:x(i),y1:top,y2:p3+H3,stroke:'var(--grid)'});el('text',{x:x(i),y:H-8,'text-anchor':'middle'}).textContent=every>=12?m.slice(0,4):MES[mm-1]+(mm===1?' '+m.slice(2,4):'');}}pm=m;}
  for(const l of lv){const col=l.t==='S'?'var(--upText)':'var(--downText)';el('line',{x1:mL,x2:mL+pw,y1:y1(l.v),y2:y1(l.v),stroke:col,'stroke-dasharray':'6 4','stroke-width':1.25,opacity:.85});}
  for(const l of ewLines){el('line',{x1:mL,x2:mL+pw,y1:y1(l.v),y2:y1(l.v),stroke:l.kind==='T'?'var(--s1)':'var(--ink2)','stroke-dasharray':l.kind==='T'?'2 3':'8 4','stroke-width':l.kind==='T'?1.25:1.75});}
  const cw=Math.max(1,Math.min(10,bw*0.65));
  for(const i of idx){const r=s.rows[i],up=r.c>=r.o,col=up?'var(--up)':'var(--down)';
    el('line',{x1:x(i),x2:x(i),y1:y1(r.h),y2:y1(r.l),stroke:col,'stroke-width':1,opacity:showEW?.55:1});
    const ytp=y1(Math.max(r.o,r.c)),yb=y1(Math.min(r.o,r.c));el('rect',{x:x(i)-cw/2,y:ytp,width:cw,height:Math.max(1,yb-ytp),fill:col,opacity:showEW?.55:1});}
  const path=(arr,yf)=>{let d='';for(const i of idx){if(arr[i]==null)continue;d+=(d?'L':'M')+x(i).toFixed(1)+','+yf(arr[i]).toFixed(1);}return d;};
  const smaOp=showEW?.35:1;
  el('path',{d:path(s.sma20,y1),fill:'none',stroke:'var(--s1)','stroke-width':2,opacity:smaOp});
  el('path',{d:path(s.sma50,y1),fill:'none',stroke:'var(--s2)','stroke-width':2,opacity:smaOp});
  el('path',{d:path(s.sma200,y1),fill:'none',stroke:'var(--s7)','stroke-width':2,opacity:smaOp});
  el('path',{d:path(s.rsi,y2),fill:'none',stroke:'var(--s1)','stroke-width':1.5});
  const hw=Math.max(1,bw*0.6);for(const i of idx){const h=s.hist[i];el('rect',{x:x(i)-hw/2,y:Math.min(y3(0),y3(h)),width:hw,height:Math.max(.5,Math.abs(y3(h)-y3(0))),fill:h>=0?'var(--up)':'var(--down)',opacity:.55});}
  el('path',{d:path(s.macd,y3),fill:'none',stroke:'var(--s1)','stroke-width':1.5});
  el('path',{d:path(s.sig,y3),fill:'none',stroke:'var(--s2)','stroke-width':1.5});
  // conteo de Elliott
  if(showEW){const pts=ewSel.points.filter(p=>p.i>=start);
    let d='';pts.forEach((p,j)=>{d+=(j?'L':'M')+x(p.i).toFixed(1)+','+y1(p.p).toFixed(1);});
    el('path',{d,fill:'none',stroke:'var(--ink)','stroke-width':2,'stroke-linejoin':'round'});
    const last=ewSel.points.at(-1);
    pts.forEach((p,j)=>{const nx=ewSel.points[ewSel.points.indexOf(p)+1],pv=ewSel.points[ewSel.points.indexOf(p)-1];
      const isHigh=(nx&&nx.p<p.p)||(!nx&&pv&&pv.p<p.p);const yy=y1(p.p)+(isHigh?-14:18);
      el('circle',{cx:x(p.i),cy:y1(p.p),r:4,fill:'var(--surface)',stroke:'var(--ink)','stroke-width':2});
      if(p.label){const lab=p===last?`(${p.label})`:p.label;const t=el('text',{x:x(p.i),y:yy,'text-anchor':'middle',style:'font-size:14px;font-weight:700;fill:var(--ink);paint-order:stroke;stroke:var(--surface);stroke-width:4px'});t.textContent=lab;}});
  }
  // etiquetas de precio a la derecha
  const lc=s.c[N-1];
  const tags=lv.map(l=>({v:l.v,y:y1(l.v),kind:l.t})).concat(ewLines.map(l=>({v:l.v,y:y1(l.v),kind:l.kind})));tags.push({v:lc,y:y1(lc),kind:'LAST'});
  tags.sort((a,b)=>a.y-b.y);for(let k=1;k<tags.length;k++)if(tags[k].y-tags[k-1].y<17)tags[k].y=tags[k-1].y+17;
  for(let k=tags.length-2;k>=0;k--)if(tags[k].y>tags[k+1].y-17)tags[k].y=tags[k+1].y-17;
  const tcol={S:'var(--upText)',R:'var(--downText)',T:'var(--s1)',X:'var(--ink2)'};
  for(const t of tags){const txt=(t.kind==='X'?'✕ ':'')+fmt(t.v,t.v<100?2:0);
    if(t.kind==='LAST'){el('rect',{x:mL+pw+1,y:t.y-8,width:mR-2,height:16,rx:3,fill:'var(--ink)'});el('text',{x:mL+pw+6,y:t.y+4,style:'fill:var(--surface);font-weight:600'}).textContent=txt;}
    else{el('rect',{x:mL+pw+1,y:t.y-8,width:mR-2,height:16,rx:3,fill:'var(--surface)',stroke:tcol[t.kind]});el('text',{x:mL+pw+6,y:t.y+4,style:`fill:${tcol[t.kind]};font-weight:600`}).textContent=txt;}}
  svg.querySelectorAll('text.gl').forEach(e=>{const yy=+e.getAttribute('y')-4;if(tags.some(t=>Math.abs(t.y-yy)<14))e.remove();});
  // leyenda dinámica
  document.getElementById('legLevels').style.display=lv.length?'':'none';
  document.getElementById('legEW').style.display=showEW?'':'none';
  document.getElementById('smaUnit').textContent=cur.tf==='W'?' (semanas)':'';
  // cruz y tooltip
  const cross=el('line',{x1:0,x2:0,y1:top,y2:p3+H3,stroke:'var(--ink2)','stroke-dasharray':'2 3',visibility:'hidden'});
  const hit=el('rect',{x:mL,y:top,width:pw,height:p3+H3-top,fill:'transparent'});
  hit.addEventListener('mousemove',ev=>{const rb=svg.getBoundingClientRect();const px=ev.clientX-rb.left;let i=start+Math.floor((px-mL)/bw);i=Math.max(start,Math.min(N-1,i));
    cross.setAttribute('x1',x(i));cross.setAttribute('x2',x(i));cross.setAttribute('visibility','visible');
    const r=s.rows[i],dd=cf.dec;const R=(k,v)=>`<div class="r">${k}<b>${v}</b></div>`;
    tip.innerHTML=`<div class="d">${cur.tf==='W'?'Semana del ':''}${fdate(r.d)}</div>${R('Apertura',fmt(r.o,dd))}${R('Máximo',fmt(r.h,dd))}${R('Mínimo',fmt(r.l,dd))}${R('Cierre',fmt(r.c,dd))}${R(cur.tf==='W'?'Var. semana':'Var. día',i>0?pct(r.c/s.c[i-1]-1):'–')}${R('Volumen',r.v.toLocaleString('es-AR'))}${R('SMA 20 / 50',fmt(s.sma20[i],dd)+' / '+fmt(s.sma50[i],dd))}${R('SMA 200',fmt(s.sma200[i],dd))}${R('RSI 14',fmt(s.rsi[i],1))}${R('MACD / hist.',fmt(s.macd[i],dd)+' / '+fmt(s.hist[i],dd))}`;
    tip.style.display='block';const tw=tip.offsetWidth;let tx=x(i)+14;if(tx+tw>W)tx=x(i)-tw-14;tip.style.left=tx+'px';tip.style.top=(ev.clientY-rb.top-60)+'px';});
  hit.addEventListener('mouseleave',()=>{tip.style.display='none';cross.setAttribute('visibility','hidden');});
}

// ===== Panel de Elliott =====
const TFN={D:'diario',W:'semanal'};
function ruleIcon(st){return st===true?'<span class="bull">✓</span>':st===false?'<span class="bear">✗</span>':st==='pend'?'<span title="pendiente">…</span>':'<span title="advertencia">!</span>';}
function countTitle(c){const p=c.points;return `${c.pattern} desde ${fp(c.sym,p[0].p)} (${fdate(p[0].d)})`;}
function curTxt(c){return c.cur? `En curso: onda <b>${c.cur}</b> (${c.curDir})`:'';}
function ewCard(c,rank){
  const tg=c.targets.length?c.targets.map(t=>`${fp(c.sym,t.p)} <span class="note">(${t.r})</span>`).join(' · '):'–';
  const seq=c.points.map(p=>`${p.label||'inicio'} ${fp(c.sym,p.p)}`).join(' → ');
  return `<div class="card ewc" data-key="${rank}">
   <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><h3 style="margin:0">#${rank+1} · ${countTitle(c)}</h3><span class="badge">Puntaje ${fmt(c.score*100,0)}</span></div>
   <div class="bar"><i style="width:${Math.round(c.score*100)}%"></i></div>
   <p style="margin:6px 0">${curTxt(c)} · umbral de giro ${c.thrs.map(t=>fmt(t*100,0)+'%').join(', ')} · último tramo: ${c.variant==='giró'?'se toma como que ya giró':'se toma como que sigue'}</p>
   <p class="note" style="margin:0 0 6px">${seq}</p>
   <table><tr><td>Objetivos de la onda en curso</td><td>${tg}</td></tr><tr><td>Invalidación</td><td>${c.inval!=null?'<b>'+fp(c.sym,c.inval)+'</b>':'–'}</td></tr>
   <tr><td>Reglas</td><td>${c.rules.map(r=>ruleIcon(r.state)+' '+r.name).join('<br>')}</td></tr>
   <tr><td>Pautas Fibonacci</td><td>${c.guides.map(g=>`${g.name}: <b>${fmt(g.r,2)}</b> (${fmt(g.sc*100,0)}%)`).join('<br>')||'–'}</td></tr></table>
   <button class="btn" data-show="${rank}">Ver en el gráfico</button></div>`;
}
function renderEW(){
  const list=EW[cur.tf+'|'+cur.sym],valid=list.filter(c=>c.valid);
  document.getElementById('ewCtx').textContent=`${CFG[cur.sym].name} · ${TFN[cur.tf]}`;
  document.getElementById('ewStats').textContent=`${list.length} combinaciones probadas · ${valid.length} cumplen todas las reglas · ${list.length-valid.length} descartadas`;
  document.getElementById('ewTop').innerHTML=valid.slice(0,5).map((c,j)=>ewCard(c,list.indexOf(c))).join('');
  document.getElementById('ewAll').innerHTML=`<tr><th>#</th><th>Patrón</th><th>Desde → hasta</th><th>En curso</th><th>Umbral</th><th>Último tramo</th><th>Reglas que fallan</th><th style="text-align:right">Puntaje</th><th></th></tr>`+
    list.map((c,j)=>`<tr class="${c.valid?'':'inv'}"><td>${j+1}</td><td>${c.pattern}</td><td>${fdate(c.from)} → ${fdate(c.to)}</td><td>${c.cur}</td><td>${c.thrs.map(t=>fmt(t*100,0)+'%').join(', ')}</td><td>${c.variant}</td><td>${c.rules.filter(r=>r.state===false).map(r=>r.name).join('; ')||(c.rules.some(r=>r.state==='warn')?'(onda 5 truncada)':'—')}</td><td class="n">${c.valid?fmt(c.score*100,0):'✗'}</td><td><button class="btn sm" data-show="${j}">Ver</button></td></tr>`).join('');
}
document.getElementById('ewSection').addEventListener('click',e=>{const b=e.target.closest('[data-show]');if(!b)return;
  const c=EW[cur.tf+'|'+cur.sym][+b.dataset.show];ewSel=c;
  const N=S[c.tf+'|'+c.sym].rows.length,need=N-c.points[0].i+5;const opt=RANGES[cur.tf].find(([,n])=>n>=need)||RANGES[cur.tf].at(-1);cur.n=opt[1];renderRangeButtons();
  document.getElementById('ewSelTxt').innerHTML=`Mostrando en el gráfico: <b>${countTitle(c)}</b>. ${curTxt(c)}. <button class="btn sm" id="ewClear">Quitar conteo</button>`;
  render();document.getElementById('chartTop').scrollIntoView({behavior:'smooth'});});
document.addEventListener('click',e=>{if(e.target.id==='ewClear'){ewSel=null;document.getElementById('ewSelTxt').textContent='';render();}});

function bindSeg(id,fn){const g=document.getElementById(id);g.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;g.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));fn(b);render();});}
bindSeg('symSeg',b=>{cur.sym=b.dataset.sym;renderEW();});
bindSeg('tfSeg',b=>{cur.tf=b.dataset.tf;cur.n=cur.tf==='W'?260:126;renderRangeButtons();renderEW();});
bindSeg('rngSeg',b=>cur.n=+b.dataset.n);
window.addEventListener('resize',render);
renderRangeButtons();renderEW();render();
