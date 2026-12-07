import { apiFetch, logout } from "./api.js";
import { mapDocument, mapState } from "./mapDocument.js";

const card = document.getElementById("card");
const msg = document.getElementById("msg");

const fotoModal = document.getElementById("fotoModal");
const fotoModalImg = document.getElementById("fotoModalImg");
const fotoModalClose = document.getElementById("fotoModalClose");
const fotoModalBackdrop = document.getElementById("fotoModalBackdrop");

let fila = [];
let atual = null;
let destination = null;
let recentPlaces = [];
let feedRequest = 0;
const placeError = text => { document.getElementById('fDestinoErro').textContent = text; };
const placeMap = document.getElementById('fMapa');
function renderPlaces() {
  document.getElementById('fDestinoSelecionado').textContent = destination ? `Destino: ${destination.destino}` : 'Sem destino selecionado';
  document.getElementById('fRemoverDestino').hidden = !destination;
  document.getElementById('fRaio').disabled = !destination;
  const recent = document.getElementById('fRecentes'); recent.replaceChildren();
  if (recentPlaces.length) { const label = document.createElement('p'); label.textContent = 'Destinos recentes'; recent.append(label); }
  for (const place of recentPlaces) { const btn = document.createElement('button'); btn.className = 'btn btn-ghost'; btn.textContent = `${place.destino} · ${place.raioKm || 50} km`; btn.onclick = () => choosePlace(place); recent.append(btn); }
  if (!placeMap.hidden) {
    if (!placeMap.srcdoc) placeMap.srcdoc = mapDocument(destination?.latitude, destination?.longitude, Number(document.getElementById('fRaio').value), !!destination);
    else syncPlaceMap();
  }
}
function syncPlaceMap() {
  placeMap.contentWindow?.postMessage(JSON.stringify(mapState(destination?.latitude, destination?.longitude, Number(document.getElementById('fRaio').value))), '*');
}
function choosePlace(place) {
  destination = { ...place, raioKm: place.raioKm || Number(document.getElementById('fRaio').value) };
  document.getElementById('fRaio').value = String(destination.raioKm);
  if (fCidade) fCidade.value = ''; if (fEstado) fEstado.value = '';
  document.getElementById('fDestinosResultados').replaceChildren(); placeError(''); renderPlaces();
}
window.addEventListener('message', event => {
  if (event.source !== placeMap?.contentWindow) return;
  try { const p = JSON.parse(event.data); if (p.type === 'map-ready') { syncPlaceMap(); return; } if (p.type === 'destination' && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90 && Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180) choosePlace({ latitude: p.latitude, longitude: p.longitude, destino: `Destino no mapa (${p.latitude.toFixed(2)}, ${p.longitude.toFixed(2)})` }); } catch {}
});


// sair
document.getElementById("btnSair").onclick = logout;
const btnSairMobile = document.getElementById("btnSairMobile");
if (btnSairMobile) btnSairMobile.onclick = logout;

// ======== Filtros UI ========
const fQ = document.getElementById("fQ");
const fCidade = document.getElementById("fCidade");
const fEstado = document.getElementById("fEstado");
const fIdadeMin = document.getElementById("fIdadeMin");
const fIdadeMax = document.getElementById("fIdadeMax");
const fGenero = document.getElementById("fGenero");
const fSomenteFoto = document.getElementById("fSomenteFoto");
const fSomenteVerificado = document.getElementById("fSomenteVerificado");
const fOrdenar = document.getElementById("fOrdenar");

const btnAplicarFiltros = document.getElementById("btnAplicarFiltros");
const btnSalvarPrefs = document.getElementById("btnSalvarPrefs");
const btnLimparFiltros = document.getElementById("btnLimparFiltros");

// ======== Modal filtros ========
const filtrosOverlay = document.getElementById("filtrosOverlay");
const btnOpenFiltros = document.getElementById("btnOpenFiltros");
const btnCloseFiltros = document.getElementById("btnCloseFiltros");
const filtrosResumo = document.getElementById("filtrosResumo");

function openFiltros() {
  if (!filtrosOverlay) return;
  filtrosOverlay.classList.add("show");
  filtrosOverlay.setAttribute("aria-hidden", "false");
  document.body.classList.add("no-scroll");
  setTimeout(() => fQ?.focus(), 10);
}

function closeFiltros() {
  if (!filtrosOverlay) return;
  filtrosOverlay.classList.remove("show");
  filtrosOverlay.setAttribute("aria-hidden", "true");
  document.body.classList.remove("no-scroll");
}

btnOpenFiltros?.addEventListener("click", openFiltros);
btnCloseFiltros?.addEventListener("click", closeFiltros);

filtrosOverlay?.addEventListener("click", (e) => {
  if (e.target === filtrosOverlay) closeFiltros();
});

// ESC fecha só o modal de filtros (se estiver aberto)
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && filtrosOverlay?.classList.contains("show")) {
    closeFiltros();
  }
});

// ======== Modal foto ========
function openFotoModal(src, alt = "Foto ampliada") {
  if (!fotoModal || !fotoModalImg || !src) return;

  fotoModalImg.src = src;
  fotoModalImg.alt = alt;
  fotoModal.classList.remove("hidden");
  fotoModal.setAttribute("aria-hidden", "false");
  document.body.classList.add("no-scroll");
}

function closeFotoModal() {
  if (!fotoModal || !fotoModalImg) return;

  fotoModal.classList.add("hidden");
  fotoModal.setAttribute("aria-hidden", "true");
  fotoModalImg.src = "";
  fotoModalImg.alt = "Foto ampliada";
  document.body.classList.remove("no-scroll");
}

fotoModalClose?.addEventListener("click", closeFotoModal);
fotoModalBackdrop?.addEventListener("click", closeFotoModal);

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && fotoModal && !fotoModal.classList.contains("hidden")) {
    closeFotoModal();
  }
});

// ======== helpers ========
function safe(s) {
  return (s ?? "").toString();
}

function setMsg(text) {
  if (!msg) return;
  msg.textContent = text || "";
}

function toast(text) {
  const el = document.getElementById("toast");
  const txt = document.getElementById("toastText");
  if (!el || !txt) return;
  txt.textContent = text || "";
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 2000);
}

function isBoostAtivo(boostAte) {
  if (!boostAte) return false;
  const dt = new Date(boostAte);
  if (Number.isNaN(dt.getTime())) return false;
  return dt.getTime() > Date.now();
}

function getFiltrosAtual() {
  const idadeMin = fIdadeMin?.value ? Number(fIdadeMin.value) : null;
  const idadeMax = fIdadeMax?.value ? Number(fIdadeMax.value) : null;

  return {
    q: safe(fQ?.value).trim(),
    ...(destination ? { ...destination, raioKm: Number(document.getElementById('fRaio').value) } : {}),
    destinosRecentes: recentPlaces,
    cidade: safe(fCidade?.value).trim(),
    estado: safe(fEstado?.value).trim(),
    genero: safe(fGenero?.value || "QUALQUER").trim(),
    idadeMin: Number.isFinite(idadeMin) ? idadeMin : null,
    idadeMax: Number.isFinite(idadeMax) ? idadeMax : null,
    somenteComFoto: !!fSomenteFoto?.checked,
    somenteVerificados: !!fSomenteVerificado?.checked,
    ordenarPor: safe(fOrdenar?.value || "recent").trim(),
  };
}

function montarQuery(f) {
  const qs = new URLSearchParams();
  if (f.latitude != null) { qs.set('latitude', f.latitude); qs.set('longitude', f.longitude); qs.set('raioKm', f.raioKm); }
  if (f.q) qs.set("q", f.q);
  if (f.cidade) qs.set("cidade", f.cidade);
  if (f.estado) qs.set("estado", f.estado);
  if (f.genero && f.genero !== "QUALQUER") qs.set("genero", f.genero);
  if (f.idadeMin != null) qs.set("idadeMin", String(f.idadeMin));
  if (f.idadeMax != null) qs.set("idadeMax", String(f.idadeMax));
  if (f.somenteComFoto) qs.set("somenteComFoto", "true");
  if (f.somenteVerificados) qs.set("somenteVerificados", "true");
  if (f.ordenarPor) qs.set("ordenarPor", f.ordenarPor);
  return qs.toString();
}

// ======== Resumo chips ========
function renderResumoFiltros() {
  if (!filtrosResumo) return;

  const f = getFiltrosAtual();
  const chips = [];

  chips.push(f.ordenarPor === "boost" ? "Boost" : "Recentes");

  if (f.destino) chips.push(`${f.destino} · ${f.raioKm} km`);
  if (f.q) chips.push(`Busca: ${f.q}`);
  if (f.cidade) chips.push(`Cidade: ${f.cidade}`);
  if (f.estado) chips.push(`UF: ${f.estado}`);
  if (f.genero && f.genero !== "QUALQUER") chips.push(`Gênero: ${f.genero}`);
  if (f.idadeMin != null || f.idadeMax != null) chips.push(`Idade: ${f.idadeMin ?? 18}-${f.idadeMax ?? 99}`);
  if (f.somenteComFoto) chips.push("Com foto");
  if (f.somenteVerificados) chips.push("Verificados");

  if (chips.length <= 1) {
    filtrosResumo.innerHTML = `
      <span class="fchip">${chips[0]}</span>
      <span class="fchip muted">Sem filtros</span>
    `;
    return;
  }

  const max = 4;
  const show = chips.slice(0, max);
  const rest = chips.length - show.length;

  filtrosResumo.innerHTML = `
    ${show.map(c => `<span class="fchip">${c.replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]))}</span>`).join("")}
    ${rest > 0 ? `<span class="fchip muted">+${rest}</span>` : ""}
  `;
}

// ======== render card ========
function render(u) {
  if (!u) {
    card.innerHTML = `
      <div class="tfallback">
        <div class="tbadgeBig">DP</div>
        <div class="muted">Sem pessoas no feed com esses filtros.</div>
      </div>
    `;
    return;
  }

  const nome = safe(u.perfil?.nome).trim() || "Sem nome";
  const bio = safe(u.perfil?.bio).trim();
  const cidade = safe(u.perfil?.cidade).trim();
  const estado = safe(u.perfil?.estado).trim();
  const loc = [`${cidade} ${estado}`.trim(), u.distanciaKm != null ? `~${u.distanciaKm} km` : ""].filter(Boolean).join(" · ");
  const boostAtivo = isBoostAtivo(u.boostAte);

  // monta lista de fotos (principal + extras), sem duplicar
  const lista = [];
  const pushUnique = (x) => {
    const v = safe(x).trim();
    if (!v) return;
    if (!lista.includes(v)) lista.push(v);
  };

  // principal
  pushUnique(u.fotoPrincipal);

  // outras fotos (tenta campos comuns)
  const extras =
    u.fotos ||
    u.perfil?.fotos ||
    u.perfil?.galeria ||
    u.perfil?.imagens ||
    [];

  if (Array.isArray(extras)) extras.forEach(pushUnique);

  let idx = 0;
  let touchStartXFoto = null;

  function renderDots() {
    if (lista.length <= 1) return "";
    return `
      <div class="tdots" aria-label="Fotos do perfil">
        ${lista
        .map((_, i) => `<button class="tdot ${i === idx ? "active" : ""}" data-i="${i}" aria-label="Foto ${i + 1}"></button>`)
        .join("")}
      </div>
    `;
  }

  function renderNav() {
    if (lista.length <= 1) return "";
    return `
      <div class="tnav" aria-label="Navegação de fotos">
        <button type="button" id="btnFotoPrev" aria-label="Foto anterior">‹</button>
        <button type="button" id="btnFotoNext" aria-label="Próxima foto">›</button>
      </div>
    `;
  }

  const temFoto = lista.length > 0;
  const fotoAtual = temFoto ? lista[idx] : "";

  card.innerHTML = `
    ${temFoto
      ? `
      <div class="tmedia">
        <img class="tphoto-bg" src="${fotoAtual}" alt="" />
        <img class="tphoto" src="${fotoAtual}" alt="Foto do perfil de ${nome}" />
        <div class="toverlay"></div>
        ${renderNav()}
        ${renderDots()}
      </div>
    `
      : `
      <div class="tfallback">
        <div class="tbadgeBig">${(nome[0] || "D").toUpperCase()}</div>
        <div class="muted">Sem foto principal</div>
      </div>
    `
    }

    ${boostAtivo ? `<div class="tboostBadge" title="Perfil em destaque">🔥 BOOST</div>` : ""}

    <div class="tcontent">
      <div class="tnameRow">
        <div class="tname">${nome}</div>
      </div>

      <div class="tchipRow">
        ${loc ? `<span class="tchip">📍 ${loc}</span>` : ""}
      </div>

      ${bio ? `<div class="tbio">${bio}</div>` : ""}
    </div>
  `;

  function atualizarDots() {
    card.querySelectorAll(".tdot").forEach((b, k) => {
      b.classList.toggle("active", k === idx);
    });
  }

  function setFoto(i) {
    if (!temFoto || !lista.length) return;

    idx = (i + lista.length) % lista.length;

    const bg = card.querySelector(".tphoto-bg");
    const fg = card.querySelector(".tphoto");

    if (bg) bg.src = lista[idx];
    if (fg) {
      fg.src = lista[idx];
      fg.alt = `Foto do perfil de ${nome}`;
    }

    atualizarDots();
  }

  const prev = card.querySelector("#btnFotoPrev");
  const next = card.querySelector("#btnFotoNext");
  const fg = card.querySelector(".tphoto");
  const bg = card.querySelector(".tphoto-bg");
  const tmedia = card.querySelector(".tmedia");

  prev?.addEventListener("click", (e) => {
    e.stopPropagation();
    setFoto(idx - 1);
  });

  next?.addEventListener("click", (e) => {
    e.stopPropagation();
    setFoto(idx + 1);
  });

  card.querySelectorAll(".tdot").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const i = Number(b.dataset.i);
      if (Number.isFinite(i)) setFoto(i);
    });
  });

  // swipe mobile só na área da mídia
  tmedia?.addEventListener("touchstart", (e) => {
    touchStartXFoto = e.touches?.[0]?.clientX ?? null;
  }, { passive: true });

  tmedia?.addEventListener("touchend", (e) => {
    if (touchStartXFoto == null || lista.length <= 1) return;

    const endX = e.changedTouches?.[0]?.clientX ?? null;
    if (endX == null) return;

    const dx = endX - touchStartXFoto;

    if (Math.abs(dx) >= 35) {
      if (dx < 0) setFoto(idx + 1);
      else setFoto(idx - 1);
    }

    touchStartXFoto = null;
  }, { passive: true });

  // clique para abrir a foto ampliada
  fg?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!lista[idx]) return;
    openFotoModal(lista[idx], `Foto ampliada de ${nome}`);
  });

  bg?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!lista[idx]) return;
    openFotoModal(lista[idx], `Foto ampliada de ${nome}`);
  });

  // fallback se imagem quebrar
  if (fg) {
    fg.onerror = () => {
      lista.splice(idx, 1);

      if (lista.length === 0) {
        card.innerHTML = `
          <div class="tfallback">
            <div class="tbadgeBig">${(nome[0] || "D").toUpperCase()}</div>
            <div class="muted">Não foi possível carregar as fotos</div>
          </div>

          ${boostAtivo ? `<div class="tboostBadge" title="Perfil em destaque">🔥 BOOST</div>` : ""}

          <div class="tcontent">
            <div class="tnameRow"><div class="tname">${nome}</div></div>
            <div class="tchipRow">
              ${loc ? `<span class="tchip">📍 ${loc}</span>` : ""}
            </div>
            ${bio ? `<div class="tbio">${bio}</div>` : ""}
          </div>
        `;
        return;
      }

      if (idx >= lista.length) idx = 0;
      setFoto(idx);
    };
  }

  if (bg) {
    bg.onerror = () => {
      const fgAtual = card.querySelector(".tphoto");
      if (fgAtual && lista[idx]) {
        bg.src = lista[idx];
      }
    };
  }
}

function proximo() {
  atual = fila.shift() || null;
  render(atual);
}

// ======== API ========
async function carregarPreferencias() {
  try {
    const pref = await apiFetch("/busca/preferencias");

    destination = pref.latitude != null && pref.longitude != null ? { destino: pref.destino, latitude: pref.latitude, longitude: pref.longitude, raioKm: pref.raioKm } : null;
    recentPlaces = pref.destinosRecentes || [];
    if (fQ) fQ.value = pref.q || '';
    if (destination) document.getElementById('fRaio').value = String(destination.raioKm);
    renderPlaces();
    if (fCidade) fCidade.value = pref.cidade || "";
    if (fEstado) fEstado.value = pref.estado || "";
    if (fGenero) fGenero.value = ({MASCULINO:"M", FEMININO:"F"})[pref.generoAlvo] || pref.generoAlvo?.toUpperCase() || "QUALQUER";
    if (fIdadeMin) fIdadeMin.value = pref.idadeMin ?? "";
    if (fIdadeMax) fIdadeMax.value = pref.idadeMax ?? "";
    if (fSomenteVerificado) fSomenteVerificado.checked = !!pref.somenteVerificados;
    if (fSomenteFoto) fSomenteFoto.checked = !!pref.somenteComFoto;
    if (fOrdenar) fOrdenar.value = pref.ordenarPor || "recent";

    renderResumoFiltros();
  } catch (e) {
    console.warn("Não carregou preferências:", e.message);
  }
}

async function carregarComFiltros() {
  const request = ++feedRequest;
  setMsg("");
  const filtros = getFiltrosAtual();
  const qs = montarQuery(filtros);

  try {
    setMsg("Carregando...");
    const r = await apiFetch(`/busca${qs ? `?${qs}` : ""}`);

    if (request !== feedRequest) return;
    fila = Array.isArray(r) ? r : (r?.data || []);
    setMsg("");
    proximo();

    renderResumoFiltros();
  } catch (e) {
    if (request === feedRequest) { fila = []; atual = null; render(null); setMsg(e.message || "Erro ao carregar feed"); }
  }
}

// ======== ações ========
document.getElementById("btnCurtir").onclick = async () => {
  if (!atual) return;
  await curtir(atual.id);
};

document.getElementById("btnPular").onclick = async () => {
  try {
    if (!atual) return;
    await apiFetch(`/skips/${atual.id}`, { method: "POST" });
    setMsg("⟲ Pulado");
    proximo();
  } catch (e) {
    setMsg(e.message);
  }
};

document.getElementById("btnBloquear").onclick = async () => {
  try {
    if (!atual) return;
    await apiFetch(`/bloqueios/${atual.id}`, { method: "POST" });
    setMsg("⛔ Bloqueado");
    proximo();
  } catch (e) {
    setMsg(e.message);
  }
};

document.getElementById("btnDenunciar").onclick = async () => {
  try {
    if (!atual) return;
    const motivo = prompt("Motivo da denúncia (ex: perfil falso):");
    if (!motivo) return;
    const descricao = prompt("Descrição (opcional):") || null;

    await apiFetch(`/denuncias`, {
      method: "POST",
      body: { denunciadoId: atual.id, motivo, descricao },
    });

    setMsg("🚩 Denúncia enviada");
    proximo();
  } catch (e) {
    setMsg(e.message);
  }
};

async function curtir(paraUsuarioId) {
  try {
    const r = await apiFetch(`/curtidas/${paraUsuarioId}`, { method: "POST" });
    setMsg(r.matchCriado ? "✅ Deu MATCH! (conversa criada)" : "✅ Curtido");
    proximo();
  } catch (e) {
    if (e.status === 429) {
      mostrarLimiteCurtidas();
      return;
    }
    setMsg(e.message || "Erro ao curtir");
  }
}

// ======== limite curtidas ========
function mostrarLimiteCurtidas() {
  const el = document.getElementById("limiteCurtidasOverlay");
  if (!el) return;
  el.classList.remove("hidden");
}

document.getElementById("btnFecharLimite")?.addEventListener("click", () => {
  const el = document.getElementById("limiteCurtidasOverlay");
  if (!el) return;
  el.classList.add("hidden");
});

// botão premium
document.getElementById("btnVirarPremium")?.addEventListener("click", () => {
  window.location.href = "premium.html";
});

// ======== eventos filtros ========
async function persistFilters() {
  const f = getFiltrosAtual();
  if (destination) {
    recentPlaces = [{ ...destination, raioKm: f.raioKm }, ...recentPlaces.filter(p => Math.abs(p.latitude - destination.latitude) > 0.001 || Math.abs(p.longitude - destination.longitude) > 0.001)].slice(0, 5);
  }
  await apiFetch('/busca/preferencias', { method: 'PUT', body: { ...f, destinosRecentes: recentPlaces, idadeMin: f.idadeMin ?? 18, idadeMax: f.idadeMax ?? 99 } });
  renderPlaces();
}
async function applySavedFilters() {
  try { await persistFilters(); await carregarComFiltros(); toast('Preferências aplicadas'); closeFiltros(); }
  catch (e) { placeError(e.message || 'Não foi possível salvar as preferências.'); }
}
btnAplicarFiltros?.addEventListener('click', applySavedFilters);
btnSalvarPrefs?.addEventListener('click', applySavedFilters);
btnLimparFiltros?.addEventListener('click', async () => {
  destination = null;
  if (fQ) fQ.value = ''; if (fCidade) fCidade.value = ''; if (fEstado) fEstado.value = '';
  if (fIdadeMin) fIdadeMin.value = '18'; if (fIdadeMax) fIdadeMax.value = '99';
  if (fGenero) fGenero.value = 'QUALQUER'; if (fSomenteFoto) fSomenteFoto.checked = false;
  if (fSomenteVerificado) fSomenteVerificado.checked = false; if (fOrdenar) fOrdenar.value = 'recent';
  await applySavedFilters();
});
for (const field of [fCidade, fEstado]) field?.addEventListener('input', () => { destination = null; renderPlaces(); });
document.getElementById('fRemoverDestino').onclick = () => { destination = null; renderPlaces(); };
document.getElementById('fRaio').onchange = () => { if (destination) destination.raioKm = Number(document.getElementById('fRaio').value); renderPlaces(); };
document.getElementById('fMapaToggle').onclick = () => { placeMap.hidden = !placeMap.hidden; renderPlaces(); };
document.getElementById('fBuscarDestino').onclick = async event => {
  const btn = event.currentTarget; btn.disabled = true; placeError('Buscando...');
  const results = document.getElementById('fDestinosResultados'); results.replaceChildren();
  try {
    const q = document.getElementById('fDestinoBusca').value.trim();
    const result = await apiFetch('/busca/destinos?q=' + encodeURIComponent(q));
    for (const place of result.data || []) { const item = document.createElement('button'); item.className = 'btn btn-ghost'; item.textContent = place.destino; item.onclick = () => choosePlace(place); results.append(item); }
    placeError(result.data?.length ? '' : 'Destino não encontrado.');
  } catch (e) { placeError(e.message || 'Busca indisponível. Escolha no mapa.'); }
  finally { btn.disabled = false; }
};
document.getElementById('fLocalAtual').onclick = event => {
  if (!navigator.geolocation) return placeError('Localização indisponível. Escolha uma cidade.');
  const btn = event.currentTarget;
  btn.disabled = true; btn.textContent = 'Localizando...'; placeError('');
  const done = () => { btn.disabled = false; btn.textContent = 'Minha localização'; };
  navigator.geolocation.getCurrentPosition(p => {
    choosePlace({ destino: 'Minha localização', latitude: p.coords.latitude, longitude: p.coords.longitude }); done();
  }, () => { placeError('Não foi possível obter a localização. Confira a permissão/GPS ou escolha uma cidade.'); done(); },
    { timeout: 10000, maximumAge: 120000, enableHighAccuracy: false });
};

// Enter na busca
fQ?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    applySavedFilters();
  }
});

// ======== init ========
async function init() {
  await carregarPreferencias();
  await carregarComFiltros();
  renderResumoFiltros();
}

init();