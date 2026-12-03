// src/controllers/busca.controller.js
import { prisma } from "../prisma.js";
import { destination, distanceKm as distanciaKm, normalizePreferences, normalizePlaces } from "../services/searchLocation.js";

function toStr(v) {
    return v == null ? "" : String(v);
}
function toInt(v, def = null) {
    const n = Number(v);
    return Number.isFinite(n) ? n : def;
}
function clamp(n, a, b) {
    return Math.max(a, Math.min(b, n));
}

function buildNascimentoRange(idadeMin, idadeMax) {
    const now = new Date();
    let gte = undefined;
    let lte = undefined;

    if (Number.isFinite(idadeMin)) {
        const min = clamp(idadeMin, 18, 99);
        const dt = new Date(now);
        dt.setFullYear(dt.getFullYear() - min);
        lte = dt; // nasceu até aqui => tem pelo menos idadeMin
    }

    if (Number.isFinite(idadeMax)) {
        const max = clamp(idadeMax, 18, 99);
        const dt = new Date(now);
        dt.setFullYear(dt.getFullYear() - (max + 1));
        dt.setDate(dt.getDate() + 1);
        gte = dt; // nasceu depois => é no máximo idadeMax
    }

    if (!gte && !lte) return null;
    return { gte, lte };
}

function orderByFrom(ordenarPor) {
    const o = (ordenarPor || "recent").toLowerCase();
    if (o === "boost") return [{ boostAte: "desc" }, { criadoEm: "desc" }];
    if (o === "random") return null;
    return [{ criadoEm: "desc" }];
}

export async function buscar(req, res) {
    try {
        const userId = req.usuario.id;

        // housekeeping
        await prisma.usuario.updateMany({
            where: {
                invisivelAte: { not: null, lte: new Date() },
                isInvisivel: true,
            },
            data: { isInvisivel: false, invisivelAte: null },
        });

        await prisma.usuario.updateMany({
            where: { boostAte: { not: null, lte: new Date() } },
            data: { boostAte: null },
        });

        let point;
        try { point = destination(req.query); }
        catch (error) { return res.status(400).json({ erro: error.message }); }
        const usaDestino = !!point;
        const { latitude, longitude, raioKm } = point || {};
        let idsDestino;
        if (usaDestino) {
            const locais = await prisma.localizacaoAproximada.findMany({ where: { latitude: { gte: Math.max(-90, latitude - raioKm / 110), lte: Math.min(90, latitude + raioKm / 110) } } });
            idsDestino = locais.filter((local) => distanciaKm({ latitude, longitude }, local) <= raioKm).map((local) => local.usuarioId);
        }

        // params
        const q = toStr(req.query.q).trim();
        const cidade = toStr(req.query.cidade).trim();
        const estado = toStr(req.query.estado).trim().toUpperCase();
        const rawGender = toStr(req.query.genero).trim();
        const genero = ({ M: "MASCULINO", F: "FEMININO" })[rawGender] || rawGender;

        let idadeMin = toInt(req.query.idadeMin, null);
        let idadeMax = toInt(req.query.idadeMax, null);

        // ✅ 18–99 = sem filtro
        if (idadeMin === 18 && idadeMax === 99) {
            idadeMin = null;
            idadeMax = null;
        }

        const somenteComFoto =
            req.query.somenteComFoto === "1" ||
            req.query.somenteComFoto === "true" ||
            req.query.somenteComFoto === "on";

        const somenteVerificados =
            req.query.somenteVerificados === "1" ||
            req.query.somenteVerificados === "true" ||
            req.query.somenteVerificados === "on";

        const ordenarPor = toStr(req.query.ordenarPor || "recent");
        const take = clamp(toInt(req.query.take, 50) ?? 50, 1, 100);

        const nascRange = buildNascimentoRange(
            Number.isFinite(idadeMin) ? idadeMin : NaN,
            Number.isFinite(idadeMax) ? idadeMax : NaN
        );

        // exclusões
        const bloqueios = await prisma.bloqueio.findMany({
            where: { OR: [{ deUsuarioId: userId }, { paraUsuarioId: userId }] },
            select: { deUsuarioId: true, paraUsuarioId: true },
        });

        const idsBloqueados = new Set();
        for (const b of bloqueios) {
            if (b.deUsuarioId === userId) idsBloqueados.add(b.paraUsuarioId);
            if (b.paraUsuarioId === userId) idsBloqueados.add(b.deUsuarioId);
        }

        const curtidos = await prisma.curtida.findMany({
            where: { deUsuarioId: userId },
            select: { paraUsuarioId: true },
        });
        const idsCurtidos = new Set(curtidos.map((c) => c.paraUsuarioId));

        const pulados = await prisma.skip.findMany({
            where: { deUsuarioId: userId },
            select: { paraUsuarioId: true },
        });
        const idsPulados = new Set(pulados.map((s) => s.paraUsuarioId));

        const matches = await prisma.match.findMany({
            where: { OR: [{ usuarioAId: userId }, { usuarioBId: userId }] },
            select: { usuarioAId: true, usuarioBId: true },
        });
        const idsMatch = new Set(
            matches.map((m) => (m.usuarioAId === userId ? m.usuarioBId : m.usuarioAId))
        );

        const excluir = new Set([
            userId,
            ...idsBloqueados,
            ...idsCurtidos,
            ...idsPulados,
            ...idsMatch,
        ]);

        // ✅ PERFIL MÍNIMO OBRIGATÓRIO PARA APARECER NO FEED (sem filtro)
        // Isso garante: "Preencha seu perfil para aparecer no feed."
        const perfilMinimo = {
            nome: { not: "" },
            estado: { not: "" },
            nascimento: { not: null },
            genero: { not: "" },
        };

        // filtros do usuário
        const perfilFiltros = {
            ...(q
                ? {
                    OR: [
                        { nome: { contains: q, mode: "insensitive" } },
                        { bio: { contains: q, mode: "insensitive" } },
                    ],
                }
                : {}),
            ...(cidade ? { cidade: { contains: cidade, mode: "insensitive" } } : {}),
            ...(estado && estado.length === 2 ? { estado } : {}),
            ...(genero && genero.toLowerCase() !== "qualquer"
                ? { genero: { equals: genero, mode: "insensitive" } }
                : {}),
            ...(somenteVerificados ? { verificado: true } : {}),
            ...(nascRange
                ? {
                    nascimento: {
                        ...(nascRange.gte ? { gte: nascRange.gte } : {}),
                        ...(nascRange.lte ? { lte: nascRange.lte } : {}),
                    },
                }
                : {}),
        };

        const temFiltroDePerfil = Object.keys(perfilFiltros).length > 0;

        // ✅ sempre exige perfil mínimo, e se tiver filtros, aplica também
        const perfilFinal = temFiltroDePerfil
            ? { AND: [perfilMinimo, perfilFiltros] }
            : perfilMinimo;

        const where = {
            ativo: true,
            isInvisivel: false,
            id: { notIn: [...excluir], ...(idsDestino ? { in: idsDestino } : {}) },

            // ✅ AGORA PERFIL É OBRIGATÓRIO SEMPRE (pra aparecer no feed)
            perfil: { is: perfilFinal },

            ...(somenteComFoto ? { fotos: { some: { principal: true } } } : {}),
        };

        const orderBy = orderByFrom(ordenarPor);

        let rows = await prisma.usuario.findMany({
            where,
            ...(orderBy ? { orderBy } : {}),
            take,
            select: {
                id: true,
                boostAte: true,
                perfil: true,
                fotos: {
                    where: { principal: true },
                    take: 1,
                    select: { url: true, principal: true },
                },
            },
        });

        if (!orderBy) {
            rows = rows
                .map((x) => ({ x, r: Math.random() }))
                .sort((a, b) => a.r - b.r)
                .map((o) => o.x);
        }

        const localizacoes = await prisma.localizacaoAproximada.findMany({
            where: { usuarioId: { in: [userId, ...rows.map((u) => u.id)] } },
        });
        const porUsuario = new Map(localizacoes.map((local) => [local.usuarioId, local]));
        const origem = usaDestino ? { latitude, longitude } : porUsuario.get(userId);
        const out = rows.map((u) => ({
            id: u.id,
            boostAte: u.boostAte,
            distanciaKm: porUsuario.has(u.id) && origem ? Math.max(10, Math.round(distanciaKm(origem, porUsuario.get(u.id)) / 10) * 10) : null,
            perfil: u.perfil || null,
            fotoPrincipal: u.fotos?.[0]?.url || null,
        }));

        return res.json({ data: out });
    } catch (e) {
        console.log("ERRO /busca:", e);
        return res.status(500).json({ erro: "Erro na busca", detalhe: e.message });
    }
}

export async function preferencias(req, res) {
    try {
        const stored = await prisma.preferenciaBusca.findUnique({ where: { usuarioId: req.usuario.id } });
        return res.json(stored ? { ...stored, genero: stored.generoAlvo === "QUALQUER" ? "Qualquer" : stored.generoAlvo || "Qualquer" } : { ...normalizePreferences(), genero: "Qualquer" });
    } catch { return res.status(500).json({ erro: "Não foi possível carregar as preferências." }); }
}
export async function salvarPreferencias(req, res) {
    let data;
    try { data = normalizePreferences(req.body); }
    catch (error) { return res.status(400).json({ erro: error.message }); }
    try {
        const saved = await prisma.preferenciaBusca.upsert({ where: { usuarioId: req.usuario.id }, create: { usuarioId: req.usuario.id, ...data }, update: data });
        return res.json({ ...saved, genero: saved.generoAlvo === "QUALQUER" ? "Qualquer" : saved.generoAlvo, ok: true });
    } catch { return res.status(500).json({ erro: "Não foi possível salvar as preferências." }); }
}
const placeCache = new Map();
export async function buscarDestinos(req, res) {
    const q = String(req.query.q || '').trim();
    if (q.length < 2 || q.length > 120) return res.status(400).json({ erro: "Informe uma cidade ou país (2 a 120 caracteres)." });
    const cached = placeCache.get(q.toLowerCase());
    if (cached && cached.until > Date.now()) return res.json({ data: cached.data });
    try {
        const url = new URL('/api/', process.env.GEOCODING_URL || 'https://photon.komoot.io');
        url.searchParams.set('q', q); url.searchParams.set('limit', '6');
        const result = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'DesejoProibido/1.0 destination-search' } });
        if (!result.ok) throw new Error('provider');
        const data = normalizePlaces(await result.json());
        if (placeCache.size >= 300) placeCache.delete(placeCache.keys().next().value);
        placeCache.set(q.toLowerCase(), { data, until: Date.now() + 300000 });
        return res.json({ data });
    } catch { return res.status(503).json({ erro: "Busca de cidades indisponível. Tente novamente ou escolha no mapa." }); }
}
