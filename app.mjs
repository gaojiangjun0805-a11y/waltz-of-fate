import { add, arrowAt, axes, difficultyLevels, edges, inside, moves,
  prepare, same, sample, solutionSteps, split, step, suggestedDots, symbols, visited } from './rules.mjs?v=4';
import { createStage } from './stage.mjs?v=4';
import { setupMusic } from './music.mjs?v=4';

const $ = id => document.getElementById(id);
const phaseNames={ move:'成对走格', split:'同步分腿', failed:'挑战失败', won:'挑战完成' };
const phaseHints={
  move:'上下左右走一格。每三步分腿一次。',
  split:'选一条轴，两人向相反方向同时伸腿。',
  failed:'点击撤回回到这一拍，或重开本题。',
  won:'两位舞者已一起到达终点。'
};
const errors={
  outside:'不能落在盘外',
  repeat:'成对走过的格子不能重复',
  edge:'舞者碰到激光',
  point:'伸腿时碰到红点',
  sweep:'红点换位时，激光扫过了舞者',
  splitSweep:'换位中的激光扫到了伸出的腿'
};
const splitOptions={
  horizontal:['↔','左右'],vertical:['↕','上下'],diagonal:['⤡','左上 · 右下'],anti:['⤢','左下 · 右上']
};
const directions={U:'向上',D:'向下',L:'向左',R:'向右'};
const plot=([x,y],n)=>({left:x/n*100+'%',top:y/n*100+'%'});
const arrowCycle=['U','R','D','L'];
const cellName=([x,y])=>String.fromCharCode(65+x)+(y+1);
let board=sample(), state=prepare(board), history=[], draft, stage, editing='arrow', busy=false;
let ready=false, stageIssue='', stageTimer, draftRequest=null;
let demo=null, demoPending=false, draftDifficulty='normal';

function note(message,ms=0){
  clearTimeout(stageTimer);
  $('stage-note').textContent=message;
  if(ms)stageTimer=setTimeout(()=>$('stage-note').textContent='',ms);
}

function targetPoints(){
  if(busy||!ready||demoPending)return [];
  if(demo){
    const key=demo.route[demo.index];
    if(state.phase==='move'&&moves[key])return [add(state.pos,moves[key])];
    if(state.phase==='split'&&axes[key])return [add(state.pos,axes[key]),add(state.pos,axes[key].map(v=>-v))];
    return [];
  }
  if(state.phase==='move'){
    return Object.values(moves).map(d=>add(state.pos,d)).filter(p=>inside(board.n,p)&&!visited(board,state,p));
  }
  if(state.phase==='split'){
    return Object.entries(axes).flatMap(([,d])=>{
      const pair=[add(state.pos,d),add(state.pos,d.map(x=>-x))];
      return pair.every(p=>inside(board.n,p)) ? pair : [];
    });
  }
  return [];
}

function displayMap(container,model,current=null){
  const n=model.n, dots=current?.dots??model.dots;
  container.style.setProperty('--n',n);
  container.style.setProperty('--arrow-size',Math.min(23,124/n)+'px');
  const nodes=[];
  const targets=current?targetPoints():[];
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const p=[x,y], isStart=same(p,model.start), isEnd=same(p,model.end);
    const button=document.createElement('button');
    button.type='button';
    button.className='cell';
    button.dataset.cell=x+','+y;
    const arrow=arrowAt(model,p);
    const glyph=isStart?'起':isEnd?'终':(symbols[arrow]||'');
    button.textContent=glyph;
    button.setAttribute('aria-label',cellName(p)+(glyph?' '+glyph:''));
    if(isStart)button.classList.add('is-start');
    if(isEnd)button.classList.add('is-end');
    if(current){
      if(visited(model,current,p))button.classList.add('is-visited');
      if(same(p,current.pos))button.classList.add('is-active');
      if(targets.some(target=>same(target,p)))button.classList.add('is-target');
      button.disabled=busy||!ready||Boolean(demo)||demoPending||['failed','won'].includes(current.phase);
    }
    nodes.push(button);
  }
  for(const {a,b} of edges(dots)){
    const el=document.createElement('span');
    el.className='map-beam';
    const horizontal=a[1]===b[1];
    Object.assign(el.style,plot([(a[0]+b[0])/2,(a[1]+b[1])/2],n),
      {width:horizontal?100/n+'%':'2px',height:horizontal?'2px':100/n+'%'});
    nodes.push(el);
  }
  if(current){
    for(const p of dots){
      const el=document.createElement('span');
      el.className='map-dot';
      Object.assign(el.style,plot(p,n));
      nodes.push(el);
    }
  } else {
    const lookup=new Set(dots.map(p=>p.join(',')));
    for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){
      const el=document.createElement('button');
      el.type='button';
      el.dataset.vertex=x+','+y;
      const on=lookup.has(el.dataset.vertex);
      el.className='vertex'+(on?' on':'');
      el.setAttribute('aria-label','交叉点 '+(x+1)+', '+(y+1));
      el.setAttribute('aria-pressed',String(on));
      Object.assign(el.style,plot([x,y],n));
      nodes.push(el);
    }
  }
  container.replaceChildren(...nodes);
}

function refresh(){
  $('puzzle-name').textContent=board.difficulty?board.name+' · '+difficultyLevels[board.difficulty]:board.name;
  $('map-size').textContent=board.n+' × '+board.n;
  $('stage-scale').textContent=board.n+' × '+board.n;
  $('stage-coordinate').textContent=cellName(state.pos)+' · '+state.count+' 步';
  $('phase-title').textContent=phaseNames[state.phase];
  $('phase-title').parentElement.className='state '+state.phase;
  $('phase-text').textContent=state.phase==='failed'?errors[state.failure]+'。可撤回或重开。':phaseHints[state.phase];
  const beat=state.phase==='split' || state.count%3===0 && state.count>0 && (state.phase==='won'||busy) ? 3:state.count%3;
  [...$('beat').children].forEach((el,i)=>el.classList.toggle('on',i<beat));
  $('beat').setAttribute('aria-label','本轮 '+beat+' 拍');
  $('demo-start').hidden=Boolean(demo);
  $('demo-start').disabled=busy||!ready||demoPending;
  $('demo-start').textContent=demoPending?'验解中…':'自动演示';
  $('demo-toggle').hidden=!demo||demo.index===demo.route.length;
  $('demo-toggle').textContent=demo?.paused?'继续演示':'暂停演示';
  $('demo-stop').hidden=!demo;
  $('undo').hidden=Boolean(demo);
  $('undo').disabled=busy||demoPending||history.length===0;
  $('reset').hidden=Boolean(demo);
  $('reset').disabled=busy||demoPending;
  $('edit-open').disabled=busy||Boolean(demo)||demoPending;
  displayMap($('map'),board,state);
  if(!busy)stage?.updateTargets(targetPoints(),state.phase==='split');
  const pad=$('action-pad');
  const splitting=state.phase==='split';
  pad.className='action-pad'+(splitting?' split':'');
  if(demo){
    const progress=document.createElement('div');
    progress.className='demo-progress';
    const caption=document.createElement('span');
    const prefix=demo.paused?'演示已暂停':demo.index===demo.route.length?'演示完成':'自动演示';
    caption.textContent=prefix+' · '+demo.index+' / '+demo.route.length;
    const bar=document.createElement('progress');
    bar.max=demo.route.length;
    bar.value=demo.index;
    bar.setAttribute('aria-label','演示进度');
    progress.append(caption,bar);
    const next=demo.route[demo.index];
    if(next&&!demo.paused) $('phase-text').textContent=directions[next]??(splitOptions[next][1]+'分腿');
    pad.replaceChildren(progress);
    return;
  }
  if(['won','failed'].includes(state.phase)){
    pad.innerHTML='<button class="act wide" type="button" data-key="restart">重开本题</button>';
    return;
  }
  pad.replaceChildren(...Object.entries(splitting?splitOptions:Object.fromEntries(
    Object.entries(symbols).map(([k,glyph])=>[k,[glyph,'']]))).map(([key,[glyph,label]])=>{
    const button=document.createElement('button');
    button.type='button';
    button.className='act';
    button.dataset.key=key;
    button.disabled=busy||!ready||demoPending;
    button.setAttribute('aria-label',label||directions[key]);
    const icon=document.createElement('span');
    icon.textContent=glyph;
    button.append(icon);
    if(label){
      const text=document.createElement('small');
      text.textContent=label;
      button.append(text);
    }
    return button;
  }));
}

function chooseCell(p){
  if(busy||!ready||demo||demoPending)return;
  const rel=p.map((v,i)=>v-state.pos[i]);
  if(state.phase==='split'){
    const key=Object.keys(axes).find(key=>same(axes[key],rel)||same(axes[key],rel.map(v=>-v)));
    if(key)void act(key);
  } else if(state.phase==='move') {
    const key=Object.keys(moves).find(key=>same(moves[key],rel));
    if(key)void act(key);
  }
}

async function act(key,playback=null){
  if(busy||!ready||demoPending||demo!==playback||!['move','split'].includes(state.phase))return false;
  const spreading=state.phase==='split';
  const action=spreading?split(board,state,key):step(board,state,key);
  const splitCollision=action.reason==='splitSweep';
  if(!action.ok&&['outside','repeat','phase'].includes(action.reason)){
    if(action.reason!=='phase')note(errors[action.reason],1650);
    return false;
  }
  if(!playback)history.push(state);
  busy=true;
  stage?.updateTargets([],false);
  refresh();
  note(spreading?'同步伸腿':action.reason==='sweep'?'红点换位':'');
  try{
    if(stage){
      if(spreading&&(action.ok||splitCollision))await stage.playSplit(axes[key],action);
      if(!spreading&&(action.ok||action.reason==='sweep'))await stage.playMove(action.to,moves[key],action);
      if(!action.ok){
        if(action.reason!=='sweep'&&!splitCollision)await stage.playBlocked(spreading?axes[key]:moves[key],spreading);
        await stage.hit();
      }
    }
  }catch(error){
    if(error.name!=='AbortError')throw error;
    return false;
  }
  if(demo!==playback)return false;
  state=action.ok?action.next:{...state,phase:'failed',failure:action.reason};
  busy=false;
  if(playback&&action.ok)playback.index++;
  if(splitCollision)stage?.holdSplitCollision(state);
  else stage?.setState(state);
  if (stageIssue) note(stageIssue);
  else if(!action.ok)note(errors[action.reason]);
  else if(state.phase==='split')note(playback?'第三步 · 准备分腿':'第三步 · 请选择分腿方向',2400);
  else if(state.phase==='won')note('双人抵达终点');
  else note('');
  refresh();
  return action.ok;
}

function load(next=board){
  if(busy||demo||demoPending)return;
  state=prepare(next);
  history=[];
  const rebuild=next!==board;
  board=next;
  if(rebuild)stage?.setup(board,state);
  else stage?.setState(state);
  note(ready?stageIssue:'舞者与舞台加载中…');
  refresh();
}

function queueDemo(playback,delay){
  clearTimeout(playback.timer);
  if(demo!==playback||playback.paused||busy||playback.index===playback.route.length)return;
  playback.timer=setTimeout(()=>void advanceDemo(playback),delay);
}

async function advanceDemo(playback){
  if(demo!==playback||playback.paused)return;
  const moved=await act(playback.route[playback.index],playback);
  if(demo!==playback)return;
  if(!moved){
    stopDemo();
    note('这条演示路线无法继续。',2500);
    return;
  }
  queueDemo(playback,state.phase==='split'?490:300);
}

function puzzleJob(type,payload,signal){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./puzzle-worker.mjs?v=4',import.meta.url),{type:'module'});
    function finish(callback,value){
      worker.terminate();
      signal?.removeEventListener('abort',cancel);
      callback(value);
    }
    function cancel(){finish(reject,new DOMException('Puzzle job stopped','AbortError'));}
    signal?.addEventListener('abort',cancel,{once:true});
    if(signal?.aborted){cancel();return;}
    worker.onmessage=({data:{result,error}})=>{
      if(error)finish(reject,new Error(error));
      else finish(resolve,result);
    };
    worker.onerror=event=>finish(reject,new Error(event.message));
    worker.postMessage({type,payload});
  });
}

async function startDemo(){
  if(busy||!ready||demo||demoPending)return;
  demoPending=true;
  note('正在查找通关路线…');
  refresh();
  let route=board.solution;
  let message='这道题没有通关路线。';
  try{
    if(!route){
      const result=await puzzleJob('solve',{board,limit:500000});
      route=result.route;
      if(result.status==='limit')message='暂未找到解，可在出题台继续验解。';
    }
  }catch(error){
    console.error(error);
    message='无法启动验解，请重试。';
  }
  demoPending=false;
  if(!route){
    note(message,3500);
    refresh();
    return;
  }
  board.solution=route;
  demo={ saved:state, route, index:0, paused:false, timer:null };
  state=prepare(board);
  stage?.setState(state,true);
  note('自动演示 · 从起点开始',1200);
  refresh();
  queueDemo(demo,530);
}

function toggleDemo(){
  if(!demo||demo.index===demo.route.length)return;
  demo.paused=!demo.paused;
  stage?.setPaused(demo.paused);
  queueDemo(demo,170);
  refresh();
}

function stopDemo(){
  if(!demo)return;
  const playback=demo;
  demo=null;
  clearTimeout(playback.timer);
  stage?.cancelAnimation();
  busy=false;
  state=playback.saved;
  stage?.setState(state,true);
  note(stageIssue||(state.phase==='failed'?errors[state.failure]:state.phase==='won'?'双人抵达终点':''));
  refresh();
}

function updateSolution(){
  const panel=$('solution-panel');
  const steps=draft.solution?solutionSteps(draft,draft.solution):[];
  panel.hidden=!steps.length;
  $('demo-draft').hidden=!steps.length;
  $('solution-steps').replaceChildren(...steps.map(action=>{
    const row=document.createElement('li');
    const from=cellName(action.from);
    if(action.kind==='split'){
      const feet=action.feet.map((cell,i)=>cellName(cell)+(symbols[action.arrows[i]]??''));
      row.textContent=from+' 分腿至 '+feet.join('、')+'，然后回到 '+from;
    } else {
      row.textContent='合步 '+from+' → '+cellName(action.to)+(action.arrow?'，红点 '+symbols[action.arrow]+' 换位':'');
    }
    return row;
  }));
  const splits=steps.filter(action=>action.kind==='split').length;
  $('solution-summary').textContent='通关步骤 · '+(steps.length-splits)+' 次合步，'+splits+' 次分腿';
}

function updateDraft(message=''){
  $('size').value=String(draft.n);
  $('difficulty').value=draftDifficulty;
  const capacity=(draft.n+1)**2;
  const count=$('point-count');
  count.max=capacity;
  count.value=draft.dots.length;
  $('point-capacity').textContent='／ '+capacity;
  displayMap($('edit-map'),draft);
  $('draft-status').textContent=message;
  updateSolution();
}

function editAt(button){
  if(draftRequest)return;
  const vertex=button.dataset.vertex;
  const p=(vertex||button.dataset.cell).split(',').map(Number);
  if(vertex){
    const i=draft.dots.findIndex(q=>same(p,q));
    if(i<0)draft.dots.push(p);
    else draft.dots.splice(i,1);
    $('point-count').value=draft.dots.length;
  } else if(editing==='arrow'){
    if(same(p,draft.start)||same(p,draft.end))return;
    const [x,y]=p;
    draft.arrows[y][x]=arrowCycle[(arrowCycle.indexOf(draft.arrows[y][x])+1)%arrowCycle.length];
  } else {
    const other=editing==='start'?'end':'start';
    if(same(draft[other],p)||same(draft[editing],p))return;
    const old=draft[editing];
    if(!draft.arrows[old[1]][old[0]])draft.arrows[old[1]][old[0]]='U';
    draft[editing]=p;
  }
  draft.name='自定义题';
  delete draft.solution;
  delete draft.difficulty;
  displayMap($('edit-map'),draft);
  $('draft-status').textContent='盘面已修改，可重新验解。';
  updateSolution();
}

async function draftJob(type,message,payload,accept){
  if(draftRequest)return;
  const controller=new AbortController();
  draftRequest={type,controller};
  const controls=['size','difficulty','point-count','generate','sample','apply','demo-draft'].map($);
  controls.forEach(el=>el.disabled=true);
  $('check').disabled=type!=='solve';
  $('check').textContent=type==='solve'?'停止验解':'验解';
  $('draft-status').textContent=message;
  try{
    const result=await puzzleJob(type,payload,controller.signal);
    accept(result);
  }catch(error){
    if(error.name!=='AbortError')console.error(error);
    $('draft-status').textContent=error.name==='AbortError'?'已停止验解。':'操作失败，请重试。';
  }finally{
    draftRequest=null;
    controls.forEach(el=>el.disabled=false);
    $('check').disabled=false;
    $('check').textContent='验解';
  }
}

function generateDraft(size,count){
  void draftJob('generate','正在生成题目…',{size,difficulty:draftDifficulty,count},result=>{
    draft=result;
    updateDraft(difficultyLevels[draftDifficulty]+' · '+draft.dots.length+' 个红点，可编辑后验解。');
  });
}

for(let n=4;n<=10;n++)$('size').add(new Option(n+' × '+n,n));
for(const [value,label] of Object.entries(difficultyLevels))$('difficulty').add(new Option(label,value));
$('size').addEventListener('change',event=>{
  const size=Number(event.target.value);
  generateDraft(size,suggestedDots(size,draftDifficulty));
});
$('difficulty').addEventListener('change',event=>{
  draftDifficulty=event.target.value;
  generateDraft(draft.n,suggestedDots(draft.n,draftDifficulty));
});
$('generate').addEventListener('click',()=>{
  const input=$('point-count');
  if(input.reportValidity())generateDraft(draft.n,input.valueAsNumber);
});
$('point-count').addEventListener('keydown',event=>{
  if(event.key==='Enter'){
    event.preventDefault();
    $('generate').click();
  }
});
$('sample').addEventListener('click',()=>{
  draft=sample();
  updateDraft('原图样题已载入，可验解。');
});
$('check').addEventListener('click',()=>{
  if(draftRequest?.type==='solve'){
    draftRequest.controller.abort();
    return;
  }
  void draftJob('solve','正在搜索通关路线…',{board:draft},({status,route})=>{
    if(route){
      draft.solution=route;
      $('solution-panel').open=true;
    }
    updateDraft(status==='solved'?'已验解，步骤见下方。':'已验解，这个盘面没有通关路线。');
  });
});
function applyDraft(demonstrate){
  if(draftRequest||!draft)return;
  $('editor').close();
  load(draft);
  if(demonstrate)void startDemo();
}
$('apply').addEventListener('click',()=>applyDraft(false));
$('demo-draft').addEventListener('click',()=>applyDraft(true));
$('editor').addEventListener('close',()=>draftRequest?.controller.abort());
$('edit-map').addEventListener('click',event=>{
  const button=event.target.closest('button[data-cell],button[data-vertex]');
  if(button)editAt(button);
});
$('edit-tools').addEventListener('click',event=>{
  const button=event.target.closest('button[data-tool]');
  if(button){
    editing=button.dataset.tool;
    for(const el of $('edit-tools').children)el.setAttribute('aria-pressed',String(el===button));
  }
});
$('map').addEventListener('click',event=>{
  const button=event.target.closest('[data-cell]');
  if(button)chooseCell(button.dataset.cell.split(',').map(Number));
});
$('action-pad').addEventListener('click',event=>{
  const button=event.target.closest('button[data-key]');
  if(!button)return;
  if(button.dataset.key==='restart')load();
  else void act(button.dataset.key);
});
$('undo').addEventListener('click',()=>{
  if(busy||demo||demoPending||!history.length)return;
  state=history.pop();
  stage?.setState(state);
  note(stageIssue);
  refresh();
});
$('reset').addEventListener('click',()=>load());
$('demo-start').addEventListener('click',()=>void startDemo());
$('demo-toggle').addEventListener('click',toggleDemo);
$('demo-stop').addEventListener('click',stopDemo);
$('edit-open').addEventListener('click',()=>{
  if(busy||demo||demoPending||draftRequest)return;
  draft=structuredClone(board);
  draftDifficulty=board.difficulty??draftDifficulty;
  updateDraft();
  $('editor').showModal();
});
$('help-open').addEventListener('click',()=>$('help').showModal());
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>$(
  button.dataset.close).close()));
function showCameraMode(mode){
  document.querySelectorAll('[data-camera]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.camera===mode)));
}
document.querySelectorAll('[data-camera]').forEach(button=>button.addEventListener('click',()=>{
  if(stage)stage.setCamera(button.dataset.camera);
  else showCameraMode(button.dataset.camera);
}));
document.addEventListener('keydown',event=>{
  if(demo||demoPending||event.repeat||document.querySelector('dialog[open]')||event.altKey||event.metaKey||event.ctrlKey)return;
  const name=event.key.toLowerCase();
  const key=state.phase==='split'?
    {arrowleft:'horizontal',arrowright:'horizontal',arrowup:'vertical',arrowdown:'vertical',1:'horizontal',
      2:'vertical',3:'diagonal',4:'anti'}[name]:
    {arrowup:'U',w:'U',arrowleft:'L',a:'L',arrowdown:'D',s:'D',arrowright:'R',d:'R'}[name];
  if(key){event.preventDefault();void act(key);}
});

setupMusic($('music'),$('music-toggle'));
refresh();
try{
  stage=createStage($('canvas-host'),chooseCell,showCameraMode,$('music'));
  stage.setup(board,state);
  note('舞者与舞台加载中…');
  stage.dancers.loaded.then(()=>{
    ready=true;
    note('');
    refresh();
  }).catch(error=>{
    console.error('Dancer model loading error',error);
    ready=true;
    stageIssue='舞者模型加载失败，可使用右侧盘面试玩。';
    note(stageIssue);
    refresh();
  });
}catch(error){
  console.error(error);
  stage=null;
  ready=true;
  stageIssue='当前浏览器无法启动 3D 舞台，可使用右侧盘面试玩。';
  note(stageIssue);
  refresh();
}
