const el = id => document.getElementById(id);
const descriptions = {
  coverage: "Share of supplied booth sections with an LGD village code that joins to a boundary. Grey constituencies have no section rows in the lookup.",
  left_off: "Share of people on the ASDD lists among those left off plus those on the draft roll. The source derives these figures from published lists.",
  deletions: "Number of deletions recorded in the final roll. Larger constituencies can have larger counts.",
  village: "Distinct booths with at least one section matched to this village. A booth serving several villages counts in each. Grey polygons have no matched section."
};
async function read(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Unable to load ' + path);
  return response.json();
}
function option(value, text) { return new Option(text, value); }
function legend(colors, labels) {
  el('legend').replaceChildren(...labels.map((label, i) => {
    const item = document.createElement('span'), swatch = document.createElement('i');
    swatch.style.background = colors[i]; item.append(swatch, label); return item;
  }));
}
let index, sequence = 0, selectVillageOnMap;
const villageMetrics = {
  booth_count: {cuts:[2,6], labels:['1 booth','2–5','6+'], text:descriptions.village},
  linked_sections: {cuts:[6,16], labels:['1–5 sections','6–15','16+'], text:'Number of roll locality sections linked to each village.'},
  linked_section_voters: {cuts:[1000,3000], labels:['Under 1,000','1,000–2,999','3,000+'], text:'Voters in linked locality sections only. Grey means no match or at least one unpublished section count.'}
};
const villageColors = ['#9dd7bd','#3c9f83','#00614e'];

async function render() {
  const request = ++sequence, key = el('layer').value;
  const village = key === 'village', district = el('district').value;
  const layer = index.layers.find(l => l.key === key);
  const url = village ? 'maps/' + index.districts[district] : 'maps/assembly/' + key + '.geojson';
  el('districtControl').hidden = !village;
  const metric = el('metric').value, scale = villageMetrics[metric];
  el('description').textContent = village ? scale.text : descriptions[key];
  el('status').textContent = 'Loading…';
  const {features} = await read(url);
  if (request !== sequence) return;
  el('download').href = url;
  el('placeLabel').textContent = village ? 'Inspect a village' : 'Inspect a constituency';
  const unit = layer?.unit || '';
  const cuts = layer?.cuts || [];
  legend(village ? [...villageColors,'#d8dadd'] : [...index.colors,'#d8dadd'],
    village ? [...scale.labels,'No data'] :
      [...cuts.map((n,i) => i ? cuts[i-1] + '–<' + n + unit : '<' + n + unit), cuts.at(-1) + unit + '+','No data']);
  const svg = el('chart'), paths = [], options = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let current = null;
  function select(i, openRecord = true) {
    current?.classList.remove('selected');
    current = paths[i];
    current?.classList.add('selected');
    el('place').value = String(i);
    const p = features[i]?.properties;
    if (openRecord && p) {
      if (village) showVillage(p.lgd, p.village);
      else chooseSeat(String(p.ac)).catch(error);
    }
    el('detail').textContent = !p ? '' : village ?
      (p.village || 'Unnamed village') + ' · LGD ' + (p.lgd || 'unavailable') + ' · ' +
      (p.booth_count ? p.booth_count + ' distinct booths' : 'No matched section') :
      p.name + ' · AC ' + p.ac + ' · ' + (p[key] == null ? 'No data' : p[key].toLocaleString() + unit) +
      (key === 'coverage' ? ' (' + p.mapped_sections + ' of ' + p.sections + ' sections)' : '');
  }
  for (const [i, feature] of features.entries()) {
    const p = feature.properties, g = feature.geometry;
    const polygons = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    // Local equirectangular display, standard parallel near the centre of Tamil Nadu.
    const d = polygons.flatMap(poly => poly.map(ring => ring.map(([lon,lat],j) => {
      const x = lon * Math.cos(11 * Math.PI / 180), y = -lat;
      minX = Math.min(x,minX); maxX = Math.max(x,maxX); minY = Math.min(y,minY); maxY = Math.max(y,maxY);
      return (j ? 'L' : 'M') + x.toFixed(5) + ' ' + y.toFixed(5);
    }).join('') + 'Z')).join('');
    const path = document.createElementNS('http://www.w3.org/2000/svg','path');
    path.setAttribute('d',d); path.setAttribute('fill', village ? (p[metric] == null ? '#d8dadd' : villageColors[scale.cuts.filter(n => p[metric] >= n).length]) : p.fill); path.setAttribute('fill-rule','evenodd');
    path.onclick = () => select(i); paths.push(path);
    options.push(option(i, village ? (p.village || 'Unnamed') + ' · ' + (p.lgd || 'No LGD') : p.name + ' · AC ' + p.ac));
  }
  const pad = Math.max(maxX-minX,maxY-minY)*0.04;
  svg.setAttribute('viewBox',[minX-pad,minY-pad,maxX-minX+2*pad,maxY-minY+2*pad].join(' '));
  svg.replaceChildren(...paths);
  el('place').replaceChildren(option('', 'Choose a place'), ...options.sort((a,b) => a.text.localeCompare(b.text)));
  selectVillageOnMap = code => {
    const i = features.findIndex(f => village && f.properties.lgd === code);
    if (i >= 0) select(i, false);
  };
  el('place').onchange = () => select(el('place').value);
  el('detail').textContent = '';
  el('status').textContent = village ? district + ' · ' + features.length + ' boundary features' : features.length + ' constituencies';
}
function error(e) { el('status').textContent = e.message; }
let catalog, villages, gps, districtRows, searchEntries, detailVersion = 0;
const fmt = n => n == null || n === '' ? '—' : Number(n).toLocaleString('en-IN');
function tag(name, text) {
  const node = document.createElement(name);
  if (text != null) node.textContent = text;
  return node;
}
function action(text, handler) {
  const node = tag('button', text);
  node.onclick = () => Promise.resolve(handler()).catch(error);
  return node;
}
function clearRecord() {
  ++detailVersion;
  el('record').replaceChildren();
  el('record').hidden = true;
}
function record(title, sub) {
  clearRecord();
  const panel = el('record');
  panel.hidden = false;
  panel.append(tag('h2', title), tag('p', sub));
  panel.scrollIntoView({block:'nearest'});
  return panel;
}
function details(parent, title) {
  const node = tag('details'); node.append(tag('summary',title)); parent.append(node);
  return node;
}
const fieldLabels = {lgd_village_code:'Village LGD',part:'List or source part',roll_part:'Roll part',
  pct_left_off:'Left off (%)',pct_notices:'Notices (%)',ac:'AC number',left_off:'Left off draft',voters:'Section voters'};
function label(key) {
  const name = key.replaceAll('_',' ');
  return fieldLabels[key] || name[0].toUpperCase() + name.slice(1);
}
function table(parent, rows, fields) {
  if (!rows.length) { parent.append(tag('p','No published rows.')); return; }
  const wrap = tag('div'); wrap.className = 'tablewrap';
  const t = tag('table'), head = t.createTHead().insertRow(), body = t.createTBody();
  for (const field of fields) head.append(tag('th',label(field)));
  for (const row of rows) {
    const tr = body.insertRow();
    for (const f of fields) tr.append(tag('td',row[f] || '—'));
  }
  wrap.append(t); parent.append(wrap);
}
function objectRow(name, values) {
  return Object.fromEntries(catalog.schemas[name].map((k,i) => [k,values[i]]));
}
function sourceTable(parent, title, name, rows) {
  if (!rows.length) return;
  const box = details(parent,title);
  box.addEventListener('toggle', () => {
    if (box.open && !box.querySelector('table')) table(box, rows, catalog.schemas[name]);
  });
}
let cachedAc, seatPromise;
function seatData(ac) {
  if (ac !== cachedAc) {
    cachedAc = ac;
    seatPromise = read('maps/local/ac-' + ac + '.json').then(tables =>
      Object.fromEntries(Object.entries(tables).map(([name,rows]) => [name,rows.map(r => objectRow(name,r))])))
      .catch(e => { if (cachedAc === ac) cachedAc = null; throw e; });
  }
  return seatPromise;
}
function showVillage(code, fallback) {
  const v = villages?.[code];
  const name = v?.name || fallback || 'Unnamed village';
  const panel = record(name, [v?.local, v?.district, code && 'Village LGD ' + code].filter(Boolean).join(' · '));
  if (!v) { panel.append(tag('p','The section lookup has no records linked to this polygon.')); return; }
  const links = Object.entries(v.links).flatMap(([ac,parts]) => parts.map(part => ({ac,part})));
  panel.append(tag('p',fmt(v.sections) + ' linked sections · ' + fmt(links.length) + ' booths · ' +
    (v.voters == null ? 'Voter subtotal unavailable because section counts are missing.' : fmt(v.voters) + ' voters in linked sections.')));
  if (!catalog.boundary_districts[code]) panel.append(tag('p','This village has records but no matching polygon.'));
  const sectionList = details(panel, 'Localities in this village · ' + fmt(v.sections) + ' sections');
  sectionList.addEventListener('toggle', async () => {
    if (!sectionList.open || sectionList.dataset.loaded) return;
    sectionList.dataset.loaded = 'true';
    try {
      const groups = await Promise.all(Object.keys(v.links).map(seatData));
      const rows = groups.flatMap(d => (d.booth_to_village || []).filter(r => r.lgd_village_code === code));
      table(sectionList,rows.map(r=>({...r,roll_booth:r.part})),['ac','roll_booth','section_no','locality','voters','match_method','match_score']);
    } catch (e) {
      delete sectionList.dataset.loaded;
      sectionList.append(tag('p', e.message));
    }
  });
  panel.append(tag('h3','Linked booths'));
  for (const {ac,part} of links) panel.append(action(catalog.seats[ac] + ' · Booth ' + part, () => showBooth(ac,part,code)));
  for (const gp of v.gps) {
    if (gps[gp]) {
      const p = objectRow('electors_by_panchayat',gps[gp]);
      panel.append(action('Panchayat · ' + p.gram_panchayat_name, () => showPanchayat(gp)));
    }
  }
}
function showPanchayat(code) {
  const row = objectRow('electors_by_panchayat',gps[code]);
  const panel = record(row.gram_panchayat_name, row.block + ' · ' + row.district + ' · Panchayat LGD ' + code);
  table(panel,[row],['booths','electors','additions','deletions','left_off','notices']);
  sourceTable(panel,'Panchayat counts and rates per 1,000','electors_by_panchayat',[row]);
  for (const [lgd,v] of Object.entries(villages)) {
    if (v.gps.includes(code)) panel.append(action(v.name + ' · ' + lgd, () => locateVillage(lgd)));
  }
}
function populateParts(ac,data) {
  el('seat').value = ac;
  const parts = new Set([...(data.electors_by_booth || []), ...(data.booth_to_village || [])].map(r=>r.part));
  for (const row of data.left_off_by_booth || []) if (row.roll_part) parts.add(row.roll_part);
  const unlinked = (data.left_off_by_booth || []).filter(r=>!r.roll_part);
  el('part').replaceChildren(option('','Choose a booth'),
    ...Array.from(parts).sort((a,b)=>Number(a)-Number(b)).map(p=>option(p,'Booth ' + p)),
    ...unlinked.map(r=>option('list-'+r.part,'ASDD list part ' + r.part + ' · no roll link')));
}
async function showBooth(ac,id,villageCode) {
  const ticket = ++detailVersion;
  const data = await seatData(ac);
  if (ticket !== detailVersion) return;
  populateParts(ac,data); el('part').value = id;
  const listOnly = id.startsWith('list-');
  const part = listOnly ? id.slice(5) : id;
  const panel = record((listOnly ? 'ASDD list part ' : 'Booth ') + part, catalog.seats[ac] + ' · AC ' + ac);
  if (villageCode) panel.append(action('Back to ' + villages[villageCode].name, () => locateVillage(villageCode)));
  if (listOnly) panel.append(tag('p','The source supplies no roll-booth crosswalk for this list part.'));
  else {
    const rolls = (data.electors_by_booth || []).filter(r=>r.part === part);
    panel.append(tag('h3','Whole-booth roll figures'));
    table(panel,rolls,['electors','additions','deletions','notices']);
  }
  const asdd = (data.left_off_by_booth || []).filter(r=>listOnly ? !r.roll_part && r.part === part : r.roll_part === part);
  panel.append(tag('h3','Left off the draft roll'));
  table(panel,asdd,['part','left_off','absent','shifted','dead','duplicate']);
  if (!listOnly) {
    const rows = (data.booth_to_village || []).filter(r=>r.part === part);
    panel.append(tag('h3','Locality sections'));
    const fields = ['section_no','locality','voters','village_name','lgd_village_code','match_method'];
    table(panel,rows,fields);
    sourceTable(panel,'All section fields, including panchayat and match score','booth_to_village',rows);
    for (const code of new Set(rows.map(r=>r.lgd_village_code).filter(Boolean))) {
      if (code !== villageCode) panel.append(action(villages[code].name, () => locateVillage(code)));
    }
  }
  panel.append(tag('p','A dash means the source left the value blank. Zero is shown explicitly.'),
    action('Constituency and district figures',()=>chooseSeat(ac)));
}
async function chooseSeat(ac) {
  if (!ac) { clearRecord(); el('part').replaceChildren(); return; }
  const ticket = ++detailVersion;
  const data = await seatData(ac);
  if (ticket !== detailVersion) return;
  populateParts(ac,data);
  const roll = data.electors_by_constituency[0];
  const panel = record(catalog.seats[ac], roll.district + ' · AC ' + ac);
  const picker = el('part').cloneNode(true); picker.removeAttribute('id'); picker.setAttribute('aria-label','Choose a booth');
  picker.onchange = () => picker.value && showBooth(ac,picker.value).catch(error);
  panel.append(picker);
  for (const [name,title] of Object.entries({
    electors_by_constituency:'Electoral roll totals',final_roll_deletions_by_code:'Final deletions by reason',
    left_off_by_age_sex_reason:'Draft omissions by age, sex and reason',last_election:'Last election',
    booth_numbering_check:'Booth numbering checks',booths_to_check:'Booths flagged in the source'
  })) sourceTable(panel,title,name,data[name] || []);
  if (districtRows[roll.district]) sourceTable(panel,'District totals · ' + roll.district,'electors_by_district',
    [objectRow('electors_by_district',districtRows[roll.district])]);
}
async function locateVillage(code) {
  const v = villages[code], district = catalog.boundary_districts[code] || v.district;
  el('layer').value = 'village';
  if (index.districts[district]) el('district').value = district;
  showVillage(code);
  const ticket = detailVersion;
  await render();
  if (ticket === detailVersion) selectVillageOnMap?.(code);
}
async function initLookup() {
  [catalog,villages,gps,districtRows] = await Promise.all(['catalog','villages','panchayats','districts'].map(k=>read('maps/local/'+k+'.json')));
  el('seat').append(option('','Choose a constituency'),...Object.entries(catalog.seats).map(([ac,name])=>option(ac, ac+' · '+name)));
  el('seat').onchange = ()=>chooseSeat(el('seat').value).catch(error);
  el('part').onchange = ()=>el('part').value && showBooth(el('seat').value,el('part').value).catch(error);
  searchEntries = [
    ...Object.entries(villages).map(([code,v])=>({code,name:v.name,local:v.local,district:v.district,type:'Village'})),
    ...Object.entries(gps).map(([code,values])=>{
      const p = objectRow('electors_by_panchayat',values);
      return {code,name:p.gram_panchayat_name,district:p.district,type:'Panchayat'};
    })
  ];
  const input = el('query'), results = el('results');
  input.oninput = () => {
    results.replaceChildren();
    const q = input.value.trim().toLocaleLowerCase();
    if (!q) return;
    const matches = searchEntries.filter(e => [e.code,e.name,e.local].some(v=>v?.toLocaleLowerCase().includes(q)))
      .sort((a,b)=>Number(b.code===q)-Number(a.code===q) || a.name.localeCompare(b.name));
    if (!matches.length) results.textContent = 'No matching village or panchayat. Try finding the booth by number.';
    for (const e of matches.slice(0,12)) {
      results.append(action(e.name+' · '+e.type+' '+e.code+' · '+e.district, async ()=>{
        results.replaceChildren(); input.value = e.name;
        if (e.type==='Village') await locateVillage(e.code);
        else showPanchayat(e.code);
      }));
    }
    if (matches.length>12) results.append(tag('small','Showing 12 of '+matches.length+' matches. Type more to narrow the list.'));
  };
}
try {
  index = await read('maps/index.json');
  el('layer').append(option('village','Village map'), ...index.layers.map(l => option(l.key,l.label)));
  el('district').append(...Object.keys(index.districts).sort().map(d => option(d,d)));
  el('layer').onchange = el('district').onchange = el('metric').onchange = () => {
    clearRecord();
    render().catch(error);
  };
  await Promise.all([render(), initLookup()]);
} catch(e) { error(e); }
