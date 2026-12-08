// The appliance-city export supplies one publisher or creative per campaign and day.
const deliveryReports = {
  publishers: {tab:'Publishers - Total', summary:'پابلیشرها به تفکیک مدیوم', detail:'عملکرد پابلیشرهای اختصاصی'},
  items: {tab:'Items - Total', summary:'محتوا به تفکیک مدیوم', detail:'عملکرد محتوا به تفکیک متن و مدیوم'}
};

const deliveryMeasures = {impressions:'نمایش',clicks:'کلیک',ctr:'CTR',viewable_impressions:'نمایش قابل مشاهده',
  cost:'هزینه',cpc:'هزینه هر کلیک',sessions:'سشن',goal:'هدف',cost_per_goal:'هزینه هر هدف'};
const deliveryTotals = ['impressions','clicks','viewable_impressions','cost','sessions','goal'];
function deliveryColumns(s){
  return {name:s.type === 'publishers' ? 'پابلیشر اختصاصی' : 'متن تبلیغ',
    ...(s.type === 'items' ? {medium:'مدیوم'} : {}), ...deliveryMeasures};
}
function selectedDeliveryColumns(s){
  const selected = s.deliveryColumns || ['name','medium','impressions','clicks','ctr'];
  return Object.keys(deliveryColumns(s)).filter(key => selected.includes(key));
}

async function loadDeliveryRows(core, workbook, kind){
  const rows = await core.fetchSheetData(workbook, deliveryReports[kind].tab);
  const publisher = kind === 'publishers';
  const required = ['date','campaign','campaign_type','impressions','clicks', ...(publisher
    ? ['publisher','publisher_id','medium','نمایش‌دهنده اختصاصی'] : ['ad_text','ad_id'])];
  const headers = rows.headers || Object.keys(rows[0] || {});
  const missing = required.filter(key => !headers.includes(key));
  if(missing.length) throw new Error('ستون پیدا نشد — ' + missing.join('، '));
  return rows.map(row => {
    const [start,end] = String(row.date || '').split('..');
    return {
      date:core.normDate(start), end:core.normDate(end || start), campaign:core.normCampaign(row.campaign),
      name:String((publisher ? row.publisher : row.ad_text) ?? '').trim(),
      id:String((publisher ? row.publisher_id : row.ad_id) ?? '').trim(),
      dedicated:publisher && String(row['نمایش‌دهنده اختصاصی']).trim() === 'بله',
      medium:String((publisher ? row.medium : row.campaign_type) || '').trim() || 'نامشخص',
      ...Object.fromEntries(deliveryTotals.map(key => [key,core.toNumber(row[key])]))
    };
  });
}

function summarizeDelivery(rows, publisher, mediumFor){
  const ids = new Set(), dedicated = new Set(), mediums = new Map(), details = new Map();
  for(const row of rows){
    const id = row.id || (publisher ? row.name : '');
    const medium = mediumFor(row) || 'نامشخص';
    if(id && (!publisher || row.impressions > 0)){
      ids.add(id);
      if(!mediums.has(medium)) mediums.set(medium,new Set());
      mediums.get(medium).add(id);
    }
    if(publisher && (!row.dedicated || !id)) continue;
    if(publisher){
      dedicated.add(id);
      if(/(?:^com\.|\.com\b)/i.test(row.name)) continue;
    }
    const key = publisher ? id : JSON.stringify([row.name,medium]);
    if(!details.has(key)) details.set(key,{name:row.name || (publisher ? id : 'بدون متن'),medium});
    const result = details.get(key);
    for(const field of deliveryTotals) result[field] = (result[field] || 0) + row[field];
  }
  return {count:ids.size, dedicated:dedicated.size,
    mediums:Array.from(mediums,([name,set]) => [name,set.size]).sort((a,b) => b[1]-a[1]),
    details:Array.from(details.values()).sort((a,b) => b.impressions-a.impressions || b.clicks-a.clicks)};
}
