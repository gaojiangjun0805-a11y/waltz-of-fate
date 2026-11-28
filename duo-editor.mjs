import { moves, newPuzzle, same, suggestedDots, symbols } from './rules.mjs?v=6';
import { duoSolutionSteps } from './duo-rules.mjs?v=6';
import { duoPuzzles } from './duo-puzzles.mjs?v=6';
import { coord, renderDuoGrid } from './duo-grid.mjs?v=6';
import { puzzleJob } from './puzzle-jobs.mjs?v=6';

const $=id=>document.getElementById(id);
const locationTools=['start','otherStart','end'];
const arrowCycle=['U','R','D','L'];
const teamNames=['甲队','乙队'];

export function setupDuoEditor({getBoard,canEdit,load}){
  const dialog=$('editor'), grid=$('edit-map'), pointInput=$('point-count');
  let draft, source, tool='arrow', request=null;

  function status(message){
    $('draft-status').textContent=message;
  }

  function drawSolution(){
    const panel=$('solution-panel');
    const steps=draft.route?duoSolutionSteps(draft,draft.route):[];
    panel.hidden=!steps.length;
    $('demo-draft').hidden=!steps.length;
    $('solution-steps').replaceChildren(...steps.map(action=>{
      const li=document.createElement('li');
      const team=document.createElement('span');
      team.className='solution-team';
      team.dataset.team=action.team;
      team.textContent=teamNames[action.team];
      li.append(team);
      if(action.kind==='split'){
        const feet=action.feet.map((cell,i)=>coord(cell)+(symbols[action.arrows[i]]??''));
        li.append(coord(action.from)+' 分腿至 '+feet.join('、')+'，然后归位');
      }else{
        const arrow=action.arrow?'，相邻两'+(moves[action.arrow][0]?'行':'列')+'红点 '+symbols[action.arrow]+' 换位':'';
        li.append('合步 '+coord(action.from)+' → '+coord(action.to)+arrow+(action.arrival?'，抵达终点':''));
      }
      return li;
    }));
    const count=steps.reduce((s,action)=>{
      if(action.kind==='move')s[action.team]++;
      return s;
    },[0,0]);
    $('solution-summary').textContent='通关步骤 · 甲队 '+count[0]+' 步，乙队 '+count[1]+' 步';
  }

  function draw(message){
    $('size').value=String(draft.n);
    const capacity=(draft.n+1)**2;
    pointInput.max=capacity;
    pointInput.value=draft.dots.length;
    $('point-capacity').textContent='／ '+capacity;
    renderDuoGrid(grid,draft,{editable:true});
    drawSolution();
    status(message);
  }

  function changeCell(button){
    if(request)return;
    const id=button.dataset.vertex??button.dataset.cell;
    const pos=id.split(',').map(Number);
    if(button.dataset.vertex){
      const index=draft.dots.findIndex(p=>same(p,pos));
      if(index<0)draft.dots.push(pos);
      else draft.dots.splice(index,1);
      pointInput.value=draft.dots.length;
    }else if(tool==='arrow'){
      if(locationTools.some(key=>same(draft[key],pos)))return;
      const [x,y]=pos;
      draft.arrows[y][x]=arrowCycle[(arrowCycle.indexOf(draft.arrows[y][x])+1)%arrowCycle.length];
    }else{
      if(same(draft[tool],pos))return;
      if(locationTools.some(key=>key!==tool&&same(draft[key],pos))){
        status('甲起点、乙起点和终点须放在不同格。');
        return;
      }
      const [x,y]=draft[tool];
      if(!draft.arrows[y][x])draft.arrows[y][x]='U';
      draft[tool]=pos;
    }
    draft.name='双人自定义';
    delete draft.route;
    renderDuoGrid(grid,draft,{editable:true});
    drawSolution();
    status('盘面已修改，可重新验解。');
  }

  async function run(type,payload,message,accept){
    if(request)return;
    const controller=new AbortController(), solving=type==='solveDuo';
    request=controller;
    const controls=['size','point-count','generate','sample','apply','demo-draft'].map($);
    controls.forEach(el=>el.disabled=true);
    $('check').disabled=!solving;
    $('check').textContent=solving?'停止验解':'验解';
    grid.setAttribute('aria-busy','true');
    status(message);
    try{
      const result=await puzzleJob(type,payload,controller.signal);
      accept(result);
    }catch(error){
      if(error.name!=='AbortError')console.error(error);
      status(error.name==='AbortError'?'已停止验解。':'操作失败，请重试。');
    }finally{
      request=null;
      controls.forEach(el=>el.disabled=false);
      $('check').disabled=false;
      $('check').textContent='验解';
      grid.removeAttribute('aria-busy');
    }
  }

  function generate(candidate,count){
    void run('generateDuo',{board:{...candidate,name:'双人自定义'},count},'正在生成红点…',result=>{
      draft=result;
      draw('已生成 '+draft.dots.length+' 个红点，可编辑后验解。');
    });
  }

  function validatePointInput(){
    if(!pointInput.reportValidity())return false;
    if(pointInput.valueAsNumber===draft.dots.length)return true;
    status('先点「生成红点」，再使用新数量。');
    return false;
  }

  for(let n=4;n<=10;n++)$('size').add(new Option(n+' × '+n,n));
  $('edit-open').addEventListener('click',()=>{
    if(request||!canEdit())return;
    if(source!==getBoard()){
      source=getBoard();
      draft=structuredClone(source);
    }
    draw('');
    dialog.showModal();
  });
  $('editor-close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>request?.abort());
  grid.addEventListener('click',event=>{
    const button=event.target.closest('button[data-cell],button[data-vertex]');
    if(button)changeCell(button);
  });
  $('edit-tools').addEventListener('click',event=>{
    const button=event.target.closest('[data-tool]');
    if(!button||request)return;
    tool=button.dataset.tool;
    for(const el of $('edit-tools').children)el.setAttribute('aria-pressed',String(el===button));
  });
  $('size').addEventListener('change',event=>{
    const n=Number(event.target.value);
    const center=Math.floor(n/2);
    const fresh={...newPuzzle(n,undefined,'normal',0),start:[1,1],otherStart:[n-1,1],end:[center,center]};
    generate(fresh,suggestedDots(n,'normal'));
  });
  $('point-count').addEventListener('keydown',event=>{
    if(event.key==='Enter'){
      event.preventDefault();
      $('generate').click();
    }
  });
  $('generate').addEventListener('click',()=>{
    if(pointInput.reportValidity())generate(draft,pointInput.valueAsNumber);
  });
  $('sample').addEventListener('click',()=>{
    draft=structuredClone(duoPuzzles[0]);
    draw('双人样题已载入。');
  });
  $('check').addEventListener('click',()=>{
    if(request){
      request.abort();
      return;
    }
    if(!validatePointInput())return;
    void run('solveDuo',{board:draft},'正在联合验解，需让两队都到达终点…',result=>{
      if(result.route){
        draft.route=result.route;
        $('solution-panel').open=true;
      }else delete draft.route;
      draw(result.status==='solved'?'验解通过，两队都能到达终点。':'已验解，这个盘面无法让两队都到达终点。');
    });
  });
  function apply(demonstrate){
    if(request||!canEdit()||!validatePointInput()||(demonstrate&&!draft.route))return;
    dialog.close();
    load(structuredClone(draft),demonstrate);
    source=getBoard();
  }
  $('apply').addEventListener('click',()=>apply(false));
  $('demo-draft').addEventListener('click',()=>apply(true));
}
