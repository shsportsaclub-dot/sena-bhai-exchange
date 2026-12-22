import {isSuperOverPhase,marketClosed} from './market-close.mjs';
const validId=x=>typeof x==='string'&&/^[a-z0-9_.@:-]{1,100}$/i.test(x);   // ':' for other sports' match ids (x:football:123)
const key=(role,id,match)=>JSON.stringify([role,id,match]);
const flag=(db,k)=>!!db.rateSuspensions&&Object.hasOwn(db.rateSuspensions,k)&&db.rateSuspensions[k]===true;
export function controlFor(db,actor,mid){
  const globalSuspended=flag(db,key('super','',mid));
  const scope=actor?.role==='admin'?actor.id:actor?.role==='user'?actor.by:null;
  const adminSuspended=validId(scope)&&flag(db,key('admin',scope,mid));
  const ownSuspended=actor?.role==='super'?globalSuspended:actor?.role==='admin'&&adminSuspended;
  return {suspended:globalSuspended||adminSuspended,globalSuspended,ownSuspended:!!ownSuspended};
}
export function setSuspension(db,actor,mid,suspend){
  if(!['super','admin'].includes(actor?.role)||!validId(actor.id)||!validId(mid)||typeof suspend!=='boolean')throw Error('Invalid suspension request');
  db.rateSuspensions??={};
  const k=key(actor.role,actor.role==='super'?'':actor.id,mid);
  if(suspend)db.rateSuspensions[k]=true;else delete db.rateSuspensions[k];
  return controlFor(db,actor,mid);
}
const price=x=>typeof x==='number'&&Number.isFinite(x)&&x>1;
export function freshMatchMarket(f,q,now=Date.now()){
  if(!f||f.demo||marketClosed(f)||isSuperOverPhase(f)||f.susp===true||(typeof f.susp==='number'&&f.susp>now)||
    !q||q.id!==f.id||!Number.isSafeInteger(q.updatedAt)||!Number.isSafeInteger(q.expiresAt)||
    q.updatedAt>now||now-q.updatedAt>=60000||q.expiresAt<=now||q.expiresAt-q.updatedAt!==60000)return null;
  const names=f.teams?.map(t=>t.n),rs=q.runners;
  if(names?.length!==2||new Set(names).size!==2||!Array.isArray(rs)||rs.length!==2||
    new Set(rs.map(r=>r.name)).size!==2||!rs.every(r=>names.includes(r.name)&&price(r.back)&&price(r.lay)&&r.back<=r.lay))return null;
  return {key:'mo',name:'Match Odds',type:'odds',run:names.map(n=>{const r=rs.find(x=>x.name===n);return {n,b:[r.back],l:[r.lay]};})};
}
export function verifiedSelection(db,user,match,quote,input,now=Date.now()){
  if(user?.role!=='user'||user.blocked)return {ok:false,error:'Player account required'};
  if(!match||marketClosed(match))return {ok:false,error:'Odds closed'};
  if(controlFor(db,user,match.id).suspended)return {ok:false,error:'Points placement is suspended by management'};
  const m=freshMatchMarket(match,quote,now);
  if(!m)return {ok:false,error:'Verified market odds unavailable. No points placed.'};
  if(input.mk!=='mo'||!['back','lay'].includes(input.kind))return {ok:false,error:'This market has no verified point rate'};
  const r=m.run.find(x=>x.n===input.runner),rate=r?.[input.kind==='back'?'b':'l']?.[0];
  if(!r||typeof input.rate!=='number'||rate!==input.rate)return {ok:false,code:'ODDS_CHANGED',error:'Odds changed. No bet placed. Select the new odds and place again.'};
  return {ok:true,selection:{type:'odds',mk:'mo',mkName:m.name,kind:input.kind,rate,runner:r.n,marketSource:'betfair_ex_uk',quoteUpdatedAt:quote.updatedAt}};
}

// Visibility is an explicit editorial decision, never inferred from odds availability.
export function visibilityFor(db,actor,mid){
 const state=db.matchVisibility??{};
 const on=k=>Object.hasOwn(state,k)&&state[k]===true;
 const globalHidden=on(key('super','',mid));
 const scope=actor?.role==='admin'?actor.id:actor?.role==='user'?actor.by:null;
 const adminHidden=validId(scope)&&on(key('admin',scope,mid));
 return {hidden:globalHidden||adminHidden,globalHidden,ownHidden:actor?.role==='super'?globalHidden:actor?.role==='admin'&&adminHidden};
}
export function isMatchVisible(db,actor,mid){
  return ['super','admin'].includes(actor?.role)||!visibilityFor(db,actor,mid).hidden;
}
export function setMatchVisibility(db,actor,mid,show){
 if(!['super','admin'].includes(actor?.role)||!validId(actor.id)||!validId(mid)||typeof show!=='boolean')throw Error('Invalid match visibility request');
 db.matchVisibility??={};
 const k=key(actor.role,actor.role==='super'?'':actor.id,mid);
 if(show)delete db.matchVisibility[k];else db.matchVisibility[k]=true;
 return visibilityFor(db,actor,mid);
}
