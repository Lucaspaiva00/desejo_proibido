// src/routes/ligacaoVideo.routes.js
import { Router } from "express";
import { auth } from "../middlewares/auth.middleware.js";
import {
    iniciarChamadaPorConversa,
    aceitarChamada,
    recusarChamada,
    finalizarChamada,
    statusChamada,
    chamadasPendentes,
} from "../controllers/ligacaoVideo.controller.js";

const router = Router();

router.use(auth);
const handle = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch((error) => {
  if (!res.headersSent) res.status(error.status || 500).json({ erro: error.status ? error.message : "Não foi possível concluir a chamada" });
});
router.get("/pendentes", handle(chamadasPendentes));

// inicia dentro de uma conversa (exige chat liberado)
router.post("/iniciar", handle(iniciarChamadaPorConversa));

// status pra reabrir/reconectar
router.get("/:id/status", handle(statusChamada));

// ações do alvo
router.post("/:id/aceitar", handle(aceitarChamada));
router.post("/:id/recusar", handle(recusarChamada));

// qualquer participante finaliza
router.post("/:id/finalizar", handle(finalizarChamada));

export default router;
