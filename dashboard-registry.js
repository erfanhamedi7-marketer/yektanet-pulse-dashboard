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
  // Keep legacy registry rows from overriding these built-in KYC sources.
  if (base?.id === 'line' || base?.id === 'wallgold-web') return project;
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
function prepareWallgoldWeb(refRows, costRows, {todayStr,normDate,normCampaign,cellText}){
  const names = new Map(), pairs = new Map(), daily = new Map();
  const today = todayStr();
  function record(map,key,name){
    // Ambiguous UTM pairs cannot identify a campaign on their own.
    if(!map.has(key) || map.get(key)===name) map.set(key,name);
    else map.set(key,null);
  }
  for(const r of costRows){
    const date = normDate(r.Date), name = normCampaign(r.Campaign);
    if(!date || date>=today || !name) continue;
    names.set(name,cellText(r.Campaign));
    const campaign = normCampaign(r['UTM Campaign']), medium = normCampaign(r['UTM Medium']);
    if(!campaign || !medium || campaign.includes(' + ') || medium.includes(' + ')) continue;
    const pair = JSON.stringify([campaign,medium]);
    record(pairs,pair,name);
    record(daily,date+pair,name);
  }
  function resolve(r){
    const campaign = normCampaign(r.Campaign), medium = normCampaign(r.Medium);
    const pair = JSON.stringify([campaign,medium]), key = normDate(r.Date)+pair;
    const match = daily.has(key) ? daily.get(key) : pairs.get(pair);
    const known = names.get(match) || names.get(campaign) || names.get(medium);
    if(known) return known;
    // Keep unmatched rows visible, including historical tracking codes.
    const label = campaign==='false' || /^\d+_\d+_\d+_yek_/.test(campaign)
      ? cellText(r.Medium) || cellText(r.Campaign) : cellText(r.Campaign) || cellText(r.Medium);
    return label || '(اقدام بدون کمپین)';
  }
  return {
    refs: refRows.map(r=>({...r, matchedCampaign:resolve(r)})),
    costs: costRows.map(r=>!cellText(r.Campaign) && r.Date ? {...r,Campaign:'(هزینه بدون کمپین)'} : r)
  };
}

// Shared by the dashboard, weekly report and slide data engine.
function wallgoldAndTabdealProjects(){
  const pages = [];
  for(const [group,groupTitle,spreadsheetId,logo,accent,ink] of [
    ['wallgold','وال‌گلد','1y3WSl-nQ8Jxyf3llin9vQ99OmoCNnU-3cKT50fhmTDQ','/wallgold-monogram.svg','#CF8C06','#805500'],
    ['tabdeal','تبدیل','1SNohtXlz3KuD0HHdsuwL5D0FjVd8ACTKpPfO0GiKSdM','/tabdeal-logo-light.svg','#F0B90B','#715400']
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
        prepareWebRows:prepareWallgoldWeb,refCampaignCol:'matchedCampaign',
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
    id:'line',title:'لاین',subtitle:'Yektanet',logo:'/line-logo.png',
    spreadsheetId:'1o0u_q49MhuX1_LRs5U7jueeQ-NTOgiXQ0n54W0nORXM',
    refSheet:'Yektanet',costSheet:'Yektanet',
    conversionCol:'KYC',conversionLabel:'KYC یکتانت',cpaLabel:'هزینه به ازای KYC یکتانت',
    installsCol:'Session',messageSessionCost:true,
    impressionsCol:'Impressions',clicksCol:'Clicks',includeUnmatchedCost:true,
    ownDateFilter:true,defaultRangeDays:30,hideSegmentAnalysis:true,
    costPerMetrics:[
      {col:'Session',label:'سشن یکتانت',campaignTable:true,countCard:true,noRate:true},
      {col:'Purchase',label:'خرید یکتانت',campaignTable:true,countCard:true,noRate:true,inMessage:true}
    ],
    theme:{accent:'#B06338',ink:'#713A1C',accent2:'#217357',accentSoft:'rgba(195,122,80,0.15)'}
  };
}

function sernaProject(){
  return {
    id:'serna',title:'سرنا',subtitle:'Yektanet',logo:'/serna-logo.jpeg',
    spreadsheetId:'1FSfR1C2Wi1_TzG0e7Je97x-4jwxOL283El1AeJJlYcM',
    refSheet:'Yektanet',costSheet:'Yektanet',ownDateFilter:true,defaultRangeDays:30,
    conversionCol:'Lead',conversionLabel:'ثبت‌نام',cpaLabel:'هزینه به ازای ثبت‌نام',
    impressionsCol:'Impressions',clicksCol:'Clicks',hideSegmentAnalysis:true,
    includeUnmatchedCost:true,
    theme:{accent:'#047958',ink:'#052B24',accent2:'#B56013',accentSoft:'rgba(0,211,149,0.15)'}
  };
}
