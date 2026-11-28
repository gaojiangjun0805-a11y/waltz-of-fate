export const moves = { U:[0,-1], L:[-1,0], D:[0,1], R:[1,0] };
export const axes = { horizontal:[1,0], vertical:[0,1], diagonal:[1,1], anti:[1,-1] };
export const splitReach = (dx,dy) => dx&&dy ? {ankle:1.39,support:.59} : {ankle:.99,support:.31};
export const symbols = { U:'↑', L:'←', D:'↓', R:'→' };
export const same = (a,b) => a[0] === b[0] && a[1] === b[1];
export const inside = (n,[x,y]) => x >= 0 && y >= 0 && x < n && y < n;
export const add = ([x,y],[dx,dy]) => [x+dx,y+dy];
const vertexKey = ([x,y]) => x + 32*y;
const mark = (n,[x,y]) => 1n << BigInt(y*n+x);
const wrap = (x,n) => (x+n)%n;
export const arrowAt = (board,p) => same(board.start,p) || same(board.end,p) ||
  (board.otherStart && same(board.otherStart,p)) ? '' : board.arrows[p[1]][p[0]];
export const visited = (board, state, p) => (state.visited & mark(board.n,p)) !== 0n;

export function prepare(board) {
  return { pos:board.start, dots:board.dots, count:0, phase:'move', visited:mark(board.n,board.start) };
}

export function edges(dots) {
  const lookup = new Map(dots.map((point,index) => [vertexKey(point),index]));
  return dots.flatMap(([x,y], i) => [[x+1,y],[x,y+1]]
    .filter(p => lookup.has(vertexKey(p)))
    .map(b => ({ a:[x,y], b, i, j:lookup.get(vertexKey(b)) })));
}

function obstacle(dots, from, to) {
  const lookup = new Set(dots.map(vertexKey));
  const [x,y] = from;
  const [dx,dy] = [to[0]-x, to[1]-y];
  if (dx && dy) {
    const vertex = [x+(dx>0?1:0), y+(dy>0?1:0)];
    if (lookup.has(vertexKey(vertex))) return 'point';
    // A unit diagonal through an adjacent cell meets grid lines only at this vertex.
    return '';
  }
  const a = [x+Number(dx>0),y+Number(dy>0)];
  const b = add(a,[Math.abs(dy),Math.abs(dx)]);
  return lookup.has(vertexKey(a)) && lookup.has(vertexKey(b)) ? 'edge' : '';
}

function shift(board,dots,delta,landing=null){
  const perpendicular=delta[0]?1:0;
  const tracks=dots.map(from=>{
    const line=from[perpendicular];
    const inLane=!landing||line===landing[perpendicular]||line===landing[perpendicular]+1;
    const target=inLane?add(from,delta):from;
    const to=target.map(v=>wrap(v,board.n+1));
    return { from,to,wrapped:!same(to,target),moved:!same(from,to) };
  });
  return { dots:tracks.map(track=>track.to),tracks,global:!landing };
}

export function step(board,state,dir) {
  if (state.phase !== 'move' || !moves[dir]) return { ok:false, reason:'phase' };
  const to = add(state.pos,moves[dir]);
  if (!inside(board.n,to)) return { ok:false, reason:'outside' };
  const blocked = obstacle(state.dots,state.pos,to);
  if (blocked) return { ok:false, reason:blocked, to };
  const arrow = arrowAt(board,to);
  const shifts = arrow ? [shift(board,state.dots,moves[arrow],to)] : [];
  if (arrow && sweepsCell(state.dots,shifts[0],to)) return { ok:false, reason:'sweep', to, shifts };
  const count = state.count+1;
  return {
    ok:true, to, shifts,
    next:{ pos:to, dots:shifts[0]?.dots ?? state.dots, count,
      visited:state.visited|mark(board.n,to),
      phase:same(board.end,to) ? 'won' : count%3 === 0 ? 'split' : 'move' }
  };
}

const cross = ([x,y],[u,v]) => x*v-y*u;
const subtract = ([x,y],[u,v]) => [x-u,y-v];
const dot = ([x,y],[u,v]) => x*u+y*v;
const epsilon = 1e-9;

// First contact of a point moving from from to to with the fixed segment a–b.
function segmentContact(from,to,a,b){
  const motion=subtract(to,from), edge=subtract(b,a), offset=subtract(a,from);
  const determinant=cross(motion,edge);
  if(Math.abs(determinant)>epsilon){
    const t=cross(offset,edge)/determinant;
    const u=cross(offset,motion)/determinant;
    return t>=-epsilon&&t<=1+epsilon&&u>=-epsilon&&u<=1+epsilon?Math.max(0,Math.min(1,t)):Infinity;
  }
  const length=dot(motion,motion);
  if(length<epsilon)return Infinity;
  if(Math.abs(cross(offset,motion))>epsilon)return Infinity;
  const first=dot(offset,motion)/length, last=dot(subtract(b,from),motion)/length;
  if(Math.max(first,last)<-epsilon||Math.min(first,last)>1+epsilon)return Infinity;
  return Math.max(0,Math.min(first,last));
}

function sweptContact(a,b,delta,leg){
  const [from,to]=leg;
  if(segmentContact(from,to,a,b)!==Infinity)return 0;
  return Math.min(
    segmentContact(a,add(a,delta),from,to),
    segmentContact(b,add(b,delta),from,to),
    segmentContact(from,subtract(from,delta),a,b),
    segmentContact(to,subtract(to,delta),a,b)
  );
}

export function sweepsCell(dots,shift,cell){
  const center=add(cell,[.5,.5]);
  for(const {a,b,i,j} of edges(dots)){
    const first=shift.tracks[i], second=shift.tracks[j];
    if(first.wrapped||second.wrapped||!first.moved)continue;
    const delta=subtract(first.to,a);
    if(!same(delta,subtract(second.to,b)))continue;
    if(segmentContact(center,subtract(center,delta),a,b)!==Infinity)return true;
  }
  return false;
}

function splitSweep(state,feet,shift,delta){
  const center=add(state.pos,[.5,.5]);
  const legs=feet.map(p=>{
    const [dx,dy]=subtract(p,state.pos);
    const near=splitReach(dx,dy).support/Math.hypot(dx,dy);
    return [add(center,[dx*near,dy*near]),add(p,[.5,.5])];
  });
  let hit=null;
  for(const {a,b,i,j} of edges(state.dots)){
    if(shift.tracks[i].wrapped||shift.tracks[j].wrapped)continue;
    legs.forEach((leg,index)=>{
      const time=sweptContact(a,b,delta,leg);
      if(time<=1&&(!hit||time<hit.time-epsilon))hit={time,leg:index};
    });
  }
  if(hit)return hit;

  // A beam that reappears at the far edge has no in-board sweep path.
  // Its final position can still make contact with a leg that is held out.
  for(const {a,b} of edges(shift.dots)){
    const leg=legs.findIndex(([from,to])=>segmentContact(from,to,a,b)!==Infinity);
    if(leg!==-1)return {time:1,leg};
  }
  return null;
}

export function split(board,state,axis) {
  if (state.phase !== 'split' || !axes[axis]) return { ok:false, reason:'phase' };
  const [dx,dy] = axes[axis];
  const feet = [add(state.pos,[-dx,-dy]), add(state.pos,[dx,dy])];
  if (feet.some(p => !inside(board.n,p))) return { ok:false, reason:'outside', feet };
  const blocked = feet.map(p => obstacle(state.dots,state.pos,p));
  const reason = blocked.find(Boolean);
  if (reason) return { ok:false, reason, feet, blocked };
  // Apply both directions simultaneously. Sequential wrapping is commutative on the vertex grid.
  const directions = feet.map(p => arrowAt(board,p)).filter(Boolean);
  const [dxTotal,dyTotal] = directions.reduce((v,d) => add(v,moves[d]),[0,0]);
  const globalShift=shift(board,state.dots,[dxTotal,dyTotal]);
  const shifts = directions.length ? [globalShift] : [];
  if(dxTotal||dyTotal){
    const hit=splitSweep(state,feet,globalShift,[dxTotal,dyTotal]);
    if(hit)return { ok:false,reason:'splitSweep',feet,shifts,hit };
  }
  return { ok:true, feet, directions, shifts, next:{ ...state, dots:globalShift.dots, phase:'move' } };
}

export function analyzeSolution(board,limit=Infinity) {
  const distance=p=>Math.abs(p[0]-board.end[0])+Math.abs(p[1]-board.end[1]);
  const moveKeys=Object.keys(moves), axisKeys=Object.keys(axes);
  const cellCount=board.n**2;
  const slotBits=BigInt(Math.ceil(Math.log2(4*cellCount)));
  const vertexBits=Array.from({length:(board.n+1)**2},(_,i)=>1n<<BigInt(i));
  const best=new Map();
  const buckets=new Map();
  let priority=distance(board.start), pending=0;

  function signature(state){
    const [x,y]=state.pos;
    const beat=state.phase==='split'?3:state.count%3;
    let occupied=0n;
    for(const [vx,vy] of state.dots)occupied|=vertexBits[vx+(board.n+1)*vy];
    // Returning to a cell is useful if the lasers or three-step phase changed.
    return (occupied<<slotBits)|BigInt(beat*cellCount+y*board.n+x);
  }

  function enqueue(state,parent,key){
    const id=signature(state);
    if((best.get(id)??Infinity)<=state.count)return;
    best.set(id,state.count);
    const cost=state.count+distance(state.pos);
    if(!buckets.has(cost))buckets.set(cost,[]);
    buckets.get(cost).push({ state,parent,key,id });
    pending++;
  }

  enqueue(prepare(board),null,null);
  while(pending){
    const bucket=buckets.get(priority);
    if(!bucket?.length){
      buckets.delete(priority++);
      continue;
    }
    const node=bucket.pop();
    pending--;
    const {state,id}=node;
    if(state.count!==best.get(id))continue;
    if(state.phase==='won'){
      const route=[];
      for(let action=node;action.parent;action=action.parent)route.push(action.key);
      return { status:'solved', route:route.reverse() };
    }
    if(limit===0)return { status:'limit', route:null };
    limit--;
    const spreading=state.phase==='split';
    const choices=spreading?axisKeys:moveKeys;
    for(let i=choices.length-1;i>=0;i--){
      const key=choices[i];
      const action=spreading?split(board,state,key):step(board,state,key);
      if(action.ok)enqueue(action.next,node,key);
    }
  }
  return { status:'unsolvable', route:null };
}

export function findSolution(board,limit=40000) {
  return analyzeSolution(board,limit).route;
}

function replay(board,route,record) {
  let state=prepare(board);
  for(const key of route){
    const spreading=state.phase==='split';
    const action=spreading?split(board,state,key):step(board,state,key);
    if(!action.ok)return false;
    if(record)record(state,key,action);
    state=action.next;
  }
  return state.phase==='won';
}

export function solutionSteps(board,route){
  const steps=[];
  const valid=replay(board,route,(state,key,action)=>{
    if(state.phase==='split'){
      steps.push({ kind:'split', key, from:state.pos, feet:action.feet,
        arrows:action.feet.map(cell=>arrowAt(board,cell)) });
    } else {
      steps.push({ kind:'move', key, from:state.pos, to:action.to, arrow:arrowAt(board,action.to) });
    }
  });
  if(!valid)throw new Error('Cannot describe an incomplete or illegal solution');
  return steps;
}

export function sample() {
  return {
    n:6, name:'原图样题', start:[1,1], end:[4,4],
    arrows:['RLRDUD','U LURL','LURDRD','DRULDU','DLRR D','UDLULR'].map(row => [...row].map(c => c.trim())),
    dots:[[2,0],[4,0],[0,1],[1,1],[4,1],[2,2],[3,3],[5,3],[1,4],[6,4],[3,5],[5,5],[2,6],[6,6]]
  };
}

export const difficultyLevels = { easy:'入门', normal:'标准', hard:'困难' };
const dotDensity = { easy:.20, normal:.36, hard:.56 };

export function suggestedDots(n,difficulty){
  return Math.round((n+1)**2*(dotDensity[difficulty]??dotDensity.normal));
}

export function newPuzzle(n,seed=Math.floor(Math.random()*4294967296),difficulty='normal',count){
  const level = Object.hasOwn(dotDensity,difficulty)?difficulty:'normal';
  const hard=level==='hard';
  const start=n===4?(hard?[1,0]:[0,0]):[1,1];
  const end=n===4?[3,3]:[n-2,n-2];
  const capacity=(n+1)**2;
  const target=count??suggestedDots(n,level);
  if(!Number.isInteger(target)||target<0||target>capacity)throw new RangeError('Point count must fit the vertex grid.');

  let q=seed>>>0;
  const random=()=>((q=(Math.imul(q,1664525)+1013904223)>>>0)/4294967296);
  const options=Object.keys(moves);
  const randomArrows=()=>Array.from({length:n},()=>Array.from({length:n},()=>options[Math.floor(random()*4)]));
  const arrows=randomArrows();
  const [x,y]=start;
  // Closing the two direct exits gives the hard layout an initial detour.
  const entrance=hard&&target>=3?[[x+1,y],[x+1,y+1],[x,y+1]]:[];
  const taken=new Set(entrance.map(vertexKey));
  const vertices=[];
  for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){
    const p=[x,y];
    if(!taken.has(vertexKey(p)))vertices.push(p);
  }
  for(let i=vertices.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [vertices[i],vertices[j]]=[vertices[j],vertices[i]];
  }
  const name='生成题 '+String((seed>>>0)%10000).padStart(4,'0');
  const board={n,name,start,end,arrows,dots:entrance,difficulty:level};
  if(target===capacity){
    board.dots.push(...vertices);
    return board;
  }
  if(target<=entrance.length)return board;
  // Place points around a route drawn on the sparse layout when possible.
  // A dense count is always honored even if additional points close that route.
  let guide=findSolution(board,3000);
  for(let attempt=0;hard&&!guide&&attempt<12;attempt++){
    board.arrows=randomArrows();
    guide=findSolution(board,3000);
  }
  const deferred=[];
  for(const vertex of vertices){
    if(board.dots.length===target)break;
    board.dots.push(vertex);
    if(guide&&!replay(board,guide)){
      board.dots.pop();
      deferred.push(vertex);
    }
  }
  board.dots.push(...deferred.slice(0,target-board.dots.length));
  return board;
}
