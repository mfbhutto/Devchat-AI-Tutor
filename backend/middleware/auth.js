import jwt from "jsonwebtoken";

function getJwtSecret() {
  return process.env.JWT_SECRET || "devchat-dev-secret-change-in-production";
}

export function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, name: user.name },
    getJwtSecret(),
    { expiresIn: "30d" }
  );
}

function readBearerUser(req) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;

  try {
    const payload = jwt.verify(header.slice(7), getJwtSecret());
    return { id: payload.sub, email: payload.email, name: payload.name };
  } catch {
    return null;
  }
}

export function requireAuth(req, res, next) {
  const user = readBearerUser(req);
  if (!user) {
    return res.status(401).json({ error: "Authentication required" });
  }

  req.user = user;
  req.ownerId = user.id;
  next();
}

export function optionalAuth(req, res, next) {
  const user = readBearerUser(req);
  req.user = user;
  req.ownerId = user?.id || resolveGuestOwnerId(req);
  next();
}

export function resolveOwner(req, res, next) {
  optionalAuth(req, res, next);
}

function resolveGuestOwnerId(req) {
  const guestId = req.headers["x-guest-id"];
  if (typeof guestId === "string" && guestId.length >= 8 && guestId.length <= 64) {
    return guestId;
  }
  return "guest-shared";
}
