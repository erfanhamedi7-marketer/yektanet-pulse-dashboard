const validPageKey = key => typeof key === 'string' && /^[a-zA-Z0-9_-]+$/.test(key)
  && !(key in Object.prototype) && key !== 'prototype';

function pageFromRow(row,builtins) {
  const [id,,title,group,groupTitle,partTitle,spreadsheetId,refSheet,costSheet,conversionCol,conversionLabel] = row;
  if (!validPageKey(id) || (group && !validPageKey(group)) || !title || !/^[\w-]{20,}$/.test(spreadsheetId)) throw Error('شناسه، عنوان یا شناسهٔ شیت معتبر نیست');
  if ([title,groupTitle,partTitle,refSheet,costSheet,conversionCol,conversionLabel].some(v=>/[<>"]/.test(String(v||'')))) throw Error('مقدار نامعتبر');
  const base = builtins.find(p=>p.id===id);
  const project = {...(base || {ownDateFilter:true,theme:{accent:'#217357',ink:'#19543F',accent2:'#CF781D',accentSoft:'rgba(33,115,87,0.15)'}}),
    id,title,group,groupTitle,partTitle,spreadsheetId};
  if (base?.tabTitle === base?.title) project.tabTitle = title;
  // Keep legacy registry rows from overriding these built-in conversion sources.
  if (['talaeen-overview','talaeen-web','talaeen-cpa'].includes(base?.id)) return project;
  if (base?.id === 'line' || base?.id === 'wallgold-web' || base?.id === 'azkivam-web') return project;
  if (refSheet) project.refSheet = refSheet;
  if (costSheet) project.costSheet = costSheet;
  if (conversionCol) project.conversionCol = conversionCol;
  if (conversionLabel || conversionCol) project.conversionLabel = conversionLabel || conversionCol;
  if (project.kind === 'budget' ? !project.budgetSheet || !project.blendSheet : !project.refSheet || !project.costSheet) throw Error('نام تب منبع خالی است');
  return project;
}

async function loadDashboardPages(projects,builtins,excluded=[]) {
  const issues = [], configured = [], seen = new Set();
  try {
    const response = await fetch('/api/store?dashboard=1',{cache:'no-store'});
    if (!response.ok) throw Error(String(response.status));
    const {pages} = await response.json();
    for (const row of pages) {
      if (!row[0] || String(row[1]).toLowerCase()==='false' || excluded.includes(row[0])) continue;
      try {
        const project = pageFromRow(row,builtins);
        if (seen.has(project.id)) throw Error('شناسهٔ تکراری');
        seen.add(project.id);
        configured.push(project);
      } catch (error) { issues.push(row[0]+' — '+error.message); }
    }
  } catch (error) { issues.push('خواندن فهرست مشتری‌ها ممکن نشد — '+error.message); }
  projects.splice(0,projects.length,...configured);
  if (issues.length) {
    const warning = document.createElement('div');
    warning.className = 'settings-warning';
    warning.textContent = issues.join('، ');
    document.body.prepend(warning);
  }
}
if (typeof module !== 'undefined') module.exports = {pageFromRow,loadDashboardPages};

function taraBlackFridaySection(tara){
  const sheet = 'Yandex - Pivot (Values)';
  return {
    id: 'tara-black-friday',
    group: tara.group,
    groupTitle: tara.groupTitle,
    title: 'تارا - بلک فرایدی',
    partTitle: 'تارا - بلک فرایدی',
    subtitle: sheet,
    logo: tara.logo,
    theme: tara.theme,
    spreadsheetId: '1OJcJVwBH2qBftWC9W1ddVgnPXfRuQdzYjYWbGWPqv5Q',
    refSheet: sheet,
    costSheet: sheet,
    campaignTypeSource: tara.id,
    conversionCol: 'Sessions',
    conversionLabel: 'سشن یاندکس',
    cpaLabel: 'هزینه به ازای سشن یاندکس',
    costExtraCols: [{col: 'Sessions (Yektanet)', label: 'سشن یکتانت'}],
    impressionsCol: 'Impression',
    clicksCol: 'Click',
    hideSegmentAnalysis: true,
    ownDateFilter: true,
    defaultRangeDays: 30
  };
}

// Resolve each event row once before the normal date/campaign aggregation.
// A generic medium (e.g. push) can itself be another paid campaign.
const matchedCampaign = Symbol('matchedCampaign');
function campaignResolver(costRows, rule, {todayStr,normDate,normCampaign,cellText}){
  const names = new Map(), pairs = new Map(), daily = new Map();
  const today = todayStr();
  function record(map,key,name){
    if(!map.has(key)) map.set(key,name);
    else if(map.get(key)!==name) map.set(key,null);
  }
  for(const r of costRows){
    const date = normDate(r.Date), name = normCampaign(r[rule.cost]);
    if(!date || date>=today || !name) continue;
    names.set(name,cellText(r[rule.cost]));
    if(!rule.pair1 || !rule.pair2) continue;
    const a = normCampaign(r[rule.pair1]), b = normCampaign(r[rule.pair2]);
    if(!a || !b || a.includes(' + ') || b.includes(' + ')) continue;
    const pair = JSON.stringify([a,b]);
    record(pairs,pair,name);
    record(daily,date+pair,name);
  }
  return function resolve(r){
    const a = normCampaign(r[rule.first]), b = rule.second && normCampaign(r[rule.second]);
    if(a && b && pairs.size){
      const pair = JSON.stringify([a,b]), key = normDate(r.Date)+pair;
      const match = daily.has(key) ? daily.get(key) : pairs.get(pair);
      if(match) return names.get(match);
    }
    return names.get(a) || names.get(b);
  };
}

// Shared by the dashboard, weekly report and slide data engine.
function utmCampaignMatch(first,second){
  return {first,second,cost:'Campaign',pair1:'UTM Campaign',pair2:'UTM Medium',keep:true};
}

function wallgoldAndTabdealProjects(){
  const pages = [];
  for(const [group,groupTitle,spreadsheetId,logo,accent,ink] of [
    ['wallgold','وال‌گلد','1y3WSl-nQ8Jxyf3llin9vQ99OmoCNnU-3cKT50fhmTDQ','./wallgold-monogram.svg','#CF8C06','#805500'],
    ['tabdeal','تبدیل','1SNohtXlz3KuD0HHdsuwL5D0FjVd8ACTKpPfO0GiKSdM','./tabdeal-logo-light.svg','#F0B90B','#715400']
  ]){
    const base = {group,groupTitle,spreadsheetId,logo,ownDateFilter:true,defaultRangeDays:30,
      theme:{accent,ink,accent2:'#217357',accentSoft:'rgba(214,157,6,0.15)'},
      impressionsCol:'Impressions',clicksCol:'Clicks',includeUnmatchedCost:true,
      conversionCol:'KYC',conversionLabel:'KYC',cpaLabel:'هزینه به ازای KYC'};
    const metric = (col,label)=>({col,label,campaignTable:true,countCard:true,noRate:true});
    pages.push({...base,id:group+'-app',title:groupTitle+' — اپ',partTitle:'اپ',
      subtitle:'Adtrace × Yektanet - App',refSheet:'Adtrace',costSheet:'Yektanet - App',
      showInstalls:true,installsCol:'Installs',installsLabel:'نصب',
      ...(group==='wallgold' ? {costPerMetrics:[metric('First Trade','اولین معامله')]}
        : {conversionCol:'Register',conversionLabel:'ثبت‌نام',cpaLabel:'هزینه به ازای ثبت‌نام'})},
    {...base,id:group+'-web',title:groupTitle+' — وب',partTitle:'وب',
      subtitle:'Yektanet - Web',refSheet:'Yektanet - Web',costSheet:'Yektanet - Web',
      hideSegmentAnalysis:true,costPerMetrics:[metric('Session','سشن')],
      ...(group==='wallgold' && {
        subtitle:'Wallgold - Web × Yektanet - Web',refSheet:'Wallgold - Web',
        campaignMatch:utmCampaignMatch('Campaign','Medium'),
        costPerMetrics:[{...metric('Session','سشن'),fromCost:true},
          {...metric('KYC (Panel)','KYC پنل'),fromCost:true},
          metric('Signups','ثبت‌نام'),metric('First Trades','اولین معامله')]
      })});
    if(group==='tabdeal') pages.push({...base,id:'tabdeal-cpa',panelCpa:true,title:'تبدیل — اکشنی',partTitle:'اکشنی',
      subtitle:'Tabdeal - CPA Data — هزینه واقعی برابر مجموع Cost Panel و Cost OS است. سود از کسر هزینه واقعی از Cost به دست می‌آید.',
      refSheet:'Tabdeal - CPA Data',costSheet:'Tabdeal - CPA Data',
      refCampaignCol:'UTM Campaign',costCampaignCol:'UTM Campaign',hideSegmentAnalysis:true,
      costPerMetrics:[metric('Register','ثبت‌نام')],costLabel:'هزینه واقعی',
      costCol:'Real Cost',billedCol:'Cost',costComponents:['Cost Panel','Cost OS']});
  }
  return pages;
}

function poolinoProject(){
  return {
    id:'poolino',title:'پولینو',subtitle:'Yektanet',
    spreadsheetId:'1PPmNvVTyUenqBIN7rzWPb-ylvOig-utWTaI3sVjxMrQ',
    refSheet:'Yektanet',costSheet:'Yektanet',ownDateFilter:true,defaultRangeDays:30,
    conversionCol:'Lead',conversionLabel:'لید',cpaLabel:'هزینه به ازای لید',
    impressionsCol:'Impressions',clicksCol:'Clicks',hideSegmentAnalysis:true,
    includeUnmatchedCost:true,
    costPerMetrics:[{col:'Session',label:'سشن',campaignTable:true,countCard:true,noRate:true}],
    theme:{accent:'#217357',ink:'#19543F',accent2:'#CF781D',accentSoft:'rgba(33,115,87,0.15)'}
  };
}

function lineProject(){
  return {
    id:'line',title:'لاین',subtitle:'Looker × Yektanet',logo:'./line-logo.png',
    spreadsheetId:'1o0u_q49MhuX1_LRs5U7jueeQ-NTOgiXQ0n54W0nORXM',
    refSheet:'Looker',refCampaignCol:'Session campaign',costSheet:'Yektanet',
    campaignMatch:{first:'Session campaign',second:'Session Medium',cost:'Campaign',keep:true},
    refRowMap:r => Object.hasOwn(r,'KYC') ? r : {...r,KYC:r['keyEvents:kyc_popup']},
    conversionCol:'KYC',conversionLabel:'KYC لوکر',cpaLabel:'هزینه به ازای KYC لوکر',
    costSessionCol:'Session',messageSessionCost:true,
    impressionsCol:'Impressions',clicksCol:'Clicks',includeUnmatchedCost:true,
    ownDateFilter:true,defaultRangeDays:30,hideSegmentAnalysis:true,
    costPerMetrics:[
      {col:'Session',fromCost:true,label:'سشن یکتانت',campaignTable:true,countCard:true,noRate:true},
      {col:'Purchase',fromCost:true,label:'خرید یکتانت',campaignTable:true,countCard:true,noRate:true,inMessage:true}
    ],
    theme:{accent:'#B06338',ink:'#713A1C',accent2:'#217357',accentSoft:'rgba(195,122,80,0.15)'}
  };
}

function sernaProject(){
  return {
    id:'serna',title:'سرنا',subtitle:'Yektanet',logo:'./serna-logo.jpeg',
    spreadsheetId:'1FSfR1C2Wi1_TzG0e7Je97x-4jwxOL283El1AeJJlYcM',
    refSheet:'Yektanet',costSheet:'Yektanet',ownDateFilter:true,defaultRangeDays:30,
    conversionCol:'Lead',conversionLabel:'ثبت‌نام',cpaLabel:'هزینه به ازای ثبت‌نام',
    impressionsCol:'Impressions',clicksCol:'Clicks',hideSegmentAnalysis:true,
    includeUnmatchedCost:true,
    theme:{accent:'#047958',ink:'#052B24',accent2:'#B56013',accentSoft:'rgba(0,211,149,0.15)'}
  };
}

function azkivamCreditRateCard(joined, daily, prev, withDays, fmtNum, deltaOf){
  const label = 'درصد افزایش اعتبار به اطلاعات عمومی';
  const rate = (credit, info) => info > 0 ? 100 * credit / info : null;
  function periodRate(rows){
    let credit = 0, info = 0;
    for(const {extras} of rows){
      credit += extras['Credit Increased'] || 0;
      info += extras['General Info'] || 0;
    }
    return rate(credit, info);
  }
  const value = periodRate(joined);
  const series = daily.dates.map(date=>{
    const {extras} = daily.byDate[date];
    return rate(extras['Credit Increased'] || 0, extras['General Info']);
  });
  return {label, value:value === null ? '—' : fmtNum(value,2)+'٪', series,
    metric:{id:'credit-rate',label,data:series,percent:true},
    delta:prev ? withDays(deltaOf(value,periodRate(prev.rows),'up')) : null};
}

function azkivamProjects(){
  const base={logo:'./azkivam-logo.png',logoWide:true,group:'azkivam',groupTitle:'ازکی وام',spreadsheetId:'1fwSt6REkBos43znlHyUKupc3C5uKniX_ivOyn8ElaB0',
    ownDateFilter:true,defaultRangeDays:30,includeUnmatchedCost:true,
    impressionsCol:'Impressions',clicksCol:'Clicks',conversionCol:'Signup',
    conversionLabel:'ثبت‌نام',cpaLabel:'هزینه به ازای ثبت‌نام',
    theme:{accent:'#4D40FE',ink:'#30269C',accent2:'#796CFF',accentSoft:'rgba(77,64,254,0.15)'}};
  return [
    {...base,id:'azkivam-app',title:'ازکی وام — اپ',partTitle:'اپ',refSheet:'Adtrace',
      costSheet:'Yektanet - App',showInstalls:true,installsCol:'Installs',installsLabel:'نصب',
      costPerMetrics:[{col:'General Info',label:'اطلاعات عمومی',campaignTable:true,countCard:true,noRate:true},
      {col:'Credit Increased',label:'افزایش اعتبار',campaignTable:true,countCard:true,noRate:true}]},
    {...base,id:'azkivam-web',title:'ازکی وام — وب',partTitle:'وب',refSheet:'Looker Data',
      conversionCol:'Sign-up',costSheet:'Yektanet - Web',hideSegmentAnalysis:true,
      costPerMetrics:[{col:'Session',fromCost:true,label:'سشن',campaignTable:true,countCard:true,noRate:true},
      {col:'Lead',fromCost:true,label:'لید',campaignTable:true,countCard:true,noRate:true},
      {col:'Request',label:'درخواست',campaignTable:true,countCard:true,noRate:true}]}
  ];
}

// Campaign keys are normalized before filtering. CPI spend can precede Adtrace.
function talaeenAppCampaign(key, ctx) {
  return key.includes('cpi') || ctx.refCampaigns.Adtrace.has(key);
}

// Keep the metric names used by saved Talaeen slides and campaign matching.
function talaeenWebRow(r) {
  return {
    Date:r['تاریخ ثبت نام'], Source:r.utm_source, Medium:r.utm_medium,
    Campaign:r.utm_campaign, Term:r.utm_term, Content:r.utm_content,
    Register:r.total_registered_users, KYC:r.total_kyc_users
  };
}

function snappDoctorProject(theme){
  return {
    id:'snappdoctor',group:'snapp',groupTitle:'اسنپ',partTitle:'اسنپ دکتر',title:'اسنپ دکتر',
    subtitle:'Snapp Doctor Clinic · Looker × Yektanet',logo:'./snapp-logo.svg',theme,
    spreadsheetId:'1D7lbj9Ec8RH0hug5xjaouTE4eCJ7P74YCPjyon5R4Rg',refSheet:'Blend Data',costSheet:'Blend Data',
    ownDateFilter:true,defaultRangeDays:30,hideSegmentAnalysis:true,includeUnmatchedCost:true,
    conversionCol:'Sessions',conversionLabel:'سشن',cpaLabel:'هزینه واقعی هر سشن',
    impressionsCol:'Impression',clicksCol:'Click',
    costCol:'Cost R',costLabel:'هزینه واقعی یکتانت',billedCol:'Cost'
  };
}
