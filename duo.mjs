import { add, arrowAt, axes, edges, inside, moves, same, symbols } from './rules.mjs?v=5.1';
import { prepareDuo, duoAction } from './duo-rules.mjs?v=5.1';
import { duoPuzzles } from './duo-puzzles.mjs?v=5.1';
import { createStage } from './stage.mjs?v=5.1';
import { setupMusic } from './music.mjs?v=5.1';

const $=id=>document.getElementById(id);
const names=['甲队','乙队'];
const feetOptions={
  horizontal:['↔','左右'],vertical:['↕','上下'],diagonal:['⤡','左上 · 右下'],anti:['⤢','左下 · 右上']
};
const directionNames={U:'向上',D:'向下',L:'向左',R:'向右'};
const failure={
  outside:'这个方向会走出盘面。',edge:'这一步会碰到激光。',point:'分腿时会踩中红点。',
  sweep:'换位的激光会扫到落脚格。',splitSweep:'换位的激光会扫到伸出的腿。',
  occupied:'另一队正在这个格子里。',partnerSweep:'换位的激光会扫到另一队。'
};
const coord=([x,y])=>String.fromCharCode(65+x)+(y+1);
let board=duoPuzzles[0], game=prepareDuo(board), history=[];
let stage, busy=false, ready=false, demo=null, noteTimer;

function note(message,ms=0){
  clearTimeout(noteTimer);
  $('stage-note').textContent=message;
  if(ms)noteTimer=setTimeout(()=>$('stage-note').textContent='',ms);
}

function renderMap(){
  const map=$('map'), n=board.n;
  const active=game.teams[game.turn];
  map.style.setProperty('--n',n);
  map.style.setProperty('--arrow-size',Math.min(23,124/n)+'px');
  const nodes=[];
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const p=[x,y];
    const first=same(p,board.start),second=same(p,board.otherStart),end=same(p,board.end);
    const cell=document.createElement('button');
    cell.type='button';
    cell.className='cell';
    cell.dataset.cell=x+','+y;
    cell.disabled=!ready||busy||Boolean(demo)||game.order.length===2;
    cell.textContent=first?'甲':second?'乙':end?'终':symbols[arrowAt(board,p)]??'';
    cell.setAttribute('aria-label',coord(p)+' '+cell.textContent);
    if(first)cell.classList.add('is-duo-origin');
    if(second)cell.classList.add('is-duo-other');
    if(end)cell.classList.add('is-end');
    if(active.phase==='move'&&Object.values(moves).some(dir=>same(add(active.pos,dir),p)))cell.classList.add('is-target');
    game.teams.forEach((team,i)=>{
      if(team.phase!=='won'&&same(team.pos,p))cell.classList.add(i?'is-team-b':'is-team-a');
    });
    nodes.push(cell);
  }
  const marker=(className,[x,y])=>{
    const el=document.createElement('span');
    el.className=className;
    el.style.left=x/n*100+'%';
    el.style.top=y/n*100+'%';
    nodes.push(el);
    return el;
  };
  for(const {a,b} of edges(game.dots)){
    const beam=marker('map-beam',[(a[0]+b[0])/2,(a[1]+b[1])/2]);
    const horizontal=a[1]===b[1];
    beam.style.width=horizontal?100/n+'%':'2px';
    beam.style.height=horizontal?'2px':100/n+'%';
  }
  for(const dot of game.dots)marker('map-dot',dot);
  map.replaceChildren(...nodes);
}

function render(){
  const team=game.teams[game.turn];
  const allDone=game.order.length===2;
  const splitting=team.phase==='split';
  const beat=splitting?3:team.count%3;
  $('phase-title').textContent=allDone?'两队已完成':names[game.turn]+' · '+(splitting?'同步分腿':'合步');
  $('phase-text').textContent=allDone?'到达顺序：'+game.order.map(i=>names[i]).join(' → '):
    splitting?'选择一条轴，伸腿归位后换队。':(game.turn?'乙队用方向键。':'甲队用 W A S D。')+'也可点地台、盘面或按钮。';
  [...$('beat').children].forEach((el,i)=>el.classList.toggle('on',i<beat));
  $('puzzle-name').textContent=board.name;
  $('map-size').textContent=board.n+' × '+board.n;
  $('stage-scale').textContent=board.n+' × '+board.n;
  $('stage-coordinate').textContent=allDone?'终点':names[game.turn]+' · '+coord(team.pos)+' · '+team.count+' 步';
  $('duo-puzzle').disabled=busy||Boolean(demo);
  $('undo').disabled=busy||!history.length;
  $('reset').disabled=busy;
  $('undo').hidden=$('reset').hidden=Boolean(demo);
  $('demo-start').hidden=Boolean(demo);
  $('demo-start').disabled=!ready||busy;
  $('demo-toggle').hidden=!demo||allDone;
  $('demo-toggle').textContent=demo?.paused?'继续演示':'暂停演示';
  $('demo-stop').hidden=!demo;

  for(const [index,el] of [...$('duo-teams').children].entries()){
    const state=game.teams[index], rank=game.order.indexOf(index);
    el.classList.toggle('active',!allDone&&index===game.turn);
    el.querySelector('span').textContent=rank>=0?'第 '+(rank+1)+' 名 · '+state.count+' 步':
      coord(state.pos)+' · '+state.count+' 步'+(index===game.turn?' · 行动':'');
  }
  renderMap();
  const pad=$('action-pad');
  pad.classList.toggle('split',splitting);
  if(demo){
    const caption=document.createElement('span');
    caption.textContent=(allDone?'演示完成':demo.paused?'演示暂停':'自动演示')+' · '+demo.index+' / '+board.route.length;
    const progress=document.createElement('progress');
    progress.max=board.route.length;
    progress.value=demo.index;
    progress.setAttribute('aria-label','演示进度');
    const wrapper=document.createElement('div');
    wrapper.className='demo-progress';
    wrapper.append(caption,progress);
    pad.replaceChildren(wrapper);
    return;
  }
  if(allDone){
    pad.replaceChildren();
    return;
  }
  const candidates=splitting?Object.entries(feetOptions):Object.entries(symbols).map(([key,glyph])=>[key,[glyph,'']]);
  pad.replaceChildren(...candidates.map(([key,[symbol,label]])=>{
    const btn=document.createElement('button');
    btn.className='act';
    btn.type='button';
    btn.dataset.key=key;
    btn.disabled=busy||!ready;
    btn.setAttribute('aria-label',label||directionNames[key]);
    const icon=document.createElement('span');
    icon.textContent=symbol;
    btn.append(icon);
    if(label){
      const text=document.createElement('small');
      text.textContent=label;
      btn.append(text);
    }
    return btn;
  }));
}

function chooseCell(pos){
  if(!ready||busy||demo||game.order.length===2)return;
  const team=game.teams[game.turn];
  const delta=pos.map((value,i)=>value-team.pos[i]);
  const splitting=team.phase==='split';
  const valid=Object.entries(splitting?axes:moves).find(([,vector])=>
    same(vector,delta)||(splitting&&same(vector,delta.map(value=>-value))));
  if(valid)void act(valid[0]);
}

async function act(key,playback=null){
  if(!ready||busy||playback!==demo||game.order.length===2)return false;
  const active=game.teams[game.turn];
  const action=duoAction(board,game,key);
  if(!action.ok){
    note(failure[action.reason]??'现在无法执行这个动作。',2400);
    return false;
  }
  if(!playback)history.push(game);
  busy=true;
  render();
  note(active.phase==='split'?names[game.turn]+'分腿':'');
  try{
    if(stage){
      if(active.phase==='split')await stage.playSplit(axes[key],action);
      else await stage.playMove(action.to,moves[key],action);
    }
  }catch(error){
    if(error.name==='AbortError')return false;
    throw error;
  }
  if(demo!==playback)return false;
  const previousOrder=game.order.length;
  game=action.nextGame;
  if(playback)playback.index++;
  busy=false;
  stage?.showDuo(game);
  note(previousOrder!==game.order.length?names[game.order.at(-1)]+'抵达终点':'',1900);
  render();
  return true;
}

function reset(next=board){
  if(busy||demo)return;
  const redraw=next!==board;
  board=next;
  game=prepareDuo(board);
  history=[];
  if(redraw)stage?.setup(board,{...game.teams[0],dots:game.dots});
  stage?.showDuo(game,true);
  note(ready?'':'舞台加载中…');
  render();
}

function schedule(playback,delay){
  clearTimeout(playback.timer);
  if(playback!==demo||playback.paused||busy||playback.index===board.route.length)return;
  playback.timer=setTimeout(async()=>{
    if(playback!==demo)return;
    const moved=await act(board.route[playback.index],playback);
    if(playback!==demo)return;
    if(moved)schedule(playback,340);
    else{
      stopDemo();
      note('演示路线无法继续。',2400);
    }
  },delay);
}

function stopDemo(){
  if(!demo)return;
  clearTimeout(demo.timer);
  game=demo.saved;
  demo=null;
  busy=false;
  stage?.cancelAnimation();
  stage?.showDuo(game,true);
  note('');
  render();
}

$('demo-start').addEventListener('click',()=>{
  if(!ready||busy||demo)return;
  demo={saved:game,index:0,paused:false,timer:null};
  game=prepareDuo(board);
  stage?.showDuo(game,true);
  render();
  schedule(demo,380);
});
$('demo-toggle').addEventListener('click',()=>{
  if(!demo)return;
  demo.paused=!demo.paused;
  stage?.setPaused(demo.paused);
  schedule(demo,160);
  render();
});
$('demo-stop').addEventListener('click',stopDemo);
$('reset').addEventListener('click',()=>reset());
$('duo-puzzle').addEventListener('change',e=>reset(duoPuzzles[Number(e.target.value)]));
$('undo').addEventListener('click',()=>{
  if(busy||demo||!history.length)return;
  game=history.pop();
  stage?.showDuo(game,true);
  note('');
  render();
});
$('map').addEventListener('click',event=>{
  const cell=event.target.closest('[data-cell]');
  if(cell)chooseCell(cell.dataset.cell.split(',').map(Number));
});
$('action-pad').addEventListener('click',event=>{
  const key=event.target.closest('button[data-key]')?.dataset.key;
  if(key)void act(key);
});
$('help-open').addEventListener('click',()=>$('help').showModal());
$('help-close').addEventListener('click',()=>$('help').close());
document.addEventListener('keydown',event=>{
  if(event.repeat||event.ctrlKey||event.metaKey||event.altKey||demo||$('help').open||
    ['BUTTON','SELECT','INPUT'].includes(event.target.tagName)&&event.key===' ')return;
  const keyboard=event.key.toLowerCase();
  const team=game.teams[game.turn];
  const key=team.phase==='split'?
    {1:'horizontal',2:'vertical',3:'diagonal',4:'anti'}[keyboard]:
    (game.turn?{arrowup:'U',arrowdown:'D',arrowleft:'L',arrowright:'R'}:{w:'U',s:'D',a:'L',d:'R'})[keyboard];
  if(key){
    event.preventDefault();
    void act(key);
  }
});

const buttons=[...document.querySelectorAll('[data-camera]')];
const cameraMode=mode=>buttons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.camera===mode)));
buttons.forEach(button=>button.addEventListener('click',()=>stage?.setCamera(button.dataset.camera)));
setupMusic($('music'),$('music-toggle'));
render();
try{
  stage=createStage($('canvas-host'),chooseCell,cameraMode,$('music'));
  stage.setup(board,{...game.teams[0],dots:game.dots});
  stage.showDuo(game,true);
  stage.enableDuo().then(()=>{
    ready=true;
    note('');
    render();
  }).catch(error=>{
    console.error(error);
    ready=true;
    note('舞者加载失败，可在右侧盘面继续。');
    render();
  });
}catch(error){
  console.error(error);
  stage=null;
  ready=true;
  note('3D 舞台无法启动，可在右侧盘面继续。');
  render();
}
