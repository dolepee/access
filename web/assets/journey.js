'use strict';
// Expose native horizontal scroll when a dense table cannot fit the screen.
function scrollCue(root){
  const el=document.createElement('p');
  el.className='table-more';
  el.hidden=true;
  el.textContent='Swipe or scroll the table to see more columns.';
  root.before(el);
  function update(){
    const over=root.scrollWidth>root.clientWidth+2;
    el.hidden=!over;
    if(over){
      root.tabIndex=0;
      root.setAttribute('role','region');
      if(!root.hasAttribute('aria-label'))root.setAttribute('aria-label','Scrollable data table');
    }else root.removeAttribute('tabindex');
  }
  const obs=new ResizeObserver(update);
  obs.observe(root);
  if(root.firstElementChild)obs.observe(root.firstElementChild);
  update();
}
document.querySelectorAll('.table-wrap').forEach(scrollCue);
