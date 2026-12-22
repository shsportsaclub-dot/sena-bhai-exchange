const loginUrl='https://sena-bhai-exchange.onrender.com/';
const oneLine=value=>String(value??'').replace(/\s+/gu,' ').trim();
export function accountMessage({kind,name,id,pw}){
  const greeting='Hi '+(oneLine(name)||oneLine(id))+'!';
  const reason=kind==='reset'
    ? 'Your Sena Bhai password was reset.'
    : 'Welcome to Sena Bhai! Thank you for opening an account with us.';
  return [greeting,reason,'','Login: '+loginUrl,'Login ID: '+oneLine(id),
    'Temporary password: '+String(pw),'','Please change this temporary password after signing in.'].join('\n');
}
export function whatsAppNumber(mobile){
  return typeof mobile==='string'&&/^\+[1-9]\d{7,14}$/.test(mobile)
    ? 'https://wa.me/'+mobile.slice(1):null;
}

// A Click-to-Chat URL only pre-fills the message. Never add the password to it.
export function whatsAppWelcome({kind,role,name,id,mobile}){
  const base=whatsAppNumber(mobile);
  if(!base||kind!=='welcome'||role==='admin'||!oneLine(id))return null;
  const greeting='Hi '+(oneLine(name)||oneLine(id))+'!';
  const text=[greeting,'Welcome to Sena Bhai Exchange. Your account is ready.','',
    'Login: '+loginUrl,'Login ID: '+oneLine(id),'','Thank you for opening an account with us!'].join('\n');
  return base+'?text='+encodeURIComponent(text);
}
