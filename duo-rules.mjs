import { prepare, same, split, step, sweepsCell } from './rules.mjs?v=5.2';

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
