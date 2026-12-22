function createPanelCpa({fetchSheetCached,sectionRange,campaignFilter,todayStr,normDate,normCampaign,cellText,toNumber,fmtNum,toInputDate,copyableName,escapeHtml}){
// Independent of the billed cost and OS spend in the campaign overview.
async function loadPanelCpa(project){
  project.panelData = null;
  try {
    const [utm, publishers, items] = await Promise.all(
      ['CPA - Total UTM','CPA - Publishers','CPA - Items'].map(tab=>fetchSheetCached(project.spreadsheetId,tab))
    );
    project.panelData = {utm,publishers,items};
  } catch(error) {
    console.warn('Tabdeal CPA',error);
  }
}

function panelCpaRows(project, items){
  const data = project.panelData;
  const {from,to} = sectionRange(project);
  const selected = campaignFilter(project);
  const today = todayStr();
  const inRange = d=>d && d<today && (!from || d>=from) && (!to || d<=to);
  const dates = new Set(data.utm.map(r=>normDate(r.Date)).filter(inRange));
  const groups = new Map(), days = new Set(), campaigns = new Set();
  const total = {cost:0,kyc:0,register:0,hasCost:false};
  function group(label){
    const key = label.toLowerCase();
    if(!groups.has(key)) groups.set(key,{label,cost:0,kyc:0,register:0,hasCost:false});
    return groups.get(key);
  }
  for(const r of items ? data.items : data.publishers){
    const date = normDate(r.date), campaign = normCampaign(r.campaign);
    if(!dates.has(date) || !campaign || !selected(campaign)) continue;
    days.add(date);
    campaigns.add(date+'|'+campaign);
    const row = group(cellText(items ? r.ad_id : r.publisher) || 'نامشخص');
    if(items && r.ad_text) row.text = cellText(r.ad_text);
    row.cost += toNumber(r.cost);
    row.hasCost = true;
  }
  // Aggregate actions once, even when panel rows repeat. Keep delayed
  // conversions for ads or publishers without their own spend row.
  for(const r of data.utm){
    const date = normDate(r.Date), campaign = normCampaign(r['UTM Campaign']);
    if(!campaigns.has(date+'|'+campaign)) continue;
    const label = items ? cellText(r['UTM Term']).match(/(?:^|_)(\d+)$/)?.[1] : cellText(r['UTM Content']);
    const row = group(label || 'نامشخص');
    row.kyc += toNumber(r.KYC);
    row.register += toNumber(r.Register);
  }
  const rows = [...groups.values()].sort((a,b)=>b.cost-a.cost || b.kyc-a.kyc);
  for(const row of rows){
    total.cost += row.cost;
    total.kyc += row.kyc;
    total.register += row.register;
    total.hasCost ||= row.hasCost;
  }
  return {rows,total,days:[...days].sort()};
}

function renderPanelCpa(project){
  const el = document.getElementById('panelCpa-'+project.id);
  if(!el) return;
  el.innerHTML = [false,true].map(items=>{
    const title = items ? 'آیتم' : 'پابلیشر';
    const heading = '<div class="card"><div class="card-head"><h2>هزینه به ازای اکشن به تفکیک '+title+'</h2></div>';
    if(!project.panelData) return heading+'<div class="deep-empty">دریافت داده‌های تفکیکی ناموفق بود.</div></div>';
    const {rows,total,days} = panelCpaRows(project,items);
    if(!rows.length) return heading+'<div class="deep-empty">برای کمپین و بازهٔ انتخابی، دادهٔ مشترک پنل و UTM موجود نیست.</div></div>';
    const cells = r=>{
      const cpa = n=>fmtNum(r.hasCost && n>0 ? r.cost/n : null);
      return `<td>${fmtNum(r.hasCost ? r.cost : null)}</td><td>${fmtNum(r.kyc)}</td><td>${cpa(r.kyc)}</td>
        <td>${fmtNum(r.register)}</td><td>${cpa(r.register)}</td>`;
    };
    return heading+`<div class="deep-subtext">فقط روزهای مشترک پنل و UTM برای کمپین‌های پنل محاسبه شده‌اند. تعداد روزها ${fmtNum(days.length)}، آخرین روز <bdi dir="ltr">${toInputDate(days.at(-1))}</bdi> · مبالغ به تومان</div>
      <div class="cpa-table-wrap"><table class="cpa-table">
      <thead><tr><th>${items?'شناسه آیتم':'پابلیشر'}</th>${items?'<th>متن آیتم</th>':''}
      <th>هزینه پنل</th><th>KYC</th><th>هزینه هر KYC</th><th>ثبت‌نام</th><th>هزینه هر ثبت‌نام</th></tr></thead>
      <tbody>${rows.map(r=>`<tr><td class="campaign">${copyableName(r.label)}</td>${items?'<td>'+escapeHtml(r.text || '—')+'</td>':''}${cells(r)}</tr>`).join('')}</tbody>
      <tfoot><tr><td class="campaign">مجموع</td>${items?'<td></td>':''}${cells(total)}</tr></tfoot>
      </table></div></div>`;
  }).join('');
}

return {loadPanelCpa,renderPanelCpa};
}
