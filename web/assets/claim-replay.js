'use strict';
// Animate existing receipt paths only on request. The final map remains usable without JS.
const replay=document.getElementById('case-replay');
const map=document.getElementById('route-map');
const state=document.getElementById('case-progress');
if(replay&&map&&state) {
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const paths=[...map.querySelectorAll('path')];
 let tick=null;
 if(paths.length===12) {
  replay.hidden=false;
  const finish=()=>{
    if(tick!==null)clearTimeout(tick);
    tick=null;
    map.classList.remove('replay');
    replay.lastChild.textContent=' Replay the 12 routes';
    state.textContent='12 buys matched to 5 distinct mints.';
  };
  replay.addEventListener('click',()=>{
    if(tick!==null||reduced.matches){finish();return;}
    paths.forEach((p,i)=>{
      p.style.setProperty('--length',String(Math.ceil(p.getTotalLength())+2));
      p.style.setProperty('--t',80*i+'ms');
    });
    map.querySelectorAll('g').forEach((g,i)=>{
      const its=[...g.querySelectorAll('circle')];const dot=its.at(-1);
      const seq=paths.lastIndexOf(g.querySelector('path:last-of-type'));
      if(dot){dot.classList.add('destination');dot.style.setProperty('--t',Math.max(0,seq*80+510)+'ms');}
    });
    map.classList.add('replay');
    replay.lastChild.textContent=' Skip replay';
    state.textContent='Tracing the recorded same-transaction routes.';
    tick=setTimeout(finish,1800);
  });
  document.querySelector('[data-trigger-replay]')?.addEventListener('click',()=>{if(tick===null)replay.click();});
  reduced.addEventListener('change',finish);
 }
}
