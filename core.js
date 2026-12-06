'use strict';
const CRM = (() => {
  const keys = {
    leads:'scouting-crm-local-v1', templates:'scouting-crm-templates-v1', sources:'scouting-crm-sources-v105',
    migration:'scouting-crm-pre-migration-v105', restore:'scouting-crm-pre-restore-v105',
    journal:'scouting-crm-journal-v105', preferences:'scouting-crm-preferences-v105',
    previous:'scouting-crm-pre-restore-v104', original:'scouting-crm-original-archive-v104'
  };
  const required = 'Требуется проверка', verified = 'Проверка проведена', unset = 'Не установлено';
  const statuses = ['Не написано','Жду ответ','Написано','Ответили','Заинтересован','Договорились','Клиент',
    'Проверить платформу','Есть платформа','Есть сайт','Отказ','Неактуально','Не предлагать','Исключено','Архив'];
  const labels = {
    name:'Название', city:'Город', niche:'Ниша', status:'Статус', verification:'Проверка', priority:'Приоритет',
    message:'Готовый текст', maps:'Яндекс Карты', telegram:'Telegram', whatsapp:'WhatsApp', vk:'VK',
    email:'Email', phone:'Телефон', website:'Сайт', address:'Адрес', notes:'Заметки',
    channels:'Каналы из источника', check:'Результат проверки', source:'Источник', price:'Цена, ₽',
    paid:'Оплачено, ₽', contactDate:'Дата контакта', channel:'Канал контакта', nextDate:'Дата следующего контакта',
    nextAction:'Следующее действие'
  };
  const aliases = {
    name:['название','компания','организация','название организации'], city:['город'], niche:['ниша','категория','сфера'],
    status:['статус'], message:['текст','сообщение','готовый текст','готовое предложение','текст сообщения'],
    maps:['map','яндекс карты','яндекс.карты','яндекс-карты','карты'], website:['site','сайт','сайт на фото'],
    channels:['evidence','каналы на фото','каналы из источника'], price:['quote','цена, ₽ (ориентир)'],
    phone:['телефон','номер','phoneNumber','phone_number','Телефон'], telegram:['телеграм','тг','Telegram','telegramUrl','telegramLink','telegram_url','telegram_link','tg','tg_url','tg_link','Telegram по номеру','ТГ по номеру'], whatsapp:['ватсап','вацап','WhatsApp','whatsappUrl','whatsappLink','whatsapp_url','whatsapp_link','wa','wa_url','wa_link','WhatsApp по номеру'],
    email:['почта','электронная почта','e-mail'], vk:['вк','вконтакте'], notes:['заметки','комментарии','комментарий','ответ / заметки'],
    address:['адрес'], source:['источник'], nextDate:['следующий контакт'], check:['что проверить'],
    contactDate:['дата отправки'], channel:['канал отправки'], priority:['приоритет']
  };
  const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const str = x => typeof x === 'string' || typeof x === 'number' ? String(x) : '';
  const token = x => str(x).trim().toLowerCase().replace(/\s+/g,' ');
  const nameKey = x => JSON.stringify([token(x.name),token(x.city)]);
  const id = () => globalThis.crypto?.randomUUID?.() || Date.now()+'-'+Math.random().toString(36).slice(2);
  const canonical = (key, label) => [token(key),token(labels[key]),...(aliases[key] || []).map(token)].includes(token(label));
  function rawValues(x, key) {
    const raw = Array.isArray(x.raw) ? x.raw : object(x.raw) ? Object.entries(x.raw) : [];
    return raw.filter(pair => Array.isArray(pair) && canonical(key,str(pair[0]).split(/\s*·\s*формула/i)[0])).map(pair => pair[1]);
  }
  function values(x,key) {
    return [x[key],...(aliases[key] || []).map(k=>x[k]),...rawValues(x,key)].map(str).filter(s=>s.trim());
  }
  function lead(x) {
    if (!object(x)) return null;
    const out = {...x};
    for (const key of Object.keys(labels)) {
      if (key in out && typeof out[key] !== 'string' && typeof out[key] !== 'number' && out[key] != null) continue;
      out[key] = str(x[key]);
    }
    out.name = str(x.name).trim();
    if (!out.name) return null;
    out.originalStatus = str(x.originalStatus ?? x.status);
    out.status = str(x.status).trim() || 'Не написано';
    if (out.status === 'На проверке') out.status = 'Не написано';
    out.verification = str(x.verification) || unset;
    if (out.originalStatus === 'На проверке' && (!str(x.verification) || x.status==='На проверке' && out.verification===unset)) out.verification = required;
    out.id = str(x.id).trim() || 'legacy:'+nameKey(out);
    return out;
  }
  function template(x) {
    if (!object(x)) return null;
    const title = x.title ?? x.name, body = x.body ?? x.text;
    if (typeof title !== 'string' || typeof body !== 'string' || !title.trim()) return null;
    return {...x,id:str(x.id).trim() || 'legacy-template:'+JSON.stringify([title,body]),title,body};
  }
  function literal(value) {
    const s = str(value).trim();
    if (!s.startsWith('=')) return s;
    const match = /^=\s*(?:HYPERLINK|ГИПЕРССЫЛКА)\s*\(\s*("(?:[^"]|"")*"(?:\s*&\s*"(?:[^"]|"")*")*)\s*(?:[,;]\s*"(?:[^"]|"")*"\s*)?\)$/iu.exec(s);
    return match ? [...match[1].matchAll(/"((?:[^"]|"")*)"/g)].map(m=>m[1].replace(/""/g,'"')).join('') : '';
  }
  function phone(value) {
    const s = str(value).trim().replace(/^tel:/i,'').replace(/[\s\u00a0\u202f]+/g,' ').replace(/[\u2010-\u2015]/g,'-');
    if (!/^\+?[\d ()-]+$/.test(s)) return '';
    const n = s.replace(/\D/g,'');
    if (/^9\d{9}$/.test(n)) return '+7'+n;
    if (n.length === 11 && /^[78]/.test(n)) return '+7'+n.slice(1);
    return s.startsWith('+') && /^[1-9]\d{7,14}$/.test(n) ? '+'+n : '';
  }
  function http(s, permitBare) {
    if (!s || /[\s\\<>]/.test(s)) return null;
    if (permitBare && /^[\p{L}\d.-]+\.[\p{L}]{2,}(?=[:/?#]|$)/iu.test(s)) s = 'https://'+s;
    if (!/^https?:\/\//i.test(s)) return null;
    try {
      const u = new URL(s);
      return u.username || u.password ? null : u;
    } catch { return null; }
  }
  function explicit(value, key) {
    let s = literal(value);
    if (key === 'phone') {const n = phone(s); return n ? 'tel:'+n : '';}
    if (key === 'email') {
      s=s.replace(/^mailto:/i,'');
      return /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/i.test(s) ? 'mailto:'+s : '';
    }
    if (key === 'telegram' && /^@[a-z][a-z0-9_]{3,31}$/i.test(s)) s = 'https://t.me/'+s.slice(1);
    const u = http(s, true);
    if (!u) return '';
    if (key === 'telegram' && (!['t.me','telegram.me','www.t.me'].includes(u.hostname) || !/^\/(?:[a-z][a-z0-9_]{2,31}|\+[a-z0-9_-]+|joinchat\/[a-z0-9_-]+)\/?$/i.test(u.pathname))) return '';
    if (key === 'whatsapp' && !(
      (u.hostname==='wa.me' && /^\/[1-9]\d{7,14}\/?$/.test(u.pathname)) ||
      (['api.whatsapp.com','web.whatsapp.com'].includes(u.hostname) && u.pathname==='/send' && /^[1-9]\d{7,14}$/.test(u.searchParams.get('phone')||'')) ||
      (u.hostname==='chat.whatsapp.com' && /^\/[\w-]{8,}\/?$/.test(u.pathname)))) return '';
    if (key === 'vk' && (!['vk.com','www.vk.com','m.vk.com','vk.ru'].includes(u.hostname)||!/^\/[\w.-]+\/?$/.test(u.pathname))) return '';
    if (key==='whatsapp' && u.pathname==='/send') return 'https://wa.me/'+u.searchParams.get('phone');
    if (key === 'telegram' || key === 'whatsapp') {u.search='';u.hash='';}
    return u.href;
  }
  function hasEvidence(x,key) {
    const evidence = [...values(x,'channels'), ...values(x,key)].join(' ');
    return (key==='telegram' ? /telegram|телеграм|(?:^|[\s,;/])тг(?=$|[\s,;/])/i : /whats\s*app|ватсап|вацап|вотсап|(?:^|[\s,;/])wa(?=$|[\s,;/])/i).test(evidence);
  }
  function contact(x,key) {
    if (x.contactCleared?.[key] === true) return null;
    const fields = values(x,key);
    for (const value of fields) {
      const url = explicit(value,key);
      if (url) return {url,kind:'explicit'};
    }
    if (!['telegram','whatsapp'].includes(key)) return null;
    if (fields.some(s=>/^(?:нет(?:\s+(?:аккаунта|telegram|телеграма|whatsapp|ватсапа))?|отсутствует|не пользуются|не используется|не работает|no|false)$/i.test(s.trim()))) return null;
    const inputs = [...fields,...(x.contactCleared?.phone===true?[]:values(x,'phone'))];
    const numbers = [...new Set(inputs.flatMap(s=>s.split(/[;,/\r\n]+/)).map(phone).filter(n=>/^\+79\d{9}$/.test(n)))];
    if (numbers.length !== 1) return null;
    return {url:key==='telegram'?'https://t.me/'+numbers[0]:'https://wa.me/'+numbers[0].slice(1),kind:'candidate'};
  }
  function change(x,kind,patch={},at=new Date().toISOString()) {
    let delta = {...patch};
    if (kind==='verify') delta = x.verification===verified
      ? {verification:x.verificationBefore || required,verifiedAt:''}
      : {verification:verified,verifiedAt:at,verificationBefore:x.verification};
    if (kind==='contact') {
      const d=new Date(at);
      const localDate=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
      delta = {status:'Жду ответ',contactAt:at,contactDate:localDate,channel:str(patch.channel)};
    }
    if (kind==='archive' || kind==='unarchive') delta = {archived:kind==='archive'};
    if (delta.verification && delta.verification!==x.verification && !('verifiedAt' in delta)) {
      delta.verifiedAt = delta.verification===verified ? at : '';
    }
    const fields = Object.keys(delta).filter(key=>JSON.stringify(delta[key])!==JSON.stringify(x[key]));
    if (!fields.length && kind!=='create') return x;
    const previous = Array.isArray(x.history) ? x.history : [];
    if ('history' in x && !Array.isArray(x.history) && !('previousHistory' in x)) delta.previousHistory=x.history;
    return lead({...x,...delta,updated:Date.parse(at),history:[...previous,{kind,at,fields,
      ...(delta.status ? {from:x.status,status:delta.status} : {}),...(kind==='contact' ? {channel:delta.channel} : {})}]});
  }
  function csv(s) {
    const first = s.split(/\r?\n/,1)[0].replace(/"(?:[^"]|"")*"/g,'');
    const sep = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
    const rows = [];
    let row=[], cell='', quoted=false;
    for (let i=0;i<s.length;i++) {
      const c=s[i];
      if(c==='"' && (quoted || !cell)) {
        if(quoted && s[i+1]==='"'){cell+='"';i++;} else quoted=!quoted;
      } else if(!quoted && (c===sep || c==='\n' || c==='\r')) {
        row.push(cell);cell='';
        if(c!==sep){rows.push(row);row=[];if(c==='\r' && s[i+1]==='\n')i++;}
      } else cell+=c;
    }
    if(quoted)throw Error('Незакрытые кавычки CSV');
    if(row.length || cell)rows.push([...row,cell]);
    const headers=(rows.shift()||[]).map(h=>h.trim());
    const names=headers.map(h=>Object.keys(labels).find(k=>canonical(k,h))||h);
    if(!names.includes('name'))throw Error('В таблице нужен столбец «Название».');
    return rows.filter(r=>r.some(v=>v.trim())).map(r=>{
      const raw=r.map((v,i)=>[headers[i]||'',v]);
      return {...Object.fromEntries(names.map((k,i)=>[k,r[i]||''])),raw};
    });
  }
  function normalized(rows, convert, label) {
    if (!Array.isArray(rows)) throw Error('Неверный формат: '+label);
    return rows.map((row,i)=>{
      const item=convert(row);
      if (!item) throw Error(label+' · неверная строка '+(i+1));
      return item;
    });
  }
  function readImport(text,filename) {
    const body=text.replace(/^\uFEFF/,'').trim();
    if (!body) throw Error('Файл пуст.');
    const json=/\.json$/i.test(filename)||/^[\[{]/.test(body);
    let archive=null;
    if(json) {
      try {archive=JSON.parse(body);} catch {throw Error('Не удалось прочитать JSON. Проверьте формат файла.');}
    }
    const envelope=object(archive)&&object(archive.state);
    const leads=normalized(json ? (Array.isArray(archive)?archive:archive?.state?.records??archive?.leads??archive?.records??archive?.companies??archive?.organizations??[]) : csv(body),lead,'Организации');
    const templates=normalized(archive?.state?.templates??archive?.templates??[],template,'Шаблоны');
    if (!leads.length&&!templates.length) throw Error('В файле нет организаций или шаблонов.');
    const sources = Array.isArray(archive?.sources) ? archive.sources.filter(s=>typeof s==='string') : [];
    const legacy = envelope || (object(archive) && Object.keys(archive).some(k=>!['version','leads','records','companies','organizations','templates','sources'].includes(k)));
    if (legacy) sources.push(text);
    return {leads,templates,sources,original:legacy?text:null,input:text};
  }
  // Preserve distinct branches and hold ambiguous identity collisions.
  const stableId = x => Boolean(x.id && !x.id.startsWith('legacy:'));
  const addressKey = x => token(x.address).replace(/ё/g,'е')
    .replace(/(^|[ ,])улица(?=\s)/g,'$1ул')
    .replace(/(^|[ ,])ул\.(?=\s)/g,'$1ул')
    .replace(/,/g,' ').replace(/\s+/g,' ').trim();
  function related(a,b) {
    if (a.id === b.id) return true;
    if (nameKey(a) !== nameKey(b)) return false;
    const left=addressKey(a),right=addressKey(b);
    return !left || !right || left===right || !stableId(a) || !stableId(b);
  }
  function importMatch(current,batch,next,position) {
    if (batch.some((row,i)=>i!==position&&related(row,next))) return {reason:'Несколько совпадающих записей в файле'};
    const matches=current.filter(row=>related(row,next));
    if(matches.length>1) return {reason:'Неоднозначное совпадение в базе'};
    const old=matches[0];
    if(!old) return {};
    if(current.some(row=>row!==old&&row.id===old.id)) return {reason:'Повтор ID в базе'};
    const a=addressKey(old),b=addressKey(next);
    if(nameKey(old)!==nameKey(next)||(a&&b&&a!==b))return {reason:'Расхождение ID или адреса'};
    if(!token(next.city)||!a||!b)return {reason:'Неполные сведения о филиале'};
    return {old};
  }
  function merge(current,incoming) {
    const fresh=[], freshTemplates=[], details=[];
    let duplicates=0,conflicts=0,templateDuplicates=0;
    for(const [position,x] of incoming.leads.entries()){
      const {old,reason}=importMatch(current.leads,incoming.leads,x,position);
      if(reason){
        conflicts++;
        details.push({name:x.name,city:x.city,fields:['id','address'],reason});
      }else if(old){
        duplicates++;
        const fields=Object.keys(labels).filter(k=>str(x[k]).trim()&&x[k]!==old[k]&&(k!=='address'||addressKey(x)!==addressKey(old)));
        const extras=Object.keys(x).filter(k=>!(k in labels)&&!['id','updated'].includes(k)&&x[k]!==''&&JSON.stringify(x[k])!==JSON.stringify(old[k]));
        if(extras.length&&!fields.length)fields.push('Исходные поля');
        if(fields.length){conflicts++;details.push({name:x.name,city:x.city,fields});}
      }else fresh.push(x);
    }
    const tids = new Map(current.templates.map(x=>[x.id,x]));
    for (const x of incoming.templates) {
      if (tids.has(x.id)) {
        templateDuplicates++;
        if (tids.get(x.id).body!==x.body || tids.get(x.id).title!==x.title) {
          conflicts++;details.push({name:x.title,fields:['body']});
        }
      } else {tids.set(x.id,x);freshTemplates.push(x);}
    }
    const differingBatch=conflicts&&incoming.input ? [incoming.input] : [];
    return {added:fresh.length,duplicates,conflicts,details,templateDuplicates,addedTemplates:freshTemplates.length,
      data:{leads:[...fresh,...current.leads],templates:[...current.templates,...freshTemplates],
        sources:[...new Set([...current.sources,...incoming.sources,...differingBatch])]}};
  }
  // Explicit text-only update: do not touch contact fields, workflow status or prior history.
  function mergeOffers(current,incoming) {
    const fresh=[], patches=new Map(), details=[], newTemplates=[], templatePatches=new Map();
    let duplicates=0, conflicts=0, templateDuplicates=0, updated=0, updatedTemplates=0;
    for(const [position,x] of incoming.leads.entries()){
      const {old,reason}=importMatch(current.leads,incoming.leads,x,position);
      if(reason){conflicts++;details.push({name:x.name,city:x.city,fields:['id','address'],reason});continue;}
      if(!old){fresh.push(x);continue;}
      duplicates++;
      const patch={};
      const ready=typeof x.message==='string'?x.message.trim():'';
      const draft=typeof x.sales108?.draft==='string'?x.sales108.draft.trim():'';
      if(ready && ready!==old.message)patch.message=ready;
      if(draft && draft!==old.sales108?.draft){
        patch.sales108={...old.sales108,draft};
      }
      if(Object.keys(patch).length){
        patches.set(old.id,{...old,...patch});updated++;
      }
    }
    const seen=new Set(), counts=new Map();
    for(const t of incoming.templates)counts.set(t.id,(counts.get(t.id)||0)+1);
    for(const t of incoming.templates){
      if(seen.has(t.id))continue;seen.add(t.id);
      const old=current.templates.filter(y=>y.id===t.id);
      if(counts.get(t.id)>1||old.length>1){conflicts++;details.push({name:t.title,fields:['id'],reason:'Повтор ID шаблона'});continue;}
      if(!old.length){newTemplates.push(t);continue;}
      templateDuplicates++;
      if(t.body.trim() && (old[0].body!==t.body||old[0].title!==t.title)){
        templatePatches.set(t.id,{...old[0],title:t.title,body:t.body});updatedTemplates++;
      }
    }
    return {added:fresh.length,duplicates,conflicts,details,templateDuplicates,addedTemplates:newTemplates.length,updated,updatedTemplates,
      data:{leads:[...fresh,...current.leads.map(x=>patches.get(x.id)||x)],templates:[...current.templates.map(t=>templatePatches.get(t.id)||t),...newTemplates],
        sources:[...new Set([...current.sources,...incoming.sources])]}};
  }
  function directMap(value){
    const u=http(literal(value),false);
    if(!u||!/^https?:$/.test(u.protocol)||!['yandex.ru','yandex.com','www.yandex.ru','www.yandex.com','yandex.kz','yandex.by'].includes(u.hostname))return '';
    if(!/^\/maps\/(?:[^?#]*\/)?(?:org\/[^?#]+|-\/[^?#]+)$/i.test(u.pathname))return '';
    return u.href;
  }
  function mapDestination(x){
    // User-controlled links only; no automatic API requests, no fabricated business IDs.
    const candidates=[...values(x,'maps')];
    if(x.contactCleared?.maps!==true) {
      const evidence=x.scoutingEvidence?.original?.evidence;
      candidates.push(evidence?.canonical_candidate,evidence?.map_candidate);
      for(const value of candidates){const url=directMap(value);if(url)return {url,kind:'card'};}
    }
    const query=[x.name,x.city,x.address].map(str).filter(Boolean).join(' ');
    return {url:'https://yandex.ru/maps/?text='+encodeURIComponent(query),kind:'search'};
  }
  const legacyReview = x=>['Есть сайт','Есть платформа','Проверить платформу'].includes(x.status);
  const reviewable = x=>!['Отказ','Не предлагать','Исключено'].includes(x.status)&&!x.contactAt&&!x.contactDate&&!((Array.isArray(x.history)?x.history:[]).some(e=>e?.kind==='contact'));
  function reviewDelta(x,draft){
    const previous={status:x.status,archived:x.archived===true,message:x.message||'',draft:x.sales108?.draft||''};
    return {status:'Не написано',archived:false,message:'',sales108:{...x.sales108,readiness:'draft',qualification:'check',draft},reviewPrevious:[...(Array.isArray(x.reviewPrevious)?x.reviewPrevious:[]),previous]};
  }
  // Patch files are explicit, narrow operations against matching stable IDs.
  // Never perform a destructive restore or reset a changed status.
  function applyReviewPatch(current,packet){
    if(!object(packet)||packet.kind!=='scouting-review-patch-v112'||!str(packet.patchId)||!Array.isArray(packet.changes)||packet.changes.length>500)throw Error('Неверный формат пакета пересмотра.');
    const seen=new Set(), replacements=new Map(), details=[];
    let reviewed=0,mapsUpdated=0,skipped=0,conflicts=0;
    for(const entry of packet.changes){
      if(!object(entry)||!str(entry.id)||seen.has(entry.id))throw Error('Повтор или отсутствие ID в пакете.');
      seen.add(entry.id);
      const matches=current.leads.filter(x=>x.id===entry.id);
      const old=matches[0];
      if(matches.length!==1||!old||nameKey(old)!==nameKey(entry)||addressKey(old)!==addressKey(entry)){
        conflicts++;details.push({name:entry.name||entry.id,reason:'Карточка не совпала по ID, названию или адресу'});continue;
      }
      let next=old;
      if(entry.map){
        const url=directMap(entry.map.url);
        if(!url)throw Error('Недопустимая ссылка на Яндекс Карты.');
        if(old.maps===url)skipped++;
        else if(str(old.maps)===str(entry.map.expected)&&old.contactCleared?.maps!==true){
          next=change(next,'edit',{maps:url,mapSource:str(entry.map.source)},packet.createdAt||undefined);mapsUpdated++;
        }else{conflicts++;details.push({name:old.name,reason:'Ссылка уже изменена вручную'});}
      }
      if(entry.review){
        const r=entry.review;
        if(!object(r)||!str(r.draft).trim()||!['Есть сайт','Есть платформа','Проверить платформу','Архив','Неактуально'].includes(r.expectedStatus))throw Error('Неверное действие пересмотра.');
        if(Array.isArray(old.reviewPatchIds)&&old.reviewPatchIds.includes(packet.patchId))skipped++;
        else if(reviewable(old)&&old.status===r.expectedStatus&&(old.archived===true)===Boolean(r.expectedArchived)&&str(old.message)===str(r.expectedMessage)&&str(old.sales108?.draft)===str(r.expectedDraft)){
          const delta=reviewDelta(next,r.draft);
          if(r.niche&&str(old.niche)===str(r.expectedNiche))delta.niche=str(r.niche);
          if(r.evidence)delta.sales108={...delta.sales108,reviewEvidence:str(r.evidence)};
          delta.reviewPatchIds=[...(Array.isArray(old.reviewPatchIds)?old.reviewPatchIds:[]),packet.patchId];
          next=change(next,'review',delta,packet.createdAt||undefined);reviewed++;
        }else{conflicts++;details.push({name:old.name,reason:'Статус, текст или контакт изменён после создания пакета'});}
      }
      if(next!==old)replacements.set(old.id,next);
    }
    return {reviewed,mapsUpdated,skipped,conflicts,details,data:{...current,leads:current.leads.map(x=>replacements.get(x.id)||x)}};
  }
  const archived = x => x.archived===true || ['Архив','Исключено'].includes(x.status);
  const closed = x => archived(x)||['Отказ','Неактуально','Не предлагать'].includes(x.status);
  const hasText = x => Boolean(typeof x.message==='string'&&x.message.trim());
  // Workflow status takes precedence over independent verification badges.
  function queueOf(x){
    if(closed(x))return 'closed';
    if(['Жду ответ','Написано'].includes(x.status))return 'waiting';
    if(['Ответили','Заинтересован','Договорились','Клиент'].includes(x.status))return 'dialog';
    if(legacyReview(x))return 'check';
    if(hasText(x))return 'work';
    return 'check';
  }
  function open(storage) {
    const slots=['leads','templates','sources'];
    const read=()=>Object.fromEntries(slots.map(key=>[key,storage.getItem(keys[key])]));
    function writeSlot(key,value) {
      if(value===null)storage.removeItem(keys[key]);else storage.setItem(keys[key],value);
    }
    const pending=storage.getItem(keys.journal);
    if(pending!==null) {
      const before=JSON.parse(pending);
      if (!slots.every(k=>before[k]===null || typeof before[k]==='string')) throw Error('Повреждён журнал хранения.');
      for(const key of slots)writeSlot(key,before[key]);
      storage.removeItem(keys.journal);
    }
    let snapshot=read(), undoData=null;
    const parse=(key)=>JSON.parse(snapshot[key]??'[]');
    const db={data:{leads:normalized(parse('leads'),lead,'Организации'),
      templates:normalized(parse('templates'),template,'Шаблоны'),sources:parse('sources')}};
    if(!Array.isArray(db.data.sources)) throw Error('Повреждён список исходных архивов.');
    const previousSources=[storage.getItem(keys.original)].filter(Boolean);
    db.data.sources=[...new Set([...db.data.sources,...previousSources])];
    if(!storage.getItem(keys.migration) && Object.values(snapshot).some(v=>v!==null)) {
      storage.setItem(keys.migration,JSON.stringify({...snapshot,original:storage.getItem(keys.original),previous:storage.getItem(keys.previous)}));
    }
    db.commit=(next,{restore=false,retainUndo=true}={})=>{
      const current=read();
      if (storage.getItem(keys.journal)!==null || slots.some(k=>current[k]!==snapshot[k])) throw Error('База изменена в другом окне. Обновите страницу.');
      const payload=Object.fromEntries(slots.map(k=>[k,JSON.stringify(next[k])]));
      const changed=slots.filter(k=>payload[k]!==snapshot[k]);
      if (!changed.length) return;
      if (restore) storage.setItem(keys.restore,JSON.stringify(db.data));
      storage.setItem(keys.journal,JSON.stringify(snapshot));
      try {
        for(const key of changed)writeSlot(key,payload[key]);
        storage.removeItem(keys.journal);
      } catch {
        try {
          const partial=read();
          for(const key of changed)if(partial[key]!==snapshot[key])writeSlot(key,snapshot[key]);
          storage.removeItem(keys.journal);
        } catch { throw Error('Запись прервана. Перезагрузите страницу для восстановления журнала.'); }
        throw Error('Изменения отменены. Проверьте доступ и свободное место в браузере.');
      }
      undoData=retainUndo?db.data:null;
      db.data=next;snapshot=payload;
    };
    db.canUndo=()=>!!undoData;
    db.undo=()=>{if(undoData) db.commit(undoData,{retainUndo:false});};
    return db;
  }
  return {keys,labels,statuses,required,verified,unset,id,nameKey,lead,template,values,literal,contact,hasEvidence,
    change,readImport,merge,mergeOffers,queueOf,hasText,mapDestination,directMap,legacyReview,reviewable,reviewDelta,applyReviewPatch,open};
})();
if(typeof module!=='undefined')module.exports=CRM;
