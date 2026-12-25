/**
 * Vercel Serverless Function: /api/generate-test-cases
 * Integrates skills/test-case-generation/SKILL.md with Gemini JSON output,
 * schema validation, deduplication, caching, and bounded retries.
 */

import {
  verifyFirebaseToken,
  checkAndIncrementQuota,
  setCorsHeaders,
  sendError,
  GoogleGenerativeAI,
} from './_geminiHelper.js';
import {
  COVERAGE_MODES,
  loadTestCaseSkill,
  buildSkillInputPayload,
  validateAttachmentImage,
  validateAndMapTestCases,
  computeRequestCacheKey,
} from './_testCaseSkill.js';

const MODEL_NAME = 'gemini-3.5-flash-lite';
const REQUEST_TIMEOUT_MS = 25000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const responseCache = new Map();

function getCachedResponse(key) {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCachedResponse(key, data) {
  if (responseCache.size > 100) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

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
      const err = new Error('AI generation timed out. Please try Standard or Quick mode.');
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

  // ── Validate & Normalize Input ────────────────────────────────────────────
  const body = req.body || {};
  const { imageBase64, imageMimeType, organizationId } = body;
  const imgCheck = validateAttachmentImage(imageBase64, imageMimeType);
  if (!imgCheck.valid) {
    return sendError(res, 400, imgCheck.error);
  }
  const inputPayload = buildSkillInputPayload({
    ...body,
    attachments: imgCheck.attachment ? [{ id: imgCheck.attachment.id, kind: imgCheck.attachment.kind, status: imgCheck.attachment.status }] : [],
  });

  if (!inputPayload.requirement && !imgCheck.attachment) {
    return sendError(res, 400, 'Please provide a requirement description or upload a screenshot.');
  }

  // ── Load Skill & Check Cache ──────────────────────────────────────────────
  let skill;
  try {
    skill = loadTestCaseSkill();
  } catch (err) {
    console.error('[generateTestCases] Skill load error:', err.message);
    return sendError(res, 500, 'Test case generation skill configuration missing on server.');
  }

  const cacheKey = computeRequestCacheKey({
    uid,
    orgId: organizationId,
    inputPayload,
    imageBase64,
    skillVersion: skill.version,
    model: MODEL_NAME,
  });

  const cached = getCachedResponse(cacheKey);
  if (cached) {
    return res.status(200).json({ ...cached, cached: true });
  }

  // ── Quota Check ───────────────────────────────────────────────────────────
  try {
    await checkAndIncrementQuota(organizationId, idToken);
  } catch (err) {
    if (err.message === 'QUOTA_EXCEEDED') {
      return sendError(res, 429, 'AI generation quota exceeded for your organization.');
    }
    console.error('[generateTestCases] Quota check warning:', err.message);
  }

  // ── Gemini Request (Single Call + Max 1 Bounded Retry) ────────────────────
  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
  if (!apiKey) return sendError(res, 500, 'GEMINI_API_KEY not configured on server');

  const genAI = new GoogleGenerativeAI(apiKey);
  const modeConfig = COVERAGE_MODES[inputPayload.coverageMode] || COVERAGE_MODES.standard;

  const model = genAI.getGenerativeModel({
    model: MODEL_NAME,
    systemInstruction: skill.systemInstruction,
    generationConfig: {
      responseMimeType: 'application/json',
      maxOutputTokens: modeConfig.maxOutputTokens,
      temperature: 0.2,
    },
  });

  const serializedInput = JSON.stringify({
    ...inputPayload,
    requirement: inputPayload.requirement || 'Analyze the attached UI screenshot and generate test cases.',
  });

  const contents = [];
  if (imageBase64 && imageMimeType) {
    contents.push({ inlineData: { data: imageBase64, mimeType: imageMimeType } });
  }
  contents.push({ text: serializedInput });

  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const result = await generateWithTimeout(model, contents, REQUEST_TIMEOUT_MS);
      const rawText = result.response.text();
      const parsed = parseJsonStrict(rawText);
      const mapped = validateAndMapTestCases(parsed, inputPayload);

      setCachedResponse(cacheKey, mapped);
      return res.status(200).json(mapped);
    } catch (error) {
      lastError = error;
      if (error.code === 'ETIMEDOUT') {
        return sendError(res, 504, error.message);
      }
      if (isDailyQuotaOrAuthError(error)) {
        const status = error.status === 429 ? 429 : 502;
        return sendError(res, status, 'Gemini API quota or authentication error. Please try again later.');
      }

      const retryable = attempt === 1 && (isTransientError(error) || error instanceof SyntaxError);
      if (retryable) {
        const retryAfterSec = Number(error?.headers?.get?.('retry-after'));
        const delayMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? Math.min(retryAfterSec * 1000, 4000)
          : 1200;
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      break;
    }
  }

  console.error('[generateTestCases] Generation failed:', lastError?.message);
  if (lastError instanceof SyntaxError) {
    return sendError(res, 502, 'AI returned an invalid or truncated response. Please try again.');
  }
  if (isTransientError(lastError)) {
    return sendError(res, 429, 'AI service is temporarily busy. Please wait a moment and try again.');
  }
  return sendError(res, 500, 'Failed to generate test cases. Please try again.');
}
