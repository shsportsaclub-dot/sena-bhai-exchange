// Local play points only. No account access, network requests or persistent state.
export const DEAL_POINTS = 10;
const START_POINTS = 1000;
const RANKS = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
const SUITS = ['♠','♥','♦','♣'];

export function shuffledDeck(random = Math.random) {
  const deck = SUITS.flatMap(suit=>RANKS.map(rank=>({rank,suit})));
  for (let i=deck.length-1;i>0;i--) {
    const j=Math.floor(random()*(i+1));
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  return deck;
}
export function handTotal(hand) {
  let n=0, aces=0;
  for (const {rank} of hand) {
    if (rank==='A') { n+=11; aces++; }
    else n+=['J','Q','K'].includes(rank) ? 10 : Number(rank);
  }
  while (n>21 && aces>0) { n-=10; aces--; }
  return n;
}
export function createBlackjack(makeDeck = shuffledDeck) {
  let points=START_POINTS, phase='ready', outcome=null, player=[], dealer=[], deck=[];
  const inspect=()=>({
    points,phase,outcome,player:player.map(c=>({...c})),
    dealer:(phase==='playing'?dealer.slice(0,1):dealer).map(c=>({...c})),
    playerTotal:handTotal(player),dealerTotal:phase==='playing'?null:handTotal(dealer)
  });
  function finish(result) {
    phase='done'; outcome=result;
    if (result==='push') points+=DEAL_POINTS;
    if (['win','dealer-bust','blackjack'].includes(result)) points+=2*DEAL_POINTS;
    return inspect();
  }
  return {
    inspect,
    deal(){
      if (phase==='playing' || points<DEAL_POINTS) return inspect();
      deck=[...makeDeck()];
      if (deck.length<4) return inspect();
      points-=DEAL_POINTS; phase='playing'; outcome=null;
      player=[deck.shift()]; dealer=[deck.shift()]; player.push(deck.shift()); dealer.push(deck.shift());
      const p=handTotal(player)===21,d=handTotal(dealer)===21;
      if (p||d) return finish(p&&d?'push':p?'blackjack':'loss');
      return inspect();
    },
    hit(){
      if (phase!=='playing' || !deck.length) return inspect();
      player.push(deck.shift());
      return handTotal(player)>21?finish('player-bust'):inspect();
    },
    stand(){
      if (phase!=='playing') return inspect();
      while (handTotal(dealer)<17 && deck.length) dealer.push(deck.shift());
      const p=handTotal(player),d=handTotal(dealer);
      return finish(d>21?'dealer-bust':p===d?'push':p>d?'win':'loss');
    },
    reset(){
      points=START_POINTS; phase='ready'; outcome=null; player=[]; dealer=[]; deck=[];
      return inspect();
    }
  };
}
