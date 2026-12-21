// A local, non-cash demo. No network calls, account access, or persisted state.
export const GUEST_POINTS = 1000;
export const SPIN_POINTS = 10;
export const MATCH_POINTS = 50;
export const GUEST_SYMBOLS = Object.freeze([
  {icon:'🏏',label:'Cricket bat'}, {icon:'🟠',label:'Orange'},
  {icon:'⭐',label:'Star'}, {icon:'🔷',label:'Diamond'}
].map(Object.freeze));
export function createGuestSlots(draw = Math.random) {
  let balance = GUEST_POINTS;
  return {
    get balance(){ return balance; },
    reset(){ balance = GUEST_POINTS; },
    spin(){
      if (balance < SPIN_POINTS) return null;
      const reels=Array.from({length:3},()=>GUEST_SYMBOLS[Math.floor(draw()*GUEST_SYMBOLS.length)]);
      const reward=reels.every(x=>x===reels[0]) ? MATCH_POINTS : 0;
      balance += reward-SPIN_POINTS;
      return {reels,reward,balance};
    }
  };
}
