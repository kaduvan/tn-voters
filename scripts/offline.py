"""Package the atlas for double-click use with no server or network."""
import base64
import gzip
import json
from pathlib import Path

html = Path("index.html").read_text()
js = Path("atlas.js").read_text()
payloads = {p.as_posix(): base64.b64encode(gzip.compress(p.read_bytes(), mtime=0)).decode()
            for p in sorted(Path("maps").rglob("*")) if p.suffix in {".geojson", ".json"}}
start, end = js.index("async function read(path)"), js.index("function option")
js = js[:start] + """
function unpack(path) {
  const bytes = Uint8Array.from(atob(payloads[path]), c => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')));
}
async function read(path) { return unpack(path).json(); }
""" + js[end:]
html = html.replace('<link rel="stylesheet" href="atlas.css?v=6">', '<style>' + Path("atlas.css").read_text() + '</style>')
html = html.replace('<script type="module" src="atlas.js?v=8"></script>',
                    '<script type="module">const payloads = ' + json.dumps(payloads) + ';\n' + js + '</script>')
Path("tamil-nadu-atlas.html").write_text(html)
