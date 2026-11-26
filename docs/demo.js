function weekKey() {
  const local = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date());
  const date = new Date(local + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + (8 - date.getUTCDay()) % 7);
  return date.toISOString().slice(0, 10);
}
let store;
const storageKey = 'can-xaubet-demo-v1';
const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('ca');
function read() {
  const monday = weekKey();
  if (store?.monday === monday) return store;
  try { store = JSON.parse(localStorage.getItem(storageKey)); } catch { /* Only this demo uses local data. */ }
  if (store?.monday === monday) return store;
  const names = [['Cris','López'],['Marc','Soler'],['Olga','Vila'],['Edu','Serra'],['Sara','Pons'],['Moi','Ferrer'],['Jordi','Puig'],['Ona','Roca'],['Àlex','Costa']];
  store = { monday, people: names.map(([firstName,lastName],i) => ({ id: 'demo-'+i, firstName, lastName, member: false, run: i%3!==0, order:i+1 })) };
  store.people.push({ id:'demo-member', firstName:'Marta',lastName:'Vidal',member:true,run:true,order:10 });
  return store;
}
function snapshot(data) {
  let places=0,reserves=0;
  const people=data.people.filter(r=>!r.cancelled).sort((a,b)=>a.order-b.order).map(r=>{
    const person={...r};delete person.token;
    person.position=null;
    if(r.member)person.state='confirmed';
    else if(places<10){places++;person.state='confirmed';}
    else{person.state='reserve';person.position=++reserves;}
    return person;
  });
  const sunday=new Date(data.monday+'T12:00:00Z');sunday.setUTCDate(sunday.getUTCDate()-1);
  return {week:{monday:data.monday,opens:sunday.toISOString().slice(0,10),closes:data.monday+'T12:00',phase:'open',timezone:'Europe/Madrid'},limit:10,people,totals:{nonMembers:places,members:people.filter(p=>p.member).length,reserves,run:people.filter(p=>p.state==='confirmed'&&p.run).length}};
}
export async function demoApi(action,input={}) {
  const data=read();let extra={};
  if(action!=='list'&&input.week!==data.monday)throw new Error('Ha canviat la setmana. Actualitza la llista.');
  if(action==='join'){
    const existing=data.people.find(p=>!p.cancelled&&normalize(p.firstName)===normalize(input.firstName)&&normalize(p.lastName)===normalize(input.lastName));
    if(existing)extra={existing:true,owned:existing.token===input.token,joinedId:existing.id};
    else{
      const id=crypto.randomUUID();data.people.push({id,firstName:input.firstName,lastName:input.lastName,member:input.member,run:input.run,token:input.token,order:Math.max(0,...data.people.map(p=>p.order))+1});
      extra={existing:false,joinedId:id};
    }
  }
  if(action==='cancel'){
    const person=data.people.find(p=>p.id===input.id&&p.token===input.token);
    if(!person)throw new Error('Obre l’app des del navegador on et vas apuntar.');
    person.cancelled=true;extra={cancelledId:person.id};
  }
  try{localStorage.setItem(storageKey,JSON.stringify(data));}catch{/* In-memory demo still works. */}
  return {...snapshot(data),...extra};
}
