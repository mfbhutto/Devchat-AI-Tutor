import { Router } from "express";
import bcrypt from "bcrypt";
import { v4 as uuidv4 } from "uuid";
import {
  createUser,
  findUserByEmail,
} from "../services/userStore.js";
import { requireAuth, signToken } from "../middleware/auth.js";

const router = Router();

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function validateCredentials(email, password, name) {
  if (!email || !email.includes("@")) {
    return "Please enter a valid email address";
  }
  if (!password || password.length < 6) {
    return "Password must be at least 6 characters";
  }
  if (name !== undefined && !String(name).trim()) {
    return "Please enter your name";
  }
  return null;
}

router.post("/register", async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = req.body.password || "";
    const name = String(req.body.name || email.split("@")[0]).trim();

    const validationError = validateCredentials(email, password, name);
    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    if (findUserByEmail(email)) {
      return res.status(409).json({ error: "An account with this email already exists" });
    }

    const id = uuidv4();
    const passwordHash = await bcrypt.hash(password, 10);
    const createdAt = Date.now();

    const user = createUser({ id, email, password_hash: passwordHash, name, created_at: createdAt });
    const publicUser = { id: user.id, email: user.email, name: user.name };
    const token = signToken(publicUser);

    res.status(201).json({ token, user: publicUser });
  } catch (err) {
    console.error("[Auth Register]", err);
    res.status(500).json({ error: "Registration failed" });
  }
});

router.post("/login", async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = req.body.password || "";

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    const row = findUserByEmail(email);

    if (!row) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const valid = await bcrypt.compare(password, row.password_hash);
    if (!valid) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const user = { id: row.id, email: row.email, name: row.name };
    const token = signToken(user);

    res.json({ token, user });
  } catch (err) {
    console.error("[Auth Login]", err);
    res.status(500).json({ error: "Login failed" });
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

export default router;
