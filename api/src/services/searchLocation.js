export function destination(value = {}) {
  const present = ['latitude', 'longitude', 'raioKm'].some(k => value[k] != null);
  if (!present) return null;
  const number = k => value[k] === '' || value[k] == null ? NaN : Number(value[k]);
  const latitude = number('latitude'), longitude = number('longitude'), raioKm = number('raioKm');
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180 || !Number.isFinite(raioKm) || raioKm < 1 || raioKm > 500) throw new Error('Destino ou distância de busca inválidos.');
  return { latitude, longitude, raioKm };
}
export function distanceKm(a, b) {
  const rad = v => v * Math.PI / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function normalizePreferences(body = {}) {
  const text = (key, max = 120) => String(body[key] ?? '').trim().slice(0, max);
  const age = (key, fallback) => body[key] == null ? fallback : Number(body[key]);
  const idadeMin = age('idadeMin', 18), idadeMax = age('idadeMax', 99);
  if (!Number.isInteger(idadeMin) || !Number.isInteger(idadeMax) || idadeMin < 18 || idadeMax > 99 || idadeMin > idadeMax) throw new Error('Informe idades entre 18 e 99 anos.');
  const rawGender = String(body.genero ?? body.generoAlvo ?? 'Qualquer').toUpperCase();
  const generoAlvo = ({ M: 'MASCULINO', F: 'FEMININO' })[rawGender] || rawGender;
  if (!['QUALQUER', 'M', 'F', 'MASCULINO', 'FEMININO', 'OUTRO'].includes(generoAlvo)) throw new Error('Gênero inválido.');
  const ordenarPor = text('ordenarPor') || 'recent';
  if (!['recent', 'boost', 'random'].includes(ordenarPor)) throw new Error('Ordenação inválida.');
  const point = destination(body);
  const recentes = Array.isArray(body.destinosRecentes) ? body.destinosRecentes.slice(0, 5).map(item => ({ ...destination(item), destino: String(item.destino || '').slice(0, 160) })).filter(x => x.latitude != null) : [];
  return { idadeMin, idadeMax, generoAlvo, ordenarPor, q: text('q'), cidade: point ? '' : text('cidade'), estado: point ? '' : text('estado', 2).toUpperCase(),
    somenteComFoto: body.somenteComFoto === true, somenteVerificados: body.somenteVerificados === true,
    destino: point ? text('destino', 160) : null, latitude: point?.latitude ?? null, longitude: point?.longitude ?? null, raioKm: point?.raioKm ?? null,
    destinosRecentes: recentes, local: ['cidade','estado','qualquer'].includes(body.local) ? body.local : 'qualquer' };
}
export function normalizePlaces(data) {
  return (data?.features || []).filter(f => f.geometry?.type === 'Point').map(f => {
    const p = f.properties || {}, [longitude, latitude] = f.geometry.coordinates;
    return { latitude, longitude, destino: [...new Set([p.name, p.city, p.state, p.country].filter(Boolean))].join(', ') };
  }).filter(p => Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180).slice(0, 6);
}

const fold = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
const pt = new Intl.DisplayNames(['pt-BR'], { type: 'region', fallback: 'none' });
const region = code => /^[A-Z]{2}$/.test(code) ? pt.of(code) : undefined;

export async function searchCities(query, request = fetch) {
  const parts = query.split(',').map(v => v.trim()).filter(Boolean);
  const country = parts.length === 2 ? fold(parts[1]) : '';
  const signal = AbortSignal.timeout(8000);
  async function lookup(text) {
    const url = new URL('/api/', process.env.GEOCODING_URL || 'https://photon.komoot.io');
    url.searchParams.set('q', text);
    url.searchParams.set('limit', '30');
    for (const type of ['city','town','village','municipality','country']) url.searchParams.append('osm_tag', 'place:' + type);
    const result = await request(url, { signal, headers: { 'User-Agent': 'DesejoProibido/1.0 destination-search' } });
    if (!result.ok) throw new Error('provider');
    const features = [];
    for (const f of (await result.json()).features || []) {
      const p = f.properties || {};
      const code = String(p.countrycode || '').toUpperCase();
      const local = region(code);
      if (p.osm_key === 'highway' || ['street','house','locality','district'].includes(p.type)) continue;
      if (country && ![local, code, p.country].some(v => fold(v) === country)) continue;
      features.push({...f, properties:{...p, country: local || p.country}});
    }
    const exact = features.filter(f => fold(f.properties.name) === fold(parts[0]));
    const list = normalizePlaces({ features: exact.length ? exact : features });
    return list.filter((v,i) => list.findIndex(x => x.latitude === v.latitude && x.longitude === v.longitude) === i);
  }
  const results = await lookup(query);
  if (results.length || !country) return results;
  // Some Photon indexes only recognize the local name.
  const city = fold(parts[0]) === 'zurique' && ['suica','switzerland','ch'].includes(country) ? 'Zürich' : parts[0];
  return lookup(city);
}
