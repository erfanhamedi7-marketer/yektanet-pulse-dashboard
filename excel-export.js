(() => {
  const selector = '#resultsContent table, #resultsContent .chart-box canvas, #deck .s-table, #deck canvas[data-chart]';
  let loading;
  function library() {
    if (!loading) loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/lib/exceljs.min.js';
      script.onload = () => resolve(window.ExcelJS);
      script.onerror = () => { loading = null; reject(new Error('ExcelJS')); };
      document.head.append(script);
    });
    return loading;
  }

  function tableCell(cell) {
    const copy = cell.cloneNode(true);
    copy.querySelectorAll('.row-x,.card-grip,.hint').forEach(node => node.remove());
    const text = copy.textContent.trim();
    const number = text.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/[,٬\u200e\u200f]/g, '').replace('٫', '.').replace('−', '-');
    if (cell.tagName === 'TD' && cell.cellIndex > 0 && /^[+-]?\d+(\.\d+)?[٪%]?$/.test(number)) {
      if (/[٪%]$/.test(number)) return {value: Number(number.slice(0,-1))/100, percent:true};
      return {value:Number(number)};
    }
    return {value:text};
  }

  async function download(target) {
    const chart = target.tagName === 'CANVAS' && window.Chart?.getChart(target);
    const title = target.closest('.slide-item,.card')?.querySelector('.s-head h2,.card-head h2,.card-head h3')?.textContent.trim()
      || target.getAttribute('aria-label') || (chart ? 'نمودار' : 'جدول');
    let rows, picture;
    if (target.tagName === 'CANVAS') {
      if (!chart) throw new Error('chart');
      const series = chart.data.datasets.filter((_, i) => chart.isDatasetVisible(i));
      rows = [['دسته', ...series.map(s => s.label || title)],
        ...chart.data.labels.flatMap((label,i) => chart.getDataVisibility(i)
          ? [[label, ...series.map(s => s.data[i] ?? null)]] : [])].map(row => row.map(value => ({value})));
      picture = chart.toBase64Image();
    } else {
      rows = Array.from(target.rows).filter(r => r.getClientRects().length).map(row =>
        Array.from(row.cells).filter(c => c.getClientRects().length).flatMap(c =>
          [tableCell(c), ...Array(c.colSpan - 1).fill({value:null})]));
    }
    const {Workbook} = await library();
    const book = new Workbook();
    const sheet = book.addWorksheet('داده‌ها', {views:[{rightToLeft:true}]});
    rows.forEach((cells,i) => {
      const row = sheet.addRow(cells.map(c => c.value));
      cells.forEach((c,j) => { if (c.percent) row.getCell(j+1).numFmt = '0.##%'; });
      if (!i) row.font = {bold:true};
    });
    sheet.columns.forEach(col => { col.width = 25; });
    if (picture) sheet.addImage(book.addImage({base64:picture,extension:'png'}),
      {tl:{col:sheet.columnCount+1,row:0},ext:{width:720,height:Math.round(720*target.height/target.width)}});
    const bytes = await book.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([bytes], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = title.replace(/[\\/:*?"<>|]/g,'-').slice(0,100) + '.xlsx';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  const attached = new WeakSet();
  function attach(target) {
    if (attached.has(target)) return;
    attached.add(target);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = target.closest('#deck') ? 'btn sm' : 'preset-btn excel-download';
    button.textContent = 'خروجی اکسل';
    button.onclick = async () => {
      button.disabled = true;
      try { await download(target); }
      catch { alert('دریافت فایل اکسل انجام نشد. دوباره تلاش کنید.'); }
      finally { button.disabled = false; }
    };
    const toolbar = target.closest('.slide-item')?.querySelector('.slide-tools .grp');
    if (toolbar) toolbar.prepend(button);
    else (target.closest('.chart-box,.cpa-table-wrap') || target).before(button);
  }
  function scan(node) {
    if (node.nodeType !== 1) return;
    if (node.matches(selector)) attach(node);
    node.querySelectorAll(selector).forEach(attach);
  }
  new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(scan)))
    .observe(document.body, {childList:true, subtree:true});
  scan(document.body);
})();
