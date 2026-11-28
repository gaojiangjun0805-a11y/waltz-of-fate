const $=id=>document.getElementById(id);
const url=new URL(location.href), duo=url.searchParams.get('mode')==='duo';
const singleUrl=new URL(url), duoUrl=new URL(url);
singleUrl.searchParams.delete('mode');
duoUrl.searchParams.set('mode','duo');
$('mode-single').href=singleUrl.href;
$('mode-duo').href=duoUrl.href;

if(duo){
  document.title='命运华尔兹 · 双人模式';
  $('mode-single').removeAttribute('aria-current');
  $('mode-duo').setAttribute('aria-current','page');
  for(const item of ['puzzle-name','single-board-key','difficulty-field','solo-rules'])$(item).hidden=true;
  for(const item of ['duo-teams','duo-rules'])$(item).hidden=false;
  $('duo-puzzle').parentElement.hidden=false;
  $('editor-title').textContent='双人出题台';
  $('help-title').textContent='双人规则';
  $('sample').textContent='双人样题';
  $('generate').textContent='生成红点';
  $('editor-hint').textContent='选择工具后点格子设置起点、终点或箭头。点击交叉点可增减红点。';
  document.querySelector('[data-tool="start"]').textContent='甲起点';
  document.querySelector('[data-tool="otherStart"]').hidden=false;
  await import('./duo.mjs?v=10');
}else{
  await import('./app.mjs?v=10');
}
