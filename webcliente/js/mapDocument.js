// Contains only the search centre; never profile coordinates or auth tokens.
export function mapState(latitude = NaN, longitude = NaN, raioKm = 50) {
  const selected = Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180;
  return { type: 'update-destination', selected, latitude: selected ? latitude : -14.2, longitude: selected ? longitude : -51.9, raioKm: Number.isFinite(raioKm) ? Math.max(1, Math.min(500, raioKm)) : 50 };
}
export function mapDocument(latitude = NaN, longitude = NaN, raioKm = 50, selected = false) {
  const initial = mapState(latitude, longitude, raioKm);
  initial.selected = selected && initial.selected;
  return `<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"><style>html,body,#map{height:100%;width:100%;margin:0;background:#171513}#map{touch-action:none}#status{position:absolute;top:6px;left:55px;right:6px;z-index:999;background:#fff;color:#222;padding:6px;border-radius:4px;font:12px sans-serif}.leaflet-control-zoom a{width:40px!important;height:40px!important;line-height:40px!important}</style></head><body><div id="map" aria-label="Escolher destino no mapa"></div><div id="status">Carregando mapa…</div><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script><script>
const status=document.getElementById('status');
function send(p){const data=JSON.stringify(p);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(data);else window.parent.postMessage(data,'*')}
if(!window.L){status.textContent='Mapa indisponível. Feche e tente novamente ou use a busca de cidade.'}else{
let state=${JSON.stringify(initial)};
const map=L.map('map',{touchZoom:true,scrollWheelZoom:true,doubleClickZoom:true,zoomControl:true}).setView([state.latitude,state.longitude],state.selected?8:3);
const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
tiles.on('tileerror',()=>{status.textContent='Não foi possível carregar o mapa. Confira a conexão ou use a busca de cidade.'});
tiles.on('load',()=>{status.textContent='Use +/− ou dois dedos para ampliar. Toque para escolher.'});
let marker,circle;function draw(){if(marker)map.removeLayer(marker);if(circle)map.removeLayer(circle);if(!state.selected)return;marker=L.circleMarker([state.latitude,state.longitude],{radius:7,color:'#fff',fillColor:'#c79a35',fillOpacity:1}).addTo(map);circle=L.circle([state.latitude,state.longitude],{radius:state.raioKm*1000,color:'#c79a35',weight:2}).addTo(map)}
draw();
function update(event){if(event.source&&event.source!==window.parent)return;try{const p=typeof event.data==='string'?JSON.parse(event.data):event.data;if(p.type!=='update-destination'||!Number.isFinite(p.latitude)||Math.abs(p.latitude)>90||!Number.isFinite(p.longitude)||Math.abs(p.longitude)>180)return;const moved=p.selected&&(!state.selected||p.latitude!==state.latitude||p.longitude!==state.longitude);state={...p,raioKm:Number.isFinite(p.raioKm)?Math.max(1,Math.min(500,p.raioKm)):50};draw();map.invalidateSize();if(moved)map.panTo([p.latitude,p.longitude]);}catch{}}
window.addEventListener('message',update);document.addEventListener('message',update);
map.on('click',function(e){state={...state,selected:true,latitude:e.latlng.lat,longitude:e.latlng.lng};draw();send({type:'destination',latitude:state.latitude,longitude:state.longitude})});
const resize=()=>map.invalidateSize();window.addEventListener('resize',resize);if(window.ResizeObserver)new ResizeObserver(resize).observe(document.getElementById('map'));setTimeout(resize,100);send({type:'map-ready'});}
</script></body></html>`;
}
