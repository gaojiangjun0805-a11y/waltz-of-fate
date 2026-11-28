import { arrowAt, edges, same, symbols } from './rules.mjs?v=6';

export const coord=([x,y])=>String.fromCharCode(65+x)+(y+1);

export function renderDuoGrid(map,board,{dots=board.dots,decorate,editable=false,locked=false}={}){
  const n=board.n, nodes=[];
  map.style.setProperty('--n',n);
  map.style.setProperty('--arrow-size',Math.min(23,124/n)+'px');
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const p=[x,y], first=same(p,board.start), second=same(p,board.otherStart), end=same(p,board.end);
    const cell=document.createElement('button');
    cell.type='button';
    cell.className='cell';
    cell.dataset.cell=x+','+y;
    cell.disabled=locked;
    cell.textContent=first?'甲':second?'乙':end?'终':symbols[arrowAt(board,p)]??'';
    cell.setAttribute('aria-label',coord(p)+' '+cell.textContent);
    if(first)cell.classList.add('is-duo-origin');
    if(second)cell.classList.add('is-duo-other');
    if(end)cell.classList.add('is-end');
    decorate?.(cell,p);
    nodes.push(cell);
  }
  function place(el,[x,y]){
    el.style.left=x/n*100+'%';
    el.style.top=y/n*100+'%';
    nodes.push(el);
  }
  for(const {a,b} of edges(dots)){
    const beam=document.createElement('span');
    beam.className='map-beam';
    const horizontal=a[1]===b[1];
    beam.style.width=horizontal?100/n+'%':'2px';
    beam.style.height=horizontal?'2px':100/n+'%';
    place(beam,[(a[0]+b[0])/2,(a[1]+b[1])/2]);
  }
  if(editable){
    const occupied=new Set(dots.map(String));
    for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){
      const vertex=document.createElement('button');
      const id=x+','+y, on=occupied.has(id);
      vertex.type='button';
      vertex.className='vertex'+(on?' on':'');
      vertex.dataset.vertex=id;
      vertex.disabled=locked;
      vertex.setAttribute('aria-pressed',String(on));
      vertex.setAttribute('aria-label','交叉点 '+(x+1)+', '+(y+1));
      place(vertex,[x,y]);
    }
  }else{
    for(const dot of dots){
      const marker=document.createElement('span');
      marker.className='map-dot';
      place(marker,dot);
    }
  }
  map.replaceChildren(...nodes);
}
