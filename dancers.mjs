import * as THREE from 'three';
import { clone as cloneRig } from './vendor/SkeletonUtils.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { splitReach } from './rules.mjs?v=6';

const vec = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z);
const worldPosition = object => object.getWorldPosition(vec());
const worldQuaternion = object => object.getWorldQuaternion(new THREE.Quaternion());
const up = vec(0,1,0);
const right = vec(1,0,0);
const lerp = THREE.MathUtils.lerp;
const ease = t => t*t*(3-2*t);
const clamp = THREE.MathUtils.clamp;
export const idleTurnRate = Math.PI/8;
function idleFoot(foot,center,beat,opposite){
  const point=foot.clone().sub(center).setY(0);
  point.clampLength(0,.36);
  if((beat.index+Number(opposite))%2!==0){
    point.applyAxisAngle(up,idleTurnRate*beat.elapsed);
    return point.add(center).setY(foot.y);
  }
  const old=point.clone().applyAxisAngle(up,idleTurnRate*(beat.elapsed+beat.preceding));
  const next=point.applyAxisAngle(up,-idleTurnRate*beat.remaining);
  return old.lerp(next,ease(beat.fraction)).add(center).setY(foot.y+.039*Math.sin(Math.PI*beat.fraction));
}

function aim(bone, child, target) {
  const origin = worldPosition(bone);
  const initial = worldPosition(child).sub(origin).normalize();
  const direction = target.clone().sub(origin).normalize();
  const rotation = new THREE.Quaternion().setFromUnitVectors(initial,direction);
  const goal = rotation.multiply(worldQuaternion(bone));
  bone.quaternion.copy(worldQuaternion(bone.parent).invert().multiply(goal));
  bone.updateMatrixWorld(true);
}

function solve(chain,target,pole) {
  const { upper, lower, end, a, b } = chain;
  const start = worldPosition(upper);
  const direction = target.clone().sub(start);
  const distance = clamp(direction.length(),.04,a+b-.004);
  direction.normalize();
  const bend = pole.clone().addScaledVector(direction,-pole.dot(direction)).normalize();
  const midpoint = (a*a-b*b+distance*distance)/(2*distance);
  const height = Math.sqrt(Math.max(0,a*a-midpoint*midpoint));
  const joint = start.clone().addScaledVector(direction,midpoint).addScaledVector(bend,height);
  aim(upper,lower,joint);
  aim(lower,end,target);
}

class Dancer {
  constructor(model,scale) {
    this.anchor = new THREE.Group();
    this.anchor.scale.setScalar(scale);
    this.anchor.add(model);
    this.anchor.updateMatrixWorld(true);
    const bones = new Map();
    model.traverse(o => {
      if (o.isBone) bones.set(o.name,o);
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = false;
        if (o.isSkinnedMesh) o.frustumCulled = false;
      }
    });
    const get = name => bones.get(name);
    this.rest = [...bones.values()].map(b => [b,b.quaternion.clone()]);
    this.waist = get('spine01');
    this.spine = get('spine02');
    this.head = get('head');
    const chain = (upper,lower,end) => {
      const bones = [upper,lower,end].map(get);
      const [p,q,r] = bones.map(worldPosition);
      return { upper:bones[0], lower:bones[1], end:bones[2],
        a:p.distanceTo(q), b:q.distanceTo(r), rest:r, endQ:worldQuaternion(bones[2]) };
    };
    this.legs=['L','R'].map(side => chain('thigh_'+side,'calf_'+side,'foot_'+side));
    this.arms=['L','R'].map(side => chain('upperarm_'+side,'lowerarm_'+side,'hand_'+side));
  }

  pose(root,yaw,feet,arms,lean=0,step=null,grip=null) {
    this.anchor.position.copy(root);
    this.anchor.rotation.y=yaw;
    this.rest.forEach(([bone,q]) => bone.quaternion.copy(q));
    if(step)this.waist.rotateZ(lean*.32);
    this.spine.rotateZ(lean/2);
    this.head.rotateZ(-lean*(step ? .53 : .25));
    this.anchor.updateMatrixWorld(true);
    const forward=vec(Math.sin(yaw),0,Math.cos(yaw));
    const torsoQ=worldQuaternion(this.anchor);
    this.legs.forEach((chain,i) => {
      solve(chain,feet[i],forward);
      const q=step?.index===i
        ? new THREE.Quaternion().setFromAxisAngle(up,step.yaw)
          .multiply(new THREE.Quaternion().setFromAxisAngle(right,step.pitch)).multiply(chain.endQ)
        : torsoQ.clone().multiply(chain.endQ);
      chain.end.quaternion.copy(worldQuaternion(chain.end.parent).invert().multiply(q));
      chain.end.updateMatrixWorld(true);
    });
    this.arms.forEach((chain,i) => {
      solve(chain,arms[i],vec(i===0?.55:-.55,-.8,.36).applyAxisAngle(up,yaw));
      if(grip?.index===i){
        const palm=chain.end.children.find(bone=>bone.name.startsWith('middle00'));
        aim(chain.end,palm,grip.center);
      }
    });
  }
}

let waltzModels;
function loadModels(){
  if(!waltzModels){
    const loader=new GLTFLoader();
    waltzModels=Promise.all([
      loader.loadAsync('./assets/dancer-midnight.glb'),
      loader.loadAsync('./assets/dancer-ivory.glb')
    ]);
  }
  return waltzModels;
}

export class Dancers {
  constructor(group,palette=null) {
    this.actors=[];
    this.loaded=loadModels().then(models=>{
      const finishes=new Map();
      this.actors=models.map((model,i)=>{
        const rig=cloneRig(model.scene);
        if(palette)rig.traverse(object=>{
          if(!object.isMesh||Array.isArray(object.material))return;
          const material=object.material;
          const color=palette[material.name];
          if(!color)return;
          if(!finishes.has(material)){
            const colored=material.clone();
            colored.color.set(color);
            finishes.set(material,colored);
          }
          object.material=finishes.get(material);
        });
        return new Dancer(rig,i===0?.92:.91);
      });
      group.add(...this.actors.map(actor=>actor.anchor));
    });
  }

  place(center, { pairAngle=0, axis=[1,0], turn=0, stretch=0, walking=null, idle=null, time=0, celebration=0 } = {}) {
    const axisAngle=Math.atan2(axis[1],axis[0]);
    // Either dancer can take either side of the chosen axis.
    const offset=axisAngle-pairAngle;
    const nearestAxis=Math.atan2(Math.sin(2*offset),Math.cos(2*offset))/2;
    const standingMix=idle?.mix??0;
    const idleMix=idle?.beat?standingMix:0;
    const beatPosition=idle?.beat?idle.beat.index+idle.beat.fraction:0;
    const measure=Math.sin(Math.PI*((beatPosition/3)%1));
    const sway=idleMix*Math.sin(beatPosition*Math.PI/3)*.018;
    const angle=pairAngle+nearestAxis*ease(turn)+sway;
    const across=vec(Math.cos(angle),0,Math.sin(angle));
    const cross=vec(-across.z,0,across.x);
    const {ankle:reach,support}=splitReach(...axis);
    const diagonal=axis.every(Boolean);
    const amount=ease(stretch);
    // Lower the diagonal lunge and lean in from the waist to keep the joined hands within reach.
    const separation=lerp(.245,diagonal?.77:.56,amount);
    const gait=walking?Math.sin(walking.t*Math.PI*2):0;
    const travel=walking?vec(walking.d[0],0,walking.d[1]):vec();
    const stride=walking?[.19,.18,.12][walking.beat]:0;
    const lift=walking?Math.sin(walking.t*Math.PI)*[.032,.068,.035][walking.beat]:0;
    const gather=walking?.beat===2?Math.sin(walking.t*Math.PI):0;
    const gripCenter=center.clone().addScaledVector(cross,lerp(-.32,.036,amount));
    gripCenter.y=1.23+celebration*.16-amount*(diagonal?.26:.15);
    for (const [i,dancer] of this.actors.entries()) {
      const sign=i===0?-1:1;
      const outward=across.clone().multiplyScalar(sign);
      const front=cross.clone();
      const face=front.clone().multiplyScalar(lerp(i===0?.51:.32,1,amount)).addScaledVector(outward,-lerp(.93,.12,amount)).normalize();
      const yaw=Math.atan2(face.x,face.z);
      const root=center.clone().addScaledVector(outward,separation).addScaledVector(cross,sign*.022);
      root.y=.04+lift-amount*(diagonal?.30:.18)-.078*standingMix+.024*measure**2*idleMix
        +Math.sin(time*2.2+i*.55)*.006+celebration*.015;
      const extended=i===0?1:0;
      const feet=dancer.legs.map((leg,j) => {
        const foot=leg.rest.clone();
        foot.x*=1-.30*gather;
        foot.applyAxisAngle(up,yaw).add(root);
        const swing=(j===i?gait:-gait);
        foot.y=leg.rest.y+lerp(.025,-.004,standingMix)+Math.max(0,swing)*.078;
        if(idleMix>0){
          foot.lerp(idleFoot(foot,center,idle.beat,j!==i),idleMix);
        }
        foot.addScaledVector(travel,swing*stride);
        if (amount>0) {
          const target=center.clone().addScaledVector(outward,j===extended?reach+.058:support);
          target.y=leg.rest.y+(j===extended?.034:.004);
          foot.lerp(target,amount);
          if(j===extended) foot.y+=Math.sin(amount*Math.PI)*.105;
        }
        return foot;
      });
      const height=i===0?1.14:1.105;
      const joined=gripCenter.clone().addScaledVector(outward,.055*ease(turn));
      const upper=center.clone().addScaledVector(outward,-.12).addScaledVector(cross,.19);
      upper.y=height+.06+celebration*.09;
      const open=root.clone().addScaledVector(front,.10).addScaledVector(outward,.48);
      open.y=height+.19+Math.sin(Math.PI*amount)*.28;
      upper.lerp(open,amount);
      const arms=i===0?[joined,upper]:[upper,joined];
      let step=null;
      if(amount>0){
        const toe=outward.clone().addScaledVector(front,.27);
        const offset=Math.atan2(toe.x,toe.z)-yaw;
        step={index:extended,yaw:yaw+Math.atan2(Math.sin(offset),Math.cos(offset))*amount,pitch:.25*amount};
      }
      const grip=turn>0?{ index:i, center:gripCenter }:null;
      const lean=amount*(diagonal?.72:.27)+.057*gait+.034*measure*idleMix;
      dancer.pose(root,yaw,feet,arms,sign*lean,step,grip);
    }
  }
}
