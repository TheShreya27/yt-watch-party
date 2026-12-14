const { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } = require("node:crypto");

const TOKEN_SECRET = process.env.AUTH_SECRET || "loop-watch-party-dev-secret-change-in-prod";
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

class AuthManager {
  constructor() {
    this.usersByEmail = new Map();
    this.usersById = new Map();
  }

  register({ username, email, password }) {
    const cleanName = typeof username === "string" ? username.trim() : "";
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const rawPassword = typeof password === "string" ? password : "";

    if (!cleanName || cleanName.length < 2 || cleanName.length > 32) {
      throw new Error("Name must be between 2 and 32 characters.");
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error("Please enter a valid email address.");
    }
    if (rawPassword.length < 6) {
      throw new Error("Password must be at least 6 characters.");
    }
    if (this.usersByEmail.has(cleanEmail)) {
      throw new Error("An account with this email already exists.");
    }

    const salt = randomBytes(16).toString("hex");
    const passwordHash = scryptSync(rawPassword, salt, 64).toString("hex");

    const user = {
      id: randomUUID(),
      username: cleanName,
      email: cleanEmail,
      salt,
      passwordHash,
      createdAt: Date.now(),
    };

    this.usersByEmail.set(cleanEmail, user);
    this.usersById.set(user.id, user);

    return {
      token: this._signToken(user),
      user: this._sanitizeUser(user),
    };
  }

  login({ email, password }) {
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const rawPassword = typeof password === "string" ? password : "";

    if (!cleanEmail || !rawPassword) {
      throw new Error("Email and password are required.");
    }

    const user = this.usersByEmail.get(cleanEmail);
    if (!user) {
      throw new Error("Invalid email or password.");
    }

    const candidateHash = scryptSync(rawPassword, user.salt, 64);
    const storedHash = Buffer.from(user.passwordHash, "hex");
    if (candidateHash.length !== storedHash.length || !timingSafeEqual(candidateHash, storedHash)) {
      throw new Error("Invalid email or password.");
    }

    return {
      token: this._signToken(user),
      user: this._sanitizeUser(user),
    };
  }

  verifyToken(token) {
    if (typeof token !== "string" || !token.includes(".")) {
      return null;
    }

    const [encodedPayload, signature] = token.split(".");
    if (!encodedPayload || !signature) {
      return null;
    }

    const expectedSig = createHmac("sha256", TOKEN_SECRET)
      .update(encodedPayload)
      .digest("base64url");

    const sigBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    try {
      const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
      if (!payload?.id || !payload?.username || !payload?.exp || Date.now() > payload.exp) {
        return null;
      }
      return {
        id: payload.id,
        username: payload.username,
        email: payload.email,
      };
    } catch {
      return null;
    }
  }

  _signToken(user) {
    const payload = {
      id: user.id,
      username: user.username,
      email: user.email,
      exp: Date.now() + TOKEN_TTL_MS,
    };
    const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const signature = createHmac("sha256", TOKEN_SECRET)
      .update(encodedPayload)
      .digest("base64url");
    return `${encodedPayload}.${signature}`;
  }

  _sanitizeUser(user) {
    return {
      id: user.id,
      username: user.username,
      email: user.email,
    };
  }
}

module.exports = AuthManager;
module.exports.AuthManager = AuthManager;
