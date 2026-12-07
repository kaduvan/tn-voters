const el = id => document.getElementById(id);
const descriptions = {
  coverage: "Share of supplied booth sections linked to a primary LGD/BharatMaps boundary. Grey constituencies have no section rows in the lookup.",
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
  booth_electors: {cuts:[1000,3000], labels:['Under 1,000','1,000–2,999','3,000+'], text:'Final electors in booths whose supplied locality rows all carry this village ID. Grey means no qualifying booth or a missing elector count.'},
  booth_count: {cuts:[2,6], labels:['1 booth','2–5','6+'], text:descriptions.village},
  linked_sections: {cuts:[6,16], labels:['1–5 sections','6–15','16+'], text:'Number of roll locality sections linked to each village.'},
  linked_section_voters: {cuts:[1000,3000], labels:['Under 1,000','1,000–2,999','3,000+'], text:'Sum of printed voter counts on linked rows. Repeated section numbers can count people more than once. Grey means no match or a missing count.'}
};
const villageColors = ['#9dd7bd','#3c9f83','#00614e'];

const stateColors = ['#d9e4c3','#a6c298','#76a785','#417f6b','#215b51'];
const stateCuts = [20,40,60,80];
let activeSubdistrict='', cachedDistrictMap;
const rollDistricts = {Kanchipuram:'Kancheepuram',Tuticorin:'Thoothukudi',Villupuram:'Viluppuram'};
const boothScale = {label:'Roll booths per constituency',cuts:[250,300,350,400],unit:''};
let assemblyMap, overlapIndex, cachedGeography, localView;
let stateFrame, lookupReady;
let anchorShape, districtsGeo, mapFrame, camera, zoomTarget, suppressClick = false;
const sx = Math.cos(11 * Math.PI / 180);
function stats(parent, entries) {
  const row = tag('div'); row.className = 'stats';
  for (const [value,name] of entries) {
    const cell = tag('div'); cell.className='stat'; cell.append(tag('b',value),tag('span',name)); row.append(cell);
  }
  parent.append(row);
}
function compact(n) {
  return n >= 10000000 ? (n/10000000).toFixed(2)+' cr' : n >= 100000 ? (n/100000).toFixed(1)+' L' : fmt(n);
}
function rankList(parent,title,items,unit) {
  if (!items.length) return;
  parent.append(tag('h3',title));
  for (const {name,value,go} of items.slice(0,5)) {
    const btn=action('',go); btn.className='rank';
    const nameNode=tag('span',name); nameNode.className='grow';
    const bar=tag('span'); bar.className='bar'; bar.style.width=(44*value/items[0].value)+'px';
    btn.append(nameNode,bar,tag('b',compact(value)+' '+unit),tag('span','›')); parent.append(btn);
  }
}
function navigate(layer,district,subdistrict='') {
  clearRecord();
  activeSubdistrict=layer==='village'?subdistrict:'';
  el('layer').value=layer;
  if (district) el('district').value=district;
  el('tools').open=false; el('popup').hidden=!['village','constituencies'].includes(layer);
  el('popup').scrollTop=0;
  return render();
}
function positionPopup() {
  const pop=el('popup');
  if (innerWidth<=800 || el('layer').value==='local' || !anchorShape?.isConnected || pop.hidden) {
    pop.style.left=''; pop.style.top=''; pop.style.right=''; return;
  }
  const canvas=el('chart').getBoundingClientRect(), bounds=anchorShape.getBoundingClientRect();
  const x=(bounds.left+bounds.right)/2-canvas.left, y=(bounds.top+bounds.bottom)/2-canvas.top;
  const w=pop.offsetWidth,h=pop.offsetHeight;
  const left=x+w+24<canvas.width ? x+18 : x-w-18;
  pop.style.left=Math.max(8,Math.min(canvas.width-w-8,left))+'px';
  pop.style.top=Math.max(8,Math.min(canvas.height-h-8,y-h/2))+'px';
  pop.style.right='auto';
}
let boothAnchors, markerLocations, markerGroup, markerFrame;
function drawCoverageMarkers() {
  if (!markerGroup?.isConnected || !markerLocations) return;
  const svg=el('chart'), scale=svg.getScreenCTM()?.a;
  if (!scale) return;
  const bins=new Map();
  const grid=38/scale;
  for (const [code,[lon,lat]] of Object.entries(markerLocations)) {
    const x=lon*sx,y=-lat;
    const cell=Math.floor(x/grid)+'/'+Math.floor(y/grid);
    if (!bins.has(cell)) bins.set(cell,{x,y,codes:[],booths:new Set()});
    const bin=bins.get(cell);
    bin.codes.push(code);
    for (const [ac,parts] of Object.entries(villages[code].links)) {
      for (const part of parts) bin.booths.add(ac+'/'+part);
    }
  }
  const fragment=document.createDocumentFragment();
  for (const bin of bins.values()) {
    const group=document.createElementNS(svg.namespaceURI,'g');
    group.setAttribute('class','coverage-mark');
    group.setAttribute('transform','translate('+bin.x+' '+bin.y+') scale('+1/scale+')');
    const circle=document.createElementNS(svg.namespaceURI,'circle');
    circle.setAttribute('r',bin.booths.size>99?'14':'11');
    const text=document.createElementNS(svg.namespaceURI,'text');
    text.textContent=bin.booths.size;
    group.append(circle,text);
    group.onclick=()=>{
      if (suppressClick) return;
      anchorShape=group;
      const one=bin.codes.length===1;
      const title=one?villages[bin.codes[0]].name:bin.codes.length+' villages';
      const panel=record(title,bin.booths.size+' distinct linked booths · village coverage');
      panel.append(tag('p','This marker shows village coverage. Polling-station coordinates are unavailable. Choose a booth to see its printed localities.'));
      const pick=tag('select');pick.setAttribute('aria-label','Booths linked to these villages');
      pick.append(option('','Choose a booth…'));
      for (const id of [...bin.booths].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))) {
        const [ac,part]=id.split('/');
        pick.append(option(id,catalog.seats[ac]+' · AC '+ac+' · Booth '+part));
      }
      pick.onchange=()=>{if(pick.value)showBooth(...pick.value.split('/')).catch(error);};
      panel.append(pick);
      if (one) panel.append(action('Open village · LGD '+bin.codes[0],()=>locateVillage(bin.codes[0])));
      positionPopup();
    };
    fragment.append(group);
  }
  markerGroup.replaceChildren(fragment);
}
function refreshCoverageMarkers() {
  if (!markerGroup?.isConnected) return;
  cancelAnimationFrame(markerFrame);
  markerFrame=requestAnimationFrame(drawCoverageMarkers);
}
function setCamera(view) {
  refreshCoverageMarkers();
  camera=view; el('chart').style.touchAction=view[2]<mapFrame[2]?'none':'pan-y'; el('chart').setAttribute('viewBox',view.join(' '));
  sizeSurveyPoints();
  positionPopup();
  el('zoomOut').disabled = camera[2] >= mapFrame[2];
  el('zoomIn').disabled = camera[2] <= mapFrame[2]/12;
}
function sizeSurveyPoints() {
  const svg=el('chart'),scale=svg.getScreenCTM()?.a;
  if (scale) for (const p of svg.querySelectorAll('.survey-point')) p.setAttribute('r',5/scale);
}
function zoom(factor) {
  if (!camera) return;
  const w=Math.min(mapFrame[2],Math.max(mapFrame[2]/12,camera[2]*factor));
  if (w===mapFrame[2]) { setCamera([...mapFrame]); return; }
  const h=w*mapFrame[3]/mapFrame[2];
  const [cx,cy]=zoomTarget || [camera[0]+camera[2]/2,camera[1]+camera[3]/2];
  setCamera([cx-w/2,cy-h/2,w,h]);
}
function bindCamera() {
  el('zoomIn').onclick=()=>zoom(.68); el('zoomOut').onclick=()=>zoom(1/.68);
  el('fit').onclick=()=>{zoomTarget=null;setCamera([...mapFrame]);};
  const svg=el('chart'); let drag;
  svg.onpointerdown=e=>{
    if (!camera || camera[2]>=mapFrame[2]) return;
    drag={view:[...camera],px:e.clientX,py:e.clientY};
  };
  svg.onpointermove=e=>{
    if (!drag || (!suppressClick && Math.hypot(e.clientX-drag.px,e.clientY-drag.py)<5)) return;
    svg.setPointerCapture(e.pointerId); suppressClick=true; el('tip').hidden=true;
    const scale=svg.getScreenCTM().a;
    setCamera([drag.view[0]-(e.clientX-drag.px)/scale,drag.view[1]-(e.clientY-drag.py)/scale,drag.view[2],drag.view[3]]);
    zoomTarget=null;
  };
  svg.onpointerup=svg.onpointercancel=()=>{drag=null;setTimeout(()=>{suppressClick=false;},0);};
}
function overview(state,village,district,features,select) {
  const panel=el('overview'); panel.replaceChildren();
  panel.hidden=!el('record').hidden;
  if (state) {
    const totals=index.villageCoverage;
    panel.append(tag('h2','Tamil Nadu villages'));
    stats(panel,[[fmt(totals.village_count),'LGD villages'],[fmt(totals.linked_villages),'With booth links'],[fmt(totals.linked_booths),'Distinct linked booths']]);
    panel.append(tag('p','The roll links '+fmt(totals.linked_rows)+' locality records to a village LGD code.'));
    rollFigures(panel,index.villageRoll);
    rankList(panel,'Districts with the most roll-linked villages',features.map(({properties:p})=>({
      name:p.district,value:p.linked_villages,go:()=>navigate('village',p.district)
    })).sort((a,b)=>b.value-a.value),'villages');
  } else if (el('layer').value==='constituencies') {
    const seats=boothContext.seats[rollDistricts[district] || district];
    const total=Object.values(seats).reduce((sum,n)=>sum+n,0);
    panel.append(tag('h2',district),tag('p',fmt(total)+' roll booths across '+features.length+' assembly constituencies.'));
    panel.append(tag('h3','Roll booths by constituency'),countChart(features.map(({properties:p},i)=>({
      label:p.name+' · AC '+p.ac,value:seats[p.ac],open:()=>select(i)
    }))));
    districtLocalities(panel,district);
    panel.append(action('Explore villages in '+district,()=>navigate('village',district)));
  } else if (village) {
    villageHierarchy(panel,district);
  } else {
    panel.append(tag('h2','Assembly constituencies'),tag('p','Select a constituency to inspect its roll figures and booths.'));
  }
}
async function districtFeatures(district) {
  const file=index.districts[district];
  const [base,extra]=await Promise.all([read('maps/'+file),read('maps/locations/'+file.replace('.geojson','.json'))]);
  return [...base.features,...extra];
}
async function administrativeMap(district) {
  if (cachedDistrictMap?.district===district) return cachedDistrictMap;
  const roster=Object.entries(directory).filter(([,r])=>r.inDirectory && r.district===district);
  const files=new Set([district,...roster.map(([,r])=>r.mapDistrict).filter(Boolean)]);
  const groups=await Promise.all([...files].map(async name=>(await districtFeatures(name)).filter(f=>{
    const row=directory[f.properties.lgd];
    return row?.inDirectory?row.district===district:name===district;
  })));
  return {district,roster,features:groups.flat()};
}
function villageHierarchy(panel,district) {
  const roster=cachedDistrictMap.roster;
  const scope=activeSubdistrict?roster.filter(([,r])=>r.subdistrict===activeSubdistrict):roster;
  const booths=new Set();
  let linked=0,rows=0;
  for (const [code] of scope) {
    const v=villages[code];if (!v) continue;
    linked++;rows+=v.sections;
    for (const [ac,parts] of Object.entries(v.links)) for (const part of parts) booths.add(ac+'/'+part);
  }
  panel.append(tag('h2',activeSubdistrict || district),tag('p',activeSubdistrict?district+' district · LGD subdistrict':'LGD village directory'));
  const taluk=tag('select');taluk.setAttribute('aria-label','Choose a subdistrict');
  taluk.append(option('','All subdistricts'));
  for (const name of [...new Set(roster.map(([,r])=>r.subdistrict))].sort()) taluk.append(option(name,name));
  taluk.value=activeSubdistrict;
  taluk.onchange=()=>navigate('village',district,taluk.value).catch(error);
  const pick=tag('select');pick.setAttribute('aria-label','Choose an LGD village');
  pick.append(option('','Choose a village…'));
  for (const [code,r] of [...scope].sort((a,b)=>a[1].name.localeCompare(b[1].name))) {
    pick.append(option(code,r.name+' · '+code+(r.mapDistrict?'':' · location unavailable')));
  }
  pick.onchange=()=>{if (pick.value) locateVillage(pick.value).catch(error);};
  const choices=tag('div'),first=tag('div'),second=tag('div');
  choices.className='local-choices';
  first.append(tag('h3','Subdistrict'),taluk);second.append(tag('h3','Village'),pick);
  choices.append(first,second);panel.append(choices);
  stats(panel,[[fmt(scope.length),'LGD villages'],[fmt(linked),'With booth links'],[fmt(booths.size),'Distinct linked booths']]);
  const mapped=scope.filter(([,r])=>r.mapDistrict).length;
  panel.append(tag('p',fmt(mapped)+' of '+fmt(scope.length)+' villages have a mapped location. '+fmt(rows)+' locality records carry a village code here.'));
  const fields=index.villageRollFields.length;
  const roll={booths:0,sums:Array(fields).fill(0),reported:Array(fields).fill(0)};
  for (const [code] of scope) {
    const village=villageRolls[code];if (!village) continue;
    roll.booths+=village.booths;
    for (let i=0;i<fields;i++) {
      roll.sums[i]+=village.sums[i];roll.reported[i]+=village.reported[i];
    }
  }
  rollFigures(panel,roll);
  panel.append(action('Browse every booth by constituency',()=>navigate('constituencies',district)));
  if (!activeSubdistrict) {
    boothsWithoutVillage(panel,district);
    districtLocalities(panel,district);
  }
}
function rollFigures(panel,roll) {
  if (!roll?.booths) return;
  const box=details(panel,'Roll figures for '+fmt(roll.booths)+' single-village '+(roll.booths===1?'booth':'booths'));
  box.append(tag('p','Every supplied locality row for each included booth carries the same village code. Each booth contributes once.'));
  const rows=index.villageRollFields.map((key,i)=>({
    measure:key==='electors'?'Final electors':label(key),
    reported_subtotal:roll.reported[i]?fmt(roll.sums[i]):'—',
    booths_reporting:fmt(roll.reported[i])+' / '+fmt(roll.booths)
  }));
  table(box,rows,['measure','reported_subtotal','booths_reporting']);
}
function boothsWithoutVillage(panel,district) {
  const seats=boothContext.seats[rollDistricts[district] || district];
  const count=Object.entries(seats).reduce((n,[ac,total])=>n+total-(boothContext.codedBooths[ac] || 0),0);
  if (!count) return;
  const box=details(panel,fmt(count)+' roll booths without a village code');
  box.addEventListener('toggle',async()=>{
    if (!box.open || box.querySelector('select')) return;
    const pick=tag('select');pick.setAttribute('aria-label','Booths without a village code');
    pick.append(option('','Loading booths…'));box.append(pick);
    try {
      const acs=Object.keys(seats),data=await Promise.all(acs.map(seatData));
      pick.replaceChildren(option('','Choose a booth…'));
      data.forEach((tables,i)=>{
        const ac=acs[i],group=tag('optgroup');group.label=catalog.seats[ac]+' · AC '+ac;
        const coded=new Set(),localities=new Map();
        for (const row of tables.booth_to_village || []) {
          if (row.lgd_village_code) coded.add(row.part);
          if (!localities.has(row.part) && row.locality) localities.set(row.part,row.locality);
        }
        for (const row of tables.electors_by_booth) if (!coded.has(row.part)) {
          group.append(option(ac+'/'+row.part,'Booth '+row.part+' · '+(localities.get(row.part) || 'Locality name unavailable')));
        }
        if (group.children.length) pick.append(group);
      });
      pick.onchange=()=>{if (pick.value) showBooth(...pick.value.split('/')).catch(error);};
      box.append(tag('p','Booths are grouped by the constituency listed on the district roll.'));
    } catch(e) {pick.remove();if (box.isConnected) error(e);}
  });
}
function assemblyBoundaries() {
  if (!assemblyMap) assemblyMap=read('maps/assembly/coverage.geojson').catch(e=>{assemblyMap=null;throw e;});
  return assemblyMap;
}
async function seatGeography(ac,data) {
  if (cachedGeography?.ac===ac) return cachedGeography;
  if (!overlapIndex) overlapIndex=read('maps/local/constituency-villages.json').catch(e=>{overlapIndex=null;throw e;});
  const [map,indexBySeat]=await Promise.all([assemblyBoundaries(),overlapIndex]);
  const boundary=map.features.find(f=>String(f.properties.ac)===ac);
  const district=Object.keys(index.districts).find(d=>(rollDistricts[d] || d)===boundary.properties.district);
  const codes=new Set((data.booth_to_village || []).map(r=>r.lgd_village_code).filter(Boolean));
  const overlaps=indexBySeat[ac];
  const areas=new Set([district,...Object.keys(overlaps)]);
  for (const code of codes) if (directory[code]?.mapDistrict) areas.add(directory[code].mapDistrict);
  const groups=await Promise.all([...areas].map(async name=>{
    const positions=new Set(overlaps[name]);
    return (await districtFeatures(name)).filter((f,i)=>positions.has(i) || codes.has(f.properties.lgd));
  }));
  cachedGeography={ac,district,boundary,codes,features:groups.flat(),areas};
  return cachedGeography;
}
function geometryPath(g) {
  const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;
  return polys.flatMap(poly=>poly.map(ring=>ring.map(([lon,lat],i)=>(i?'L':'M')+(lon*sx).toFixed(5)+' '+(-lat).toFixed(5)).join('')+'Z')).join('');
}
function boundaryOverlay(svg,areas,assembly) {
  const group=document.createElementNS(svg.namespaceURI,'g');
  group.setAttribute('class','boundaries');group.setAttribute('aria-hidden','true');
  function outline(d,type) {
    const path=document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d',d);path.setAttribute('class',type+'-outline');
    group.append(path);return path;
  }
  for (const f of districtsGeo.features) if (areas.has(f.properties.district)) outline(f.outline,'district');
  const seats=assembly.map(f=>outline(geometryPath(f.geometry),'assembly'));
  svg.append(group);
  return seats;
}
function fitShapes(shapes) {
  const boxes=shapes.map(s=>s.getBBox());
  const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));
  const w=Math.max(...boxes.map(b=>b.x+b.width))-x,h=Math.max(...boxes.map(b=>b.y+b.height))-y;
  const pad=Math.max(w,h,.01)*.07;
  return [x-pad,y-pad,w+2*pad,h+2*pad];
}
async function render() {
  markerLocations=null; markerGroup=null;
  anchorShape=null;positionPopup();
  const request = ++sequence, key = el('layer').value;
  const local=key==='local'?localView:null, booth=local?.booth;
  const state=key==='state', village=key==='village' || !!local, district=el('district').value;
  const constituencies=key==='constituencies';
  const layer=constituencies?boothScale:index.layers.find(l=>l.key===key);
  el('districtControl').hidden=!!local || (!village && !constituencies);
  el('villageControl').hidden=!village || !!local;
  const metric=el('metric').value, scale=villageMetrics[metric];
  el('description').textContent=state?'District colours show the percentage of current LGD villages with a booth link in the roll.':constituencies?'Colours show how many roll booths each constituency contains. Select a constituency to browse its booths and printed localities.':village?scale.text:descriptions[key];
  el('status').textContent='Loading…'; el('tip').hidden=true;
  let features, contextSeats=[], districtVillages;
  if (local) {
    features=local.features;
    contextSeats=[local.boundary];
  } else if (village) {
    await loadLookup();
    if (request!==sequence) return;
    const [area,map]=await Promise.all([administrativeMap(district),assemblyBoundaries()]);
    if (request!==sequence) return;
    cachedDistrictMap=area;
    features=activeSubdistrict?area.features.filter(f=>directory[f.properties.lgd]?.subdistrict===activeSubdistrict):area.features;
    contextSeats=map.features.filter(f=>f.properties.district===(rollDistricts[district] || district));
  } else if (constituencies) {
    const [map,places]=await Promise.all([assemblyBoundaries(),districtFeatures(district),loadLookup()]);
    districtVillages=places;
    features=map.features.filter(f=>f.properties.district===(rollDistricts[district] || district));
  } else {
    features=(state?districtsGeo:await read('maps/assembly/'+key+'.geojson')).features;
  }
  if (request!==sequence) return;
  el('pointKey').hidden=!features.some(f=>f.geometry?.type==='Point');
  el('trail').textContent=state?' / Districts':village?' / '+district+' / Villages':constituencies?' / '+district+' / Constituencies':' / Constituencies';
  el('mapTitle').textContent=village && !local && activeSubdistrict?activeSubdistrict:village || constituencies?district:'Tamil Nadu';
  el('hint').textContent=state?'Choose a district, then a village to see the booths that serve it.':village?'Choose a village to see its localities and booths.':'Choose a constituency to explore its booths and localities.';
  el('placeLabel').textContent=state?'Browse all districts':village?'Browse villages on this map':'Browse constituencies';
  el('legendTitle').textContent=state?'LGD villages with a booth link':village?el('metric').selectedOptions[0].text:layer.label;
  const unit=layer?.unit || '', cuts=layer?.cuts || [];
  const coverage=village && !local && metric==='booth_count';
  const contextColor='#bba4ce';
  legend(state?stateColors:village?[...villageColors,...(coverage?[contextColor]:[]),'#d8dadd']:[...index.colors,'#d8dadd'],
    state?['<20%','20–<40%','40–<60%','60–<80%','80%+']:village?[...scale.labels,...(coverage?['Panchayat booths only','Village coverage unknown']:['No data'])]:
    [...cuts.map((n,i)=>i?cuts[i-1]+'–<'+n+unit:'<'+n+unit),cuts.at(-1)+unit+'+','No data']);
  const svg=el('chart'), paths=[], options=[],labels=[];
  svg.classList.toggle('local-map',village);
  svg.setAttribute('aria-label',state?'Tamil Nadu district map':village?district+' village map':constituencies?district+' constituency map':'Tamil Nadu constituency map');
  if (village && !local && activeSubdistrict) {
    el('trail').replaceChildren(' / ',action(district,()=>navigate('village',district)),' / '+activeSubdistrict);
  }
  if (local) {
    svg.setAttribute('aria-label',catalog.seats[local.ac]+' constituency villages and booths');
    el('mapTitle').textContent=booth?'Booth '+booth.part:catalog.seats[local.ac];
    el('trail').replaceChildren(' / ',action(district,()=>navigate('constituencies',district)),' / ',action('AC '+local.ac,()=>chooseSeat(local.ac)));
    const mappedBooth=booth && features.some(f=>booth.codes.has(f.properties.lgd));
    el('hint').textContent=booth?(mappedBooth?'Highlighted villages carry this booth’s locality records.':'Explore this booth through its printed roll records.'):'Select a village on the map or choose a booth.';
    el('legendTitle').textContent=booth?'Booth coverage by village':'Village coverage in this constituency';
    el('description').textContent='Village outlines and survey points show mapped places. The roll links booths to villages by LGD code. Booth boundaries are unavailable.';
    legend(booth?['#af4a24','#dce1d6']:['#84b8a7','#dce1d6'],[booth?'Linked to this booth':'Linked to a booth','Other mapped village']);
  }
  el('boundaryKey').hidden=!village && !constituencies;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,current;
  function select(i,openRecord=true) {
    const p=features[i]?.properties; if (!p) return;
    if (state) {navigate('village',p.district).catch(error);return;}
    current?.classList.remove('selected'); current=paths[i]; current.classList.add('selected');
    svg.insertBefore(current,svg.querySelector('.boundaries'));anchorShape=current;
    const b=current.getBBox(); zoomTarget=[b.x+b.width/2,b.y+b.height/2];
    if (village) {
      const w=Math.min(mapFrame[2],Math.max(mapFrame[2]/4,b.width*4,b.height*4*mapFrame[2]/mapFrame[3]));
      svg.querySelector('.activeLabel')?.remove();
      const marker=document.createElementNS(svg.namespaceURI,'text');
      marker.setAttribute('class','activeLabel maplabel');marker.setAttribute('font-size',w/36);
      marker.setAttribute('text-anchor','middle');marker.setAttribute('x',zoomTarget[0]);marker.setAttribute('y',zoomTarget[1]);
      marker.style.strokeWidth=w/230;marker.textContent=p.village || 'Unnamed village';svg.append(marker);
      el('trail').replaceChildren(' / ',action(district,()=>navigate(local?'constituencies':'village',district)),' / ');
      if (!local && activeSubdistrict) el('trail').append(action(activeSubdistrict,()=>navigate('village',district,activeSubdistrict)),' / ');
      if (local) el('trail').append(action(catalog.seats[local.ac],()=>chooseSeat(local.ac)),' / ');
      el('trail').append(marker.textContent);
      const h=w*mapFrame[3]/mapFrame[2];setCamera([zoomTarget[0]-w/2,zoomTarget[1]-h*(innerWidth<=800?.32:.5),w,h]);
    }
    el('place').value=String(i);
    if (openRecord) { if (village) showVillage(p.lgd,p.village); else loadLookup().then(()=>chooseSeat(String(p.ac))).catch(error); }
    el('detail').textContent='';
  }
  for (const [i,feature] of features.entries()) {
    const p=feature.properties,g=feature.geometry,point=g?.type==='Point';
    const roll=village && metric==='booth_electors'?villageRolls[p.lgd]:null;
    const value=metric==='booth_electors'?(roll && roll.reported[0]===roll.booths?roll.sums[0]:null):p[metric];
    const polygons=state || point?[]:g.type==='Polygon'?[g.coordinates]:g.coordinates;
    const d=state?feature.outline:polygons.flatMap(poly=>poly.map(ring=>ring.map(([lon,lat],j)=>{
      const x=lon*sx,y=-lat;
      minX=Math.min(x,minX);maxX=Math.max(x,maxX);minY=Math.min(y,minY);maxY=Math.max(y,maxY);
      return (j?'L':'M')+x.toFixed(5)+' '+y.toFixed(5);
    }).join('')+'Z')).join('');
    const path=document.createElementNS(svg.namespaceURI,point?'circle':'path');
    path.setAttribute('d',d);path.setAttribute('fill-rule','evenodd');
    path.setAttribute('fill',state?stateColors[stateCuts.filter(n=>100*p.linked_villages/p.village_count>=n).length]:village?(value==null?'#d8dadd':villageColors[scale.cuts.filter(n=>value>=n).length]):p.fill);
    const boothCount=constituencies?boothContext.seats[p.district][p.ac]:null;
    if (constituencies) path.setAttribute('fill',index.colors[cuts.filter(n=>boothCount>=n).length]);
    const contextual=coverage && p.booth_count==null &&
      boothContext.villageGps[p.lgd]?.some(gp=>boothContext.booths[gp]?.length);
    if (contextual) path.setAttribute('fill',contextColor);
    if (point) {
      const x=g.coordinates[0]*sx,y=-g.coordinates[1];
      minX=Math.min(x,minX);maxX=Math.max(x,maxX);minY=Math.min(y,minY);maxY=Math.max(y,maxY);
      path.setAttribute('cx',x);path.setAttribute('cy',y);path.setAttribute('r',.004);
      path.setAttribute('class','survey-point village-feature');
    }
    if (local) {
      const linked=(booth?.codes || local.codes).has(p.lgd);
      path.setAttribute('fill',linked?(booth?'#af4a24':'#84b8a7'):'#dce1d6');
      path.classList.add('village-feature');
    }
    if (village && p.lgd) path.dataset.lgd=p.lgd;
    const name=state?p.district:village?p.village || 'Unnamed village':p.name;
    path.dataset.name=name;path.onclick=()=>{if(!suppressClick) select(i);};
    path.onpointermove=e=>{
      if (suppressClick || e.pointerType==='touch') return;
      const tip=el('tip'),rect=svg.getBoundingClientRect();
      tip.textContent=name+' · '+(state?fmt(p.linked_villages)+' of '+fmt(p.village_count)+' LGD villages linked':village?fmt(value)+' '+el('metric').selectedOptions[0].text.toLowerCase():fmt(p[key])+unit);
      if (constituencies) tip.textContent=name+' · '+fmt(boothCount)+' roll booths';
      if (local) {
        const n=villages[p.lgd]?.links[local.ac]?.length;
        tip.textContent=name+' · '+(n?n+' linked '+(n===1?'booth':'booths')+' in AC '+local.ac:'No roll link in AC '+local.ac);
      }
      if (coverage && p.booth_count==null) tip.textContent=name+' · '+(contextual?'Booths identified at panchayat level':'Village booth coverage unknown');
      tip.hidden=false;tip.style.left=Math.max(4,Math.min(e.clientX-rect.left+10,rect.width-tip.offsetWidth-5))+'px';
      tip.style.top=Math.max(4,e.clientY-rect.top-37)+'px';
    };
    path.onpointerleave=()=>{el('tip').hidden=true;};
    paths.push(path);options.push(option(i,name+(village?' · '+(p.lgd || 'No LGD'):state?'':' · AC '+p.ac)));
    if (state && ['Chennai','Coimbatore','Madurai','Salem','Tirunelveli','Tiruchirappalli','Ramanathapuram','Dharmapuri','Thanjavur','Vellore','Cuddalore'].includes(name)) {
      const t=document.createElementNS(svg.namespaceURI,'text');t.textContent=name;
      t.setAttribute('x',p.label[0]*sx);t.setAttribute('y',-p.label[1]);t.setAttribute('text-anchor','middle');
      t.setAttribute('font-size','.135');t.setAttribute('class','maplabel');labels.push(t);
    }
  }
  const pad=Math.max(maxX-minX,maxY-minY,.02)*.05;
  mapFrame=state?[...stateFrame]:[minX-pad,minY-pad,maxX-minX+2*pad,maxY-minY+2*pad];zoomTarget=null;
  svg.replaceChildren(...paths.filter(p=>p.localName==='path'),...paths.filter(p=>p.localName==='circle'),...labels);
  if (districtVillages) {
    const lines=document.createElementNS(svg.namespaceURI,'path');
    lines.setAttribute('class','district-villages');
    lines.setAttribute('d',districtVillages.filter(f=>f.geometry.type!=='Point').map(f=>geometryPath(f.geometry)).join(''));
    svg.append(lines);
  }
  if (village || constituencies) {
    const seats=boundaryOverlay(svg,local?.areas || new Set([district]),constituencies?features:contextSeats);
    if (village && !paths.length) {
      mapFrame=fitShapes(Array.from(svg.querySelectorAll('.district-outline')));
      el('hint').textContent='Choose a village from the directory. Village geometry is unavailable here.';
    }
    if (local) mapFrame=fitShapes([...seats,...paths.filter(p=>booth?.codes.has(p.dataset.lgd))]);
  }
  if (state) {const sea=document.createElementNS(svg.namespaceURI,'text');sea.textContent='Bay of Bengal';sea.setAttribute('x',79.8*sx);sea.setAttribute('y',-10.4);sea.setAttribute('class','waterlabel');svg.append(sea);}
  if (village && !local && el('boothMarkers').checked && el('metric').value==='booth_count') {
    markerLocations={};
    for (const f of features) {
      const {lgd,district:source}=f.properties,location=boothAnchors[source]?.[lgd];
      if (location) markerLocations[lgd]=location;
    }
    markerGroup=document.createElementNS(svg.namespaceURI,'g');
    svg.append(markerGroup);
    el('hint').textContent='Tap a numbered marker to explore the booths linked to these villages.';
    el('legendTitle').textContent='Village coverage · markers count distinct linked booths';
  }
  setCamera([...mapFrame]);
  el('place').replaceChildren(option('',state?'Choose a district…':village?'Choose a village…':'Choose a constituency…'),...options.sort((a,b)=>a.text.localeCompare(b.text)));
  if (village) {
    const group=tag('optgroup');group.label='Village location unavailable';
    for (const [code,row] of Object.entries(directory)) {
      if (!row.mapDistrict && (local?local.codes.has(code):row.district===district && (!activeSubdistrict || row.subdistrict===activeSubdistrict))) group.append(option('lgd-'+code,row.name+' · '+code));
    }
    if (group.children.length) el('place').append(group);
  }
  el('place').onchange=()=>{
    el('tools').open=false;
    const id=el('place').value;
    if (id.startsWith('lgd-')) { if (local) openLocalVillage(id.slice(4)); else locateVillage(id.slice(4)).catch(error); }
    else select(id);
  };
  selectVillageOnMap=(code,open=false)=>{const i=features.findIndex(f=>village && f.properties.lgd===code);if(i>=0)select(i,open);return i>=0;};
  el('detail').textContent='';
  el('status').textContent=fmt(features.length)+(state?' districts':village?' mapped features':' constituencies');
  if (local) {
    const panel=el('overview');
    panel.replaceChildren(tag('h2',catalog.seats[local.ac]),action('Browse villages and booths',()=>chooseSeat(local.ac)));
    if (booth) panel.append(action('Return to booth '+booth.part,()=>showBooth(local.ac,booth.part)));
    panel.hidden=!el('record').hidden;
  } else overview(state,village,district,features,select);
}
function error(e) {
  el('status').textContent=e.message;
  el('noticeText').textContent='Some map details could not load. '+e.message;
  el('loadNotice').hidden=false;
}
let boothContext, directory, catalog, villages, villageRolls, gps, districtRows, searchEntries, detailVersion = 0;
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
  el('record').hidden = true; el('overview').hidden=false;
}
function record(title, sub, backText, backAction) {
  clearRecord();
  const panel = el('record');
  panel.hidden = false;
  el('overview').hidden=true;
  const back=action(backText || (['village','constituencies'].includes(el('layer').value)?'‹ District overview':'‹ Map overview'),backAction || (()=>{clearRecord();el('popup').hidden=false;}));
  back.className='back';panel.append(back);
  panel.append(tag('h2', title), tag('p', sub));
  el('popup').hidden=false; el('tools').open=false; el('popup').scrollTop=0;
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
    for (const f of fields) tr.append(tag('td',row[f]==='' || row[f]==null?'—':row[f]));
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
function countChart(rows) {
  const chart=tag('div');
  chart.className='count-chart';
  const maximum=Math.max(1,...rows.map(r=>r.value ?? 0));
  for (const row of rows) {
    const item=row.open ? action('',row.open) : tag('div');
    item.className='count-row';
    item.append(tag('span',row.label),tag('strong',row.value===null?'Unavailable':fmt(row.value)));
    if (row.value!==null) {
      const track=tag('span'), bar=tag('i');
      track.className='count-track';
      track.setAttribute('aria-hidden','true');
      bar.style.width=(100*row.value/maximum)+'%';
      track.append(bar);
      item.append(track);
    }
    if (row.note) item.append(tag('small',row.note));
    chart.append(item);
  }
  return chart;
}
function districtLocalities(parent, district) {
  const seats=boothContext.seats[rollDistricts[district] || district];
  if (!seats) return;
  const total=Object.values(seats).reduce((a,b)=>a+b,0);
  const acs=Object.keys(seats);
  const coded=acs.reduce((n,ac)=>n+(boothContext.codedBooths[ac] || 0),0);
  if (el('layer').value==='village') parent.append(tag('p',fmt(coded)+' of '+fmt(total)+' roll booths in the district’s constituencies have a section with a village ID.'));
  const box=details(parent,'Find a booth by printed locality or ward');
  localitySearch(box,district,()=>Promise.all(acs.map(seatData)).then(data=>data.flatMap(d=>d.booth_to_village || [])));
}
function localitySearch(box, place, loadRows) {
  const input=tag('input'), results=tag('div');
  input.type='search'; input.placeholder='Enter a locality or ward (at least 3 characters)';
  input.setAttribute('aria-label','Search printed localities in '+place);
  results.setAttribute('aria-live','polite');
  box.append(input,results);
  let pending, generation=0;
  input.oninput=async()=>{
    const turn=++generation, query=input.value.trim().toLocaleLowerCase();
    results.replaceChildren();
    if (query.length<3) return;
    results.textContent='Searching sections…';
    try {
      if (!pending) pending=loadRows();
      const rows=await pending;
      if (turn!==generation || !box.isConnected) return;
      const normalize=s=>s.toLocaleLowerCase().replace(/ward(?=\d)/g,'ward ').replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
      const needle=normalize(query);
      // Normalization keeps only letters, marks, numbers and spaces. An exact
      // final number keeps a search for Ward 4 from returning Ward 47.
      const pattern=new RegExp(needle+(/\d$/.test(needle)?'(?!\\d)':''));
      const matches=needle?rows.filter(r=>pattern.test(normalize(r.locality))):[];
      results.replaceChildren(tag('p',fmt(matches.length)+' matching sections'));
      let offset=0;
      const more=action('Show more sections',()=>{
        more.remove();
        appendPage();
      });
      function appendPage() {
        for (const r of matches.slice(offset,offset+20)) {
          results.append(action(catalog.seats[r.ac]+' · Booth '+r.part+' · '+r.locality,()=>showBooth(r.ac,r.part)));
        }
        offset+=20;
        if (offset<matches.length) results.append(more);
      }
      appendPage();
    } catch(e) {
      pending=null;
      if (turn===generation) results.textContent='Unable to load locality records. Edit the search to retry.';
    }
  };
}
function villagePanchayats(panel, code) {
  const codes=new Set([...(boothContext.villageGps[code] || []),...(villages[code]?.gps || [])]);
  for (const gp of codes) {
    const booths=boothContext.booths[gp] || [];
    if (!booths.length && !gps[gp]) continue;
    const name=boothContext.names[gp] || gp;
    panel.append(action(name+' panchayat · '+fmt(booths.length)+' identified booths',()=>showPanchayat(gp)));
  }
}
function showVillage(code, fallback) {
  const v = villages?.[code];
  const entry=directory[code];
  const name = entry?.name || v?.name || fallback || 'Unnamed village';
  const local=el('layer').value==='local'?localView:null;
  const panel = record(name, [entry?.local || v?.local, entry?.subdistrict, entry?.district || v?.district, code && 'Village LGD ' + code].filter(Boolean).join(' · '),
    local?'‹ '+catalog.seats[local.ac]+' villages and booths':'‹ '+(entry?.subdistrict || el('district').value)+' villages',
    local?()=>chooseSeat(local.ac):()=>navigate('village',entry?.district || el('district').value,entry?.subdistrict || ''));
  if (!local) {
    const district=entry?.district || el('district').value;
    el('mapTitle').textContent=name;
    el('hint').textContent=code?'Village LGD '+code:'Village boundary without an LGD code';
    el('trail').replaceChildren(' / ',action(district,()=>navigate('village',district)),' / ');
    if (entry?.subdistrict) el('trail').append(action(entry.subdistrict,()=>navigate('village',district,entry.subdistrict)),' / ');
    el('trail').append(name);
  }
  if (local) {
    const parts=v?.links[local.ac] || [];
    panel.append(tag('h3','Booths in '+catalog.seats[local.ac]));
    if (parts.length) {
      const picker=tag('select');picker.setAttribute('aria-label','Booths linked to this village in this constituency');
      picker.append(option('','Choose from '+parts.length+' linked '+(parts.length===1?'booth':'booths')+'…'),
        ...parts.map(part=>option(part,'Booth '+part)));
      picker.onchange=()=>{if(picker.value)showBooth(local.ac,picker.value,code).catch(error);};
      panel.append(picker);
    } else {
      panel.append(tag('p','No locality record in this constituency links a booth to this village.'),
        action('Browse all booths in '+catalog.seats[local.ac],()=>chooseSeat(local.ac)));
    }
    if (local.booth) panel.append(action('Return to booth '+local.booth.part,()=>showBooth(local.ac,local.booth.part)));
  }
  if (entry && !entry.inDirectory) panel.append(tag('p','This code appears in the source data but is absent from the 5 December LGD directory.'));
  if (code) panel.append(tag('p',entry?.method || 'Village location unavailable.'));
  if (!v) {
    panel.append(tag('h3','Village booth coverage unknown'),tag('p',code
      ? 'No section in the supplied lookup carries village LGD '+code+'. Booths may be recorded under a panchayat, ward or locality.'
      : 'This boundary has no village LGD code for a direct roll lookup.'));
    villagePanchayats(panel,code);
    if (!local) districtLocalities(panel,entry?.district || el('district').value);
    return;
  }
  const links = Object.entries(v.links).flatMap(([ac,parts]) => parts.map(part => ({ac,part})));
  if (!local) {
    const picker=tag('select');picker.setAttribute('aria-label','Choose a booth serving this village');
    picker.append(option('','Choose a linked booth…'),...links.map(({ac,part})=>option(ac+'/'+part,catalog.seats[ac]+' · Booth '+part)));
    picker.onchange=()=>{if (picker.value) showBooth(...picker.value.split('/'),code).catch(error);};
    panel.append(tag('h3','Booths serving '+name),picker);
  }
  stats(panel,[[fmt(links.length),'Linked booths'],[fmt(v.sections),'Locality records'],[fmt(Object.keys(v.links).length),'Constituencies']]);
  if (villageRolls[code]) rollFigures(panel,villageRolls[code]);
  else panel.append(tag('p','Each linked booth also has locality records for another village or with a blank village ID. Open a booth for its roll totals.'));
  panel.append(tag('h3','Linked locality records by booth'));
  const chartSlot=tag('div','Loading section counts…');
  panel.append(chartSlot);
  const sectionList=details(panel,'Localities in this village · '+fmt(v.sections)+' sections');
  Promise.all(Object.keys(v.links).map(seatData)).then(groups=>{
    if (!chartSlot.isConnected) return;
    const rows=groups.flatMap(group=>(group.booth_to_village || []).filter(r=>r.lgd_village_code===code));
    const byBooth=new Map();
    for (const row of rows) {
      const key=row.ac+'/'+row.part;
      byBooth.set(key,(byBooth.get(key) || 0)+1);
    }
    const chartRows=links.map(({ac,part})=>({
      label:catalog.seats[ac]+' · Booth '+part,value:byBooth.get(ac+'/'+part),
      open:()=>showBooth(ac,part,code)
    })).sort((a,b)=>b.value-a.value);
    chartSlot.replaceChildren(countChart(chartRows));
    table(sectionList,rows.map(r=>({...r,roll_booth:r.part})),['ac','roll_booth','section_no','locality','voters','match_method','match_score']);
  }).catch(e=>{
    if (chartSlot.isConnected) chartSlot.replaceChildren(action('Retry section counts',()=>showVillage(code,fallback)));
  });
  villagePanchayats(panel,code);
}
function showPanchayat(code) {
  anchorShape=null;positionPopup();
  const row=gps[code] && objectRow('electors_by_panchayat',gps[code]);
  const panel=record(row?.gram_panchayat_name || boothContext.names[code],
    [row?.block,row?.district,'Panchayat LGD '+code].filter(Boolean).join(' · '));
  const booths=boothContext.booths[code] || [];
  panel.append(tag('h3','Booths identified in panchayat sections'),
    tag('p','These '+fmt(booths.length)+' booths have sections carrying this panchayat code. A panchayat can cover multiple villages.'));
  if (booths.length) {
    const picker=tag('select');
    picker.setAttribute('aria-label','Panchayat booths');
    picker.append(option('','Choose a booth…'));
    for (const [ac,part] of booths) picker.append(option(ac+'/'+part,catalog.seats[ac]+' · AC '+ac+' · Booth '+part));
    picker.onchange=()=>{if(picker.value)showBooth(...picker.value.split('/')).catch(error);};
    panel.append(picker);
  }
  if (row) {
    panel.append(tag('h3','Published panchayat totals'));
    table(panel,[row],['booths','electors','additions','deletions','left_off','notices']);
    sourceTable(panel,'Panchayat counts and rates per 1,000','electors_by_panchayat',[row]);
  }
  const codes=new Set(Object.keys(boothContext.villageGps).filter(id=>boothContext.villageGps[id].includes(code)));
  for (const [id,v] of Object.entries(villages)) if (v.gps.includes(code)) codes.add(id);
  for (const id of codes) if (directory[id]) panel.append(action(directory[id].name+' · '+id,()=>locateVillage(id)));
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
async function focusSeat(ac,data,ticket,booth=null) {
  const geography=await seatGeography(ac,data);
  if (ticket!==detailVersion) return;
  localView={...geography,booth};
  el('district').value=geography.district;
  el('layer').value='local';
  await render();
}
function openLocalVillage(code) {
  if (selectVillageOnMap(code,true)) return;
  el('chart').querySelector('.selected')?.classList.remove('selected');
  el('chart').querySelector('.activeLabel')?.remove();
  anchorShape=null;zoomTarget=null;setCamera([...mapFrame]);
  showVillage(code);
}

function boothGeography(panel,rows) {
  const counts=new Map(), gpCodes=new Set();
  let unmatched=0;
  for (const row of rows) {
    const code=row.lgd_village_code;
    if (code) counts.set(code,(counts.get(code) || 0)+1);
    else {
      unmatched++;
      if (row.gram_panchayat_code) gpCodes.add(row.gram_panchayat_code);
    }
  }
  if (!counts.size && !gpCodes.size) return;
  const links=details(panel,'Village and panchayat links');
  if (counts.size) {
    const sections=[...counts].map(([code,value])=>({
      label:directory[code]?.name || villages[code]?.name || code,
      note:'Village LGD '+code,value,open:()=>openLocalVillage(code)
    }));
    if (unmatched) sections.push({label:'No village ID',value:unmatched});
    links.append(tag('h3','Locality records by village'),countChart(sections.sort((a,b)=>b.value-a.value)));
  }
  for (const gp of gpCodes) links.append(action('Panchayat · '+(boothContext.names[gp] || gp),()=>showPanchayat(gp)));
}
function localityList(panel,rows) {
  const list=tag('ul'); list.className='locality-list';
  for (const r of rows) {
    const item=tag('li');
    const section=r.section_no?'Section '+r.section_no:'Section number unavailable';
    item.append(tag('small',section+' · '+(r.voters===''?'Voter count unavailable':fmt(r.voters)+' voters')),tag('span',r.locality || 'Locality name unavailable'));
    list.append(item);
  }
  if (rows.length) panel.append(list);
}
async function showBooth(ac,id,villageCode) {
  const ticket=++detailVersion;
  const data=await seatData(ac);
  if (ticket!==detailVersion) return;
  const rollDistrict=data.electors_by_constituency[0].district;
  const listOnly=id.startsWith('list-'),part=listOnly?id.slice(5):id;
  const rows=listOnly?[]:(data.booth_to_village || []).filter(r=>r.part===part);
  const codes=new Set(rows.map(r=>r.lgd_village_code).filter(Boolean));
  populateParts(ac,data);
  el('part').value=id;
  if (villageCode && el('layer').value==='village') {
    const entry=directory[villageCode],linked=rows.filter(r=>r.lgd_village_code===villageCode);
    const panel=record('Booth '+part,entry.name+' · Village LGD '+villageCode+' · '+catalog.seats[ac]+' (AC '+ac+')',
      '‹ '+entry.name,()=>locateVillage(villageCode));
    el('mapTitle').textContent=entry.name;
    el('hint').textContent='Booth '+part+' · '+catalog.seats[ac];
    const goVillage=()=>locateVillage(villageCode);
    el('trail').replaceChildren(' / ',action(entry.district,()=>navigate('village',entry.district)),' / ');
    if (entry.subdistrict) el('trail').append(action(entry.subdistrict,()=>navigate('village',entry.district,entry.subdistrict)),' / ');
    el('trail').append(action(entry.name,goVillage),' / Booth '+part);
    panel.append(tag('h3','Localities linked to '+entry.name),
      tag('p',fmt(linked.length)+' of '+fmt(rows.length)+' booth locality records carry this village code.'));
    localityList(panel,linked);
    sourceTable(panel,'Source fields for these records','booth_to_village',linked);
    panel.append(action('Open whole booth · '+fmt(codes.size)+' linked '+(codes.size===1?'village':'villages'),()=>showBooth(ac,id)));
    return;
  }
  await focusSeat(ac,data,ticket,listOnly?null:{part,codes});
  if (ticket!==detailVersion) return;
  const panel=record((listOnly?'ASDD list part ':'Booth ')+part,catalog.seats[ac]+' · AC '+ac+' · '+rollDistrict+' district',
    '‹ '+catalog.seats[ac]+' booths',()=>chooseSeat(ac));
  if (listOnly) panel.append(tag('p','The source supplies no roll-booth crosswalk for this list part.'));
  else {
    if (codes.size) {
      const picker=tag('select');picker.setAttribute('aria-label','Villages linked to this booth');
      picker.append(option('','Explore '+codes.size+' linked '+(codes.size===1?'village':'villages')+'…'));
      for (const code of codes) picker.append(option(code,(directory[code]?.name || code)+' · '+code));
      picker.onchange=()=>{if(picker.value)openLocalVillage(picker.value);};
      panel.append(picker);
      const mapped=[...codes].filter(code=>directory[code]?.mapDistrict).length;
      panel.append(tag('p',mapped+' of '+codes.size+' linked villages have a mapped location. The source has no booth boundary.'));
    } else panel.append(tag('p','Village coverage is unknown for this booth. Its constituency outline is shown.'));

    const roll=data.electors_by_booth.find(r=>r.part===part);
    if (roll) panel.append(tag('p',fmt(roll.electors)+' final electors on the booth roll'));
    panel.append(tag('h3','Printed localities and wards'));
    if (!rows.length) panel.append(tag('p','The supplied locality table has no section records for this booth.'));
    const sectionNumbers=rows.map(r=>r.section_no).filter(Boolean);
    if (new Set(sectionNumbers).size<sectionNumbers.length) {
      panel.append(tag('p','The source repeats a section number. Each entry is shown as printed. Voter counts can overlap.'));
    }
    localityList(panel,rows);
    sourceTable(panel,'All locality fields and LGD matches','booth_to_village',rows);
    boothGeography(panel,rows);
    if (roll) {
      panel.append(tag('h3','Final-roll changes · voters'),countChart(['additions','deletions'].map(field=>({
        label:label(field),value:roll[field]===''?null:Number(roll[field])
      }))));
      sourceTable(panel,'Full booth roll, including notices','electors_by_booth',[roll]);
    } else panel.append(tag('p','No whole-booth roll figures were supplied.'));
  }
  const asdd=(data.left_off_by_booth || []).filter(r=>listOnly?!r.roll_part && r.part===part:r.roll_part===part);
  panel.append(tag('h3','Left off the draft roll'));
  table(panel,asdd,['part','left_off','absent','shifted','dead','duplicate']);
  sourceTable(panel,'Full draft omission records','left_off_by_booth',asdd);
  if (villageCode) panel.append(action('Back to '+villages[villageCode].name,()=>openLocalVillage(villageCode)));
  positionPopup();
}
function seatVillagePicker(panel,local) {
  const picker=tag('select');picker.setAttribute('aria-label','Choose a village');
  picker.append(option('','Choose a village…'));
  const represented=new Set();
  const mapped=tag('optgroup');mapped.label='On the boundary map · no roll link in this constituency';
  const linked=tag('optgroup');linked.label='Linked by a booth in this constituency';
  for (const code of local.codes) {
    const name=directory[code]?.name || villages[code]?.name || code;
    linked.append(option('lgd-'+code,name+' · '+code+(directory[code]?.mapDistrict?'':' · location unavailable')));
  }
  local.features.forEach((f,i)=>{
    const p=f.properties,code=p.lgd;
    if (code && (local.codes.has(code) || represented.has(code))) return;
    represented.add(code);
    mapped.append(option(String(i),(p.village || 'Unnamed village')+(code?' · '+code:'')));
  });
  for (const group of [linked,mapped]) {
    if (group.children.length) {
      group.replaceChildren(...Array.from(group.children).sort((a,b)=>a.text.localeCompare(b.text)));
      picker.append(group);
    }
  }
  panel.append(tag('h3','Villages'));
  if (!linked.children.length && !mapped.children.length) {
    panel.append(tag('p','No village geometry or roll-linked village is available here.'));
    return;
  }
  picker.onchange=()=>{
    if (picker.value.startsWith('lgd-')) openLocalVillage(picker.value.slice(4));
    else if (picker.value!=='') {
      el('place').value=picker.value;
      el('place').dispatchEvent(new Event('change'));
    }
  };
  panel.append(picker);
}
async function chooseSeat(ac) {
  if (!ac) { clearRecord(); el('part').replaceChildren(); return; }
  const ticket=++detailVersion;
  const data=await seatData(ac);
  if (ticket!==detailVersion) return;
  const roll=data.electors_by_constituency[0];
  await focusSeat(ac,data,ticket);
  if (ticket!==detailVersion) return;
  populateParts(ac,data);
  const panel=record(catalog.seats[ac],roll.district+' district · AC '+ac,'‹ '+localView.district+' constituencies',()=>navigate('constituencies',localView.district));
  const rows=data.booth_to_village || [];
  const named=new Set(rows.filter(r=>r.locality).map(r=>r.part));
  const choices=tag('div'),villageChoice=tag('div'),boothChoice=tag('div');
  choices.className='local-choices';choices.append(villageChoice,boothChoice);panel.append(choices);
  seatVillagePicker(villageChoice,localView);
  boothChoice.append(tag('h3','Booths'));
  const picker=el('part').cloneNode(true); picker.removeAttribute('id'); picker.setAttribute('aria-label','Choose a booth');
  picker.onchange=()=>picker.value && showBooth(ac,picker.value).catch(error);
  boothChoice.append(picker);
  stats(panel,[[fmt(roll.booths),'Roll booths'],[fmt(named.size),'With printed locality'],[compact(Number(roll.electors)),'Final electors']]);
  if (named.size) {
    panel.append(tag('h3','Find a locality or ward'));
    localitySearch(panel,catalog.seats[ac],()=>rows);
  } else panel.append(tag('p','No printed locality names are available for these booths.'));
  for (const [name,title] of Object.entries({
    electors_by_constituency:'Electoral roll totals',final_roll_deletions_by_code:'Final deletions by reason',
    left_off_by_age_sex_reason:'Draft omissions by age, sex and reason',last_election:'Last election',
    booth_numbering_check:'Booth numbering checks',booths_to_check:'Booths flagged in the source'
  })) sourceTable(panel,title,name,data[name] || []);
  if (districtRows[roll.district]) sourceTable(panel,'District totals · ' + roll.district,'electors_by_district',
    [objectRow('electors_by_district',districtRows[roll.district])]);
}
async function locateVillage(code) {
  const entry=directory[code], district=entry.district;
  activeSubdistrict=entry.inDirectory?entry.subdistrict:'';
  el('layer').value = 'village';
  if (index.districts[district]) el('district').value = district;
  clearRecord();
  const ticket=detailVersion;
  await render();
  if (ticket!==detailVersion) return;
  selectVillageOnMap?.(code);
  showVillage(code);
}
function loadLookup() {
  if (!lookupReady) {
    lookupReady=initLookup().catch(e=>{lookupReady=null;throw e;});
  }
  return lookupReady;
}
async function initLookup() {
  [catalog,villages,gps,districtRows,directory,boothAnchors,boothContext,villageRolls] = await Promise.all([
    ...['catalog','villages','panchayats','districts'].map(k=>read('maps/local/'+k+'.json')),read('maps/locations/directory.json'),read('maps/local/booth-anchors.json'),read('maps/local/panchayat-booths.json'),
    read('maps/local/village-rolls.json').then(data=>data.villages)
  ]);
  el('seat').append(option('','Choose a constituency'),...Object.entries(catalog.seats).map(([ac,name])=>option(ac, ac+' · '+name)));
  el('seat').onchange = ()=>chooseSeat(el('seat').value).catch(error);
  el('part').onchange = ()=>el('part').value && showBooth(el('seat').value,el('part').value).catch(error);
  searchEntries = [
    ...Object.keys(index.districts).map(name=>({name,alias:rollDistricts[name],type:'District'})),
    ...Object.entries(boothContext.seats).flatMap(([district,seats])=>Object.keys(seats).map(code=>({
      code,name:catalog.seats[code],alias:'AC '+code,district,type:'Constituency'
    }))),
    ...Object.entries(directory).map(([code,v])=>({code,name:v.name,local:v.local,alias:villages[code]?.name,district:v.district,type:'Village'})),
    ...Array.from(new Set([...Object.keys(gps),...Object.keys(boothContext.names)]),code=>{
      const p=gps[code] && objectRow('electors_by_panchayat',gps[code]);
      return {code,name:p?.gram_panchayat_name || boothContext.names[code],district:p?.district,type:'Panchayat'};
    })
  ];
  const input = el('query'), results = el('results');
  input.disabled=false; input.placeholder='Search district, constituency, village or LGD';
  input.oninput = () => {
    results.replaceChildren();
    const q = input.value.trim().toLocaleLowerCase();
    if (!q) return;
    const matches = searchEntries.filter(e => [e.code,e.name,e.local,e.alias].some(v=>v?.toLocaleLowerCase().includes(q)))
      .sort((a,b)=>Number(b.code===q)-Number(a.code===q) || Number(b.alias?.toLowerCase()===q)-Number(a.alias?.toLowerCase()===q) || Number(b.name.toLowerCase()===q)-Number(a.name.toLowerCase()===q) || a.name.localeCompare(b.name));
    if (!matches.length) results.textContent = 'No matching place. Use Find a booth to browse by constituency and part number.';
    for (const e of matches.slice(0,12)) {
      const title=[e.name,e.type+(e.code?' '+e.code:''),e.district].filter(Boolean).join(' · ');
      results.append(action(title, async ()=>{
        results.replaceChildren(); input.value = e.name;
        if (e.type==='District') await navigate('village',e.name);
        else if (e.type==='Constituency') await chooseSeat(e.code);
        else if (e.type==='Village') await locateVillage(e.code);
        else showPanchayat(e.code);
      }));
    }
    if (matches.length>12) results.append(tag('small','Showing 12 of '+matches.length+' matches. Type more to narrow the list.'));
  };
}
try {
  index=JSON.parse(el('map-config').textContent);
  stateFrame=el('chart').getAttribute('viewBox').split(/\s+/).map(Number);
  districtsGeo={features:Array.from(el('chart').querySelectorAll('path[data-properties]'),path=>({
    properties:JSON.parse(path.dataset.properties),outline:path.getAttribute('d')
  }))};
  el('retry').onclick=async()=>{
    el('loadNotice').hidden=true;
    try { await loadLookup(); await render(); } catch(e) { error(e); }
  };
  if (window.ResizeObserver) {
    new ResizeObserver(positionPopup).observe(el('popup'));
    new ResizeObserver(sizeSurveyPoints).observe(el('chart'));
  }
  window.addEventListener('resize',positionPopup);
  window.addEventListener('resize',refreshCoverageMarkers);
  window.addEventListener('resize',sizeSurveyPoints);
  const closePopup=()=>{el('popup').hidden=true; ++detailVersion;};
  el('closePop').onclick=closePopup;
  el('info').onclick=()=>{
    if (el('layer').value==='village') {navigate('village',el('district').value,activeSubdistrict).catch(error);return;}
    clearRecord();el('popup').hidden=false;el('tools').open=false;
  };
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){closePopup();el('tools').open=false;el('results').replaceChildren();}});
  el('findBooth').onclick=async()=>{
    el('tools').open=true;
    el('direct').open=true;
    try {await loadLookup();el('seat').focus();} catch(e){error(e);}
  };
  bindCamera(); el('home').onclick=()=>navigate('state').catch(error);
  el('layer').append(option('state','Districts'),option('constituencies','Constituencies and booths'),option('village','Villages'), ...index.layers.map(l => option(l.key,l.label)));
  const localOption=option('local','Constituency villages and booths');localOption.hidden=true;el('layer').append(localOption);
  el('district').append(...Object.keys(index.districts).sort().map(d => option(d,d)));
  el('layer').onchange=el('district').onchange=()=>navigate(el('layer').value).catch(error);
  el('boothMarkers').onchange=el('metric').onchange=()=>navigate('village',el('district').value,activeSubdistrict).catch(error);
  await render();
  const initial=new URLSearchParams(location.search);
  if (initial.has('village')) {
    await loadLookup();
    const code=initial.get('village');
    if (Object.hasOwn(directory,code)) await locateVillage(code);
  } else if (Object.hasOwn(index.districts,initial.get('district'))) {
    await navigate('village',initial.get('district'));
  } else loadLookup().catch(error);
} catch(e) { error(e); }
