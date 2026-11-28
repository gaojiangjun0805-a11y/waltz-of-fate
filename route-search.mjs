export function vertexMask(n){
  const stride=n+1;
  const bits=Array.from({length:stride**2},(_,i)=>1n<<BigInt(i));
  return dots=>{
    let occupied=0n;
    for(const [x,y] of dots)occupied|=bits[x+stride*y];
    return occupied;
  };
}

// Manhattan estimates never decrease the estimated total along a transition.
// Equal-priority buckets preserve the supplied action preference.
export function searchRoute({initial,signature,estimate,cost,finished,transitions},limit){
  const best=new Map(), buckets=new Map();
  let priority=cost(initial)+estimate(initial), pending=0;

  function enqueue(state,parent,key){
    const id=signature(state), paid=cost(state);
    if((best.get(id)??Infinity)<=paid)return;
    best.set(id,paid);
    const total=paid+estimate(state);
    if(!buckets.has(total))buckets.set(total,[]);
    buckets.get(total).push({state,parent,key,id,paid});
    pending++;
  }

  enqueue(initial,null,null);
  while(pending){
    const bucket=buckets.get(priority);
    if(!bucket?.length){
      buckets.delete(priority++);
      continue;
    }
    const node=bucket.pop();
    pending--;
    if(node.paid!==best.get(node.id))continue;
    if(finished(node.state)){
      const route=[];
      for(let action=node;action.parent;action=action.parent)route.push(action.key);
      return {status:'solved',route:route.reverse()};
    }
    if(limit===0)return {status:'limit',route:null};
    limit--;
    for(const [key,state] of transitions(node.state))enqueue(state,node,key);
  }
  return {status:'unsolvable',route:null};
}
