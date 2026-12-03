'use strict';
// Local transactional store. No network requests or localStorage writes.
const CRMStorage = (() => {
  const K = CRM.keys;
  const DB = 'scouting-crm-local-v107';
  const STORE = 'state';
  const slots = ['leads','templates','sources'];
  function readLegacy(storage) {
    const raw = Object.fromEntries(Object.keys(K).filter(k=>k!=='preferences').map(k=>[k,storage.getItem(K[k])]));
    let snap = Object.fromEntries(slots.map(k=>[k,raw[k]]));
    if(raw.journal!==null) {
      const before = JSON.parse(raw.journal);
      if(!before || !slots.every(k=>before[k]===null || typeof before[k]==='string')) throw Error('Журнал старой базы повреждён. Исходные данные не изменены.');
      snap = Object.fromEntries(slots.map(k=>[k,before[k]]));
    }
    function records(key,fn) {
      const parsed = JSON.parse(snap[key]??'[]');
      if(!Array.isArray(parsed)) throw Error('Неверный формат старой базы: '+key);
      return parsed.map((x,i)=>{const v=fn(x);if(!v)throw Error('Повреждённая запись '+key+' '+(i+1));return v;});
    }
    const sources = JSON.parse(snap.sources??'[]');
    if(!Array.isArray(sources)||sources.some(x=>typeof x!=='string'))throw Error('Неверный формат исходных архивов.');
    return {data:{leads:records('leads',CRM.lead),templates:records('templates',CRM.template),sources:[...new Set([...sources,...(raw.original?[raw.original]:[])])]},
      backups:{migration:raw.migration||JSON.stringify({...snap,original:raw.original,previous:raw.previous}),restore:raw.restore,previous:raw.previous,legacy:JSON.stringify(raw)}};
  }
  function connect() {
    return new Promise((resolve,reject)=>{
      let req;
      try{req=indexedDB.open(DB,1);}catch(err){reject(err);return;}
      req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE);};
      req.onsuccess=()=>{const conn=req.result;conn.onversionchange=()=>conn.close();resolve(conn);};
      req.onerror=()=>reject(req.error||Error('Не удалось открыть хранилище.'));
      req.onblocked=()=>reject(Error('Закройте другие окна CRM и откройте приложение снова.'));
    });
  }
  function tx(conn,mode,fn) {
    return new Promise((resolve,reject)=>{
      const t=conn.transaction(STORE,mode), store=t.objectStore(STORE);
      let value, failure;
      const fail=err=>{failure=err;try{t.abort();}catch{};};
      t.oncomplete=()=>resolve(value);
      t.onabort=()=>reject(failure||t.error||Error('Операция отменена. Данные не изменены.'));
      const set=v=>{value=v;};
      try{fn(store,set,fail);}catch(err){fail(err);}
    });
  }
  function check(data) {
    if(!data || !Array.isArray(data.leads)||!Array.isArray(data.templates)||!Array.isArray(data.sources))throw Error('Неверный формат рабочей базы.');
    return data;
  }
  async function open(storage) {
    const conn=await connect();
    let initial;
    try {
      initial=await tx(conn,'readwrite',(s,set,fail)=>{
        const r=s.get('current');
        r.onsuccess=()=>{try{
          if(r.result!==undefined){const b=s.get('backups');const pref=s.get('preferences');pref.onsuccess=()=>{try{set({current:{...r.result,data:check(r.result.data)},backups:b.result||{},preferences:pref.result||null});}catch(e){fail(e);}};return;}
          const legacy=readLegacy(storage);
          const current={revision:0,data:check(legacy.data)};
          s.put(current,'current');s.put(legacy.backups,'backups');let preferences=null;try{preferences=JSON.parse(storage.getItem(K.preferences)||'null');}catch{};if(preferences)s.put(preferences,'preferences');set({current,backups:legacy.backups,preferences});
        }catch(e){fail(e);}};
      });
    } catch(e){conn.close();throw e;}
    let revision=initial.current.revision,undoData=null,busy=false;
    const db={data:initial.current.data,backups:initial.backups,preferences:initial.preferences,readOnly:false};
    db.savePreferences=async(value)=>{await tx(conn,'readwrite',(s,set)=>{s.put(value,'preferences');set(true);});db.preferences=value;};
    db.commit=async(next,{restore=false,retainUndo=true}={})=>{
      if(busy)throw Error('Сохранение уже выполняется.');
      check(next);busy=true;
      try {
        const prior=db.data, priorBackups=db.backups;
        await tx(conn,'readwrite',(s,set,fail)=>{
          const r=s.get('current');
          r.onsuccess=()=>{try{
            if(!r.result||r.result.revision!==revision)throw Error('База изменена в другом окне. Откройте CRM заново.');
            if(restore)s.put({...priorBackups,restore:JSON.stringify(prior)},'backups');
            s.put({revision:revision+1,data:next},'current');set(true);
          }catch(e){fail(e);}};
        });
        revision++;db.data=next;undoData=retainUndo?prior:null;
        if(restore)db.backups={...priorBackups,restore:JSON.stringify(prior)};
      } finally {busy=false;}
    };
    db.canUndo=()=>!busy&&!!undoData;
    db.undo=async()=>{if(undoData)await db.commit(undoData,{retainUndo:false});};
    return db;
  }
  function readOnly(storage) {
    const saved=readLegacy(storage);
    return {...saved,readOnly:true,savePreferences:async()=>{},canUndo:()=>false,commit:async()=>{throw Error('Хранилище недоступно. Скачайте резервную копию.');},undo:async()=>{}};
  }
  return {open,readOnly,DB};
})();
