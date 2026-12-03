// Map contains only the selected search centre; no profile coordinates or authentication tokens.
export function mapDocument(latitude = -14.2, longitude = -51.9, raioKm = 50, selected = false) {
  return `<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"><style>html,body,#map{height:100%;margin:0;background:#171513}#status{position:absolute;top:4px;left:45px;z-index:999;background:#fff;color:#222;padding:4px;border-radius:4px;font:12px sans-serif}</style></head><body><div id="map" aria-label="Escolher destino no mapa"></div><div id="status">Toque no mapa para escolher</div><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script><script>
if(!window.L){document.getElementById('status').textContent='Mapa indisponível. Use a busca de cidade.'}else{
const map=L.map('map').setView([${latitude},${longitude}],${selected ? 8 : 3});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
let marker,circle;function draw(lat,lon,r){if(marker)map.removeLayer(marker);if(circle)map.removeLayer(circle);marker=L.marker([lat,lon]).addTo(map);circle=L.circle([lat,lon],{radius:r*1000,color:'#c79a35',weight:2}).addTo(map)}
${selected ? `draw(${latitude},${longitude},${raioKm});` : ''}
map.on('click',function(e){draw(e.latlng.lat,e.latlng.lng,${raioKm});const data=JSON.stringify({type:'destination',latitude:e.latlng.lat,longitude:e.latlng.lng});if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(data);else window.parent.postMessage(data,'*')});}
</script></body></html>`;
}
