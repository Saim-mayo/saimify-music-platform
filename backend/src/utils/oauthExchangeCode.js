const crypto = require('crypto');
const env = require('../config/env');
const OAuthExchangeCode = require('../models/oauthExchangeCode.model');

const CODE_TTL_MS = 60 * 1000; // 60 seconds

const hashCode = (raw) => {
  return crypto
    .createHmac('sha256', env.OAUTH_EXCHANGE_SECRET)
    .update(raw)
    .digest('hex');
};

const createExchangeCode = async (userId) => {
  const rawCode = crypto.randomBytes(32).toString('hex');
  const codeHash = hashCode(rawCode);
  const expiresAt = new Date(Date.now() + CODE_TTL_MS);

  await OAuthExchangeCode.create({ codeHash, userId, expiresAt });

  return rawCode;
};

const consumeExchangeCode = async (rawCode) => {
  if (!rawCode) return null;
  const codeHash = hashCode(rawCode);

  const record = await OAuthExchangeCode.findOneAndUpdate(
    { codeHash, used: false, expiresAt: { $gt: new Date() } },
    { $set: { used: true } },
    { new: false }
  );

  if (!record) return null;
  return record.userId;
};

module.exports = { createExchangeCode, consumeExchangeCode };
