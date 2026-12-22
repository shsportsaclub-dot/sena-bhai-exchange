// A suspension gates in-flight requests even if an immediate resume follows it.
export function createPlacementFence(){
  const active=new Set();
  return {
    start(mid,user){const ticket={mid,by:user.by,invalid:false,placement:null};active.add(ticket);return ticket;},
    end(ticket){active.delete(ticket);},
    suspend(mid,actor,at=Date.now()){
      const overlapping=[];
      for(const ticket of active){
        if(ticket.mid!==mid||(actor.role!=='super'&&ticket.by!==actor.id))continue;
        ticket.invalid=true;
        if(ticket.placement){
          ticket.placement.suspensionOverlapAt ??= at;
          overlapping.push(ticket.placement);
        }
      }
      return overlapping;
    }
  };
}

export function technicalSettlementNotice(b){
  if(!b?.id||!b.uid||b.voidReason==='TECHNICAL'||!Number.isSafeInteger(b.suspensionOverlapAt)||
     !['won','lost','void'].includes(b.st)||!Number.isSafeInteger(b.at2))return null;
  return {noticeId:'suspend-'+b.id,noticeFor:b.uid,at:Math.max(b.at2,b.suspensionOverlapAt),kind:'technical',match:b.match};
}
