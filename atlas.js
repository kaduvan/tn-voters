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
let index, sequence = 0;
async function render() {
  const request = ++sequence, key = el('layer').value;
  const village = key === 'village', district = el('district').value;
  const layer = index.layers.find(l => l.key === key);
  const url = village ? 'maps/' + index.districts[district] : 'maps/assembly/' + key + '.geojson';
  el('districtControl').hidden = !village;
  el('description').textContent = descriptions[key];
  el('status').textContent = 'Loading…';
  const {features} = await read(url);
  if (request !== sequence) return;
  el('download').href = url;
  el('placeLabel').textContent = village ? 'Inspect a village' : 'Inspect a constituency';
  const unit = layer?.unit || '';
  const cuts = layer?.cuts || [];
  legend(village ? ['#9dd7bd','#3c9f83','#00614e','#d8dadd'] : [...index.colors,'#d8dadd'],
    village ? ['1 booth','2–5','6+','No match'] :
      [...cuts.map((n,i) => i ? cuts[i-1] + '–<' + n + unit : '<' + n + unit), cuts.at(-1) + unit + '+','No data']);
  const svg = el('chart'), paths = [], options = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let current = null;
  function select(i) {
    current?.classList.remove('selected');
    current = paths[i];
    current?.classList.add('selected');
    el('place').value = String(i);
    const p = features[i]?.properties;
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
    path.setAttribute('d',d); path.setAttribute('fill',p.fill); path.setAttribute('fill-rule','evenodd');
    path.onclick = () => select(i); paths.push(path);
    options.push(option(i, village ? (p.village || 'Unnamed') + ' · ' + (p.lgd || 'No LGD') : p.name + ' · AC ' + p.ac));
  }
  const pad = Math.max(maxX-minX,maxY-minY)*0.04;
  svg.setAttribute('viewBox',[minX-pad,minY-pad,maxX-minX+2*pad,maxY-minY+2*pad].join(' '));
  svg.replaceChildren(...paths);
  el('place').replaceChildren(option('', 'Choose a place'), ...options.sort((a,b) => a.text.localeCompare(b.text)));
  el('place').onchange = () => select(el('place').value);
  el('detail').textContent = '';
  el('status').textContent = village ? district + ' · ' + features.length + ' boundary features' : features.length + ' constituencies';
}
function error(e) { el('status').textContent = e.message; }
try {
  index = await read('maps/index.json');
  el('layer').append(...index.layers.map(l => option(l.key,l.label)), option('village','Booths linked to each village'));
  el('district').append(...Object.keys(index.districts).sort().map(d => option(d,d)));
  el('layer').onchange = el('district').onchange = () => render().catch(error);
  await render();
} catch(e) { error(e); }
