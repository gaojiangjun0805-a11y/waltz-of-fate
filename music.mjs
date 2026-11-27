const volume = .28;
const preference = 'waltz-of-fate-music';

export function setupMusic(audio,button) {
  audio.volume=volume;
  let enabled=true;
  try{enabled=localStorage.getItem(preference)!=='off';}catch{}

  function showPlaybackState() {
    const playing=!audio.paused;
    const label=playing?'关闭音乐':'播放音乐';
    button.setAttribute('aria-pressed',String(playing));
    button.setAttribute('aria-label',label);
    button.title=label;
  }

  function play() {
    if(enabled&&audio.paused) audio.play().catch(showPlaybackState);
  }

  button.addEventListener('click',()=>{
    enabled=audio.paused;
    try{localStorage.setItem(preference,enabled?'on':'off');}catch{}
    if(enabled)play();
    else audio.pause();
    showPlaybackState();
  });
  for (const event of ['playing','pause','error']) audio.addEventListener(event,showPlaybackState);
  document.addEventListener('click',event=>{
    if(!button.contains(event.target))play();
  });
  document.addEventListener('keydown',event=>{
    if(event.key!=='Tab'&&event.key!=='Escape'&&!button.contains(event.target))play();
  });
}
