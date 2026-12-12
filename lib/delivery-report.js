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

function deliveryBannerUrl(value){
  try{
    const url = new URL(String(value ?? '').trim());
    if(url.protocol === 'https:' && !url.username && !url.password) return url.href;
  }catch{}
  return '';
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
    const id = String(get(publisher ? 'publisher_id' : 'ad_id') ?? '').trim();
    const status = String(row[flag] ?? '').trim().toLowerCase();
    const dedicated = /^(بله|اختصاصی|yes|true|1|۱)$/.test(status) ? true :
      /^(خیر|نه|غیراختصاصی|غیر اختصاصی|no|false|0|۰)$/.test(status) ? false : null;
    return {
      date:core.normDate(start), end:core.normDate(end || start), campaign:core.normCampaign(get('campaign')),
      name, id:id || name, dedicated,
      medium:String(get('campaign_type') || get('medium') || '').trim(),
      ...(!publisher && {
        adId:id,
        bannerUrl:deliveryBannerUrl(get('banner_url')),
        thumbnailUrl:deliveryBannerUrl(get('banner_thumbnail_url'))
      }),
      ...Object.fromEntries(deliveryTotals.map(key => [key,core.toNumber(get(key))]))
    };
  });
}

// A period total and its daily detail can coexist in the same export.
function sumDeliveryTraffic(rows){
  const day = date => Date.UTC(+date.slice(0,4), +date.slice(4,6)-1, +date.slice(6,8));
  rows.sort((a,b) => (day(b.end) - day(b.date)) - (day(a.end) - day(a.date)) || b.end.localeCompare(a.end));
  const byCampaign = new Map();
  let clicks = 0, impressions = 0;
  for(const row of rows){
    if(!byCampaign.has(row.campaign)) byCampaign.set(row.campaign,[]);
    const spans = byCampaign.get(row.campaign);
    if(spans.some(span => span.date <= row.end && row.date <= span.end)) continue;
    spans.push(row);
    clicks += row.clicks;
    impressions += row.impressions;
  }
  return {clicks,impressions};
}

function rankDeliveryItems(rows, mediumFor, limit){
  const mediums = new Map();
  for(const row of rows){
    const id = row.adId || row.bannerUrl || row.thumbnailUrl || row.name;
    if(!id) continue;
    const medium = mediumFor(row);
    if(!medium) continue;
    if(!mediums.has(medium)) mediums.set(medium,new Map());
    const items = mediums.get(medium);
    if(!items.has(id)) items.set(id,[]);
    items.get(id).push(row);
  }
  return Array.from(mediums, ([medium,items]) => {
    const ranked = [];
    for(const [id,rows] of items){
      const {clicks,impressions} = sumDeliveryTraffic(rows);
      if(impressions <= 0) continue;
      rows.sort((a,b) => b.end.localeCompare(a.end));
      ranked.push({
        id, impressions, ctr:clicks / impressions,
        name:rows.find(row => row.name)?.name,
        imageUrl:rows.find(row => row.thumbnailUrl)?.thumbnailUrl ||
          rows.find(row => row.bannerUrl && !/\.html?(?:[?#]|$)/i.test(row.bannerUrl))?.bannerUrl
      });
    }
    ranked.sort((a,b) => b.ctr - a.ctr || b.impressions - a.impressions || a.id.localeCompare(b.id));
    return [medium,ranked.slice(0,limit)];
  }).filter(([,items]) => items.length).sort(([a],[b]) => a.localeCompare(b,'fa'));
}
const isPublisherDomain = name => /(?:^com\.|\.com\b)/i.test(name);
function rankDedicatedPublishers(rows){
  const byId = new Map();
  for(const row of rows){
    if(row.dedicated !== true || !row.id || isPublisherDomain(row.name)) continue;
    if(!byId.has(row.id)) byId.set(row.id,[]);
    byId.get(row.id).push(row);
  }
  const ranked = [];
  for(const [id,rows] of byId){
    const {clicks,impressions} = sumDeliveryTraffic(rows);
    if(impressions <= 0) continue;
    const name = rows.find(row => row.name)?.name || id;
    ranked.push({id,name,impressions,clicks,ctr:100 * clicks / impressions});
  }
  return ranked.sort((a,b) => b.ctr-a.ctr || b.impressions-a.impressions || a.name.localeCompare(b.name,'fa'));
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
    if(publisher && row.dedicated && isPublisherDomain(row.name)) continue;
    const key = JSON.stringify([publisher ? id : row.name,medium,row.dedicated]);
    if(!details.has(key)) details.set(key,{key,name:row.name || (publisher ? id : 'بدون متن'),medium,dedicated:row.dedicated});
    const result = details.get(key);
    for(const field of deliveryTotals) result[field] = (result[field] || 0) + row[field];
  }
  return {count:ids.size, dedicated:dedicated.size,
    mediums:Array.from(mediums,([name,set]) => [name,set.size]).sort((a,b) => b[1]-a[1]),
    details:Array.from(details.values()).sort((a,b) => b.impressions-a.impressions || b.clicks-a.clicks)};
}
