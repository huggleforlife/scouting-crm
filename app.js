'use strict';
const C = CRM;
const $ = id => document.getElementById(id);
const sections = [
  ['queue','Клиенты','M3 5h14m-14 5h14m-14 5h14'],
  ['pipeline','Воронка','M2 4h16l-6 7v5l-4 2v-7z'],
  ['templates','Шаблоны','M4 3h12v14H4z M7 7h6m-6 4h6'],
  ['stats','Статистика','M4 16v-4m6 4V8m6 8V4'],
  ['settings','Настройки','M3 5h14M3 10h14M3 15h14M7 3v4m6 1v4m-5 1v4']
];
const queues = [['work','К работе'],['check','Проверить'],['waiting','Жду ответ'],['dialog','Диалог'],['closed','Закрытые'],['all','Все']];
const channelLabels = {telegram:'Telegram',whatsapp:'WhatsApp',vk:'VK',email:'Email',phone:'Телефон',website:'Сайт'};
const closed = ['Есть платформа','Есть сайт','Отказ','Неактуально','Не предлагать','Исключено','Архив'];
const blank = {queue:'work',detail:false,status:'',city:'',niche:'',verification:'',ready:'',text:'',archive:'active',due:'',sort:'priority'};
let prefs = {...blank}, db, page='queue', limit=24, timer, saving=false, templateQuery='', templateCategory='all', templateLimit=16, statsCategory='niche', statsQuery='', statsLimit=12;
function node(tag,text,className) {
  const e=document.createElement(tag);
  if(text!==undefined) e.textContent=text;
  if(className) e.className=className;
  return e;
}
function icon(path) {
  const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg'), line=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 20 20');svg.setAttribute('aria-hidden','true');
  line.setAttribute('d',path);svg.append(line);return svg;
}
function button(label,act,style) {
  const b=node('button',label,style);
  b.type='button'; b.onclick=act;return b;
}
function message(text) {
  $('toast').textContent=text;$('toast').hidden=false;
  clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,4200);
}
function report(err) {
  $('error').textContent=err?.name==='QuotaExceededError'||/quota has been exceeded/i.test(err?.message||'')?'Хранилище заполнено. Изменения не сохранены. Скачайте резервную копию.':err.message || String(err);$('error').hidden=false;
  message($('error').textContent);
}
async function update(next,opts) {
  if(!db) return false;
  if(saving){message('Предыдущее изменение ещё сохраняется.');return false;}
  saving=true;
  try {await db.commit(next,opts);$('error').hidden=true;render();return true;} catch(err) {report(err);return false;} finally {saving=false;$('undo').disabled=!db?.canUndo();}
}
function select(items,value) {
  const s=node('select');
  for(const entry of items) {
    const [val,label]=Array.isArray(entry)?entry:[entry,entry];
    const opt=node('option',label);opt.value=val;s.append(opt);
  }
  s.value=value;return s;
}
function field(name,control,wide) {
  const l=node('label',name,wide?'full':'');l.append(control);return l;
}
function openSheet(title,content) {
  $('sheet-title').textContent=title;$('sheet-body').replaceChildren(content);
  if(!$('sheet').open) $('sheet').showModal();
  $('sheet').scrollTop=0;
}
function closeSheet() { if($('sheet').open) $('sheet').close(); }
function savePref() {
  if(db&&!db.readOnly)db.savePreferences({...prefs}).catch(()=>message('Фильтры действуют до закрытия страницы.'));
}
function setPrefs(changes) {prefs={...prefs,...changes};limit=24;savePref();render();}
const isArchived = x => x.archived===true || ['Архив','Исключено'].includes(x.status);
const waiting = x => ['Жду ответ','Написано'].includes(x.status);
const check = x => x.verification===C.required || x.status==='Проверить платформу' && x.verification!==C.verified;
function queueMatch(x,q) {return q==='all'||C.queueOf(x)===q;}
function selectQueue(q) {
  $('search').value='';
  setPrefs({...blank,detail:prefs.detail,queue:q,archive:['all','closed'].includes(q)?'all':'active'});
}
function date(value) {
  if(!value) return '';
  const d=new Date(/^\d{4}-\d{2}-\d{2}$/.test(value)?value+'T00:00:00':value);
  return Number.isNaN(+d)?String(value):new Intl.DateTimeFormat('ru',{dateStyle:'short',timeStyle:String(value).includes('T')?'short':undefined}).format(d);
}
function due(x) {
  const today=new Date();
  const iso=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
  return /^\d{4}-\d{2}-\d{2}/.test(x.nextDate)&&x.nextDate.slice(0,10)<=iso;
}
function navigate(id) {
  page=id;limit=24;render();window.scrollTo(0,0);
}
function metric(label,n) {
  const item=node('div',undefined,'metric');item.append(node('strong',n),node('span',label));return item;
}
function allStatuses() {return [...new Set([...C.statuses,...db.data.leads.map(x=>x.status)])];}
function filterSpecs() {
  const choices=k=>[...new Set(db.data.leads.map(x=>x[k]).filter(x=>typeof x==='string'&&x))].sort((a,b)=>a.localeCompare(b,'ru'));
  return [
    ['city','Город',[['','Все'],...choices('city')]],['niche','Ниша',[['','Все'],...choices('niche')]],
    ['status','Статус',[['','Все'],...allStatuses()]],
    ['verification','Проверка',[['','Любая'],C.unset,C.required,C.verified]],
    ['ready','Канал связи',[['','Любой'],['yes','Есть контакт'],['no','Без контакта'],...Object.entries(channelLabels)]],
    ['text','Готовый текст',[['','Любой'],['yes','Есть'],['no','Нет']]],
    ['archive','Архив',[['active','Активные'],['all','Все'],['archived','Только архив']]],
    ['due','Следующий контакт',[['','Любая дата'],['due','Срок наступил']]],
    ['sort','Сортировка',[['priority','По приоритету'],['due','По сроку'],['recent','Недавние'],['name','По названию'],
      ['city','По городу'],['niche','По нише'],['status','По статусу']]]
  ];
}
function showFilters() {
  if(!db)return;
  const form=node('form',undefined,'form'), grid=node('div',undefined,'form-grid');
  for(const [key,label,items] of filterSpecs()){
    const s=select(items,prefs[key]);s.name=key;grid.append(field(label,s));
  }
  const submit=button('Применить',null,'primary');submit.type='submit';
  form.append(grid,submit,button('Сбросить',()=>{setPrefs({...blank,detail:prefs.detail});$('search').value='';render();closeSheet();}));
  form.onsubmit=e=>{
    e.preventDefault();
    const next=Object.fromEntries(new FormData(form));
    if(next.archive==='archived')next.queue='all';
    setPrefs(next);closeSheet();
  };
  openSheet('Фильтры',form);
}
function matches(x,q) {
  if(!queueMatch(x,prefs.queue))return false;
  if(prefs.queue!=='closed'&&prefs.archive!=='all' && isArchived(x)!==(prefs.archive==='archived'))return false;
  for(const key of ['city','niche','status','verification']) if(prefs[key]&&x[key]!==prefs[key])return false;
  if(prefs.text&&Boolean(String(x.message||'').trim())!==(prefs.text==='yes'))return false;
  if(prefs.due&&!due(x))return false;
  if(prefs.ready) {
    const ready=k=>C.contact(x,k)?.kind==='explicit';
    if(['yes','no'].includes(prefs.ready)) {
      if(Object.keys(channelLabels).some(ready)!==(prefs.ready==='yes'))return false;
    } else if(!C.contact(x,prefs.ready))return false;
  }
  return !q||Object.keys(C.labels).some(key=>String(x[key]??'').toLowerCase().includes(q));
}
function compare(a,b) {
  const order={high:0,normal:1,low:2};
  const name=()=>a.name.localeCompare(b.name,'ru');
  if(prefs.sort==='recent')return (Number(b.updated)||0)-(Number(a.updated)||0)||name();
  if(prefs.sort==='priority')return (order[a.priority]??1)-(order[b.priority]??1)||Number(due(b))-Number(due(a))||Number(check(a))-Number(check(b))||name();
  if(prefs.sort==='due')return String(a.nextDate||'~').localeCompare(String(b.nextDate||'~'))||name();
  if(prefs.sort==='name')return name();
  return String(a[prefs.sort]||'').localeCompare(String(b[prefs.sort]||''),'ru')||name();
}
async function copy(text) {
  try {await navigator.clipboard.writeText(text);message('Текст скопирован');}
  catch {
    const t=node('textarea');t.value=text;t.setAttribute('aria-label','Текст для копирования');
    openSheet('Копирование',t);t.focus();t.select();
    if(document.execCommand?.('copy')) {closeSheet();message('Текст скопирован');}
  }
}
function link(label,info,style='') {
  const a=node('a',label,'link '+style);
  a.href=info.url;
  if(/^https?:/.test(info.url)){a.target='_blank';a.rel='noopener noreferrer';}
  if(info.kind==='candidate') {a.classList.add('candidate');a.append(node('small','по номеру · не проверен'));}
  return a;
}
async function revise(x,kind,patch,notification) {
  const latest=db.data.leads.find(y=>y.id===x.id);
  if(!latest) return false;
  const saved=C.change(latest,kind,patch);
  if(saved===latest) return true;
  if(!await update({...db.data,leads:db.data.leads.map(y=>y===latest?saved:y)}))return false;
  if(notification)message(notification);
  return true;
}
function markContact(x) {
  if(isArchived(x)) return;
  const usable=Object.keys(channelLabels).filter(key=>C.contact(x,key)?.kind==='explicit');
  revise(x,'contact',{channel:x.channel||(usable.length===1?channelLabels[usable[0]]:'')},'Контакт отмечен');
}
function chooseChannel(x) {
  const body=node('div',undefined,'stack');
  for(const label of [...new Set([x.channel,...Object.values(channelLabels),'Не указан'].filter(Boolean))]) body.append(button(label,async()=>{
    const patch={channel:label==='Не указан'?'':label};
    if(await revise(x,x.contactAt||x.contactDate?'edit':'contact',patch,'Канал сохранён'))closeSheet();
  }));
  openSheet('Канал контакта',body);
}
async function archive(x) {
  if(isArchived(x)) {
    const patch=['Архив','Исключено'].includes(x.status)?{status:'Не написано'}:{};
    return revise(x,'edit',{...patch,archived:false},'Карточка восстановлена');
  }
  return confirm('Перенести карточку в архив?')&&revise(x,'archive',{},'Карточка в архиве');
}
function quickStatus(x) {
  const body=node('div',undefined,'stack');
  for(const s of ['Ответили',...allStatuses().filter(y=>y!=='Ответили')]){
    body.append(button(s,async()=>{
      if(['Архив','Исключено'].includes(s)&&!isArchived(x)&&!confirm('Перенести карточку в архив?'))return;
      if(await revise(x,'status',{status:s},'Статус сохранён'))closeSheet();
    },s===x.status?'primary':''));
  }
  if(!isArchived(x))body.prepend(button('Указать канал контакта',()=>chooseChannel(x)));
  body.append(button(isArchived(x)?'Восстановить из архива':'В архив',async()=>{if(await archive(x))closeSheet();},'danger'));
  openSheet('Статус',body);
}
function provenance(x) {
  const details=node('details');details.append(node('summary','Источник и история'));
  const root=node('div',undefined,'detail-fields');
  for(const [val,label] of [[x.source,'Источник'],[x.originalStatus,'Исходный статус'],[x.notes,'Заметки'],
    [x.check,'Что проверить'],[x.channels||x.evidence,'Каналы из источника'],[x.price||x.quote,'Цена'],[x.paid,'Оплачено'],
    [x.address,'Адрес'],[x.extra,'Дополнительно'],[x.origin,'Происхождение'],[x.raw,'Исходные поля']]){
    if(val)root.append(node('p',label, 'muted'),node('pre',typeof val==='object'?JSON.stringify(val,null,2):val));
  }
  if(Array.isArray(x.history)&&x.history.length){
    const labels={edit:'Редактирование',create:'Создание',contact:'Контакт',verify:'Проверка',status:'Статус',archive:'Архивирование',unarchive:'Восстановление'};
    root.append(node('p','История','muted'));
    for(const ev of [...x.history].reverse()){
      root.append(node('pre',[date(ev?.at),labels[ev?.kind]||ev?.kind,ev?.status,ev?.channel].filter(Boolean).join(' · ')||JSON.stringify(ev)));
    }
  }
  details.append(root);return details;
}
function offerEditor(x) {
  const latest=db.data.leads.find(y=>y.id===x.id);if(!latest)return;
  const body=node('div',undefined,'stack'), input=node('textarea');
  input.className='offer-editor';input.value=latest.message||latest.sales108?.draft||'';
  input.setAttribute('aria-label','Полный текст предложения');
  const draft=!C.hasText(latest);
  body.append(node('p',draft?'Черновик можно исправить, скопировать или утвердить. Проверка контактов остаётся отдельной.':'Редактирование готового предложения.','muted'));
  if(latest.sales108?.observation) {
    const d=node('details');d.append(node('summary','Сведения о компании'),node('p',latest.sales108.observation,'meta'));body.append(d);
  }
  body.append(field('Текст предложения',input),button('Копировать весь текст',()=>copy(input.value)));
  if(draft)body.append(button('Сохранить черновик',async()=>{
    if(!input.value.trim()){message('Введите текст');return;}
    const current=db.data.leads.find(y=>y.id===latest.id);
    if(await revise(current,'edit',{sales108:{...current.sales108,draft:input.value}},'Черновик сохранён'))closeSheet();
  }));
  body.append(button(draft?'Утвердить текст':'Сохранить текст',async()=>{
    if(!input.value.trim()){message('Введите текст');return;}
    const current=db.data.leads.find(y=>y.id===latest.id);
    const patch={message:input.value};
    if(current.sales108)patch.sales108={...current.sales108,readiness:'ready'};
    if(await revise(current,'edit',patch,'Текст сохранён'))closeSheet();
  },'primary'));
  openSheet(latest.name+' · '+(draft?'Черновик':'Предложение'),body);
}
function card(x) {
  const article=node('article',undefined,'card');
  const top=node('div',undefined,'card-heading'), title=node('div'), status=node('span',isArchived(x)?'Архив':x.status,'pill');
  if(closed.includes(x.status)||isArchived(x))status.dataset.tone='closed';
  title.append(node('h3',x.name),node('p',[x.city,x.niche,x.priority==='high'?'Высокий приоритет':''].filter(Boolean).join(' · '),'meta'));
  top.append(title,status);article.append(top);
  const text=typeof x.message==='string'?x.message:'';
  const draft=typeof x.sales108?.draft==='string'?x.sales108.draft:'';
  if(!isArchived(x)&&(text.trim()||draft.trim()||['work','check'].includes(C.queueOf(x)))){
    const box=node('div',undefined,'message'), head=node('div',undefined,'line');
    head.append(node('span',text.trim()?'Готовый текст':draft.trim()?'Черновик · не утверждён':'Нет текста','muted'),
      button(text.trim()?'Открыть текст':'Открыть черновик',()=>offerEditor(x)));
    box.append(head);
    if(text.trim()||draft.trim())box.append(node('p',text.trim()?text:draft));
    const actions=node('div',undefined,'actions');
    if(text.trim())actions.append(button('Копировать',()=>copy(text)));
    else if(draft.trim())actions.append(button('Копировать черновик',()=>copy(draft)));
    actions.append(button(text.trim()?'Редактировать':'Проверить и утвердить',()=>offerEditor(x)));
    box.append(actions);article.append(box);
  }
  const maps=C.contact(x,'maps');
  if(maps) article.append(link('Яндекс Карты ↗',maps,'map'));
  const links=node('div',undefined,'links');
  for(const [k,label] of Object.entries(channelLabels)){
    const info=C.contact(x,k);
    if(info)links.append(link(label,info,['telegram','whatsapp'].includes(k)?'brand-link':''));
  }
  if(links.children.length)article.append(links);
  const needsContact=['telegram','whatsapp'].some(k=>C.hasEvidence(x,k)&&!C.contact(x,k));
  if(needsContact||!links.children.length)article.append(node('p','Уточнить контакт','meta'));
  else if(!C.contact(x,'telegram')&&!C.contact(x,'whatsapp'))article.append(node('p','Нет ссылки или однозначного мобильного номера для мессенджеров','meta'));
  const actions=node('div',undefined,'actions'), toggle=button(x.verification===C.verified?'✓ Контакты проверены':'Проверка контактов',()=>revise(x,'verify',{},'Проверка контактов обновлена'),'verification');
  toggle.setAttribute('aria-pressed',String(x.verification===C.verified));actions.append(toggle);
  const written=button('Написал',()=>markContact(x));written.disabled=isArchived(x)||waiting(x);if(!waiting(x))actions.append(written);else actions.append(button('Ответили',()=>revise(x,'status',{status:'Ответили'},'Статус обновлён')));actions.append(button('Статус',()=>quickStatus(x)));
  article.append(actions);
  const meta=[check(x)?'Контакты требуют проверки':'',x.verifiedAt&&'Проверено '+date(x.verifiedAt),
    (x.contactAt||x.contactDate)&&'Контакт '+date(x.contactAt||x.contactDate),x.channel,
    x.nextDate&&((due(x)?'К контакту · ':'Следующий контакт · ')+date(x.nextDate)),x.nextAction].filter(Boolean);
  if(meta.length)article.append(node('p',meta.join(' · '),'meta'));
  if(prefs.detail)article.append(provenance(x));
  article.append(button('Изменить',()=>edit(x),'wide'));
  return article;
}
function renderQueue() {
  const leads=db.data.leads, active=leads.filter(x=>!isArchived(x));
  $('totals').replaceChildren(metric('К работе',leads.filter(x=>C.queueOf(x)==='work').length),metric('На проверку',leads.filter(x=>C.queueOf(x)==='check').length),metric('Жду ответ',leads.filter(x=>C.queueOf(x)==='waiting').length));
  const tabs=[...$('tabs').children];
  if(!tabs.length)for(const [id,title] of queues){
    const b=button(title,()=>selectQueue(id));b.dataset.queue=id;$('tabs').append(b);
  }
  for(const b of $('tabs').children){
    const title=queues.find(([id])=>id===b.dataset.queue)[1];
    b.textContent=title+' '+leads.filter(x=>queueMatch(x,b.dataset.queue)).length;
    b.setAttribute('aria-pressed',String(b.dataset.queue===prefs.queue));
  }
  $('view').textContent=prefs.detail?'Компактно':'Подробно';$('view').setAttribute('aria-pressed',String(prefs.detail));
  const count=Object.keys(blank).filter(k=>!['queue','detail'].includes(k)&&prefs[k]!==blank[k]).length;
  $('filters').textContent=count?'Фильтры · '+count:'Фильтры';
  const visible=leads.filter(x=>matches(x,$('search').value.trim().toLowerCase())).sort(compare);
  $('cards').classList.toggle('compact',!prefs.detail);
  $('cards').replaceChildren(...visible.slice(0,limit).map(card));
  $('count').textContent=visible.length+' из '+leads.length;
  $('more').hidden=visible.length<=limit;$('more').textContent='Показать ещё · '+Math.min(24,Math.max(0,visible.length-limit));
  if(!visible.length){
    const empty=node('div',undefined,'empty stack');
    empty.append(node('h2',leads.length?'В очереди пока пусто':'Добавьте организации'));
    empty.append(leads.length?button('Сбросить фильтры',()=>selectQueue(prefs.queue))
      :button('Импортировать',()=>$('file').click(),'primary'));
    $('cards').append(empty);
  }
}
function jump(changes) {$('search').value='';setPrefs({...blank,queue:'all',archive:'all',detail:prefs.detail,...changes});navigate('queue');}
function progress(label,n,total,act) {
  const box=node('div',undefined,'card stack'), bar=node('progress');
  bar.max=total||1;bar.value=n;bar.setAttribute('aria-label',label);
  box.append(act?button(label+' · '+n,act):node('p',label+' · '+n),bar);
  return box;
}
function compactGroup(root,title,items,action,defaultOpen=false){
  const d=node('details',undefined,'card group');d.open=defaultOpen;
  d.append(node('summary',title+' · '+items.length));
  const rows=node('div',undefined,'compact-rows');
  for(const item of items)rows.append(action(item));
  d.append(rows);root.append(d);
}
function countRow(label,n,act){
  const b=button('',act,'count-row');
  b.append(node('span',label),node('strong',String(n)));return b;
}
function renderPipeline(){
  const leads=db.data.leads,root=$('stages');root.replaceChildren();
  for(const [q,label] of queues.filter(([q])=>q!=='all')){
    const list=leads.filter(x=>C.queueOf(x)===q);
    root.append(countRow(label,list.length,()=>{selectQueue(q);navigate('queue');}));
  }
}
function renderStats(){
  const leads=db.data.leads,root=$('statistics');
  const totals=node('div',undefined,'totals');
  totals.append(metric('В базе',leads.length),metric('Готовые тексты',leads.filter(C.hasText).length),metric('Проверено',leads.filter(x=>x.verification===C.verified).length));
  root.replaceChildren(totals);
  const rows=node('div',undefined,'card compact-rows');
  for(const [q,label] of queues.filter(([q])=>q!=='all'))rows.append(countRow(label,leads.filter(x=>C.queueOf(x)===q).length,()=>{selectQueue(q);navigate('queue');}));
  rows.append(countRow('Срок контакта наступил',leads.filter(x=>!isArchived(x)&&due(x)).length,()=>jump({due:'due',archive:'active'})));root.append(rows);
  const controls=node('div',undefined,'searchbar'), query=node('input');query.type='search';query.placeholder='Поиск категории';query.value=statsQuery;
  const selectBy=select([['niche','Ниши'],['city','Города'],['status','Статусы']],statsCategory);
  const list=node('div',undefined,'card compact-rows');
  const draw=()=>{
    const groups=new Map();
    for(const x of leads)groups.set(x[statsCategory]||'Без значения',(groups.get(x[statsCategory]||'Без значения')||0)+1);
    const filtered=[...groups].filter(([k])=>k.toLowerCase().includes(statsQuery.toLowerCase())).sort((a,b)=>b[1]-a[1]);
    list.replaceChildren(...filtered.slice(0,statsLimit).map(([v,n])=>countRow(v,n,()=>jump({[statsCategory]:v==='Без значения'?'':v}))));
    if(filtered.length>statsLimit)list.append(button('Ещё '+(filtered.length-statsLimit),()=>{statsLimit+=12;draw();}));
    if(!filtered.length)list.append(node('p','Нет совпадений','muted'));
  };
  query.oninput=()=>{statsQuery=query.value;statsLimit=12;draw();};selectBy.onchange=()=>{statsCategory=selectBy.value;statsLimit=12;draw();};
  controls.append(query,selectBy);root.append(node('h2','Разрез базы'),controls,list);draw();
}
function templateGroup(t){
  const title=t.title.toLowerCase();
  if(t.category)return t.category;
  if(title.startsWith('комплекс'))return 'Комплексные предложения';
  if(/согласие|перед отправкой|повторный контакт/.test(title))return 'Согласие и порядок работы';
  if(/^«|ответы клиентам/.test(title))return 'Ответы клиентам';
  if(/универсальн|короткий|^если/.test(title))return 'Первые обращения';
  return 'Отраслевые шаблоны';
}
function renderTemplates(){
  const root=$('template-list'), controls=node('div',undefined,'searchbar'), q=node('input');
  q.type='search';q.placeholder='Найти шаблон';q.value=templateQuery;
  const groups=[...new Set(db.data.templates.map(templateGroup))];
  if(templateCategory!=='all'&&!groups.includes(templateCategory))templateCategory='all';
  const sel=select([['all','Все категории'],...groups],templateCategory);
  const list=node('div',undefined,'stack');
  const draw=()=>{
    const match=db.data.templates.filter(t=>(templateCategory==='all'||templateGroup(t)===templateCategory)&&[t.title,t.body].some(v=>v.toLowerCase().includes(templateQuery.toLowerCase())));
    list.replaceChildren(node('p',match.length+' шаблонов','muted'));
    if(!match.length){list.append(node('p','Нет совпадений','empty'));return;}
    for(const group of [...new Set(match.map(templateGroup))]){
      const groupItems=match.filter(t=>templateGroup(t)===group);
      const detail=node('details',undefined,'card group');detail.open=templateCategory!=='all'||Boolean(templateQuery);
      detail.append(node('summary',group+' · '+groupItems.length));
      const rows=node('div',undefined,'compact-rows');
      const populate=(max)=>{
        rows.replaceChildren();
        for(const t of groupItems.slice(0,max)){
          const row=node('div',undefined,'template-row');
          row.append(button(t.title,()=>viewTemplate(t),'template-title'),button('Копировать',()=>copy(t.body)));rows.append(row);
        }
        if(groupItems.length>max)rows.append(button('Ещё '+(groupItems.length-max),()=>populate(max+16)));
      };
      populate(templateLimit);detail.append(rows);list.append(detail);
    }
  };
  q.oninput=()=>{templateQuery=q.value;draw();};sel.onchange=()=>{templateCategory=sel.value;draw();};
  controls.append(q,sel);root.replaceChildren(controls,list);draw();
}
function viewTemplate(t){
  const body=node('div',undefined,'stack'), text=node('p',t.body,'full-offer');
  body.append(text,button('Копировать',()=>copy(t.body),'primary'),button('Изменить',()=>editTemplate(t)));
  openSheet(t.title,body);
}
function render() {
  for(const [id] of sections)$(id).hidden=id!==page;
  for(const b of $('sections').children){
    if(b.dataset.page===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  }
  $('undo').disabled=!db?.canUndo();
  if(!db)return;
  if(page==='queue')renderQueue();
  if(page==='pipeline')renderPipeline();
  if(page==='stats')renderStats();
  if(page==='templates')renderTemplates();
}
function editTemplate(t) {
  if(!db)return;
  const form=node('form',undefined,'form'), title=node('input'), body=node('textarea');
  title.value=t?.title||'';title.required=true;body.value=t?.body||'';body.required=true;body.className='offer-editor';
  const save=button('Сохранить',null,'primary');save.type='submit';
  form.append(field('Название',title),field('Текст',body),save);
  if(t)form.append(button('Удалить',async()=>{
    if(confirm('Удалить шаблон?')&&await update({...db.data,templates:db.data.templates.filter(x=>x.id!==t.id)}))closeSheet();
  },'danger'));
  form.onsubmit=async e=>{
    e.preventDefault();
    const saved=C.template({...t,id:t?.id||C.id(),title:title.value.trim(),body:body.value});
    if(!saved)return;
    const templates=t?db.data.templates.map(x=>x.id===t.id?saved:x):[saved,...db.data.templates];
    if(await update({...db.data,templates}))closeSheet();
  };
  openSheet(t?'Изменить шаблон':'Новый шаблон',form);
}
function edit(x) {
  if(!db)return;
  const form=node('form',undefined,'form'), grid=node('div',undefined,'form-grid'), controls={};
  const initial={};
  for(const [key,label] of Object.entries(C.labels)){
    const choices=key==='status'?allStatuses():key==='verification'?[C.unset,C.required,C.verified]
      :key==='priority'?[['','Обычный'],['normal','Обычный'],['high','Высокий'],['low','Низкий']]:null;
    const wide=['name','message','notes','check','address','nextAction','source','channels'].includes(key);
    const saved=typeof x?.[key]==='string'||typeof x?.[key]==='number'?String(x[key]):'';
    const inherited=x&&!x.contactCleared?.[key]&&([...Object.keys(channelLabels),'maps'].includes(key))?C.values(x,key)[0]:'';
    const value=saved||inherited||'';
    const control=choices?select([...new Set([...choices,...(value&&key==='verification'?[value]:[])])],value||(key==='status'?'Не написано':key==='verification'?C.unset:''))
      :node(['message','notes','check','nextAction'].includes(key)?'textarea':'input');
    if(!choices)control.value=value;
    control.name=key; if(key==='name')control.required=true;
    controls[key]=control;initial[key]=control.value;grid.append(field(label,control,wide));
    if(key==='message'){
      const template=select([['','Выберите шаблон'],...db.data.templates.map(t=>[t.id,t.title])],'');
      template.onchange=()=>{const t=db.data.templates.find(y=>y.id===template.value);if(t){control.value=t.body;template.value='';}};
      grid.append(field('Вставить шаблон',template,true),button('Сохранить текст в шаблоны',async()=>{
        if(!control.value.trim()){message('Добавьте текст');return;}
        const t=C.template({id:C.id(),title:controls.name.value.trim()||'Шаблон',body:control.value});
        if(await update({...db.data,templates:[t,...db.data.templates]}))message('Шаблон сохранён');
      },'full'));
    }
  }
  const save=button('Сохранить',null,'primary');save.type='submit';form.append(grid,save);
  if(x){
    form.append(button(isArchived(x)?'Восстановить':'В архив',async()=>{if(await archive(x))closeSheet();}),
      button('Удалить',async()=>{if(confirm('Удалить организацию с устройства?')&&await update({...db.data,leads:db.data.leads.filter(y=>y.id!==x.id)}))closeSheet();},'danger'),
      provenance(x));
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    const patch=Object.fromEntries([...new FormData(form)].filter(([k,v])=>v!==initial[k]));
    if(!controls.name.value.trim()){message('Укажите название');return;}
    if(Object.keys(patch).some(k=>k in channelLabels||k==='maps')&&x){
      patch.contactCleared={...x.contactCleared};
      for(const k of [...Object.keys(channelLabels),'maps'])if(k in patch)patch.contactCleared[k]=!patch[k].trim();
    }
    const candidate={name:controls.name.value,city:controls.city.value};
    if((!x||'name' in patch||'city' in patch)&&db.data.leads.some(y=>y.id!==x?.id&&C.nameKey(y)===C.nameKey(candidate))&&
      !confirm('Есть организация с таким названием и городом. Сохранить отдельную карточку?'))return;
    if(x&&['Архив','Исключено'].includes(patch.status)&&!isArchived(x)&&!confirm('Перенести карточку в архив?'))return;
    const ok=x?await revise(x,'edit',patch,'Карточка сохранена')
      :await update({...db.data,leads:[C.change(C.lead({...Object.fromEntries(new FormData(form)),id:C.id()}),'create'),...db.data.leads]});
    if(ok)closeSheet();
  };
  openSheet(x?'Изменить организацию':'Новая организация',form);
}
function download(name,text) {
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'})), a=node('a');
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
$('file').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file||!db)return;
  try {
    if(file.size>10000000)throw Error('Размер файла превышает 10 МБ.');
    const data=C.readImport(await file.text(),file.name);
    const preview=C.mergeOffers(db.data,data), baseline=db.data;
    const body=node('div',undefined,'stack');
    body.append(node('p','В файле · '+data.leads.length+' организаций, '+data.templates.length+' шаблонов'),
      node('p','Добавится · '+preview.added+' организаций, '+preview.addedTemplates+' шаблонов'),
      node('p','Обновится текстов · '+preview.updated+' организаций, '+preview.updatedTemplates+' шаблонов'),
      node('p','Совпадения · '+preview.duplicates+' организаций. Конфликты · '+preview.conflicts),
      node('p','У совпавших карточек меняются только предложения и черновики. Статусы, контакты, заметки и история сохраняются.','muted'));
    if(preview.conflicts){
      const details=node('details');details.append(node('summary','Посмотреть конфликты'));
      for(const item of preview.details)details.append(node('p',[item.name,item.city,item.fields.map(k=>C.labels[k]||(k==='body'?'Текст шаблона':k)).join(', ')].filter(Boolean).join(' · '),'meta'));
      body.append(details,node('p','Неоднозначные совпадения будут пропущены.','muted'));
    }
    const stillCurrent=()=>{if(db.data===baseline)return true;message('База изменилась. Откройте файл заново.');return false;};
    body.append(button('Добавить и обновить тексты',async()=>{if(!stillCurrent())return;if((preview.updated||preview.updatedTemplates)&&!confirm('Обновить тексты совпавших карточек и шаблонов? Остальные данные не изменятся.'))return;if(await update(preview.data)) {closeSheet();message('Добавлено '+preview.added+' · обновлено текстов '+preview.updated+' · шаблонов '+(preview.addedTemplates+preview.updatedTemplates));selectQueue('work');navigate('queue');}},'primary'));
    body.append(button('Только добавить новые',async()=>{if(stillCurrent()&&await update(C.merge(db.data,data).data)){closeSheet();message('Новые карточки добавлены');}}));
    if(/\.json$/i.test(file.name)&&data.leads.length>=db.data.leads.length&&data.templates.length>=db.data.templates.length)body.append(button('Восстановить с заменой',async()=>{
      if(!stillCurrent())return;
      if(new Set(data.leads.map(x=>x.id)).size!==data.leads.length||new Set(data.templates.map(x=>x.id)).size!==data.templates.length) {
        message('В копии повторяются идентификаторы. Используйте добавление новых.');return;
      }
      if(!confirm('Заменить текущие организации и шаблоны содержимым файла? Перед заменой сохранится локальная копия.'))return;
      const next={leads:data.leads,templates:data.templates,sources:[...new Set([...db.data.sources,...data.sources])]};
      if(await update(next,{restore:true})){closeSheet();message('Копия восстановлена');}
    },'danger'));
    openSheet('Предпросмотр импорта',body);
  }catch(err){report(err);}
};
$('export').onclick=()=>{if(db)download('scouting-backup.json',JSON.stringify({version:2,...db.data},null,2));};
$('originals').onclick=()=>{
  const body=node('div',undefined,'stack');
  for(const [key,title] of [['migration','До перехода на 1.0.5'],['restore','До последнего восстановления'],['previous','Копия восстановления 1.0.4']]){
    const raw=db?.backups?.[key]??null;
    if(!raw)continue;
    if(key!=='migration')body.append(button(title,()=>download('scouting-'+key+'.json',raw)));
    else {
      body.append(button(title,()=>{
        const snapshot=JSON.parse(raw);
        const sources=JSON.parse(snapshot.sources??'[]');
        if(snapshot.original&&!sources.includes(snapshot.original))sources.push(snapshot.original);
        download('scouting-before-v105.json',JSON.stringify({version:2,leads:JSON.parse(snapshot.leads??'[]'),
          templates:JSON.parse(snapshot.templates??'[]'),sources},null,2));
      }));
      body.append(button('Снимок localStorage до 1.0.5',()=>download('scouting-localstorage-v104.json',raw)));
    }
  }
  if(db?.backups?.legacy)body.append(button('Полный снимок старого хранилища',()=>download('scouting-legacy-localstorage.json',db.backups.legacy)));
  const sources=db?.data.sources||[];
  sources.forEach((s,i)=>body.append(button('Исходный файл '+(i+1),()=>{
    const ext=/^\s*[\[{]/.test(s)?'json':'csv';
    download('scouting-original-'+(i+1)+'.'+ext,s);
  })));
  if(!body.children.length)body.append(node('p','Резервных копий пока нет.'));
  openSheet('Резервные копии',body);
};
$('install').onclick=()=>openSheet('Установка на iPhone',node('p','В Safari нажмите «Поделиться» → «На экран Домой» → «Добавить». Для переноса базы скачайте JSON и откройте его через импорт в установленном приложении.'));
$('add').onclick=()=>edit(null);
$('add-template').onclick=()=>editTemplate(null);
$('close').onclick=closeSheet;
$('filters').onclick=showFilters;
$('import').onclick=()=>$('file').click();
$('search').oninput=()=>{limit=24;render();};
$('view').onclick=()=>setPrefs({detail:!prefs.detail});
$('more').onclick=()=>{limit+=24;render();};
$('undo').onclick=async()=>{if(!db||saving||!db.canUndo())return;saving=true;try{await db.undo();$('error').hidden=true;render();message('Изменение отменено');}catch(err){report(err);}finally{saving=false;$('undo').disabled=!db?.canUndo();}};
for(const [id,label,path] of sections){
  const b=button('',()=>navigate(id));b.append(icon(path),node('span',label));b.dataset.page=id;$('sections').append(b);
}
try {
  const saved=JSON.parse(localStorage.getItem(C.keys.preferences)||'{}');
  for(const key of Object.keys(blank))if(typeof saved?.[key]===typeof blank[key])prefs[key]=saved[key];
  if(!queues.some(([key])=>key===prefs.queue))prefs.queue=blank.queue;
}catch { /* Preferences can be reset independently of the database. */ }
(async()=>{
  message('Открываю локальную базу…');
  try {db=await CRMStorage.open(localStorage);const saved=db.preferences;for(const key of Object.keys(blank))if(typeof saved?.[key]===typeof blank[key])prefs[key]=saved[key];if(!queues.some(([key])=>key===prefs.queue))prefs.queue=blank.queue;$('error').hidden=true;message('База открыта · '+db.data.leads.length+' организаций');}
  catch(err){
    try{db=CRMStorage.readOnly(localStorage);report(Error('Рабочее хранилище недоступно. Показана старая копия, только для чтения. Скачайте резервную копию.'));}
    catch{report(err);}
  }
  if(db){prefs={...blank,detail:prefs.detail,queue:'work'};savePref();}
  render();
})();
addEventListener('storage',e=>{
  if([C.keys.leads,C.keys.templates,C.keys.sources].includes(e.key))message('Закройте старые окна CRM: обновлённая база хранится отдельно.');
});
render();
if('serviceWorker' in navigator&&(['localhost','127.0.0.1'].includes(location.hostname)||location.protocol==='https:')){
  navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).catch(()=>message('Автономный режим пока недоступен.'));
}

