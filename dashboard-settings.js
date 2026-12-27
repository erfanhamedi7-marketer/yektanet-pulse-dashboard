/* Per-section defaults shared by all signed-in viewers. */
function dashboardSettings(api) {
  const prefix = 'preferences|' + api.page + '|';
  const presets = {All:null, Yesterday:'yesterday', Week:'week', LastWeek:'lastweek', 7:7, 30:30};
  const captions = {All:'کل بازه', Yesterday:'دیروز', Week:'از شنبه', LastWeek:'هفته قبل', 7:'۷ روز اخیر', 30:'۳۰ روز اخیر', Custom:'بازهٔ دستی'};
  const configs = new Map();
  let owner = false, storageError = '';
  const config = p => configs.get(p.id) || {};
  const section = p => document.getElementById('section-' + p.id);
  const keyOf = (sheet, col) => JSON.stringify([sheet,col]);
  const el = (tag, label) => {
    const node = document.createElement(tag);
    if(label != null) node.textContent = label;
    return node;
  };
  function sourceLists(p) {
    if(p.kind === 'budget') return [[p.blendSheet,p.rawBlend],[p.budgetSheet,p.rawBudget]];
    const lists = [];
    const refs = Array.isArray(p.refSheet) ? p.refSheet : [p.refSheet];
    for(const ref of refs){
      const sheet = ref.sheet || ref;
      lists.push([sheet,p.rawRef, 'ref']);
    }
    lists.push([p.costSheet,p.rawCost,'cost']);
    if(p.compareConversion) lists.push([p.compareConversion.sheet,p.rawCmpConv,'comparison']);
    if(p.sessionsCompare) lists.push([p.sessionsCompare.sheet,p.rawCompare,'sessions']);
    (p.dimensionTables || []).forEach((d,i)=>lists.push([d.sheet,p.rawDims[i],'dimension']));
    return lists;
  }
  function catalog(p){
    if(p.settingsFields) return p.settingsFields;
    const fields = new Map();
    for(const [sheet,rows,type] of sourceLists(p)){
      const sample = type === 'ref' ? rows.find(r=>r.sourceSheet===sheet) : rows[0];
      for(const col of (p.sourceHeaders?.get(sheet) || Object.keys(sample?.sourceRow || {}))){
        fields.set(keyOf(sheet,col), sheet + ' · ' + col);
      }
    }
    p.settingsFields = fields;
    return fields;
  }
  function filteredSources(p, joined, wanted){
    const result = new Map();
    const {from,to} = api.sectionRange(p);
    const inDate = r => !r.date || ((!from || r.date>=from) && (!to || r.date<=to));
    let segments, allowed;
    if(joined){
      const campaign = api.campaignFilter(p);
      const visible = r => inDate(r) && campaign(r.campaign);
      segments = api.applySegFilter(p,p.rawRef.filter(visible),p.rawCost.filter(visible));
      allowed = new Set(joined.map(r=>r.date+'|'+r.campaign));
    }
    for(const [sheet,rows,type] of sourceLists(p)){
      if(result.has(sheet) || !wanted.has(sheet)) continue;
      let selected;
      if(!type){
        const name = api.budgetNameFilter(p), campaign = api.budgetCampaignFilter(p);
        selected = rows.filter(r=>inDate(r) && name(r.campaignName) && campaign(r.campaign));
      }else if(type==='ref' || type==='cost'){
        const list = type==='ref' ? segments.refRows : segments.costRows;
        selected = list.filter(r=>(type!=='ref' || r.sourceSheet===sheet) && allowed.has(r.date+'|'+r.campaign));
      }else {
        const campaign = api.campaignFilter(p);
        selected = rows.filter(r=>inDate(r) && (type!=='comparison' || campaign(r.campaign)));
      }
      result.set(sheet,selected);
    }
    return result;
  }
  function operation(a,b,op){
    if(a==null || (op && b==null)) return null;
    if(op==='/') return b===0 ? null : a/b;
    if(op==='*') return a*b;
    if(op==='+') return a+b;
    if(op==='-') return a-b;
    return a;
  }
  function parameters(p){
    const cfg=config(p);
    return [...(cfg.metrics || []), ...(cfg.columns || []).map(key=>({
      id:key, name:catalog(p).get(key) || JSON.parse(key).join(' · '), left:key, source:true
    }))];
  }
  // Aggregate each operand before applying the formula, within the same row group.
  function aggregate(sources, defs, group){
    const data=new Map();
    const keys=new Set(defs.flatMap(m=>m.op ? [m.left,m.right] : [m.left]));
    for(const key of keys){
      const [sheet,col]=JSON.parse(key), buckets=new Map();
      data.set(key,buckets);
      for(const row of sources.get(sheet) || []){
        const raw=row.sourceRow[col], groups=group(row);
        if(raw==null || String(raw).trim()==='') continue;
        const numeric = typeof raw === 'number' || /^\s*[(+−–—-]?[\d۰-۹٠-٩][\d۰-۹٠-٩,.٫٬،\s'eE+−–—-]*[)-]?\s*(?:IRT|IRR|تومان|ریال|%)?\s*$/i.test(String(raw ?? ''));
        for(const id of groups){
          if(!buckets.has(id)) buckets.set(id,{sum:null,text:new Set()});
          const bucket=buckets.get(id);
          if(numeric) bucket.sum=(bucket.sum ?? 0)+api.toNumber(raw)*(row.sourceWeight ?? 1);
          else bucket.text.add(String(raw));
        }
      }
    }
    return (m,id)=>{
      const left=data.get(m.left)?.get(id);
      if(m.source && left?.text.size) return [...left.text].join('، ');
      return operation(left?.sum,data.get(m.right)?.get(id)?.sum,m.op);
    };
  }
  const format=value=>value==null?'—':typeof value==='number'?api.fmtNum(value,2):value;
  function cards(p,cards,dates,joined){
    p.settingsCards=cards.map(c=>[c.metric?.id || c.label,c.label,!!c.metric]);
    const cfg=config(p), hidden=new Set(cfg.hiddenCards || []);
    if(p.id==='wallgold-web' && joined?.length && joined.every(r=>!r.conversion)
        && joined.some(r=>r.extras?.['KYC (Panel)']>0)){
      const kyc=cards.find(c=>c.metric?.id==='conv');
      if(kyc) kyc.sub='ستون KYC شیت در این بازه صفر است. آمار پنل جداست.';
    }
    const visible=cards.filter(c=>!hidden.has(c.metric?.id || c.label));
    const columns=cfg.columns || [];
    const defs=parameters(p).filter(m=>m.source ? cfg.sourceCards?.includes(m.id) : !hidden.has(m.id));
    if(defs.length || columns.length){
      const keys=[...columns,...defs.flatMap(m=>[m.left,m.right].filter(Boolean))];
      const sources=filteredSources(p,joined,new Set(keys.map(k=>JSON.parse(k)[0])));
      const read=aggregate(sources,defs,r=>r.date?[null,r.date]:[null]);
      for(const m of defs){
        const series=dates.map(d=>{const n=read(m,d); return typeof n==='number'?n:null;});
        visible.push({label:api.escapeHtml(m.name),value:api.escapeHtml(String(format(read(m,null)))),series,
          metric:series.some(v=>v!=null)?{id:m.source?"source-"+encodeURIComponent(m.id):m.id,label:m.name,data:series}:null});
      }
      drawSources(p,columns,sources);
    }else section(p).querySelector('.settings-source')?.remove();
    cards.splice(0,cards.length,...visible);
  }
  function campaignColumns(p,joined,keys){
    const defs=parameters(p).filter(m=>config(p).tableParams?.includes(m.id));
    const wanted=new Set(defs.flatMap(m=>[m.left,m.right].filter(Boolean)).map(k=>JSON.parse(k)[0]));
    const included=new Set(keys);
    const sources=defs.length ? filteredSources(p,joined,wanted) : new Map();
    const read=aggregate(sources,defs,r=>included.has(r.campaign)?[r.campaign,null]:[]);
    return {
      head:defs.map(m=>'<th data-parameter>'+api.escapeHtml(m.name)+'</th>').join(''),
      cells:key=>defs.map(m=>'<td>'+api.escapeHtml(String(format(read(m,key))))+'</td>').join('')
    };
  }
  function drawSources(p,columns,sources){
    section(p).querySelector('.settings-source')?.remove();
    if(!columns.length) return;
    const wrap=el('div'); wrap.className='card settings-source'; section(p).append(wrap);
    for(const [sheet,rows] of sources){
      const cols=columns.map(k=>JSON.parse(k)).filter(k=>k[0]===sheet).map(k=>k[1]);
      if(!cols.length) continue;
      wrap.append(el('h2',sheet));
      const scroll=el('div'); scroll.className='cpa-table-wrap'; wrap.append(scroll);
      const table=el('table'); table.className='cpa-table'; scroll.append(table);
      const head=table.createTHead().insertRow(); cols.forEach(c=>head.append(el('th',c)));
      const body=table.createTBody(); let offset=0;
      const more=el('button','ردیف‌های بیشتر');
      function next(){
        for(const r of rows.slice(offset,offset+50)){
          const tr=body.insertRow(); cols.forEach(c=>tr.insertCell().textContent=r.sourceRow[c] ?? '—');
        }
        offset+=50; more.hidden=offset>=rows.length;
      }
      more.onclick=next; wrap.append(more); next();
    }
  }
  function initialize(p){
    const cfg=config(p), state=api.projectState[p.id];
    for(const slot of api.filterSlots(p)){
      const keys=cfg.filters?.[slot.stateKey];
      if(!keys) continue;
      const available=new Set(slot.universe().map(o=>o.key));
      const kept=keys.filter(k=>available.has(k));
      state[slot.stateKey]=kept.length ? new Set(kept) : 'ALL';
    }
    if(Array.isArray(cfg.chart)) state.chartPicks=cfg.chart.slice();
    if(!owner) return;
    const button=el('button','⚙︎'); button.className='preset-btn settings-open';
    button.title='تنظیمات';
    button.setAttribute('aria-label','تنظیمات');
    button.onclick=()=>editor(p); section(p).querySelector('.section-controls').append(button);
  }
  function applyDate(p){
    const preset=config(p).preset || String(p.defaultRangeDays || 30);
    const range=config(p).range;
    if(preset==='Custom' && range?.from && range?.to){
      section(p).querySelectorAll('.preset-btn.active').forEach(b=>b.classList.remove('active'));
      document.getElementById('ownFrom-'+p.id).value=range.from;
      document.getElementById('ownTo-'+p.id).value=range.to;
      api.applyOwnDateFilter(p);
      return;
    }
    api.setOwnPreset(p,presets[preset],document.getElementById('ownPreset'+preset+'-'+p.id));
  }
  function layoutItems(p){
    const root=section(p), items=[];
    for(const card of root.querySelectorAll('.card:not(.settings-source):not(.report-card)')){
      const title=card.querySelector('h2,h3,summary')?.textContent.trim();
      if(!title) continue;
      const key=card.id || card.querySelector('[id]')?.id || title;
      items.push({key:'section|'+key,label:title,nodes:[card]});
      for(const table of card.querySelectorAll('table')){
        const columns=Array.from(table.tHead?.rows[0]?.cells || []);
        columns.forEach((th,i)=>{
          if(th.hasAttribute("data-parameter")) return;
          const label=th.textContent.trim();
          const id=table.closest('[id]')?.id || key;
          items.push({key:'column|'+id+'|'+label,label:title+' · '+label,
            nodes:Array.from(table.rows).filter(r=>r.cells.length===columns.length).map(r=>r.cells[i])});
        });
      }
    }
    return items;
  }
  function layout(p){
    const hidden=new Set(config(p).hiddenLayout || []);
    if(!hidden.size && !section(p).querySelector('[data-settings-hidden]')) return;
    for(const item of layoutItems(p)){
      item.nodes.forEach(n=>n.toggleAttribute('data-settings-hidden',hidden.has(item.key)));
    }
  }
  // Remap saved settings in memory. Loading the page must never write shared preferences.
  function wallgoldWebSettings(cfg){
    if(!cfg) return cfg;
    const field = key => {
      if(!key?.startsWith('["Yektanet - Web",')) return key;
      const [,col] = JSON.parse(key);
      return ['KYC','Signups','First Trades'].includes(col) ? keyOf('Wallgold - Web',col) : key;
    };
    const unique = keys => [...new Set(keys.map(field))];
    const next = {...cfg};
    for(const k of ['columns','sourceCards','tableParams']){
      if(Array.isArray(cfg[k])) next[k]=unique(cfg[k]);
    }
    if(cfg.metrics) next.metrics=cfg.metrics.map(m=>({...m,left:field(m.left),right:field(m.right)}));
    if(cfg.chart) next.chart=cfg.chart.map(id=>id.startsWith('source-')
      ? 'source-'+encodeURIComponent(field(decodeURIComponent(id.slice(7)))) : id);
    return next;
  }
  async function load(user){
    owner=String(user).toLowerCase()==='e.hamedi';
    try{
      const response=await fetch('/api/store?prefix='+encodeURIComponent(prefix),{cache:'no-store'});
      if(!response.ok) throw Error();
      const {items}=await response.json();
      for(const [key,entry] of Object.entries(items)){
        const id=key.slice(prefix.length);
        configs.set(id,id==='wallgold-web' ? wallgoldWebSettings(entry.value) : entry.value);
      }
    }catch{storageError='اتصال به شیت تنظیمات برقرار نشد. دسترسی و تنظیم STORE_SPREADSHEET_ID را بررسی و صفحه را تازه کنید.';}
    if(storageError){
      const status=el('div',owner ? storageError : 'تنظیمات مشترک بارگذاری نشد. پیش‌فرض اولیه نمایش داده می‌شود.'); status.className='settings-warning';
      document.body.prepend(status);
    }
  }
  async function save(p,value){
    const res=await fetch('/api/store',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({items:[{key:prefix+p.id,value}]})});
    if(!res.ok) throw Error('ذخیره انجام نشد ('+res.status+').');
    if(value) configs.set(p.id,value); else configs.delete(p.id);
  }
  function recentSpend(p){
    const date=new Date();
    const today=api.fromInputDate(api.localIso(date));
    date.setDate(date.getDate()-7);
    const start=api.fromInputDate(api.localIso(date));
    const campaigns=new Map(), names=new Map();
    const budget=p.kind==='budget';
    const rows=budget ? p.rawBlend : p.rawCost;
    for(const row of rows || []){
      if(!(row.date>=start && row.date<today)) continue;
      campaigns.set(row.campaign,(campaigns.get(row.campaign) || 0)+row.cost);
      if(budget){
        const name=api.normCampaign(row.campaignName);
        names.set(name,(names.get(name) || 0)+row.cost);
      }
    }
    if(budget) return {campaigns:names,subCampaigns:campaigns};
    if(p.campaignNameCol){
      for(const {key} of p.campaignOptions){
        const name=api.campaignNameOf(p,key);
        names.set(name,(names.get(name) || 0)+(campaigns.get(key) || 0));
      }
    }
    return {campaigns,campaignNames:names};
  }
  function matching(p,cfg){
    // Older Line settings can disable the second column or prioritize a UTM pair.
    if(p.id==='line' && !cfg?.lineDirectMatchVersion) return p.campaignMatch;
    return cfg?.campaignMatch === undefined ? p.campaignMatch : cfg.campaignMatch;
  }
  function matchRows(p,refSheetRows,costRows){
    const rule=matching(p,config(p));
    // Reloading from the cached sheets must also undo a previous override.
    p.originalJoin ??= {includeUnmatchedCost:p.includeUnmatchedCost,
      refCampaignsFromCost:p.refCampaignsFromCost,hideZeroConversionCampaigns:p.hideZeroConversionCampaigns};
    Object.assign(p,p.originalJoin);
    if(owner) p.matchSource={refSheetRows,costRows};
    if(!rule) return {refSheetRows,costRows};
    if(rule.keep) Object.assign(p,{includeUnmatchedCost:true,refCampaignsFromCost:false,hideZeroConversionCampaigns:false});
    const resolve=campaignResolver(costRows,rule,api);
    function label(r){
      const known=resolve(r);
      if(known) return known;
      const first=api.cellText(r[rule.first]), second=rule.second && api.cellText(r[rule.second]);
      // Historical Wallgold tracking codes use the medium as their display name.
      if(p.id==='wallgold-web' && /^(false$|\d+_\d+_\d+_yek_)/i.test(first) && second) return second;
      return first || second || api.cellText(r[p.refCampaignCol || 'Campaign']) || '(اقدام بدون کمپین)';
    }
    return {
      refSheetRows:refSheetRows.map(rows=>rows.map(r=>({...r,[matchedCampaign]:label(r)}))),
      costRows:costRows.map(r=>r.Date ? {...r,[matchedCampaign]:api.cellText(r[rule.cost]) ||
        api.cellText(r[p.costCampaignCol || 'Campaign']) || '(هزینه بدون کمپین)'} : r)
    };
  }
  async function rematch(p){
    await api.loadProject(p);
    if(p.error) throw Error(p.error);
    p.campaignOptions=api.getCampaignOptionsSortedByCost(p);
    if(p.campaignNameCol) p.campaignNameOptions=api.getCampaignNameOptions(p);
    if(p.ownDateFilter) for(const key of ['ownFrom-','ownTo-']){
      const input=document.getElementById(key+p.id);
      input.disabled=!p.minDate;
      input.min=p.minDate ? api.toInputDate(p.minDate) : '';
      input.max=p.maxDate ? api.toInputDate(p.maxDate) : '';
    }
  }
  function editor(p){
    const cfg=config(p);
    const dialog=el('dialog'); dialog.className='settings-dialog'; dialog.dir='rtl';
    const form=el('form'); dialog.append(form); document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    const title=el('h2','تنظیمات '+p.title); form.append(title);
    dialog.setAttribute('aria-label',title.textContent);
    form.append(el('p',api.page==='weekly'?'گزارش هفتگی · پیش‌فرض مشترک همه‌ی کاربران':'داشبورد · پیش‌فرض مشترک همه‌ی کاربران'));
    function group(title){
      const box=el('details'), heading=el('summary',title); box.append(heading); form.append(box); return box;
    }
    function labeled(parent,text,node){
      node.setAttribute('aria-label',text);
      const label=el('label'); label.append(el('span',text),node); parent.append(label); return node;
    }
    function select(options,value){
      const sel=el('select');
      options.forEach(([k,v])=>sel.add(new Option(v,k)));
      if(value!=null) sel.value=value;
      return sel;
    }
    function checks(box,options,initial){
      const inputs=new Map();
      options.forEach(([id,label])=>{
        if(inputs.has(id)) return;
        const input=el('input'); input.type='checkbox'; input.checked=initial(id);
        labeled(box,label,input); inputs.set(id,input);
      });
      return inputs;
    }
    const chosen=(map,checked=true)=>[...map].filter(([,i])=>i.checked===checked).map(([key])=>key);
    let readMatch=()=>undefined;
    if(p.matchSource){
      const box=group('تطبیق کمپین‌ها');
      const current=matching(p,cfg);
      const toggle=(parent,title,checked)=>{
        const input=el('input'); input.type='checkbox'; input.checked=!!checked;
        return labeled(parent,title,input);
      };
      const enabled=toggle(box,'فعال‌سازی تطبیق کمپین‌ها',current);
      const body=el('div'); box.append(body);
      const refs=[...new Set([p.refSheet].flat().map(r=>r.sheet || r))];
      const refCols=[...new Set(refs.flatMap(s=>p.sourceHeaders.get(s) || []).filter(Boolean))];
      const costCols=[...new Set((p.sourceHeaders.get(p.costSheet)||[]).filter(Boolean))];
      const find=(cols,name)=>cols.find(c=>api.normCampaign(c)===api.normCampaign(name)) || '';
      function column(title,cols,value,optional=false){
        const options=cols.map(c=>[c,c]);
        if(optional) options.unshift(['','بدون انتخاب']);
        const input=labeled(body,title,select(options,value));
        input.dir='auto';
        return input;
      }
      body.append(el('p','منبع اقدامات · '+refs.join('، ')));
      const first=column('اولویت اول',refCols,current?.first ?? find(refCols,p.refCampaignCol || 'Campaign'));
      const medium=find(refCols,'Medium') || find(refCols,'Session Medium') || find(refCols,'UTM Medium');
      const second=column('اولویت دوم',refCols,current?.second ?? (medium===first.value?'':medium),true);
      body.append(el('p','منبع هزینه · '+p.costSheet));
      const cost=column('نام کمپین در هزینه',costCols,current?.cost ?? find(costCols,p.costCampaignCol || 'Campaign'));
      const pair1=column('معادل اولویت اول در هزینه',costCols,current?.pair1 ?? '',true);
      const pair2=column('معادل اولویت دوم در هزینه',costCols,current?.pair2 ?? '',true);
      body.append(el('p','دو معادل اختیاری‌اند. اگر هر دو را انتخاب کنید، ابتدا جفت یکتا در همان روز و سپس در کل تاریخ بررسی می‌شود. در ادامه نام کمپین به ترتیب اولویت‌ها بررسی می‌شود. هر ردیف فقط یک‌بار حساب می‌شود.'));
      const keep=toggle(body,'حفظ هزینه و اقدام‌های بدون تطبیق',current?.keep ?? !p.originalJoin.refCampaignsFromCost);
      body.append(el('p','با حفظ ردیف‌های بدون تطبیق، اقدام‌های بدون هزینه و هزینه‌های بدون اقدام هم وارد گزارش می‌شوند. اگر این گزینه خاموش باشد، قواعد قبلی بخش اعمال می‌شوند. فیلترهای اختصاصی پروژه همچنان برقرارند.'));
      if(p.originalJoin.refCampaignsFromCost) body.append(el('p','توجه کنید که حفظ ردیف‌های بدون تطبیق در این بخش می‌تواند ورودی ارگانیک و سایر شبکه‌ها را هم وارد گزارش کند.'));
      const preview=el('p'); preview.className='match-preview'; preview.setAttribute('role','status'); body.append(preview);
      readMatch=()=>enabled.checked ? {first:first.value,second:second.value,cost:cost.value,
        pair1:pair1.value,pair2:pair2.value,keep:keep.checked} : null;
      function refresh(){
        const rule=readMatch();
        body.hidden=!rule;
        if(!rule) return '';
        let problem='';
        if(!rule.first || !rule.cost) problem='ستون اول و نام کمپین در هزینه را انتخاب کنید.';
        else if(rule.first===rule.second) problem='اولویت‌های اول و دوم باید متفاوت باشند.';
        else if((rule.pair1 || rule.pair2) && (!rule.second || !rule.pair1 || !rule.pair2 || rule.pair1===rule.pair2))
          problem='برای تطبیق جفتی، اولویت دوم و دو ستون معادل متفاوت را انتخاب کنید یا هر دو معادل را خالی بگذارید.';
        if(problem){preview.textContent=problem;return problem;}
        const resolve=campaignResolver(p.matchSource.costRows,rule,api), today=api.todayStr();
        let total=0, matched=0;
        for(const rows of p.matchSource.refSheetRows) for(const row of rows){
          const day=api.normDate(row.Date);
          if(!day || day>=today) continue;
          total++;
          if(resolve(row)) matched++;
        }
        preview.textContent='پیش‌نمایش کل بازه تا دیروز، پیش از فیلترها · '+api.fmtNum(matched)+' ردیف با نام کمپین مشخص و '+api.fmtNum(total-matched)+' ردیف بدون تطبیق';
        return '';
      }
      box.addEventListener('change',refresh);
      box.addEventListener('toggle',()=>{if(box.open) refresh();});
      body.hidden=!current;
      readMatch.validate=refresh;
    }
    const filters=group('فیلترهای پیش‌فرض'); filters.open=true;
    const preset=labeled(filters,'بازه‌ی زمانی',select(Object.entries(captions),cfg.preset || String(p.defaultRangeDays || 30)));
    const dateInput=(label,value)=>{
      const input=el('input'); input.type='date'; input.value=value || '';
      return labeled(filters,label,input);
    };
    const from=dateInput('از تاریخ',cfg.range?.from || document.getElementById('ownFrom-'+p.id)?.value);
    const to=dateInput('تا تاریخ',cfg.range?.to || document.getElementById('ownTo-'+p.id)?.value);
    preset.onchange=()=>{
      for(const input of [from,to]){
        input.parentElement.hidden=input.disabled=preset.value!=='Custom';
        input.required=!input.disabled;
      }
    };
    preset.onchange();
    const picks=new Map();
    const spend=recentSpend(p);
    for(const slot of api.filterSlots(p)){
      const {stateKey:key,unit:label}=slot;
      const defaults=cfg.filters?.[key] ?? (key==='campaigns' ? (p.defaultCampaigns||[]).map(api.normCampaign) : []);
      const box=el('details'); box.append(el('summary',label+' (بدون انتخاب = همه)')); filters.append(box);
      const controls=el('div'); controls.className='settings-campaign-controls';
      const search=el('input'); search.type='search'; search.autocomplete='off'; search.dir='auto';
      search.placeholder='جست‌وجوی '+label+'…';
      search.setAttribute('aria-label',search.placeholder);
      search.addEventListener('keydown',e=>{ if(e.key==='Enter' && !e.isComposing) e.preventDefault(); });
      const all=el('button',slot.allLabel); all.type='button'; controls.append(search,all);
      const caption=el('p','خرج‌کرد ۷ روز اخیر تا پایان دیروز'); caption.className='settings-campaign-caption';
      const list=el('div'); list.className='settings-campaign-list';
      const empty=el('div'); empty.setAttribute('role','status');
      box.append(controls,caption,list,empty);

      const options=slot.universe().map(o=>({
        key:o.key,label:o.label || o.key,cost:spend[key].get(o.key) || 0
      })).sort((a,b)=>b.cost-a.cost || a.label.localeCompare(b.label));
      const selected=new Set(defaults);
      const inputs=checks(list,options.map(o=>[o.key,o.label]),id=>!selected.size || selected.has(id));
      const rows=options.map(({key,label,cost})=>{
        const row=inputs.get(key).parentElement;
        row.firstElementChild.dir='auto';
        const amount=el('span'), number=el('bdi',api.fmtNum(cost));
        amount.className='settings-campaign-cost';
        number.dir='ltr'; amount.append(number,' تومان'); row.append(amount);
        return {row,term:api.searchKey(label+' '+key)};
      });
      function applySearch(){
        const query=api.searchKey(search.value);
        let found=false;
        for(const {row,term} of rows){
          row.hidden=!term.includes(query);
          if(!row.hidden) found=true;
        }
        list.scrollTop=0;
        empty.textContent=found ? '' : (query ? 'نتیجه‌ای پیدا نشد.' : 'کمپینی برای انتخاب وجود ندارد.');
      }
      search.addEventListener('input',applySearch);
      applySearch();
      const allChecked=()=>inputs.size>0 && [...inputs.values()].every(input=>input.checked);
      function updateAll(){
        all.textContent=allChecked() ? 'برداشتن همهٔ تیک‌ها' : slot.allLabel;
      }
      all.disabled=!inputs.size;
      all.onclick=()=>{
        const checked=!allChecked();
        inputs.forEach(input=>input.checked=checked);
        updateAll();
      };
      list.addEventListener('change',updateAll);
      updateAll();
      picks.set(key,inputs);
    }
    const kpis=group('کارت‌های شاخص');
    const visible=checks(kpis,(p.settingsCards||[]).map(([k,v])=>[k,v]),id=>!cfg.hiddenCards?.includes(id));
    const fieldOptions=[...catalog(p)];
    const sources=group('ستون‌های جدول داده‌های منبع');
    const fields=checks(sources,fieldOptions,id=>cfg.columns?.includes(id));
    const parts=group('بخش‌ها و ستون‌های جدول‌ها');
    const layoutChecks=checks(parts,layoutItems(p).map(i=>[i.key,i.label]),id=>!cfg.hiddenLayout?.includes(id));
    const metrics=group('شاخص‌های شیت و فرمول‌های سفارشی');
    metrics.append(el('p','ستون عددی را برای جمع انتخاب کنید یا دو مجموع را با هم محاسبه کنید. مثلاً هزینه ÷ سشن.'));
    const entries=[];
    const charts=group('سری‌های پیش‌فرض نمودار');
    const chartOptions=(p.settingsCards||[]).filter(c=>c[2]).map(([id,label])=>[id,label]);
    const chart=checks(charts,chartOptions,id=>(cfg.chart || p._chart?.defaults || []).includes(id));
    const tableParams=new Map(), sourceCards=new Map();
    function destination(box,map,id,label,checked){
      const input=el('input'); input.type='checkbox'; input.checked=checked;
      labeled(box,label,input); map.set(id,input); return input;
    }
    const tableBox=el('fieldset'); tableBox.append(el('legend','ستون‌های جدول کمپین‌ها')); parts.append(tableBox);
    for(const [id,input] of fields){
      const label=catalog(p).get(id);
      const card=destination(kpis,sourceCards,id,label,!!cfg.sourceCards?.includes(id));
      const table=destination(tableBox,tableParams,id,label,!!cfg.tableParams?.includes(id));
      input.onchange=()=>{ for(const dest of [card,table]) dest.parentElement.hidden=dest.disabled=!input.checked; };
      input.onchange();
    }
    function metricRow(m){
      const row=el('fieldset'), name=el('input'); name.required=true; name.maxLength=96; name.value=m?.name||'';
      labeled(row,'نام شاخص',name);
      const left=labeled(row,'ستون اول',select(fieldOptions,m?.left));
      const op=labeled(row,'محاسبه',select([['','جمع ستون'],['/','÷'],['*','×'],['+','+'],['-','−']],m?.op||''));
      const right=labeled(row,'ستون دوم',select(fieldOptions,m?.right));
      op.onchange=()=>right.parentElement.hidden=!op.value; op.onchange();
      const id=m?.id || 'custom-'+crypto.randomUUID();
      const card=destination(kpis,visible,id,m?.name || 'شاخص جدید',!cfg.hiddenCards?.includes(id));
      const table=destination(tableBox,tableParams,id,m?.name || 'شاخص جدید',!!cfg.tableParams?.includes(id));
      const plot=el('input'); plot.type='checkbox'; plot.checked=cfg.chart?.includes(id) || false;
      labeled(charts,name.value || 'شاخص جدید',plot); chart.set(id,plot);
      name.oninput=()=>{
        const label=name.value || 'شاخص جدید';
        for(const dest of [plot,card,table]){
          dest.parentNode.firstChild.textContent=label;
          dest.setAttribute('aria-label',label);
        }
      };
      const remove=el('button','حذف شاخص'); remove.type='button';
      remove.onclick=()=>{
        row.remove();
        for(const dest of [plot,card,table]) dest.parentNode.remove();
        chart.delete(id);
        visible.delete(id);
        tableParams.delete(id);
      };
      row.append(remove); metrics.append(row);
      entries.push({row,name,left,op,right,id});
    }
    for(const m of cfg.metrics||[]) metricRow(m);
    const add=el('button','افزودن شاخص'); add.type='button'; add.onclick=()=>metricRow(); add.disabled=!fieldOptions.length; metrics.append(add);
    const footer=el('footer'), msg=el('p',storageError); msg.setAttribute('role','status');
    const submit=el('button','ذخیره'), cancel=el('button','انصراف'), reset=el('button','بازگردانی پیش‌فرض اولیه');
    submit.type='submit'; cancel.type=reset.type='button'; cancel.onclick=()=>dialog.close();
    footer.append(submit,cancel,reset); form.append(msg,footer);
    async function persist(value){
      if(storageError) return;
      for(const b of footer.children) b.disabled=true;
      try{
        const changed=JSON.stringify(matching(p,cfg) ?? null)!==JSON.stringify(matching(p,value) ?? null);
        await save(p,value);
        if(changed) await rematch(p);
        const state=api.projectState[p.id];
        delete state.chartPicks;
        for(const slot of api.filterSlots(p)){
          const keys=value?.filters?.[slot.stateKey] ?? (slot.key==='main'?(p.defaultCampaigns||[]).map(api.normCampaign):[]);
          const available=new Set(slot.universe().map(o=>o.key));
          const kept=keys.filter(k=>available.has(k));
          state[slot.stateKey]=kept.length ? new Set(kept) : 'ALL';
        }
        if(Array.isArray(value?.chart)) state.chartPicks=value.chart.slice();
        if(changed) api.renderCampaignDropdown(p);
        if(p.ownDateFilter) applyDate(p); else api.updateSection(p);
        dialog.close();
      }catch(e){ msg.textContent=e.message; }
      finally{for(const b of footer.children) b.disabled=false;}
    }
    reset.onclick=()=>{if(confirm('تنظیمات همین بخش به حالت اولیه برگردد؟')) persist(null);};
    form.onsubmit=e=>{
      e.preventDefault();
      if(preset.value==='Custom' && from.value>to.value){msg.textContent='تاریخ پایان باید بعد از تاریخ شروع یا برابر آن باشد.';return;}
      const chartIds=chosen(chart).filter(id=>!visible.has(id)||visible.get(id).checked);
      if(chartIds.length>4){msg.textContent='حداکثر چهار سری نمودار را انتخاب کنید.';return;}
      const formulas=entries.filter(r=>r.row.isConnected).map(r=>({
        id:r.id,name:r.name.value.trim(),left:r.left.value,op:r.op.value,right:r.op.value?r.right.value:null
      }));
      if(formulas.some(m=>!m.name)){msg.textContent='نام شاخص را وارد کنید.';return;}
      const problem=readMatch.validate?.();
      if(problem){msg.textContent=problem;msg.scrollIntoView({block:'nearest'});return;}
      persist({...(p.id==='line' && {lineDirectMatchVersion:1}),campaignMatch:readMatch(),preset:preset.value,range:preset.value==='Custom'?{from:from.value,to:to.value}:null,
        filters:Object.fromEntries([...picks].map(([k,inputs])=>{
          const keys=chosen(inputs);
          return [k,keys.length===inputs.size ? [] : keys];
        })),
        sourceCards:chosen(sourceCards).filter(k=>fields.get(k).checked),
        tableParams:chosen(tableParams).filter(k=>!fields.has(k)||fields.get(k).checked),
        hiddenCards:chosen(visible,false),hiddenLayout:[...(cfg.hiddenLayout||[]).filter(k=>!layoutChecks.has(k)),...chosen(layoutChecks,false)],
        metrics:formulas,columns:chosen(fields),chart:chartIds});
    };
    submit.disabled=reset.disabled=!!storageError;
    dialog.showModal();
  }
  return {load,matchRows,initialize,applyDate,layout,cards,campaignColumns};
}
