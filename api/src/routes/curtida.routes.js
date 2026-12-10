import { Router } from "express";
import { auth } from "../middlewares/auth.middleware.js";
import { curtir, listarCurtidos, retirarCurtida } from "../controllers/curtida.controller.js";

const router = Router();

router.get("/minhas", auth, listarCurtidos);

router.post("/:paraUsuarioId", auth, curtir);
router.delete("/:paraUsuarioId", auth, retirarCurtida);

export default router;
