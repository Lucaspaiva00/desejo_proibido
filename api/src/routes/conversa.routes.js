// src/routes/conversa.routes.js
import { Router } from "express";
import { auth } from "../middlewares/auth.middleware.js";
import {
    listarConversas,
    marcarMensagensLidas,
    mensagensDaConversa,
    abrirConversaPorMatch,
    statusConversa,
    liberarChat,
    ocultarConversa,
} from "../controllers/conversa.controller.js";

const router = Router();
const handle = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch((error) => {
    console.error("Falha na conversa", error?.code || error?.message);
    if (!res.headersSent) res.status(500).json({ erro: "Não foi possível carregar a conversa. Tente novamente." });
});
router.use(auth);

// TURN é configurado no ambiente da VPS, nunca com senha fixa no JavaScript.
router.get("/ice-servers", (req, res) => {
    const iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
    const urls = String(process.env.TURN_URLS || "").split(",").map((url) => url.trim()).filter((url) => /^turns?:/i.test(url));
    if (urls.length && process.env.TURN_USERNAME && process.env.TURN_PASSWORD) {
        iceServers.push({ urls, username: process.env.TURN_USERNAME, credential: process.env.TURN_PASSWORD });
    }
    res.set("Cache-Control", "no-store");
    return res.json({ iceServers });
});

router.get("/", handle(listarConversas));
router.get("/minhas", handle(listarConversas));

router.post("/abrir", handle(abrirConversaPorMatch));
router.delete("/:id/ocultar", handle(ocultarConversa));
router.get("/:id/status", handle(statusConversa));
router.post("/:id/liberar", handle(liberarChat));

// compat (front antigo)
router.get("/:id", handle(statusConversa));
router.post("/:id", handle(liberarChat));

// mensagens
router.get("/:id/mensagens", handle(mensagensDaConversa));
router.post("/:id/lidas", handle(marcarMensagensLidas));

export default router;
