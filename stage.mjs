import * as THREE from 'three';
import { arrowAt, edges, same } from './rules.mjs?v=6';
import { Dancers, idleTurnRate } from './dancers.mjs?v=9';
import { recordedBeatAt, silentBeatAt, splitBeatCue } from './waltz-beats.mjs?v=9';

const V = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z);
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const smooth = t => t*t*(3-2*t);
const pi=Math.PI, tau=pi*2;
const material = (color,roughness=.65,metalness=0) => new THREE.MeshStandardMaterial({color,roughness,metalness});
const luminous = color => new THREE.MeshBasicMaterial({color,toneMapped:false});
const beamY=.27;
const musicStallMs=350;

function radialTexture() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  const glow=ctx.createRadialGradient(64,64,0,64,64,64);
  glow.addColorStop(0,'#fff');
  glow.addColorStop(.18,'#ffffffca');
  glow.addColorStop(.45,'#ffffff47');
  glow.addColorStop(1,'#ffffff00');
  ctx.fillStyle=glow;
  ctx.fillRect(0,0,128,128);
  return new THREE.CanvasTexture(canvas);
}

function glyphTexture(symbol,color) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle=color;
  if (symbol.length>1) throw new Error('Unexpected glyph');
  if ('ULDR'.includes(symbol)) {
    ctx.translate(64,64);
    ctx.rotate({U:0,R:pi/2,D:pi,L:-pi/2}[symbol]);
    ctx.beginPath();
    ctx.moveTo(0,-39);
    ctx.lineTo(25,-12);
    ctx.lineTo(9,-12);
    ctx.lineTo(9,34);
    ctx.lineTo(-9,34);
    ctx.lineTo(-9,-12);
    ctx.lineTo(-25,-12);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.font='700 75px "Songti SC","STSong","Microsoft YaHei",serif';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillText(symbol,64,67);
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

function cylinderBetween(a,b,radius,mat,sides=10) {
  const v=b.clone().sub(a);
  const object=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,v.length(),sides),mat);
  object.position.copy(a).lerp(b,.5);
  object.quaternion.setFromUnitVectors(V(0,1,0),v.normalize());
  return object;
}

function addStrip(group,w,h,x,y,z,mat) {
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,.035),mat);
  mesh.position.set(x,y,z);
  group.add(mesh);
  return mesh;
}

function laserGlow(color, opacity) {
  return new THREE.ShaderMaterial({
    uniforms:{ color:{value:new THREE.Color(color)}, alpha:{value:opacity} },
    transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide,
    vertexShader:'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 vUv; uniform vec3 color; uniform float alpha;
      void main() {
        float f=abs(vUv.y-.5)*2.;
        float fade=exp(-7.0*f)*(1.-smoothstep(.45,1.,f));
        float ends=smoothstep(0.,.09,vUv.x)*smoothstep(0.,.09,1.-vUv.x);
        gl_FragColor=vec4(color,fade*alpha*ends);
      }`
  });
}

class LaserStage {
  constructor(host,choose,onCameraChange,music) {
    this.host=host;
    this.choose=choose;
    this.onCameraChange=onCameraChange;
    this.music=music;
    this.scene=new THREE.Scene();
    this.scene.background=new THREE.Color('#14151d');
    this.scene.fog=new THREE.FogExp2('#15141b',.031);
    this.camera=new THREE.PerspectiveCamera(39,1,.08,115);
    this.renderer=new THREE.WebGLRenderer({antialias:false,alpha:false,powerPreference:'low-power'});
    this.shadowMaterial=new THREE.MeshBasicMaterial({color:'#09080b',map:radialTexture(),transparent:true,
      opacity:.66,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
    this.shadowGeometry=new THREE.PlaneGeometry(1.12,.69).rotateX(-pi/2);
    this.shadows=[];
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=1.27;
    const canvas=this.renderer.domElement;
    canvas.setAttribute('aria-label','激光大地台，可点击格子或拖动镜头');
    canvas.title='拖动旋转镜头 · 滚轮缩放';
    host.append(canvas);
    this.scene.add(new THREE.HemisphereLight('#fff0e8','#616f99',2.18));
    const key=new THREE.DirectionalLight('#ffe0ba',3.25);
    key.position.set(-5,9,3.8);
    this.scene.add(key);
    const rim=new THREE.DirectionalLight('#9ebcff',2.48);
    rim.position.set(3,5,-4);
    this.scene.add(rim);
    const fill=new THREE.DirectionalLight('#f2c9ad',.64);
    fill.position.set(2,2,6);
    this.scene.add(fill);

    this.group=new THREE.Group();
    this.scene.add(this.group);
    this.dancers=new Dancers(this.group);
    this.mode='show';
    this.fitted=V();
    this.look=V();
    this.instant=true;
    this.ray=new THREE.Raycaster();
    canvas.addEventListener('pointerdown',e=>this.startDrag(e));
    canvas.addEventListener('pointermove',e=>this.dragCamera(e));
    canvas.addEventListener('pointerup',e=>this.endDrag(e,true));
    canvas.addEventListener('pointercancel',e=>this.endDrag(e,false));
    canvas.addEventListener('lostpointercapture',e=>this.endDrag(e,false));
    canvas.addEventListener('wheel',e=>this.zoomCamera(e),{passive:false});
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    this.resize=new ResizeObserver(()=>this.onResize());
    this.resize.observe(host);
    this.renderer.setAnimationLoop(t=>this.frame(t));
  }

  onResize() {
    const w=this.host.clientWidth,h=this.host.clientHeight;
    if (!w||!h) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.15,Math.sqrt(780000/(w*h))));
    this.renderer.setSize(w,h,false);
    this.camera.aspect=w/h;
    this.camera.updateProjectionMatrix();
    this.instant=true;
    if(this.board) this.fit();
  }

  startDrag(event) {
    if(this.drag || !this.board || ![0,2].includes(event.button))return;
    const {pointerId,clientX,clientY}=event;
    this.drag={ id:pointerId,x:clientX,y:clientY,moved:false,pan:event.button===2||event.shiftKey };
    this.renderer.domElement.setPointerCapture(pointerId);
  }

  useFreeCamera() {
    if(this.mode==='free')return;
    this.mode='free';
    this.fitted.copy(this.camera.position);
    this.look.copy(this.lookCurrent??this.look);
    this.camera.up.set(0,1,0);
    this.onCameraChange?.('free');
  }

  dragCamera(event) {
    const drag=this.drag;
    if(!drag||event.pointerId!==drag.id)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)<6)return;
    drag.moved=true;
    drag.x=event.clientX;
    drag.y=event.clientY;
    this.renderer.domElement.classList.add('dragging');
    this.useFreeCamera();
    const delta=this.fitted.clone().sub(this.look);
    if(drag.pan){
      const right=V().setFromMatrixColumn(this.camera.matrix,0);
      const up=V().setFromMatrixColumn(this.camera.matrix,1);
      const units=2*delta.length()*Math.tan(this.camera.fov*pi/360)/Math.max(1,this.host.clientHeight);
      const offset=right.multiplyScalar(-dx*units).addScaledVector(up,dy*units);
      this.look.add(offset);
      this.fitted.add(offset);
    } else {
      const view=new THREE.Spherical().setFromVector3(delta);
      view.theta-=dx*.008;
      view.phi=clamp(view.phi-dy*.008,.055,1.49);
      this.fitted.copy(this.look).add(V().setFromSpherical(view));
    }
    this.instant=true;
  }

  endDrag(event,allowClick) {
    const drag=this.drag;
    if(!drag||event.pointerId!==drag.id)return;
    this.drag=null;
    this.renderer.domElement.classList.remove('dragging');
    if(allowClick&&!drag.moved&&!drag.pan)this.pickCell(event);
  }

  zoomCamera(event) {
    if(!this.board)return;
    event.preventDefault();
    this.useFreeCamera();
    const vector=this.fitted.clone().sub(this.look);
    const multiplier=event.deltaMode===1?.028:.0016;
    vector.setLength(clamp(vector.length()*Math.exp(event.deltaY*multiplier),1.9,this.board.n*4.5));
    this.fitted.copy(this.look).add(vector);
  }

  pickCell(event) {
    if (!this.board) return;
    const box=this.renderer.domElement.getBoundingClientRect();
    const q=new THREE.Vector2((event.clientX-box.left)/box.width*2-1,1-(event.clientY-box.top)/box.height*2);
    this.ray.setFromCamera(q,this.camera);
    const hit=this.ray.ray.intersectPlane(new THREE.Plane(V(0,1,0),0),V());
    if (!hit) return;
    const p=[Math.floor(hit.x+this.board.n/2),Math.floor(hit.z+this.board.n/2)];
    if (p.every(v=>v>=0&&v<this.board.n)) this.choose(p);
  }

  makeVenue(n) {
    const stage=this.venue=new THREE.Group();
    this.scene.add(stage);
    const width=n+1.16;
    const radius=n*.76+.64;
    const dark=material('#151722',.56,.32);
    const nickel=material('#2f323f',.45,.52);
    const metal=material('#635042',.37,.58);
    const panel=material('#242634',.66,.19);
    const brass=luminous('#c2855d');
    const warm=luminous('#ffbd91');
    const blue=luminous('#4c5679');

    const blackFloor=new THREE.Mesh(new THREE.PlaneGeometry(130,130),material('#171722',.72,.13));
    blackFloor.rotateX(-pi/2);
    blackFloor.position.y=-.73;
    blackFloor.receiveShadow=true;
    stage.add(blackFloor);
    function disk(r,depth,y,mat) {
      const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r,r,depth,96),mat);
      mesh.position.y=y;
      mesh.receiveShadow=true;
      stage.add(mesh);
    }
    disk(radius+.45,.22,-.59,nickel);
    disk(radius+.28,.042,-.46,brass);
    disk(radius+.26,.25,-.34,dark);
    disk(radius+.08,.065,-.19,nickel);
    const ring=new THREE.Mesh(new THREE.RingGeometry(radius-.20,radius-.182,128),brass);
    ring.rotateX(-pi/2);
    ring.position.y=-.155;
    stage.add(ring);

    const deck=new THREE.Mesh(new THREE.BoxGeometry(width,.19,width),nickel);
    deck.position.y=-.115;
    deck.receiveShadow=true;
    stage.add(deck);
    const inset=n*.5+.34;
    for(const x of [-inset,inset]) {
      stage.add(cylinderBetween(V(x,-.012,-inset),V(x,-.012,inset),.012,brass,6));
    }
    for(const z of [-inset,inset]) {
      stage.add(cylinderBetween(V(-inset,-.012,z),V(inset,-.012,z),.012,brass,6));
    }
    for(let i=0;i<17;i++){
      const a=-pi*.46+i*pi*.92/16;
      const x=Math.sin(a)*(radius+.17),z=Math.cos(a)*(radius+.17);
      const led=new THREE.Mesh(new THREE.BoxGeometry(.12,.015,.16),i%4===0?warm:brass);
      led.position.set(x,-.147,z);
      led.rotation.y=a;
      stage.add(led);
    }

    const back=-radius*.97;
    const facade=this.facade=new THREE.Group();
    this.facadeBoundary=back+radius*.25;
    stage.add(facade);
    const facadeW=radius*2.52;
    const wallHeight=radius*.62;
    const backdrop=new THREE.Mesh(new THREE.BoxGeometry(facadeW,wallHeight,.3),dark);
    backdrop.position.set(0,wallHeight*.41,back-.62);
    facade.add(backdrop);
    for(let i=-11;i<=11;i++){
      const x=i*facadeW/23;
      const h=wallHeight*(.73+.24*Math.abs(i)/11);
      const z=back-.40+Math.abs(i)*.10;
      const batten=new THREE.Mesh(new THREE.BoxGeometry(facadeW/25,h,.27),i%2===0?panel:nickel);
      batten.position.set(x,h/2-.53,z);
      batten.rotation.y=i*.021;
      facade.add(batten);
      if(i!==0) {
        addStrip(facade,.024,h*.72,x,h*.45-.40,z+.155,i%4===0?warm:blue);
      }
    }
    for(const sign of [-1,1]){
      const x=sign*radius*.97;
      const top=V(x*.82,wallHeight*.78,back+.63);
      const foot=V(x,-.68,back+radius*.39);
      facade.add(cylinderBetween(foot,top,.055,metal,6));
      facade.add(cylinderBetween(foot.clone().add(V(sign*.15,.05,0)),top.clone().add(V(sign*.15,0,0)),.017,warm,8));
    }

    for(let i=0;i<16;i++){
      const a=tau*i/16;
      const x=Math.sin(a)*(radius+.50),z=Math.cos(a)*(radius+.50);
      const g=new THREE.Group();
      g.position.set(x,-.51,z);
      g.rotation.y=a;
      addStrip(g,.11,.09,0,0,0,nickel);
      addStrip(g,.07,.035,0,.025,.026,warm);
      stage.add(g);
    }
  }

  enableDuo(){
    this.duoCrews=[this.dancers,new Dancers(this.group,{
      'Midnight wool':'#355577','Satin lapels':'#6e9caf','Pleated wool trousers':'#253650',
      'Champagne satin':'#439bac','Copper lining':'#285467','Satin dance shoes':'#4b7691'
    })];
    return Promise.all(this.duoCrews.map(crew=>crew.loaded));
  }

  showDuo(game,reset=false){
    this.duoAngles??=[0,pi/4];
    if(reset)this.duoAngles=game.teams.map((team,index)=>team.count*pi/3+index*pi/4);
    else if(this.duoGame)this.duoAngles[this.duoGame.turn]=this.pairAngle;
    this.duoGame=game;
    this.setState({...game.teams[game.turn],dots:game.dots},reset);
    this.pairAngle=this.duoAngles[game.turn];
    this.currentMarker.material.color.set(game.turn?'#78ddeb':'#ffda9a');
    const waiting=game.teams[1-game.turn];
    this.waitingMarker.visible=waiting.phase!=='won';
    this.waitingMarker.material.color.set(game.turn?'#ffda9a':'#78ddeb');
    this.waitingMarker.position.copy(this.cell(waiting.pos)).setY(.013);
  }

  setup(board,state) {
    if(this.board?.n!==board.n&&this.mode==='free')this.setCamera('show');
    this.board=board;
    this.transition=null;
    this.stretch=0;
    this.turn=0;
    this.splitAxis=[1,0];
    this.flare=0;
    for(const object of [this.venue,this.tiles,this.lasers]) if(object){
      const geometries=new Set(), materials=new Set();
      object.traverse(o=>{
        if(!o.isMesh)return;
        if(o.isInstancedMesh)o.dispose();
        geometries.add(o.geometry);
        materials.add(o.material);
      });
      for(const g of geometries) g.dispose();
      for(const m of materials) {
        m.map?.dispose();
        m.roughnessMap?.dispose();
        m.dispose();
      }
      this.scene.remove(object);
    }
    this.makeVenue(board.n);
    this.tiles=new THREE.Group();
    this.scene.add(this.tiles);
    const tileMat=[material('#343540',.59,.19),material('#3c3b46',.61,.18)];
    const start=material(board.otherStart?'#62503c':'#334f4c',.5,.22),end=material('#604c36',.49,.24);
    const secondStart=board.otherStart?material('#315563',.5,.22):null;
    const glyphs=Object.fromEntries([...Object.keys({U:0,D:0,R:0,L:0}),'起','甲','乙','终'].map(g=>[
      g,new THREE.MeshBasicMaterial({map:glyphTexture(g,({起:'#bdf1d6',甲:'#ffda9a',乙:'#a0e9f3',终:'#ffdbac'})[g]??'#d4ac7d'),transparent:true,
        polygonOffset:true,polygonOffsetFactor:-3,depthWrite:false,toneMapped:false})
    ]));
    const tileG=new THREE.BoxGeometry(.971,.045,.971);
    const arrowG=new THREE.PlaneGeometry(.67,.67).rotateX(-pi/2);
    const bases=new Map(), decals=new Map();
    for(let y=0;y<board.n;y++)for(let x=0;x<board.n;x++){
      const cell=[x,y];
      const origin=same(cell,board.start), destination=same(cell,board.end);
      const second=board.otherStart&&same(cell,board.otherStart);
      const mat=origin?start:second?secondStart:destination?end:tileMat[(x+y)%2];
      const glyph=origin?(board.otherStart?'甲':'起'):second?'乙':destination?'终':arrowAt(board,cell);
      if(!bases.has(mat))bases.set(mat,[]);
      bases.get(mat).push(cell);
      if(!glyph)continue;
      if(!decals.has(glyphs[glyph]))decals.set(glyphs[glyph],[]);
      decals.get(glyphs[glyph]).push(cell);
    }
    const matrix=new THREE.Matrix4();
    const addInstances=(geometry,groups,y)=>{
      for(const [finish,cells] of groups){
        const batch=new THREE.InstancedMesh(geometry,finish,cells.length);
        cells.forEach((cell,i)=>batch.setMatrixAt(i,matrix.makeTranslation(...this.cell(cell).setY(y).toArray())));
        this.tiles.add(batch);
      }
    };
    addInstances(tileG,bases,-.025);
    addInstances(arrowG,decals,.005);

    this.tiles.add(this.currentMarker=new THREE.Mesh(
      new THREE.RingGeometry(.384,.405,60),luminous('#a0e2c4')));
    this.currentMarker.rotation.x=-pi/2;
    if(board.otherStart){
      this.waitingMarker=new THREE.Mesh(new THREE.RingGeometry(.384,.405,60),luminous('#78ddeb'));
      this.waitingMarker.rotation.x=-pi/2;
      this.waitingMarker.visible=false;
      this.tiles.add(this.waitingMarker);
    }
    this.targets=new THREE.Group();
    this.tiles.add(this.targets);
    this.lasers=new THREE.Group();
    this.scene.add(this.lasers);
    this.makeLasers();
    this.setState(state,true);
    this.instant=true;
    this.fit();
  }

  makeLasers() {
    const glow=radialTexture();
    const floorGlow=new THREE.MeshBasicMaterial({color:'#ff272a',map:glow,transparent:true,
      blending:THREE.AdditiveBlending,opacity:.47,depthWrite:false,toneMapped:false});
    const bulbGlow=new THREE.MeshBasicMaterial({color:'#ff3a31',map:glow,transparent:true,
      blending:THREE.AdditiveBlending,opacity:.52,depthWrite:false,toneMapped:false});
    const housing=material('#391921',.41,.36);
    const hot=luminous('#ff695e');
    const stem=new THREE.CylinderGeometry(.019,.049,beamY-.025,10);
    const sphere=new THREE.SphereGeometry(.038,12,8);
    const plane=new THREE.PlaneGeometry(.58,.58);
    this.lastLaserView=null;
    this.emitters=[];
    this.beams=[];
    this.makeEmitter=()=>{
      const g=new THREE.Group();
      const emitter=new THREE.Mesh(stem,housing);
      emitter.position.y=beamY/2-.006;
      const core=new THREE.Mesh(sphere,hot);
      core.position.y=beamY;
      const ground=new THREE.Mesh(plane,floorGlow);
      ground.rotateX(-pi/2);
      ground.position.y=.004;
      const halo=new THREE.Mesh(plane,bulbGlow);
      halo.scale.setScalar(.57);
      halo.position.y=beamY;
      halo.renderOrder=9;
      g.add(emitter,core,ground,halo);
      g.visible=false;
      this.lasers.add(g);
      return {g,halo};
    };

    const coreG=new THREE.CylinderGeometry(.011,.011,1,8);
    const bandG=new THREE.PlaneGeometry(1,1);
    this.makeBeam=()=>{
      const g=new THREE.Group();
      const coreMat=new THREE.MeshBasicMaterial({color:'#ff9484',transparent:true,toneMapped:false,depthWrite:false});
      const core=new THREE.Mesh(coreG,coreMat);
      core.rotation.z=-pi/2;
      const soft=new THREE.Mesh(bandG,laserGlow('#ff1e10',.88));
      soft.scale.y=.32;
      soft.renderOrder=6;
      const spread=new THREE.Mesh(bandG,laserGlow('#ff2b23',.77));
      spread.rotation.x=-pi/2;
      spread.scale.y=.30;
      spread.renderOrder=6;
      const spill=new THREE.Mesh(bandG,laserGlow('#ff201b',.53));
      spill.rotation.x=-pi/2;
      spill.position.y=-beamY+.005;
      spill.scale.y=.54;
      g.add(core,soft,spread,spill);
      g.visible=false;
      this.lasers.add(g);
      return { g,core,soft,spread,spill };
    };
  }

  placeBeam(b,a,c,opacity){
    const dx=c.x-a.x,dz=c.z-a.z;
    const length=Math.hypot(dx,dz);
    b.g.visible=opacity>.012&&length>.025;
    if(!b.g.visible) return;
    b.g.position.copy(a).lerp(c,.5);
    b.g.position.y=beamY;
    b.g.rotation.y=-Math.atan2(dz,dx);
    b.g.scale.x=length;
    b.core.material.opacity=opacity*.98;
    b.soft.material.uniforms.alpha.value=opacity*.92;
    b.spread.material.uniforms.alpha.value=opacity*.77;
    b.spill.material.uniforms.alpha.value=opacity*.63;
  }

  cell(p) { return this.vertex(p).add(V(.5,0,.5)); }
  vertex([x,y]) { return V(x-this.board.n/2,0,y-this.board.n/2); }

  setState(state, instant=false) {
    this.state=state;
    this.transition=null;
    this.center=this.cell(state.pos);
    if(instant||this.pairAngle===undefined)this.pairAngle=state.count*pi/3;
    this.idleElapsed=0;
    this.idleMix=0;
    this.idleBeat=null;
    this.currentMarker.position.copy(this.center).setY(.014);
    this.currentMarker.visible=state.phase!=='failed';
    this.stretch=0;
    this.turn=0;
    this.splitAxis=[1,0];
    this.walking=null;
    this.flare=0;
    this.updateTargets([],false);
    this.stateEdges=edges(state.dots);
    if(instant) this.instant=true;
  }

  updateTargets(points,isSplit) {
    if(!this.targets) return;
    for(const o of [...this.targets.children]){
      o.geometry.dispose();
      o.material.dispose();
      this.targets.remove(o);
    }
    for(const point of points){
      const outline=new THREE.Mesh(new THREE.RingGeometry(.34,.357,4,1,pi/4),
        new THREE.MeshBasicMaterial({color:isSplit?'#eec396':'#9dd2bd',transparent:true,opacity:.65,
          depthWrite:false,toneMapped:false}));
      outline.rotation.x=-pi/2;
      outline.position.copy(this.cell(point)).setY(.004);
      this.targets.add(outline);
    }
  }

  setCamera(mode){
    this.mode=mode;
    this.fit();
    this.onCameraChange?.(mode);
  }

  fit() {
    if(!this.center||this.mode==='free')return;
    const n=this.board.n;
    this.camera.up.set(0,this.mode==='top'?0:1,this.mode==='top'?-1:0);
    const look=this.mode==='close'?this.center.clone().add(V(0,.77,0)):V(0,.13,0);
    const dir=this.mode==='top'?V(0,1,.001):this.mode==='close'?V(.22,.36,1).normalize():V(.11,.97,1.02).normalize();
    const dist=this.mode==='close' ? Math.max(3.7,2.3/this.camera.aspect) : n;
    if(this.mode==='close'){
      this.fitted.copy(look).addScaledVector(dir,dist);
    } else {
      const targetWidth=this.mode==='top'?.86:.91;
      const targetHeight=this.mode==='top'?.88:.77;
      const extent=n/2+.13;
      const corners=[V(-extent,0,-extent),V(extent,0,-extent),V(extent,0,extent),V(-extent,0,extent)];
      const probe=new THREE.PerspectiveCamera(this.camera.fov,this.camera.aspect,.08,115);
      probe.up.copy(this.camera.up);
      let distance=dist;
      for(let i=0;i<12;i++){
        probe.position.copy(look).addScaledVector(dir,distance);
        probe.lookAt(look);
        probe.updateMatrixWorld();
        const projections=corners.map(v=>v.clone().project(probe));
        const w=Math.max(...projections.map(p=>Math.abs(p.x)))/targetWidth;
        const h=Math.max(...projections.map(p=>Math.abs(p.y)))/targetHeight;
        const ratio=Math.max(w,h);
        if(Math.abs(ratio-1)<.008)break;
        distance*=clamp(ratio,.65,3);
      }
      this.fitted.copy(look).addScaledVector(dir,distance);
    }
    this.look.copy(look);
  }

  setPaused(paused) {
    if(paused){
      this.pausedAt??=performance.now();
      return;
    }
    if(this.pausedAt===undefined)return;
    if(this.animation){
      const animation=this.animation;
      const now=performance.now();
      animation.start+=now-this.pausedAt;
      if(animation.beat){
        const remaining=Math.max(1,Math.ceil(animation.beat.count*(1-animation.progress)));
        animation.start=now-animation.ms*animation.progress;
        animation.beat=this.beatWindow(remaining,.10,animation.progress);
      }
    }
    this.pausedAt=undefined;
  }

  cancelAnimation() {
    this.animation?.reject(new DOMException('Playback cancelled','AbortError'));
    this.animation=null;
    this.setPaused(false);
  }

  tween(ms,fn,beat=null) {
    return new Promise((resolve,reject)=>{
      this.animation={ start:this.pausedAt??performance.now(),ms,fn,resolve,reject,beat,progress:0 };
    });
  }

  beatWindow(count,lead=0,base=0){
    if(!this.music||this.music.paused||this.music.seeking||this.music.readyState<3)return null;
    const from=this.music.currentTime;
    if(from===this.stalledMusicTime)return null;
    const cue=splitBeatCue(from,count,lead);
    return cue===null?null:{from,cue,count,base,lastTime:from,lastAdvance:performance.now()};
  }

  danceTween(count,ms,fn,lead=0){
    return this.tween(ms,fn,this.beatWindow(count,lead));
  }

  animationPhase(animation,now){
    if(this.pausedAt!==undefined)return animation.progress;
    const {beat,ms}=animation;
    if(beat){
      const time=this.music.currentTime;
      if(!this.music.paused&&!this.music.seeking&&this.music.readyState>=3&&time>=beat.lastTime){
        if(time>beat.lastTime){
          beat.lastTime=time;
          beat.lastAdvance=now;
        }
        if(now-beat.lastAdvance<musicStallMs){
          const progress=clamp((time-beat.from)/(beat.cue-beat.from),0,1);
          return beat.base+(1-beat.base)*progress;
        }
        this.stalledMusicTime=time;
      }
      animation.beat=null;
      animation.start=now-ms*animation.progress;
    }
    return clamp((now-animation.start)/ms,0,1);
  }

  async playMove(to,dir,action){
    const begin=this.center.clone(), finish=this.cell(to);
    const angle=this.pairAngle, beat=this.state.count%3;
    await this.tween(495,t=>{
      const progress=.36*t+.64*smooth(t);
      this.center.copy(begin).lerp(finish,progress);
      this.pairAngle=angle+pi/3*progress;
      this.walking={ t,d:dir,beat };
    });
    this.walking=null;
    if (action.shifts.length)
      await this.playShift(action.shifts[0],action.reason==='sweep'?.53:1,440);
  }

  startShift(shift) {
    this.transition={shift,fromEdges:edges(this.state.dots),toEdges:edges(shift.dots), progress:0};
  }

  async playShift(shift,to=1,ms=520) {
    this.startShift(shift);
    await this.tween(ms,t=>{this.transition.progress=t*to;});
  }

  async playSplit(axis,action){
    this.splitAxis=axis;
    this.updateTargets(action.feet,true);
    await this.danceTween(1,240,t=>{this.turn=t;},.14);
    await this.danceTween(2,650,t=>{this.stretch=t;});
    const shift=action.shifts[0];
    if(action.hit){
      await this.playShift(shift,action.hit.time,Math.max(140,600*action.hit.time));
      return;
    }
    if(shift)this.startShift(shift);
    await this.danceTween(1,345,t=>{if(shift)this.transition.progress=t;});
    await this.danceTween(2,650,t=>{
      this.stretch=1-t;
      this.turn=1-clamp((t-.60)/.40,0,1);
    });
  }

  async playBlocked(direction,spreading) {
    if(spreading){
      this.splitAxis=direction;
      await this.tween(190,t=>{this.turn=t;});
      await this.tween(250,t=>{this.stretch=.49*t;});
      return;
    }
    const from=this.center.clone();
    const distance=V(direction[0],0,direction[1]);
    await this.tween(245,t=>{
      this.center.copy(from).addScaledVector(distance,.35*t);
      this.walking={ t:t*.31,d:direction,beat:this.state.count%3 };
    });
    this.walking=null;
  }

  holdSplitCollision(state){
    this.state=state;
    this.currentMarker.visible=false;
  }

  async hit(){
    await this.tween(380,t=>{this.flare=Math.sin(t*pi)*.85;});
  }

  renderLasers(){
    const dots=this.state.dots, transition=this.transition, progress=transition?.progress;
    if(this.lastLaserView?.dots===dots&&this.lastLaserView.transition===transition&&this.lastLaserView.progress===progress){
      for(const {g,halo} of this.emitters)if(g.visible)halo.quaternion.copy(this.camera.quaternion);
      return;
    }
    this.lastLaserView={dots,transition,progress};
    let active=this.state.dots.map(p=>({p:this.vertex(p),alpha:1}));
    let beams=this.stateEdges.map(edge=>({a:active[edge.i].p,b:active[edge.j].p,alpha:1}));
    if(this.transition){
      const {shift,fromEdges,toEdges,progress:t}=this.transition;
      active=shift.tracks.map(track=>{
        const p=this.vertex(track.from), q=this.vertex(track.to);
        if(!track.wrapped)return {p:p.lerp(q,t),alpha:1};
        return t<.5?{p,alpha:1-2*t}:{p:q,alpha:2*t-1};
      });
      const edgeKey=({i,j})=>Math.min(i,j)+':'+Math.max(i,j);
      const after=new Map(toEdges.map(edge=>[edgeKey(edge),edge]));
      beams=fromEdges.map(edge=>{
        const {i,j}=edge;
        const pair=after.get(edgeKey(edge));
        const fixed=pair&&!shift.tracks[i].wrapped&&!shift.tracks[j].wrapped;
        if(fixed)after.delete(edgeKey(edge));
        if(!fixed&&shift.global)return {a:this.vertex(edge.a),b:this.vertex(edge.b),alpha:Math.max(0,1-t*3)};
        return {a:active[i].p,b:active[j].p,alpha:fixed?1:Math.max(0,1-t*2.2)};
      });
      for(const edge of after.values()){
        const {i,j}=edge;
        if(shift.global)beams.push({a:this.vertex(edge.a),b:this.vertex(edge.b),alpha:Math.max(0,(t-.80)/.20)});
        else beams.push({a:active[i].p,b:active[j].p,alpha:Math.max(0,(t-.43)/.57)});
      }
    }
    while(this.emitters.length<active.length)this.emitters.push(this.makeEmitter());
    while(this.beams.length<beams.length)this.beams.push(this.makeBeam());
    this.emitters.forEach(({g,halo},i)=>{
      const q=active[i];
      g.visible=Boolean(q&&q.alpha>.03);
      if(!g.visible)return;
      g.position.copy(q.p);
      g.scale.setScalar(Math.min(1,q.alpha*1.7));
      halo.quaternion.copy(this.camera.quaternion);
    });
    this.beams.forEach((beam,i)=>{
      const b=beams[i];
      if(b) this.placeBeam(beam,b.a,b.b,b.alpha);
      else beam.g.visible=false;
    });
  }

  renderShadows(actors){
    let index=0;
    for(const {anchor} of actors){
      if(!anchor.visible)continue;
      if(!this.shadows[index]){
        this.shadows[index]=new THREE.Mesh(this.shadowGeometry,this.shadowMaterial);
        this.scene.add(this.shadows[index]);
      }
      const shadow=this.shadows[index++];
      shadow.visible=true;
      shadow.position.copy(anchor.position).setY(.012);
      shadow.rotation.y=anchor.rotation.y;
    }
    for(;index<this.shadows.length;index++)this.shadows[index].visible=false;
  }

  frame(now){
    if(!this.board||!this.state||now-(this.lastDraw??-Infinity)<1000/30-2)return;
    this.lastDraw=now;
    const animationTime=this.pausedAt??now;
    const t=animationTime*.001;
    const dt=clamp(t-(this.lastFrameTime??t),0,.10);
    this.lastFrameTime=t;
    const dancing=!this.animation&&!this.transition&&this.state.phase!=='failed';
    const musicPlaying=this.music&&!this.music.paused;
    const musicBeat=musicPlaying&&(dancing||this.duoGame)?recordedBeatAt(this.music.currentTime):null;
    if(dancing){
      this.idleElapsed+=dt;
      this.idleMix=Math.min(1,this.idleMix+dt*3.2);
      if(this.pausedAt===undefined){
        this.idleBeat=musicPlaying?musicBeat:silentBeatAt(this.idleElapsed);
        if(this.idleBeat)this.pairAngle=(this.pairAngle+dt*idleTurnRate)%tau;
      }
    } else {
      this.idleMix=Math.max(0,this.idleMix-dt*7);
    }
    if(this.animation){
      const {fn,resolve}=this.animation;
      const phase=this.animation.progress=this.animationPhase(this.animation,animationTime);
      fn(phase);
      if(phase===1){this.animation=null;resolve();}
    }
    if(this.mode==='close'){
      const look=this.center.clone().add(V(0,.77,0));
      const start=V(.22,.36,1).normalize().multiplyScalar(Math.max(3.7,2.3/this.camera.aspect));
      this.look.copy(look);
      this.fitted.copy(look).add(start);
    }
    const k=this.instant?1:.11;
    this.camera.position.lerp(this.fitted,k);
    (this.lookCurrent ??= this.look.clone()).lerp(this.look,k);
    this.camera.lookAt(this.lookCurrent);
    this.facade.visible=this.camera.position.z>this.facadeBoundary;
    this.instant=false;
    this.renderLasers();
    const active=this.duoGame?this.duoCrews[this.duoGame.turn]:this.dancers;
    if(this.duoGame){
      const other=1-this.duoGame.turn;
      const waiting=this.duoGame.teams[other];
      const crew=this.duoCrews[other];
      const visible=waiting.phase!=='won';
      for(const actor of crew.actors)actor.anchor.visible=visible;
      for(const actor of active.actors)actor.anchor.visible=true;
      if(visible){
        const beat=musicPlaying?musicBeat:silentBeatAt(t);
        if(beat&&this.pausedAt===undefined)this.duoAngles[other]=(this.duoAngles[other]+dt*idleTurnRate)%tau;
        crew.place(this.cell(waiting.pos),{pairAngle:this.duoAngles[other],idle:{beat,mix:1},time:t});
      }
    }
    active.place(this.center,{pairAngle:this.pairAngle,axis:this.splitAxis,turn:this.turn,stretch:this.stretch,walking:this.walking,
      idle:{beat:this.idleBeat,mix:this.idleMix},time:t,
      celebration:this.state.phase==='won'?.8+.2*Math.sin(t*3):0});
    this.renderShadows(this.duoGame?this.duoCrews.flatMap(crew=>crew.actors):this.dancers.actors);
    this.renderer.toneMappingExposure=1.27+this.flare*.52;
    this.renderer.render(this.scene,this.camera);
  }
}

export function createStage(host,choose,onCameraChange,music) {
  return new LaserStage(host,choose,onCameraChange,music);
}
