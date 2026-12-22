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
        subtitle:'Wallgold - Web × Yektanet - Web',refSheet:'Wallgold - Web',refCampaignCol:'Medium',
        costPerMetrics:[{...metric('Session','سشن'),fromCost:true}]
      })});
    if(group==='tabdeal') pages.push({...base,id:'tabdeal-cpa',title:'تبدیل — اکشنی',partTitle:'اکشنی',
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
  const panelMetric = (col,label)=>({col,label,fromCost:true,campaignTable:true,countCard:true,noRate:true});
  return {
    id:'line',title:'لاین',subtitle:'Looker × Yektanet',logo:'/line-logo.png',
    spreadsheetId:'1o0u_q49MhuX1_LRs5U7jueeQ-NTOgiXQ0n54W0nORXM',
    refSheet:'Looker',refCampaignCol:'Session campaign',
    costSheet:'Yektanet',costCampaignCol:'UTM Campaign',
    conversionCol:'keyEvents:kyc_popup',conversionLabel:'KYC لوکر',cpaLabel:'هزینه به ازای KYC لوکر',
    showInstalls:true,installsCol:'Sessions',installsLabel:'سشن لوکر',
    impressionsCol:'Impressions',clicksCol:'Clicks',includeUnmatchedCost:true,
    ownDateFilter:true,defaultRangeDays:30,hideSegmentAnalysis:true,
    costPerMetrics:[panelMetric('Session','سشن یکتانت'),panelMetric('KYC','KYC یکتانت'),panelMetric('Purchase','خرید یکتانت')],
    theme:{accent:'#B06338',ink:'#713A1C',accent2:'#217357',accentSoft:'rgba(195,122,80,0.15)'}
  };
}
