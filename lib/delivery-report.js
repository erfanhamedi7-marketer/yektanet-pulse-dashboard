// The appliance-city export supplies one publisher or creative per campaign and day.
const deliveryReports = {
  publishers: {tab:'Publishers - Total', summary:'پابلیشرها به تفکیک مدیوم', detail:'عملکرد پابلیشرهای اختصاصی'},
  items: {tab:'Items - Total', summary:'محتوا به تفکیک مدیوم', detail:'عملکرد محتوا به تفکیک متن و مدیوم'}
};

const deliveryMeasures = {impressions:'نمایش',clicks:'کلیک',ctr:'CTR',viewable_impressions:'نمایش قابل مشاهده',
  cost:'هزینه',cpc:'هزینه هر کلیک',sessions:'سشن',goal:'هدف',cost_per_goal:'هزینه هر هدف'};
const deliveryTotals = ['impressions','clicks','viewable_impressions','cost','sessions','goal'];
function deliveryColumns(s){
  return {name:s.type === 'publishers' ? 'نام پابلیشر' : 'متن تبلیغ',
    medium:'نوع کمپین', dedicated:'نوع نمایش‌دهنده', ...deliveryMeasures};
}
function selectedDeliveryColumns(s){
  const selected = s.deliveryColumns || ['name','medium','impressions','clicks','ctr'];
  return Object.keys(deliveryColumns(s)).filter(key => selected.includes(key));
}

function parseDeliveryRows(core, rows, kind){
  const publisher = kind === 'publishers';
  const headers = rows.headers || Object.keys(rows[0] || {});
  const fields = Object.fromEntries(headers.map(header => [String(header).trim().toLowerCase(), header]));
  const required = ['date','campaign','impressions','clicks', ...(publisher ? ['publisher'] : ['ad_text'])];
  const missing = required.filter(key => !Object.hasOwn(fields,key));
  if(missing.length) throw new Error('ستون پیدا نشد — ' + missing.join('، '));
  const flag = fields['نمایش‌دهنده اختصاصی'] ?? fields['نمایش دهنده اختصاصی'] ?? fields.is_dedicated ?? fields.dedicated;
  return rows.map(row => {
    const get = key => row[fields[key]];
    const [start,end] = String(get('date') || '').split('..');
    const name = String(get(publisher ? 'publisher' : 'ad_text') ?? '').trim();
    const status = String(row[flag] ?? '').trim().toLowerCase();
    const dedicated = /^(بله|اختصاصی|yes|true|1|۱)$/.test(status) ? true :
      /^(خیر|نه|غیراختصاصی|غیر اختصاصی|no|false|0|۰)$/.test(status) ? false : null;
    return {
      date:core.normDate(start), end:core.normDate(end || start), campaign:core.normCampaign(get('campaign')),
      name, id:String(get(publisher ? 'publisher_id' : 'ad_id') ?? '').trim() || name, dedicated,
      medium:String(get('campaign_type') || get('medium') || '').trim(),
      ...Object.fromEntries(deliveryTotals.map(key => [key,core.toNumber(get(key))]))
    };
  });
}
function summarizeDelivery(rows, publisher, mediumFor, detailFilter){
  const ids = new Set(), dedicated = new Set(), mediums = new Map(), details = new Map();
  for(const row of rows){
    const id = row.id || (publisher ? row.name : '');
    const medium = mediumFor(row) || 'نامشخص';
    if(id && (!publisher || row.impressions > 0)){
      ids.add(id);
      if(!mediums.has(medium)) mediums.set(medium,new Set());
      mediums.get(medium).add(id);
    }
    if(publisher && row.dedicated && id) dedicated.add(id);
    if((publisher && !id) || (detailFilter && row.dedicated !== true)) continue;
    if(publisher && row.dedicated && /(?:^com\.|\.com\b)/i.test(row.name)) continue;
    const key = JSON.stringify([publisher ? id : row.name,medium,row.dedicated]);
    if(!details.has(key)) details.set(key,{key,name:row.name || (publisher ? id : 'بدون متن'),medium,dedicated:row.dedicated});
    const result = details.get(key);
    for(const field of deliveryTotals) result[field] = (result[field] || 0) + row[field];
  }
  return {count:ids.size, dedicated:dedicated.size,
    mediums:Array.from(mediums,([name,set]) => [name,set.size]).sort((a,b) => b[1]-a[1]),
    details:Array.from(details.values()).sort((a,b) => b.impressions-a.impressions || b.clicks-a.clicks)};
}
