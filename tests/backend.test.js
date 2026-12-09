import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';

const source=readFileSync(new URL('../google-apps-script/Code.gs',import.meta.url),'utf8');
const open=new Date('2026-11-29T10:00:00Z');
const closed=new Date('2026-11-30T11:00:00Z');
const week='2026-11-30';
const token='a'.repeat(32);
function fixture(options={}){
  const sheets=new Map();
  const makeSheet=name=>{
    const data=[],formats=new Map();
    const sheet={name,data,getParent:()=>book,getLastRow(){for(let i=data.length-1;i>=0;i--)if(data[i]?.some(v=>v!==''&&v!==undefined))return i+1;return 0;},getRange(row,col,rows=1,cols=1){
      const range={
        getValues(){return Array.from({length:rows},(_,r)=>Array.from({length:cols},(_,c)=>data[row-1+r]?.[col-1+c]??''));},
        setRichTextValues(values){for(let r=0;r<rows;r++){data[row-1+r]||=[];for(let c=0;c<cols;c++){
          let value=values[r][c].text;
          if(options.autoParseDates&&formats.get((row+r)+':'+(col+c))!=='@'&&/^\d{4}-\d{2}-\d{2}$/.test(value))value=new Date(value+'T00:00:00+01:00');
          data[row-1+r][col-1+c]=value;
        }}return range;},
        setNumberFormat(format){for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)formats.set((row+r)+':'+(col+c),format);return range;},
        clearContent(){for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)if(data[row-1+r])data[row-1+r][col-1+c]='';return range;},
        setValue(value){data[row-1]||=[];data[row-1][col-1]=value;return range;}
      };
      for(const method of ['merge','setFontFamily','setFontSize','setFontWeight','setFontColor','setBackground'])range[method]=()=>range;
      return range;
    }};
    for(const method of ['setFrozenRows','setColumnWidth','setColumnWidths','hideColumns'])sheet[method]=()=>sheet;
    sheets.set(name,sheet);return sheet;
  };
  const book={getSheetByName:name=>sheets.get(name),insertSheet:makeSheet,getUrl:()=>'',getId:()=> 'test-book',getSpreadsheetTimeZone:()=>options.timeZone||'Europe/Madrid'};
  const props=new Map([['SPREADSHEET_ID','test-book']]);
  const context={console,Date,Set,LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},ContentService:{MimeType:{JSON:'json'},createTextOutput:text=>({text,setMimeType(){return this;}})},PropertiesService:{getScriptProperties:()=>({getProperty:key=>props.get(key),setProperty:(key,value)=>props.set(key,value)})},SpreadsheetApp:{openById:()=>book,getActiveSpreadsheet:()=>book,flush(){},newRichTextValue:()=>({setText(text){this.text=text;return this;},build(){return {text:this.text};}})},Utilities:{
    getUuid:randomUUID,DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
    computeDigest:(_,value)=>[...createHash('sha256').update(value).digest()],
    formatDate(date,timeZone,format){
      const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));
      if(format==='yyyy-MM-dd HH:mm')return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
      if(format==='yyyy-MM-dd')return `${parts.year}-${parts.month}-${parts.day}`;
      return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}:${parts.second}`;
    }
  }};
  vm.createContext(context);vm.runInContext(source,context);
  return {context,book,sheets};
}
function input(i,member=false,run=true){return {action:'join',week,firstName:'Persona '+i,lastName:'Equip',member,run,token};}
function join(c,rows,i,member=false,run=true){return c.act_(input(i,member,run),open,rows);}

test('obre diumenge a les 00:00 i tanca dilluns a les 12:00, hora de Barcelona',()=>{
  const {context:c}=fixture();
  assert.equal(c.weekInfo_(new Date('2026-11-28T22:59:59Z')).phase,'waiting');
  assert.equal(c.weekInfo_(new Date('2026-11-28T23:00:00Z')).phase,'open');
  assert.equal(c.weekInfo_(new Date('2026-11-30T10:59:59Z')).phase,'open');
  assert.equal(c.weekInfo_(closed).phase,'closed');
  assert.equal(c.weekInfo_(new Date('2026-12-01T00:00:00Z')).monday,'2026-12-07');
});
test('respecta l’horari d’estiu i la setmana que canvia l’hora',()=>{
  const {context:c}=fixture();
  assert.equal(c.weekInfo_(new Date('2027-03-29T09:59:59Z')).phase,'open');
  assert.equal(c.weekInfo_(new Date('2027-03-29T10:00:00Z')).phase,'closed');
  assert.equal(c.weekInfo_(new Date('2027-07-04T21:59:00Z')).monday,'2027-07-05');
  assert.equal(c.weekInfo_(new Date('2027-07-05T10:00:00Z')).phase,'closed');
});
test('només els no socis consumeixen les 10 places; la resta tenen reserva ordenada',()=>{
  const {context:c}=fixture(),rows=[];
  for(let i=1;i<=12;i++)join(c,rows,i);
  for(let i=13;i<=30;i++)join(c,rows,i,true);
  const view=c.snapshot_(c.weekInfo_(open),rows);
  assert.equal(view.totals.nonMembers,10);assert.equal(view.totals.members,18);assert.equal(view.totals.reserves,2);
  assert.equal(view.people.find(p=>p.firstName==='Persona 11').position,1);
  assert.equal(view.people.find(p=>p.firstName==='Persona 12').position,2);
});
test('després del tancament una baixa promociona només la primera reserva',()=>{
  const {context:c}=fixture(),rows=[];
  for(let i=1;i<=12;i++)join(c,rows,i);
  const result=c.act_({action:'cancel',week,id:rows[3].id,token},closed,rows);
  assert.equal(result.totals.nonMembers,10);assert.equal(result.totals.reserves,1);
  assert.equal(result.people.find(p=>p.firstName==='Persona 11').state,'confirmed');
  assert.equal(result.people.find(p=>p.firstName==='Persona 12').position,1);
  assert.throws(()=>c.act_(input(13),closed,rows),/tancat/);
  assert.throws(()=>c.act_(input(4),closed,rows),/tancat/);
});
test('una baixa d’un soci no allibera cap plaça de no soci',()=>{
  const {context:c}=fixture(),rows=[];
  for(let i=1;i<=11;i++)join(c,rows,i);
  join(c,rows,12,true);
  const result=c.act_({action:'cancel',week,id:rows[11].id,token},closed,rows);
  assert.equal(result.totals.reserves,1);assert.equal(result.people.find(p=>p.firstName==='Persona 11').state,'reserve');
});
test('una baixa d’una reserva actualitza l’ordre sense treure ningú confirmat',()=>{
  const {context:c}=fixture(),rows=[];
  for(let i=1;i<=13;i++)join(c,rows,i);
  const result=c.act_({action:'cancel',week,id:rows[10].id,token},closed,rows);
  assert.equal(result.people.find(p=>p.firstName==='Persona 12').position,1);
  assert.equal(result.people.find(p=>p.firstName==='Persona 13').position,2);
  assert.equal(result.totals.nonMembers,10);
});
test('no duplica persones per accents, majúscules, espais o reintents',()=>{
  const {context:c}=fixture(),rows=[];
  const person={...input(1),firstName:'Àlex',lastName:'Puig Serra'};
  const original=c.act_(person,open,rows);
  const retry=c.act_({...person,firstName:' alex ',lastName:'Puig   Serra'},open,rows);
  assert.equal(rows.length,1);assert.equal(retry.joinedId,original.joinedId);assert.equal(retry.owned,true);
  const other=c.act_({...person,token:'b'.repeat(32)},open,rows);assert.equal(other.owned,false);
});
test('la baixa exigeix la clau pròpia i és segura davant reintents',()=>{
  const {context:c}=fixture(),rows=[];join(c,rows,1);
  assert.throws(()=>c.act_({action:'cancel',week,id:rows[0].id,token:'wrong'},open,rows),/validar/);
  c.act_({action:'cancel',week,id:rows[0].id,token},open,rows);
  const cancelledAt=rows[0].cancelledAt;
  const result=c.act_({action:'cancel',week,id:rows[0].id,token},closed,rows);
  assert.equal(result.people.length,0);assert.equal(rows[0].cancelledAt,cancelledAt);
});
test('valida tots els camps, l’obertura i la setmana abans de desar',()=>{
  const {context:c}=fixture();
  for(const change of [{firstName:''},{lastName:'  '},{member:'yes'},{run:undefined},{token:'short'}])assert.throws(()=>c.act_({...input(1),...change},open,[]));
  assert.throws(()=>c.act_({...input(1),week:'2026-11-23'},open,[]),/setmana/);
  assert.throws(()=>c.act_(input(1),new Date('2026-11-27T12:00:00Z'),[]),/diumenge/);
});
test('el recompte del run distingeix confirmats i reserves i no publica claus',()=>{
  const {context:c}=fixture(),rows=[];
  for(let i=1;i<=11;i++)join(c,rows,i,false,i!==2);
  join(c,rows,12,true,true);
  const result=c.snapshot_(c.weekInfo_(open),rows);
  assert.equal(result.totals.run,10);
  assert.equal(result.people[10].run,true);
  assert.equal(JSON.stringify(result).includes('tokenHash'),false);
  assert.equal(JSON.stringify(result).includes(token),false);
});
test('el full té noms llegibles i estats de reserva; els noms amb fórmules són text literal',()=>{
  const {context:c,book}=fixture(),rows=[];
  const sheet=c.prepareSheet_(book,'Llista actual');
  c.act_({...input(1),firstName:'=SUM(1,2)'},open,rows);
  for(let i=2;i<=11;i++)join(c,rows,i);
  c.writeRecords_(sheet,rows);
  assert.equal(sheet.data[5][0],'=SUM(1,2)');
  assert.equal(sheet.data[15][4],'Reserva 1');
  assert.equal(c.readRecords_(sheet).length,11);
});
test('arxiva la setmana anterior, conserva claus i no recrea l’històric esborrat',()=>{
  const {context:c,book}=fixture(),rows=[];join(c,rows,1);
  const sheet=c.prepareSheet_(book,'Llista actual');c.writeRecords_(sheet,rows);
  c.currentSheet_(c.weekInfo_(new Date('2026-12-06T12:00:00Z')));
  const history=book.getSheetByName('Històric');
  assert.equal(c.readRecords_(sheet).length,0);assert.equal(c.readRecords_(history).length,1);
  c.currentSheet_(c.weekInfo_(new Date('2026-12-06T12:00:00Z')));
  assert.equal(c.readRecords_(history).length,1);
  history.getRange(6,1,1,11).clearContent();
  c.currentSheet_(c.weekInfo_(new Date('2026-12-06T12:00:00Z')));
  assert.equal(c.readRecords_(history).length,0);
});
test('el bloqueig del servidor impedeix escriure durant una altra inscripció',()=>{
  const {context:c}=fixture();let released=false;
  c.LockService.getScriptLock=()=>({tryLock:()=>false,releaseLock(){released=true;}});
  const result=JSON.parse(c.doPost({postData:{contents:JSON.stringify(input(1))}}).text);
  assert.equal(result.ok,false);assert.match(result.error,/desant canvis/);assert.equal(released,false);
});
test('arxivar també neteja les files finals quan s’han deixat files buides al mig',()=>{
  const {context:c,book}=fixture(),rows=[];join(c,rows,1);join(c,rows,2);join(c,rows,3);
  const sheet=c.prepareSheet_(book,'Llista actual');c.writeRecords_(sheet,rows);
  sheet.getRange(7,1,1,11).clearContent();
  c.currentSheet_(c.weekInfo_(new Date('2026-12-06T12:00:00Z')));
  assert.equal(c.readRecords_(sheet).length,0);
  assert.equal(c.readRecords_(book.getSheetByName('Històric')).length,2);
});
test('recupera les dates llargues del 7 de desembre i arxiva totes les inscripcions i baixes',()=>{
  const {context:c,book}=fixture(),rows=[];
  for(let i=1;i<=9;i++)join(c,rows,i,i>4);
  rows[7].cancelledAt='06/12/2026 19:32:19';rows[8].cancelledAt='07/12/2026 16:12:23';
  const sheet=c.prepareSheet_(book,'Llista actual');c.writeRecords_(sheet,rows);
  for(let i=5;i<14;i++){
    sheet.data[i][5]='Mon Dec 07 2026 00:00:00 GMT+0100 (Hora estàndard d’Europa central)';
    sheet.data[i][6]='Sun Dec 06 2026 20:07:50 GMT+0100 (hora estándar de Europa central)';
    if(sheet.data[i][7])sheet.data[i][7]='Mon Dec 07 2026 16:12:23 GMT+0100 (hora estándar de Europa central)';
  }
  c.currentSheet_(c.weekInfo_(new Date('2026-12-09T12:00:00Z')));
  assert.equal(c.readRecords_(sheet).length,0);
  const history=book.getSheetByName('Històric'),archived=c.readRecords_(history);
  assert.equal(archived.length,9);assert.equal(archived.filter(r=>r.cancelledAt).length,2);
  assert.equal(archived[0].week,'2026-12-07');assert.equal(archived[0].createdAt,'06/12/2026 20:07:50');
  assert.equal(history.data[5][4],'Confirmat');
  assert.equal(archived[0].id,rows[0].id);assert.equal(archived[0].tokenHash,rows[0].tokenHash);
  c.currentSheet_(c.weekInfo_(new Date('2026-12-09T12:00:00Z')));
  assert.equal(c.readRecords_(history).length,9);
});
test('accepta dates reals de Sheets i dates locals sense arxivar la setmana vigent',()=>{
  const {context:c,book}=fixture(),rows=[];
  for(let i=1;i<=3;i++)join(c,rows,i);
  const sheet=c.prepareSheet_(book,'Llista actual');c.writeRecords_(sheet,rows);
  sheet.data[5][5]=new Date('2026-12-07T00:00:00+01:00');
  sheet.data[6][5]='07/12/2026';
  sheet.data[7][5]='2026-12-14';
  c.currentSheet_(c.weekInfo_(new Date('2026-12-09T12:00:00Z')));
  assert.equal(c.readRecords_(sheet).length,1);assert.equal(c.readRecords_(sheet)[0].week,'2026-12-14');
  assert.equal(c.readRecords_(book.getSheetByName('Històric')).length,2);
});
test('respecta la zona horària del full quan una data s’ha desat com a Date',()=>{
  const {context:c,book}=fixture({timeZone:'Asia/Tokyo'}),rows=[];join(c,rows,1);
  const sheet=c.prepareSheet_(book,'Llista actual');c.writeRecords_(sheet,rows);
  sheet.data[5][5]=new Date('2026-12-07T00:00:00+09:00');
  const result=c.readRecords_(sheet);
  assert.equal(result[0].week,'2026-12-07');
});
test('les escriptures noves fixen text pla per evitar que Sheets torni a convertir les dates',()=>{
  const {context:c,book}=fixture({autoParseDates:true}),rows=[];join(c,rows,1);
  const sheet=c.prepareSheet_(book,'Llista actual');c.writeRecords_(sheet,rows);
  assert.equal(typeof sheet.data[5][5],'string');assert.equal(sheet.data[5][5],'2026-11-30');
});
test('una data invàlida no esborra ni mou inscripcions',()=>{
  const {context:c,book}=fixture(),rows=[];join(c,rows,1);
  const sheet=c.prepareSheet_(book,'Llista actual');c.writeRecords_(sheet,rows);
  sheet.data[5][5]='data incorrecta';
  assert.throws(()=>c.currentSheet_(c.weekInfo_(new Date('2026-12-09T12:00:00Z'))),/data|Dilluns/);
  assert.equal(sheet.data[5][9],rows[0].id);
  assert.equal(book.getSheetByName('Històric'),undefined);
});
