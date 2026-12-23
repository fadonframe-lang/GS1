'use strict';
const el=id=>document.getElementById(id);
const input=el('code'),status=el('status'),result=el('result'),canvas=el('matrix');
const HISTORY_KEY='gs1-dm-history-v1',HISTORY_LIMIT=120;
let history=[];
try{const saved=JSON.parse(localStorage.getItem(HISTORY_KEY)||'[]');if(Array.isArray(saved))history=saved.filter(item=>item&&typeof item.raw==='string'&&typeof item.gtin==='string').slice(0,HISTORY_LIMIT);}catch(e){console.warn('History unavailable:',e);}
function renderHistory(){
  const list=el('history-list'),clear=el('history-clear');
  el('history-count').textContent=String(history.length);
  clear.hidden=!history.length;
  if(!history.length){list.replaceChildren(Object.assign(document.createElement('div'),{className:'history-empty',textContent:'Распознанные КМ появятся здесь.'}));return;}
  list.replaceChildren(...history.map(item=>{
    const button=document.createElement('button');button.type='button';button.className='history-item';
    const main=document.createElement('span');main.className='history-item-main';
    const gtin=document.createElement('span');gtin.className='history-item-gtin';gtin.textContent='(01) '+item.gtin;
    const serial=document.createElement('span');serial.className='history-item-serial';serial.textContent='(21) '+item.serial;
    const time=document.createElement('span');time.className='history-item-time';time.textContent=new Date(item.time).toLocaleString();
    main.append(gtin,serial);
    const side=document.createElement('span');side.className='history-item-side';
    if(item.label){const name=document.createElement('span');name.className='history-item-name';name.textContent=item.label;side.append(name);}
    side.append(time);button.append(main,side);
    button.addEventListener('click',()=>{input.value=item.raw;generate('history');if(!result.hidden){el('history').open=false;result.scrollIntoView({behavior:'smooth',block:'nearest'});}});
    return button;
  }));
}
function remember(raw,p){
  const previous=history.find(item=>item.raw===raw);
  history=history.filter(item=>item.raw!==raw);
  history.unshift({raw,gtin:p.gtin,serial:p.serial,label:previous?.label||'',time:Date.now()});history=history.slice(0,HISTORY_LIMIT);
  try{localStorage.setItem(HISTORY_KEY,JSON.stringify(history));}catch(e){console.warn('Could not save history:',e);}
  renderHistory();
}
renderHistory();
el('history-clear').addEventListener('click',()=>{history=[];try{localStorage.removeItem(HISTORY_KEY);}catch(e){}renderHistory();});
function saveHistoryLabel(){
  if(!last)return;
  const item=history.find(entry=>entry.raw===last.raw);
  if(!item)return;
  item.label=el('history-label-input').value.trim().slice(0,40);
  try{localStorage.setItem(HISTORY_KEY,JSON.stringify(history));}catch(e){console.warn('Could not save history label:',e);}
  renderHistory();
  el('history-label-input').value=item.label;
  say('Комментарий сохранён.','ok');
}
el('history-label-save').addEventListener('click',saveHistoryLabel);
function say(message,type=''){status.textContent=message;status.className='status '+type;status.hidden=!message;}
const GS='\u001d';
const AI_LABELS={'01':'GTIN','21':'Серийный номер','91':'Ключ проверки','92':'Код проверки','93':'Код'};
const KNOWN_AI=['01','21','91','92','93'];
// Accepts both scanner styles: "(01)...(21)...(93)..." from ZXing and the raw
// "0104602441005093215QOW...<GS>93XXxO" form returned by BarcodeDetector,
// as well as space separated pasted codes.
function parse(raw){
  let s=String(raw==null?'':raw).trim();
  if(!s)throw Error('Введите код маркировки.');
  s=s.replace(/^\]d2/i,'').replace(/<GS>|\\x1[dD]|\[GS\]/gi,GS);
  s=s.replace(/^[\u001d\s]+/,'').replace(/[\s]+$/,'');
  const fields={};
  if(s.charAt(0)==='('){
    const re=/\((\d{2,4})\)([^()]*)/g;
    let m;
    while((m=re.exec(s))!==null){
      const ai=m[1],value=(m[2]||'').replace(/[\u001d\s]+$/,'').trim();
      if(ai.length!==2)throw Error('Поддерживаются двухзначные AI, встретился ('+ai+').');
      fields[ai]=value;
    }
  }else{
    const chunks=s.split(/[\u001d\s]+/).filter(Boolean);
    const head=chunks.shift()||'';
    const headMatch=head.match(/^01(\d{14})([\s\S]*)$/);
    if(!headMatch){
      throw Error('Код должен начинаться с группы 01 (14 цифр). Получено: «'+head.slice(0,24)+'».');
    }
    fields['01']=headMatch[1];
    const rest=headMatch[2];
    if(rest){
      const serialMatch=rest.match(/^21([\s\S]*)$/);
      if(!serialMatch)throw Error('После группы 01 ожидается группа 21.');
      fields['21']=serialMatch[1];
    }
    for(const chunk of chunks){
      const part=chunk.match(/^(\d{2})([\s\S]*)$/);
      if(!part)throw Error('Не удалось разобрать фрагмент «'+chunk.slice(0,24)+'».');
      fields[part[1]]=part[2];
    }
  }
  const unknown=Object.keys(fields).filter(ai=>!KNOWN_AI.includes(ai));
  if(unknown.length){
    throw Error('Неподдерживаемые группы: '+unknown.map(ai=>'('+ai+')').join(', ')+'. Поддерживаются 01, 21, 91, 92, 93.');
  }
  const gtin=fields['01']||'',serial=fields['21']||'',key=fields['91']||'',crypto=fields['92']||'',code93=fields['93']||'';
  if(!/^\d{14}$/.test(gtin))throw Error('Группа 01 должна содержать 14 цифр.');
  if(!serial)throw Error('Группа 21 пустая.');
  if(serial.length>20)throw Error('Группа 21 длиннее 20 символов.');
  if(!code93&&(!key||!crypto))throw Error('Нужны группы 91 и 92 либо группа 93.');
  for(const [name,val] of [['21',serial],['91',key],['92',crypto],['93',code93]]){
    if(/[\x00-\x08\x0b-\x1f\x7f-\uffff]/.test(val))throw Error('В группе '+name+' есть недопустимые символы.');
  }
  let encoded='01'+gtin+'21'+serial;
  if(key&&crypto)encoded+=GS+'91'+key+GS+'92'+crypto;
  if(code93)encoded+=GS+'93'+code93;
  return {gtin,serial,key,crypto,code93,encoded};
}

function getHumanLines(p){
  return [
    '(01) ' + p.gtin,
    '(21) ' + p.serial
  ];
}

function renderCanvas(targetCanvas,p){
  const temp=document.createElement('canvas');
  OfflineGS1DM.draw(temp,p.encoded,10,2);

  const lines=getHumanLines(p);
  const ctx=targetCanvas.getContext('2d');
  const width=temp.width;
  const fontSize=Math.max(40, Math.round(width/9.5));
  const lineHeight=Math.round(fontSize*1.12);
  const textTopPad=Math.round(fontSize*0.42);
  const textBottomPad=Math.round(fontSize*0.30);
  const textBlockHeight=textTopPad + lineHeight*lines.length + textBottomPad;

  targetCanvas.width=width;
  targetCanvas.height=temp.height + textBlockHeight;

  ctx.fillStyle='#ffffff';
  ctx.fillRect(0,0,targetCanvas.width,targetCanvas.height);
  ctx.drawImage(temp,0,0);

  ctx.fillStyle='#000000';
  ctx.textAlign='left';
  ctx.textBaseline='top';
  ctx.font='bold ' + fontSize + 'px "Courier New", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

  const textLeftPad=Math.round(width*0.04);
  lines.forEach((line,index)=>{
    ctx.fillText(line, textLeftPad, temp.height + textTopPad + index*lineHeight, width-textLeftPad*2);
  });
}

function partRows(p){
  const rows=[['01',p.gtin],['21',p.serial]];
  if(p.key)rows.push(['91',p.key]);
  if(p.crypto)rows.push(['92',p.crypto]);
  if(p.code93)rows.push(['93',p.code93]);
  return rows;
}

let last=null;
function generate(source='manual'){const label=el('scan-engine');label.textContent='';label.hidden=true;try{const raw=input.value;const p=parse(raw);renderCanvas(canvas,p);last={...p,raw};result.hidden=false;if(source==='history'){label.textContent='История';label.hidden=false;}else remember(raw,p);
  const saved=history.find(item=>item.raw===raw);el('history-label-input').value=saved?.label||'';
  el('parts').replaceChildren(...partRows(p).map(([ai,v])=>{const div=document.createElement('div');div.className='part';const b=document.createElement('b');b.textContent=ai+' · '+(AI_LABELS[ai]||'AI '+ai);div.append(b,document.createTextNode(v));return div;}));
  say('','ok');
 }catch(e){last=null;result.hidden=true;say(e.message||String(e),'error');}}
el('generate').addEventListener('click',generate);
el('clear').addEventListener('click',()=>{input.value='';result.hidden=true;last=null;el('scan-engine').hidden=true;say('');input.focus();});
el('paste').addEventListener('click',async()=>{try{input.value=await navigator.clipboard.readText();generate();}catch(e){say('Автовставка недоступна из локального файла. Используйте долгое нажатие → «Вставить».','error');input.focus();}});
el('save').addEventListener('click',()=>{if(!last)return;const link=document.createElement('a');link.href=canvas.toDataURL('image/png');const saved=history.find(item=>item.raw===last.raw);const prefix=(saved?.label||'').replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim();link.download=(prefix?prefix+'-':'')+'gs1-datamatrix-'+last.gtin+'.png';document.body.appendChild(link);link.click();link.remove();});
el('copyImage').addEventListener('click',async()=>{if(!last)return;try{const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('PNG недоступен');await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);say('Изображение скопировано.','ok');}catch(e){say('Копирование картинки из локального файла может быть запрещено браузером. Используйте «Скачать PNG».','error');}});
