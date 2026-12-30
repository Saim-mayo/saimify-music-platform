// utils/tokenStore.js
const crypto = require('crypto');
const env = require('../config/env');
const limits = require('../config/limits');
const RefreshToken = require('../models/refreshToken.model');

const HMAC_SECRET = env.REFRESH_TOKEN_HMAC_SECRET;
const EXPIRY_MS = limits.refreshTokenTtlMs;

if (!HMAC_SECRET) {
    throw new Error('REFRESH_TOKEN_HMAC_SECRET env var is required');
}

function hashToken(raw) {
    return crypto
        .createHmac('sha256', HMAC_SECRET)
        .update(raw)
        .digest('hex');
}
/**
 * Called on every login / register / googleLogin.
 * Creates a brand new token family. The families of other logins stay, so
 * a login on the phone does not end the session on the laptop. Expired
 * tokens are deleted by MongoDB itself (TTL index on expiresAt).
 */
async function createTokenFamily(userId) {
    const family = crypto.randomUUID();
    const raw = crypto.randomBytes(40).toString('hex');
    const tokenHash = hashToken(raw);
    await RefreshToken.create({
        tokenHash,
        userId,
        family,
        used: false,
        expiresAt: new Date(Date.now() + EXPIRY_MS),
    });

    return { raw, family };
}

/**
 * Called on /refresh.
 * Returns userId if valid, throws descriptive error otherwise.
 * Handles marking old token used and creating the next one.
 */
async function rotateToken(rawIncoming) {
    const now = Date.now();
    const incomingHash = hashToken(rawIncoming);

    const newRaw = crypto.createHmac('sha256', HMAC_SECRET).update(`${rawIncoming}:rotation`).digest('hex');
    const replacementHash = hashToken(newRaw);

    // ATOMIC: find AND mark used in one DB operation — no race window
    const existing = await RefreshToken.findOneAndUpdate(
        { tokenHash: incomingHash, used: false },
        {
            $set: {
                used: true,
                usedAt: new Date(now),
                replacementHash,
                // Only kept to notice a replay, and no browser has the token
                // any longer once its cookie has expired.
                expiresAt: new Date(now + limits.authCookieMaxAgeMs)
            }
        },
        { new: false }  // return the document BEFORE update
    );

    if (!existing) {
        // Either doesn't exist, or was already used (replay attack)
        // Check if the hash exists at all to differentiate
        const stale = await RefreshToken.findOne({ tokenHash: incomingHash });
        if (stale) {
            // Two tabs at the same moment, or an answer that got lost on a
            // bad connection. One token always leads to the same next token,
            // so it is safe to send that one again.
            if (stale.usedAt && now - stale.usedAt.getTime() < limits.refreshReuseGraceMs) {
                return { newRaw, userId: stale.userId };
            }
            // Token exists but was already used → REPLAY
            await RefreshToken.deleteMany({ userId: stale.userId, family: stale.family });
            throw Object.assign(new Error('TOKEN_REUSE'), { status: 403 });
        }
        throw Object.assign(new Error('INVALID_TOKEN'), { status: 401 });
    }

    if (existing.expiresAt < new Date()) {
        await RefreshToken.deleteOne({ _id: existing._id });
        throw Object.assign(new Error('TOKEN_EXPIRED'), { status: 401 });
    }

    await RefreshToken.create({
        tokenHash: replacementHash,
        userId: existing.userId,
        family: existing.family,
        used: false,
        expiresAt: new Date(Date.now() + EXPIRY_MS)
    });

    return { newRaw, userId: existing.userId };
}

/**
 * Called on logout.
 */
async function revokeFamily(rawToken) {
    const tokenHash = hashToken(rawToken);
    const token = await RefreshToken.findOne({ tokenHash });
    if (token) {
        await RefreshToken.deleteMany({
            userId: token.userId,
            family: token.family,
        });
    }
}

/**
 * Called after a password reset.
 * Wipes every refresh token for the user (all devices/sessions), not
 * just one family — a password reset should end every existing session,
 * not just the one that requested it.
 */
async function revokeAllSessions(userId) {
    await RefreshToken.deleteMany({ userId });
}

module.exports = { createTokenFamily, rotateToken, revokeFamily, revokeAllSessions, hashToken };