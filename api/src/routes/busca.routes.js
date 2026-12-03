// src/routes/busca.routes.js
import { Router } from "express";
import { auth } from "../middlewares/auth.middleware.js";
import { buscar, preferencias, salvarPreferencias, buscarDestinos } from "../controllers/busca.controller.js";

const router = Router();

router.use(auth);

// GET /busca?...
router.get("/", buscar);
router.get("/destinos", buscarDestinos);

// GET /busca/preferencias
router.get("/preferencias", preferencias);

// PUT /busca/preferencias
router.put("/preferencias", salvarPreferencias);

export default router;
