const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require('@simplewebauthn/server');
const { db } = require('../db');
const {
  signToken,
  verifyToken,
  formatPublicUser,
  requireAuth,
} = require('../middleware/auth');

const router = express.Router();

// In-memory challenge / OAuth state stores with TTL
const challengeStore = new Map(); // key -> { challenge, userId?, expiresAt }
const oauthStateStore = new Map(); // state -> { linkUserId?, expiresAt }
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

function cleanupExpired(map) {
  const now = Date.now();
  for (const [k, v] of map.entries()) {
    if (!v || v.expiresAt < now) map.delete(k);
  }
}

function resolveWebAuthnConfig(req) {
  const originHeader = req.get('origin') || '';
  let origin = (process.env.RP_ORIGIN || '').trim();
  if (!origin) {
    if (originHeader) {
      origin = originHeader;
    } else {
      const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
      origin = `${proto}://${req.get('host') || 'localhost:3000'}`;
    }
  }
  let rpID = (process.env.RP_ID || '').trim();
  if (!rpID) {
    try {
      rpID = new URL(origin).hostname;
    } catch {
      rpID = req.hostname || 'localhost';
    }
  }
  return { rpName: 'Rotina', rpID, origin };
}

function isGoogleConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_ID.trim() &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_CLIENT_SECRET.trim()
  );
}

function resolveGoogleCallbackUrl(req) {
  if (process.env.GOOGLE_CALLBACK_URL && process.env.GOOGLE_CALLBACK_URL.trim()) {
    return process.env.GOOGLE_CALLBACK_URL.trim();
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  return `${proto}://${req.get('host') || 'localhost:3000'}/api/auth/google/callback`;
}

function validateStrongPassword(password) {
  if (typeof password !== 'string') return false;
  return (
    password.length >= 7 &&
    password.length <= 23 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password) &&
    /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password)
  );
}

function parseTransports(raw) {
  if (!raw) return undefined;
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : undefined;
  } catch {
    return undefined;
  }
}

/* ==================== PUBLIC PROVIDERS ==================== */

router.get('/providers', (_req, res) => {
  return res.json({
    googleEnabled: isGoogleConfigured(),
    passkeysEnabled: true,
  });
});

/* ==================== CLASSIC AUTH ==================== */

router.post('/register', (_req, res) => {
  return res.status(403).json({
    error: 'Cadastro público desabilitado. Utilize as credenciais configuradas no .env.',
  });
});

router.post('/login', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    return res.status(400).json({ error: 'Informe e-mail e senha.' });
  }

  const row = db
    .prepare('SELECT id, name, email, role, google_id, password_hash, created_at FROM users WHERE email = ?')
    .get(email);

  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
  }

  const user = formatPublicUser(row);
  const token = signToken(user);

  return res.json({ token, user });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

/* ==================== PROFILE & PASSWORD ==================== */

router.put('/profile', requireAuth, (req, res) => {
  let nextName = '';
  if (typeof req.body?.name === 'string') {
    nextName = req.body.name.trim();
  } else {
    const first = typeof req.body?.firstName === 'string' ? req.body.firstName.trim() : '';
    const last = typeof req.body?.lastName === 'string' ? req.body.lastName.trim() : '';
    nextName = [first, last].filter(Boolean).join(' ').trim();
  }

  if (!nextName) {
    return res.status(400).json({ error: 'O nome não pode ficar vazio.' });
  }
  if (nextName.length > 120) {
    return res.status(400).json({ error: 'Nome muito longo (máximo 120 caracteres).' });
  }

  db.prepare('UPDATE users SET name = ? WHERE id = ?').run(nextName, req.userId);
  const updatedRow = db
    .prepare('SELECT id, name, email, role, google_id, created_at FROM users WHERE id = ?')
    .get(req.userId);

  return res.json({
    message: 'Nome atualizado com sucesso.',
    user: formatPublicUser(updatedRow),
  });
});

router.put('/password', requireAuth, (req, res) => {
  const currentPassword =
    typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  const confirmPassword =
    typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : newPassword;

  if (!currentPassword) {
    return res.status(400).json({ error: 'Informe sua senha atual.' });
  }
  if (newPassword !== confirmPassword) {
    return res.status(400).json({ error: 'As senhas não coincidem.' });
  }
  if (!validateStrongPassword(newPassword)) {
    return res.status(400).json({
      error:
        'A nova senha deve ter entre 7 e 23 caracteres e incluir maiúscula, minúscula, número e caractere especial.',
    });
  }

  const row = db
    .prepare('SELECT id, password_hash FROM users WHERE id = ?')
    .get(req.userId);
  if (!row || !bcrypt.compareSync(currentPassword, row.password_hash)) {
    return res.status(401).json({ error: 'Senha atual incorreta.' });
  }

  const nextHash = bcrypt.hashSync(newPassword, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, req.userId);

  return res.json({ message: 'Senha atualizada com sucesso.' });
});

/* ==================== PASSKEYS (WEBAUTHN) ==================== */

router.get('/passkeys', requireAuth, (req, res) => {
  const rows = db
    .prepare(`
      SELECT id, name, device_type, backed_up, created_at
      FROM passkeys
      WHERE user_id = ?
      ORDER BY created_at DESC, id DESC
    `)
    .all(req.userId);
  return res.json(rows);
});

router.post('/passkeys/register/options', requireAuth, async (req, res) => {
  try {
    cleanupExpired(challengeStore);
    const { rpName, rpID } = resolveWebAuthnConfig(req);
    const userPasskeys = db
      .prepare('SELECT credential_id, transports FROM passkeys WHERE user_id = ?')
      .all(req.userId);

    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: req.user.email,
      userDisplayName: req.user.name,
      attestationType: 'none',
      excludeCredentials: userPasskeys.map((pk) => ({
        id: pk.credential_id,
        transports: parseTransports(pk.transports),
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    });

    const key = `reg:${req.userId}`;
    challengeStore.set(key, {
      challenge: options.challenge,
      userId: req.userId,
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
    });

    return res.json(options);
  } catch (err) {
    return res.status(500).json({ error: `Erro ao gerar opções de passkey: ${err.message}` });
  }
});

router.post('/passkeys/register/verify', requireAuth, async (req, res) => {
  try {
    cleanupExpired(challengeStore);
    const key = `reg:${req.userId}`;
    const saved = challengeStore.get(key);
    if (!saved) {
      return res.status(400).json({ error: 'Desafio WebAuthn expirado. Tente novamente.' });
    }

    const { rpID, origin } = resolveWebAuthnConfig(req);
    const response = req.body?.response || req.body;
    const name = typeof req.body?.name === 'string' && req.body.name.trim()
      ? req.body.name.trim().slice(0, 80)
      : 'Passkey';

    const verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: saved.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
    });

    challengeStore.delete(key);

    if (!verification.verified || !verification.registrationInfo) {
      return res.status(400).json({ error: 'Não foi possível validar a passkey.' });
    }

    const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
    const publicKeyBase64 = Buffer.from(credential.publicKey).toString('base64');
    const transportsJson = credential.transports ? JSON.stringify(credential.transports) : null;

    const r = db
      .prepare(`
        INSERT INTO passkeys (user_id, name, credential_id, public_key, counter, device_type, backed_up, transports)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        req.userId,
        name,
        credential.id,
        publicKeyBase64,
        credential.counter || 0,
        credentialDeviceType || 'singleDevice',
        credentialBackedUp ? 1 : 0,
        transportsJson
      );

    const created = db
      .prepare('SELECT id, name, device_type, backed_up, created_at FROM passkeys WHERE id = ?')
      .get(r.lastInsertRowid);

    return res.status(201).json({ verified: true, passkey: created });
  } catch (err) {
    return res.status(400).json({ error: `Falha ao registrar passkey: ${err.message}` });
  }
});

router.patch('/passkeys/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }
  if (!name) {
    return res.status(400).json({ error: 'Informe um nome para a passkey.' });
  }

  const r = db
    .prepare('UPDATE passkeys SET name = ? WHERE id = ? AND user_id = ?')
    .run(name.slice(0, 80), id, req.userId);
  if (r.changes === 0) {
    return res.status(404).json({ error: 'Passkey não encontrada.' });
  }

  const updated = db
    .prepare('SELECT id, name, device_type, backed_up, created_at FROM passkeys WHERE id = ?')
    .get(id);
  return res.json(updated);
});

router.delete('/passkeys/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }
  const r = db
    .prepare('DELETE FROM passkeys WHERE id = ? AND user_id = ?')
    .run(id, req.userId);
  if (r.changes === 0) {
    return res.status(404).json({ error: 'Passkey não encontrada.' });
  }
  return res.json({ message: 'Passkey removida com sucesso.', id });
});

router.post('/passkeys/login/options', async (req, res) => {
  try {
    cleanupExpired(challengeStore);
    const { rpID } = resolveWebAuthnConfig(req);
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    let allowCredentials;
    if (email) {
      const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (user) {
        const pks = db
          .prepare('SELECT credential_id, transports FROM passkeys WHERE user_id = ?')
          .all(user.id);
        if (pks.length > 0) {
          allowCredentials = pks.map((pk) => ({
            id: pk.credential_id,
            transports: parseTransports(pk.transports),
          }));
        }
      }
    }

    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'preferred',
      allowCredentials,
    });

    const challengeId = crypto.randomUUID();
    challengeStore.set(`auth:${challengeId}`, {
      challenge: options.challenge,
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
    });

    return res.json({ options, challengeId });
  } catch (err) {
    return res.status(500).json({ error: `Erro ao gerar desafio de login: ${err.message}` });
  }
});

router.post('/passkeys/login/verify', async (req, res) => {
  try {
    cleanupExpired(challengeStore);
    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
    const response = req.body?.response;
    if (!challengeId || !response?.id) {
      return res.status(400).json({ error: 'Dados de autenticação incompletos.' });
    }

    const saved = challengeStore.get(`auth:${challengeId}`);
    if (!saved) {
      return res.status(400).json({ error: 'Desafio expirado. Tente novamente.' });
    }

    const pk = db
      .prepare('SELECT * FROM passkeys WHERE credential_id = ?')
      .get(response.id);
    if (!pk) {
      return res.status(401).json({ error: 'Passkey não reconhecida.' });
    }

    const { rpID, origin } = resolveWebAuthnConfig(req);
    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: saved.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: pk.credential_id,
        publicKey: new Uint8Array(Buffer.from(pk.public_key, 'base64')),
        counter: Number(pk.counter) || 0,
        transports: parseTransports(pk.transports),
      },
    });

    challengeStore.delete(`auth:${challengeId}`);

    if (!verification.verified) {
      return res.status(401).json({ error: 'Falha na verificação da passkey.' });
    }

    db.prepare('UPDATE passkeys SET counter = ? WHERE id = ?').run(
      verification.authenticationInfo.newCounter,
      pk.id
    );

    const userRow = db
      .prepare('SELECT id, name, email, role, google_id, created_at FROM users WHERE id = ?')
      .get(pk.user_id);
    if (!userRow) {
      return res.status(401).json({ error: 'Usuário não encontrado.' });
    }

    const user = formatPublicUser(userRow);
    const token = signToken(user);
    return res.json({ token, user });
  } catch (err) {
    return res.status(400).json({ error: `Erro ao autenticar com passkey: ${err.message}` });
  }
});

/* ==================== GOOGLE OAUTH ==================== */

router.get('/google', (req, res) => {
  if (!isGoogleConfigured()) {
    return res.redirect('/?auth_error=google_not_configured');
  }

  cleanupExpired(oauthStateStore);
  const state = crypto.randomBytes(24).toString('hex');
  let linkUserId = null;

  if (typeof req.query?.link_token === 'string' && req.query.link_token.trim()) {
    try {
      const payload = verifyToken(req.query.link_token.trim());
      linkUserId = Number(payload.sub) || null;
    } catch {
      return res.redirect('/?auth_error=invalid_link_token');
    }
  }

  oauthStateStore.set(state, {
    linkUserId,
    expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
  });

  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID.trim(),
    redirect_uri: resolveGoogleCallbackUrl(req),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });

  return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

router.get('/google/callback', async (req, res) => {
  if (!isGoogleConfigured()) {
    return res.redirect('/?auth_error=google_not_configured');
  }

  cleanupExpired(oauthStateStore);
  const code = typeof req.query?.code === 'string' ? req.query.code : '';
  const state = typeof req.query?.state === 'string' ? req.query.state : '';
  const savedState = state ? oauthStateStore.get(state) : null;

  if (!code || !savedState) {
    return res.redirect('/?auth_error=google_invalid_state');
  }
  oauthStateStore.delete(state);

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET.trim(),
        redirect_uri: resolveGoogleCallbackUrl(req),
        grant_type: 'authorization_code',
      }),
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      return res.redirect('/?auth_error=google_token_error');
    }

    const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = await profileRes.json();
    if (!profileRes.ok || !profile.id) {
      return res.redirect('/?auth_error=google_profile_error');
    }

    // Mode 1: Linking Google to an already authenticated user
    if (savedState.linkUserId) {
      const taken = db
        .prepare('SELECT id FROM users WHERE google_id = ? AND id != ?')
        .get(String(profile.id), savedState.linkUserId);
      if (taken) {
        return res.redirect('/?auth_error=google_already_linked');
      }
      db.prepare('UPDATE users SET google_id = ? WHERE id = ?').run(
        String(profile.id),
        savedState.linkUserId
      );
      const userRow = db
        .prepare('SELECT id, name, email, role, google_id, created_at FROM users WHERE id = ?')
        .get(savedState.linkUserId);
      const jwtToken = signToken(formatPublicUser(userRow));
      return res.redirect(`/#oauth_token=${encodeURIComponent(jwtToken)}`);
    }

    // Mode 2: Login with Google (match by google_id or email)
    let userRow = db
      .prepare('SELECT id, name, email, role, google_id, created_at FROM users WHERE google_id = ?')
      .get(String(profile.id));

    if (!userRow && profile.email) {
      userRow = db
        .prepare('SELECT id, name, email, role, google_id, created_at FROM users WHERE email = ?')
        .get(String(profile.email).trim().toLowerCase());
      if (userRow) {
        db.prepare('UPDATE users SET google_id = ? WHERE id = ?').run(
          String(profile.id),
          userRow.id
        );
        userRow.google_id = String(profile.id);
      }
    }

    if (!userRow) {
      return res.redirect('/?auth_error=google_user_not_found');
    }

    const jwtToken = signToken(formatPublicUser(userRow));
    return res.redirect(`/#oauth_token=${encodeURIComponent(jwtToken)}`);
  } catch {
    return res.redirect('/?auth_error=google_failed');
  }
});

router.delete('/google/link', requireAuth, (req, res) => {
  db.prepare('UPDATE users SET google_id = NULL WHERE id = ?').run(req.userId);
  const updatedRow = db
    .prepare('SELECT id, name, email, role, google_id, created_at FROM users WHERE id = ?')
    .get(req.userId);
  return res.json({
    message: 'Conta Google desvinculada com sucesso.',
    user: formatPublicUser(updatedRow),
  });
});

module.exports = router;
