import { demoApi } from './demo.js?v=1';
const $=id=>document.getElementById(id);
const config=window.CAN_XAUBET_CONFIG||{};
const demo=new URLSearchParams(location.search).get('demo')==='1'||!config.apiUrl;
const dateFormat=new Intl.DateTimeFormat('ca-ES',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Madrid'});
const shortDate=new Intl.DateTimeFormat('ca-ES',{day:'numeric',month:'long',timeZone:'Europe/Madrid'});
const keyName='can-xaubet-keys-v1:'+(demo?'demo':config.apiUrl);
let keys={};try{keys=JSON.parse(localStorage.getItem(keyName))||{};}catch{/* Keep in memory if storage is unavailable. */}
let state=null,busy=false,serial=0,refreshPromise=null,lastRefresh=0,cancelling=null;
const persist=()=>{try{localStorage.setItem(keyName,JSON.stringify(keys));}catch{/* Cancellation remains available during this session. */}};
const own=id=>keys[state?.week.monday]?.people?.[id];
const canonical=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('ca').trim().replace(/\s+/g,' ');
const node=(tag,className,text)=>{const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;};

async function api(action,data={}){
  if(demo)return demoApi(action,data);
  let response;
  try{
    response=await fetch(config.apiUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,...data}),credentials:'omit',cache:'no-store',redirect:'follow',signal:AbortSignal.timeout(35000)});
  }catch{throw new Error('No hem pogut connectar. Torna-ho a provar; si estaves desant, actualitza abans la llista.');}
  if(!response.ok)throw new Error('El servei no està disponible. Torna-ho a provar.');
  let result;try{result=await response.json();}catch{throw new Error('El servei no ha retornat la llista. Torna-ho a provar.');}
  if(!result.ok)throw new Error(result.error||'No hem pogut desar el canvi.');
  return result;
}
function message(text,error=false){$('form-message').textContent=text;$('form-message').className='notice '+(error?'error':'success');$('form-message').hidden=false;}
function setBusy(value,kind='join'){
  busy=value;$('signup-fields').disabled=value||!state||state.week.phase!=='open';
  $('join-spinner').hidden=!(value&&kind==='join');$('cancel-spinner').hidden=!(value&&kind==='cancel');
  $('confirm-cancel').disabled=value;$('keep').disabled=value;
  for(const button of document.querySelectorAll('.cancel-button'))button.disabled=value;
  $('join-label').textContent=value&&kind==='join'?'Comprovant i desant…':isReserve()?'Apunta’m a la reserva ↗':'M’hi apunto ↗';
}
function isReserve(){return $('signup-form').elements.member.value==='no'&&state?.totals.nonMembers>=10;}
function updateHint(){
  $('join-label').textContent=isReserve()?'Apunta’m a la reserva ↗':'M’hi apunto ↗';
  $('place-hint').textContent=isReserve()?'Les 10 places de no socis estan ocupades. Entraràs a la reserva per ordre d’inscripció.':'Els no socis tenen 10 places. Després, reserva per ordre d’inscripció.';
}
function group(title,people,subtitle,reserve=false){
  const section=node('section','people-group'+(reserve?' reserve':''));
  const heading=node('div','group-heading');heading.append(node('h3','',title),node('span','',subtitle));section.append(heading);
  if(!people.length)section.append(node('p','empty',reserve?'Encara no hi ha reserves.':'Encara no hi ha ningú apuntat.'));
  for(const person of people){
    const row=node('div','person');
    row.append(node('span','avatar',reserve?String(person.position):person.firstName.slice(0,1)+person.lastName.slice(0,1)));
    const body=node('div','person-body');const name=node('p','person-name',person.firstName+' '+person.lastName);
    if(own(person.id))name.append(node('span','own-tag','Tu'));
    const details=node('p','person-note');details.append(node('span',person.run?'run-yes':'',person.run?'Run 19:40 · Sí':'Run 19:40 · No'));
    if(reserve)details.append(document.createTextNode(' · Reserva '+person.position));
    body.append(name,details);row.append(body);
    if(own(person.id)){const button=node('button','cancel-button','Desapunta’m');button.type='button';button.setAttribute('aria-label','Desapunta’m: '+person.firstName+' '+person.lastName);button.addEventListener('click',()=>openCancel(person));row.append(button);}
    section.append(row);
  }
  return section;
}
function render(){
  const {week,totals,people}=state;
  $('content').hidden=false;$('week-date').textContent=dateFormat.format(new Date(week.monday+'T12:00:00Z')).replace(/^./,letter=>letter.toLocaleUpperCase('ca'));
  $('phase').textContent=week.phase==='open'?'Inscripcions obertes':week.phase==='closed'?'Inscripcions tancades':'S’obren diumenge';
  $('phase').className='badge '+week.phase;
  $('deadline').textContent=week.phase==='waiting'?'S’obren diumenge '+shortDate.format(new Date(week.opens+'T12:00:00Z'))+'.':week.phase==='closed'?'Només baixes i promocions de les reserves que ja estaven apuntades.':'Tancament dilluns a les 12:00 · Hora de Barcelona.';
  $('count-places').textContent=totals.nonMembers;$('count-members').textContent=totals.members;$('count-reserves').textContent=totals.reserves;$('run-count').textContent=totals.run;
  $('capacity-bar').style.width=(totals.nonMembers/10*100)+'%';$('total-confirmed').textContent=totals.nonMembers+totals.members;
  $('closed-notice').hidden=week.phase==='open';
  $('closed-notice').textContent=week.phase==='closed'?'La llista s’ha tancat a les 12:00. Si algú es dona de baixa, la primera reserva passa a tenir plaça.':'Podràs apuntar-te a partir de diumenge a les 00:00.';
  $('signup-form').hidden=week.phase!=='open';
  $('signup-title').textContent=week.phase==='open'?'T’hi apuntes?':week.phase==='closed'?'Llista tancada':'Ens apuntem diumenge';
  const list=$('people');list.replaceChildren(
    group('No socis',people.filter(p=>!p.member&&p.state==='confirmed'),totals.nonMembers+' de 10 places'),
    group('Socis de Can Xaubet',people.filter(p=>p.member),totals.members+(totals.members===1?' persona':' persones')),
    group('Reserves',people.filter(p=>p.state==='reserve'),totals.reserves+' en espera',true)
  );
  updateHint();setBusy(busy);
}
async function refresh(){
  if(refreshPromise)return refreshPromise;
  const request=++serial;$('loading').hidden=false;$('load-error').hidden=true;
  // Mentre consultem Google no deixem enviar una inscripció amb un estat antic.
  $('signup-fields').disabled=true;
  refreshPromise=(async()=>{
    try{const result=await api('list');if(request===serial){state=result;render();}}
    catch(error){if(request===serial){$('load-error-text').textContent=error.message;$('load-error').hidden=false;}}
    finally{if(request===serial){$('loading').hidden=true;setBusy(busy);}lastRefresh=Date.now();refreshPromise=null;}
  })();
  return refreshPromise;
}
$('signup-form').addEventListener('change',updateHint);
$('signup-form').addEventListener('submit',async event=>{
  event.preventDefault();if(busy||!state||state.week.phase!=='open'||!$('signup-form').reportValidity())return;
  const firstName=$('first-name').value.trim().replace(/\s+/g,' '),lastName=$('last-name').value.trim().replace(/\s+/g,' ');
  const week=state.week.monday;
  keys[week]||={people:{},pending:{}};
  const identity=canonical(firstName)+'|'+canonical(lastName);
  const token=keys[week].pending[identity]||crypto.randomUUID().replaceAll('-','');
  keys[week].pending[identity]=token;persist();
  ++serial;$('loading').hidden=true;setBusy(true);$('form-message').hidden=true;
  try{
    const result=await api('join',{week,firstName,lastName,member:$('signup-form').elements.member.value==='yes',run:$('signup-form').elements.run.value==='yes',token});
    if(!result.existing||result.owned)keys[week].people[result.joinedId]=token;
    persist();state=result;render();
    const person=result.people.find(p=>p.id===result.joinedId);
    message(result.existing?'Aquest nom i cognoms ja són a la llista.':person?.state==='reserve'?'T’has apuntat com a reserva '+person.position+'. Si hi ha una baixa, pujaràs automàticament.':'Ja tens la plaça confirmada!');
    if(!result.existing){$('signup-form').reset();updateHint();}
    $('form-message').focus({preventScroll:true});
  }catch(error){message(error.message,true);}
  finally{setBusy(false);}
});
function openCancel(person){if(busy)return;cancelling=person;$('cancel-person').textContent=person.firstName+' '+person.lastName;$('cancel-error').hidden=true;$('cancel-dialog').showModal();}
$('keep').addEventListener('click',()=>$('cancel-dialog').close());
$('cancel-dialog').addEventListener('cancel',event=>{if(busy)event.preventDefault();});
$('cancel-dialog').querySelector('form').addEventListener('submit',event=>{if(busy)event.preventDefault();});
$('confirm-cancel').addEventListener('click',async()=>{
  if(busy||!cancelling)return;
  ++serial;setBusy(true,'cancel');
  try{
    const result=await api('cancel',{week:state.week.monday,id:cancelling.id,token:own(cancelling.id)});
    delete keys[state.week.monday]?.people[cancelling.id];persist();state=result;render();$('cancel-dialog').close();message('T’has donat de baixa. La llista ja està actualitzada.');
  }catch(error){$('cancel-error').textContent=error.message;$('cancel-error').hidden=false;}
  finally{setBusy(false);}
});
$('retry').addEventListener('click',refresh);
function onReturn(){if(!document.hidden&&!busy&&Date.now()-lastRefresh>1500)refresh();}
document.addEventListener('visibilitychange',onReturn);window.addEventListener('focus',onReturn);window.addEventListener('pageshow',event=>{if(event.persisted)refresh();});
function prepareTelegram(){const telegram=window.Telegram?.WebApp;if(telegram){try{telegram.ready();telegram.expand();telegram.setHeaderColor('#141214');telegram.setBackgroundColor('#141214');telegram.onEvent('activated',onReturn);}catch{/* Browser use remains available. */}}}
prepareTelegram();window.addEventListener('load',prepareTelegram,{once:true});
$('demo-notice').hidden=!demo;
refresh();
