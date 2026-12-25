/**
 * Vercel Serverless Function: /api/generate-bug-from-note
 * Integrates skills/bug-generation/SKILL.md (v1.1.0) with Gemini JSON output,
 * schema validation, multimodal evidence, caching, and bounded retries.
 */

import {
  verifyFirebaseToken,
  checkAndIncrementQuota,
  setCorsHeaders,
  sendError,
  GoogleGenerativeAI,
} from './_geminiHelper.js';
import {
  loadBugReportSkill,
  buildBugSkillInputPayload,
  validateAndMapBugReport,
  computeBugCacheKey,
  validateAttachmentImage,
} from './_bugSkill.js';

const MODEL_NAME = 'gemini-3.5-flash-lite';
const REQUEST_TIMEOUT_MS = 25000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const bugCache = new Map();

function parseJsonStrict(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  return JSON.parse(cleaned);
}

function isDailyQuotaOrAuthError(err) {
  const msg = String(err?.message || '').toLowerCase();
  const status = err?.status;
  return (
    status === 401 ||
    status === 403 ||
    msg.includes('api key') ||
    msg.includes('invalid_argument') ||
    msg.includes('daily') ||
    msg.includes('quota exceeded')
  );
}

function isTransientError(err) {
  const status = err?.status;
  const msg = String(err?.message || '').toLowerCase();
  return status === 503 || status === 429 || msg.includes('503') || msg.includes('429') || msg.includes('high demand');
}

async function generateWithTimeout(model, contents, timeoutMs) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error('AI bug generation timed out. Please try again.');
      err.code = 'ETIMEDOUT';
      reject(err);
    }, timeoutMs);
  });

  try {
    return await Promise.race([model.generateContent(contents), timeoutPromise]);
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return sendError(res, 405, 'Method Not Allowed');

  // ── Auth ──────────────────────────────────────────────────────────────────
  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!idToken) return sendError(res, 401, 'Missing Authorization token');

  let uid;
  try {
    ({ uid } = await verifyFirebaseToken(idToken));
  } catch {
    return sendError(res, 401, 'Invalid or expired token');
  }

  // ── Validate Input ────────────────────────────────────────────────────────
  const body = req.body || {};
  const { imageBase64 = null, imageMimeType = null, organizationId } = body;
  const imgCheck = validateAttachmentImage(imageBase64, imageMimeType);
  if (!imgCheck.valid) {
    return sendError(res, 400, imgCheck.error);
  }

  const inputPayload = buildBugSkillInputPayload(body, imgCheck.attachment);
  if (!inputPayload.observation && !imgCheck.attachment) {
    return sendError(res, 400, 'Either a QA note or an image is required');
  }

  // ── Load Skill & Check Cache ──────────────────────────────────────────────
  let skill;
  try {
    skill = loadBugReportSkill();
  } catch (err) {
    console.error('[generateBugFromNote] Skill load error:', err.message);
    return sendError(res, 500, 'Bug generation skill configuration missing on server.');
  }

  const cacheKey = computeBugCacheKey({
    uid,
    orgId: organizationId,
    inputPayload,
    imageBase64,
    skillVersion: skill.version,
    model: MODEL_NAME,
  });

  const cachedEntry = bugCache.get(cacheKey);
  if (cachedEntry && Date.now() <= cachedEntry.expiresAt) {
    return res.status(200).json({ ...cachedEntry.data, cached: true });
  }

  // ── Quota Check ───────────────────────────────────────────────────────────
  try {
    await checkAndIncrementQuota(organizationId, idToken);
  } catch (err) {
    if (err.message === 'QUOTA_EXCEEDED') {
      return sendError(res, 429, 'AI generation quota exceeded for your organization.');
    }
    console.error('[generateBugFromNote] Quota error:', err.message);
  }

  // ── Gemini Request ────────────────────────────────────────────────────────
  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
  if (!apiKey) return sendError(res, 500, 'GEMINI_API_KEY not configured on server');

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: MODEL_NAME,
    systemInstruction: skill.systemInstruction,
    generationConfig: {
      responseMimeType: 'application/json',
      maxOutputTokens: 1600,
      temperature: 0.2,
    },
  });

  const contents = [];
  if (imageBase64 && imageMimeType) {
    contents.push({ inlineData: { data: imageBase64, mimeType: imageMimeType } });
  }
  contents.push({ text: JSON.stringify(inputPayload) });

  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const result = await generateWithTimeout(model, contents, REQUEST_TIMEOUT_MS);
      const parsed = parseJsonStrict(result.response.text());
      const mapped = validateAndMapBugReport(parsed, inputPayload);

      if (bugCache.size > 100) {
        const oldestKey = bugCache.keys().next().value;
        if (oldestKey) bugCache.delete(oldestKey);
      }
      bugCache.set(cacheKey, { data: mapped, expiresAt: Date.now() + CACHE_TTL_MS });

      return res.status(200).json(mapped);
    } catch (error) {
      lastError = error;
      if (error.code === 'ETIMEDOUT') {
        return sendError(res, 504, error.message);
      }
      if (isDailyQuotaOrAuthError(error)) {
        return sendError(res, error.status === 429 ? 429 : 502, 'Gemini API quota or authentication error.');
      }
      const retryable = attempt === 1 && (isTransientError(error) || error instanceof SyntaxError);
      if (retryable) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      break;
    }
  }

  console.error('[generateBugFromNote] Gemini error:', lastError?.message);
  if (lastError instanceof SyntaxError) {
    return sendError(res, 502, 'AI returned an invalid or truncated response. Please try again.');
  }
  if (isTransientError(lastError)) {
    return sendError(res, 429, 'AI service is temporarily busy. Please try again shortly.');
  }
  return sendError(res, 500, 'Failed to generate bug report. Please try again.');
}
