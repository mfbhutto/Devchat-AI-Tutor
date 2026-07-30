import { Router } from "express";
import { getUsageStats, resetUsageStats } from "../services/usageStore.js";
import { resolveOwner } from "../middleware/auth.js";

const router = Router();

router.use(resolveOwner);

/** GET /api/usage — cumulative token stats for current user/guest */
router.get("/", (req, res) => {
  res.json(getUsageStats(req.ownerId));
});

/** POST /api/usage/reset — clear stats for current user/guest */
router.post("/reset", (req, res) => {
  res.json(resetUsageStats(req.ownerId));
});

export default router;
