import { add, axes, moves, same, symbols } from './rules.mjs?v=6';
import { prepareDuo, duoAction } from './duo-rules.mjs?v=6';
import { duoPuzzles } from './duo-puzzles.mjs?v=8';
import { setupMusic } from './music.mjs?v=6';
import { coord, renderDuoGrid } from './duo-grid.mjs?v=6';
import { setupDuoEditor } from './duo-editor.mjs?v=8';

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
let board=duoPuzzles[0], game=prepareDuo(board), history=[];
let stage, busy=false, demo=null, noteTimer, customBoard;

function note(message,ms=0){
  clearTimeout(noteTimer);
  $('stage-note').textContent=message;
  if(ms)noteTimer=setTimeout(()=>$('stage-note').textContent='',ms);
}

function renderMap(){
  const active=game.teams[game.turn];
  renderDuoGrid($('map'),board,{
    dots:game.dots,
    locked:busy||Boolean(demo)||game.order.length===2,
    decorate(cell,pos){
      if(active.phase==='move'&&Object.values(moves).some(dir=>same(add(active.pos,dir),pos))){
        cell.classList.add('is-target');
      }
      game.teams.forEach((team,i)=>{
        if(team.phase!=='won'&&same(team.pos,pos))cell.classList.add(i?'is-team-b':'is-team-a');
      });
    }
  });
}

function render(){
  const team=game.teams[game.turn];
  const allDone=game.order.length===2;
  const splitting=team.phase==='split';
  const beat=splitting?3:team.count%3;
  $('phase-title').textContent=allDone?'两队已完成':names[game.turn]+' · '+(splitting?'同步分腿':'合步');
  $('phase-text').textContent=allDone?'到达顺序：'+game.order.map(i=>names[i]).join(' → '):
    splitting?'分腿归位后换队。方向键选横竖，数字键 1–4 任选。':(game.turn?'乙队用方向键。':'甲队用 W A S D。')+'也可点地台、盘面或按钮。';
  [...$('beat').children].forEach((el,i)=>el.classList.toggle('on',i<beat));
  $('map-size').textContent=board.n+' × '+board.n;
  $('stage-scale').textContent=board.n+' × '+board.n;
  $('stage-coordinate').textContent=allDone?'终点':names[game.turn]+' · '+coord(team.pos)+' · '+team.count+' 步';
  $('duo-puzzle').disabled=$('edit-open').disabled=busy||Boolean(demo);
  $('undo').disabled=busy||!history.length;
  $('reset').disabled=busy;
  $('undo').hidden=$('reset').hidden=Boolean(demo);
  $('demo-start').hidden=Boolean(demo);
  $('demo-start').disabled=busy;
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
    caption.textContent=(allDone?'演示完成':demo.paused?'演示暂停':'自动演示')+' · '+demo.index+' / '+demo.route.length;
    const progress=document.createElement('progress');
    progress.max=demo.route.length;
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
    btn.disabled=busy;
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
  if(busy||demo||game.order.length===2)return;
  const team=game.teams[game.turn];
  const delta=pos.map((value,i)=>value-team.pos[i]);
  const splitting=team.phase==='split';
  const valid=Object.entries(splitting?axes:moves).find(([,vector])=>
    same(vector,delta)||(splitting&&same(vector,delta.map(value=>-value))));
  if(valid)void act(valid[0]);
}

async function act(key,playback=null){
  if(busy||playback!==demo||game.order.length===2)return false;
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
  const preset=duoPuzzles.indexOf(board);
  if(preset<0)customBoard=board;
  $('duo-puzzle').querySelector('[value="custom"]').hidden=!customBoard;
  $('duo-puzzle').value=preset<0?'custom':String(preset);
  game=prepareDuo(board);
  history=[];
  if(redraw)stage?.setup(board,{...game.teams[0],dots:game.dots});
  stage?.showDuo(game,true);
  note('');
  render();
}

function schedule(playback,delay){
  clearTimeout(playback.timer);
  if(playback!==demo||playback.paused||busy||playback.index===playback.route.length)return;
  playback.timer=setTimeout(async()=>{
    if(playback!==demo)return;
    const moved=await act(playback.route[playback.index],playback);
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

function startDemo(){
  if(busy||demo)return;
  if(!board.route){
    note('先在出题台验解，再自动演示。',2600);
    return;
  }
  demo={saved:game,route:board.route,index:0,paused:false,timer:null};
  game=prepareDuo(board);
  stage?.showDuo(game,true);
  render();
  schedule(demo,380);
}
$('demo-start').addEventListener('click',startDemo);
$('demo-toggle').addEventListener('click',()=>{
  if(!demo)return;
  demo.paused=!demo.paused;
  stage?.setPaused(demo.paused);
  schedule(demo,160);
  render();
});
$('demo-stop').addEventListener('click',stopDemo);
$('reset').addEventListener('click',()=>reset());
$('duo-puzzle').addEventListener('change',event=>{
  const value=event.target.value;
  reset(value==='custom'?customBoard:duoPuzzles[Number(value)]);
});
setupDuoEditor({
  getBoard:()=>board,
  canEdit:()=>!busy&&!demo,
  load(next,demonstrate){
    reset(next);
    if(demonstrate)startDemo();
  }
});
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
  if(event.repeat||event.ctrlKey||event.metaKey||event.altKey||demo||document.querySelector('dialog[open]')||
    ['SELECT','INPUT','TEXTAREA'].includes(event.target.tagName))return;
  const keyboard=event.key.toLowerCase();
  const team=game.teams[game.turn];
  const key=team.phase==='split'?
    {1:'horizontal',2:'vertical',3:'diagonal',4:'anti',
      arrowleft:'horizontal',arrowright:'horizontal',a:'horizontal',d:'horizontal',
      arrowup:'vertical',arrowdown:'vertical',w:'vertical',s:'vertical'}[keyboard]:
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
const modelLoading='舞者正在加载，可以先用盘面操作。';
try{
  const {createStage}=await import('./stage.mjs?v=10');
  stage=createStage($('canvas-host'),chooseCell,cameraMode,$('music'));
  stage.setup(board,{...game.teams[0],dots:game.dots});
  stage.showDuo(game,true);
  stage.setPaused(demo?.paused);
  note(modelLoading);
  stage.enableDuo().then(()=>{
    if($('stage-note').textContent===modelLoading)note('');
  }).catch(error=>{
    console.error(error);
    note('舞者加载失败，可在右侧盘面继续。');
  });
}catch(error){
  console.error(error);
  stage=null;
  note('3D 舞台无法启动，可在右侧盘面继续。');
}
