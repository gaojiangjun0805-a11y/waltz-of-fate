import { arrowAt, axes, moves, prepare, same, split, step, sweepsCell } from './rules.mjs?v=6';
import { searchRoute, vertexMask } from './route-search.mjs?v=6';

export function prepareDuo(board){
  return {
    teams:[prepare(board),prepare({...board,start:board.otherStart})],
    dots:board.dots,
    turn:0,
    order:[]
  };
}

export function duoAction(board,game,key){
  if(game.order.length===2)return {ok:false,reason:'phase'};
  const team=game.turn, partner=game.teams[1-team];
  const active={...game.teams[team],dots:game.dots};
  const spreading=active.phase==='split';
  const action=spreading?split(board,active,key):step(board,active,key);
  if(!action.ok)return action;
  if(partner.phase!=='won'){
    const destinations=spreading?action.feet:[action.to];
    if(destinations.some(pos=>same(pos,partner.pos)))return {ok:false,reason:'occupied'};
    if(action.shifts.some(change=>sweepsCell(game.dots,change,partner.pos))){
      return {ok:false,reason:'partnerSweep'};
    }
  }
  const teams=game.teams.slice();
  teams[team]=action.next;
  const order=action.next.phase==='won'?[...game.order,team]:game.order;
  const turn=action.next.phase==='split'||partner.phase==='won'?team:1-team;
  return { ...action, nextGame:{teams,dots:action.next.dots,turn,order} };
}

export function analyzeDuo(board,limit=Infinity){
  const cells=board.n**2, slots=BigInt(cells*5), mask=vertexMask(board.n);
  const walking=Object.keys(moves), splitting=Object.keys(axes);
  const distance=([x,y])=>Math.abs(x-board.end[0])+Math.abs(y-board.end[1]);
  const teamSlot=team=>{
    const beat=team.phase==='won'?4:team.phase==='split'?3:team.count%3;
    return BigInt(beat*cells+team.pos[1]*board.n+team.pos[0]);
  };
  const signature=game=>{
    const [a,b]=game.teams;
    const occupancy=(mask(game.dots)*slots+teamSlot(a))*slots+teamSlot(b);
    return occupancy*2n+BigInt(game.turn);
  };
  function* transitions(game){
    const choices=game.teams[game.turn].phase==='split'?splitting:walking;
    for(let i=choices.length-1;i>=0;i--){
      const key=choices[i];
      const action=duoAction(board,game,key);
      if(action.ok)yield [key,action.nextGame];
    }
  }
  return searchRoute({
    initial:prepareDuo(board),signature,transitions,
    estimate:game=>distance(game.teams[0].pos)+distance(game.teams[1].pos),
    cost:game=>game.teams[0].count+game.teams[1].count,
    finished:game=>game.order.length===2
  },limit);
}

function replayDuo(board,route,record){
  let game=prepareDuo(board);
  for(const key of route){
    const action=duoAction(board,game,key);
    if(!action.ok)return false;
    if(record)record(game,action);
    game=action.nextGame;
  }
  return game.order.length===2;
}

export function duoSolutionSteps(board,route){
  const steps=[];
  const valid=replayDuo(board,route,(game,action)=>{
    const team=game.turn, active=game.teams[team];
    if(active.phase==='split'){
      steps.push({kind:'split',team,from:active.pos,feet:action.feet,
        arrows:action.feet.map(cell=>arrowAt(board,cell))});
    } else {
      steps.push({kind:'move',team,from:active.pos,to:action.to,arrow:arrowAt(board,action.to),
        arrival:action.nextGame.teams[team].phase==='won'});
    }
  });
  if(!valid)throw new Error('Cannot describe an incomplete or illegal two-team solution');
  return steps;
}

export function generateDuoDots(board,count,seed=Math.floor(Math.random()*4294967296)){
  const capacity=(board.n+1)**2;
  if(!Number.isInteger(count)||count<0||count>capacity)throw new RangeError('Point count must fit the vertex grid.');
  const layout={...board,dots:[]};
  delete layout.route;
  if(count===0)return layout;

  let q=seed>>>0;
  const random=()=>((q=(Math.imul(q,1664525)+1013904223)>>>0)/4294967296);
  const vertices=Array.from({length:capacity},(_,i)=>[i%(board.n+1),Math.floor(i/(board.n+1))]);
  for(let i=vertices.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [vertices[i],vertices[j]]=[vertices[j],vertices[i]];
  }
  if(count===capacity)return {...layout,dots:vertices};

  // Favor a jointly playable layout without restricting the requested count.
  const guide=analyzeDuo(layout,3500).route, deferred=[];
  for(const point of vertices){
    if(layout.dots.length===count)break;
    layout.dots.push(point);
    if(guide&&!replayDuo(layout,guide)){
      deferred.push(layout.dots.pop());
    }
  }
  layout.dots.push(...deferred.slice(0,count-layout.dots.length));
  return layout;
}
