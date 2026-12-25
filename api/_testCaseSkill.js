import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export const COVERAGE_MODES = {
  quick: { cap: 8, maxOutputTokens: 2400 },
  standard: { cap: 15, maxOutputTokens: 4200 },
  comprehensive: { cap: 25, maxOutputTokens: 6800 },
};

export const VALID_TYPES = new Set([
  'positive',
  'negative',
  'boundary',
  'business_logic',
  'permission',
  'data_integrity',
  'integration',
  'ui',
  'reliability',
  'security',
  'performance',
]);

export const VALID_PRIORITIES = new Set(['P0', 'P1', 'P2', 'P3']);
export const VALID_BASIS = new Set(['requirement', 'exploratory']);

export const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export function validateAttachmentImage(imageBase64, imageMimeType) {
  if (!imageBase64 && !imageMimeType) return { valid: true, attachment: null };
  if (!imageBase64 || !imageMimeType) {
    return { valid: false, error: 'Both imageBase64 and imageMimeType are required.' };
  }
  const mime = String(imageMimeType).toLowerCase().trim();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
    return { valid: false, error: 'Unsupported image type. Allowed: PNG, JPEG, WebP.' };
  }
  const approxBytes = Math.ceil((String(imageBase64).length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES) {
    return { valid: false, error: 'Image exceeds 4 MB limit.' };
  }
  return {
    valid: true,
    attachment: {
      id: 'IMG_1',
      kind: 'actual_screen',
      status: 'available',
      mimeType: mime,
    },
  };
}

let cachedSkill = null;

/**
 * Load and cache SKILL.md, stripping YAML frontmatter and developer integration notes.
 */
export function loadTestCaseSkill() {
  if (cachedSkill) return cachedSkill;

  const candidates = [
    path.resolve(process.cwd(), 'skills/test-case-generation/SKILL.md'),
  ];

  let raw = '';
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      raw = fs.readFileSync(filePath, 'utf8');
      break;
    }
  }

  if (!raw) {
    throw new Error('Test case generation SKILL.md not found on server.');
  }

  // Extract version from frontmatter if present
  const versionMatch = raw.match(/^version:\s*([^\r\n]+)/m);
  const version = versionMatch ? versionMatch[1].trim() : '1.0.0';

  // Strip YAML frontmatter
  let body = raw.replace(/^---[\s\S]*?---\s*/m, '');

  // Strip developer integration section (must not be sent to runtime model)
  const devSectionIdx = body.indexOf('## Qualia integration');
  if (devSectionIdx !== -1) {
    body = body.slice(0, devSectionIdx);
  }

  cachedSkill = {
    version,
    systemInstruction: body.trim(),
  };
  return cachedSkill;
}

/**
 * Normalize and bound caller input according to SKILL.md input contract.
 */
export function buildSkillInputPayload(body = {}) {
  const requirement = String(body.requirement || body.featureDescription || '').trim();
  const modeRaw = String(body.coverageMode || 'standard').toLowerCase().trim();
  const coverageMode = Object.prototype.hasOwnProperty.call(COVERAGE_MODES, modeRaw)
    ? modeRaw
    : 'standard';

  const modeCap = COVERAGE_MODES[coverageMode].cap;
  const callerMax = Number.isInteger(Number(body.maxCases)) && Number(body.maxCases) > 0
    ? Number(body.maxCases)
    : modeCap;
  const maxCases = Math.min(modeCap, callerMax);

  const normalizeStringList = (val, limit = 10) => {
    if (!Array.isArray(val)) {
      if (typeof val === 'string' && val.trim()) {
        return val.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, limit);
      }
      return [];
    }
    return val.map((s) => String(s || '').trim()).filter(Boolean).slice(0, limit);
  };

  const existingTestCases = Array.isArray(body.existingTestCases)
    ? body.existingTestCases
        .slice(0, 30)
        .map((tc) => ({
          id: tc?.id ? String(tc.id).slice(0, 32) : undefined,
          title: String(tc?.title || '').trim().slice(0, 140),
          type: tc?.type ? String(tc.type).slice(0, 32) : undefined,
        }))
        .filter((tc) => tc.title)
    : [];

  return {
    requirement: requirement.slice(0, 4000),
    attachments: Array.isArray(body.attachments) ? body.attachments.slice(0, 3) : [],
    module: body.module ? String(body.module).trim().slice(0, 120) : undefined,
    platform: body.platform ? String(body.platform).trim().slice(0, 60) : undefined,
    acceptanceCriteria: normalizeStringList(body.acceptanceCriteria, 12),
    businessRules: normalizeStringList(body.businessRules, 12),
    roles: normalizeStringList(body.roles, 8),
    existingTestCases,
    coverageMode,
    maxCases,
    additionalContext: body.additionalContext
      ? String(body.additionalContext).trim().slice(0, 1000)
      : undefined,
  };
}

function normalizeSignature(title, steps = []) {
  const normTitle = String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const normFirstStep = String(steps[0] || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return `${normTitle}|${normFirstStep}`;
}

/**
 * Validate raw model JSON against SKILL.md output contract, deduplicate, and map to Qualia schema.
 */
export function validateAndMapTestCases(rawJson, inputPayload) {
  if (!rawJson || typeof rawJson !== 'object' || Array.isArray(rawJson)) {
    throw new Error('Model response must be a JSON object.');
  }

  const status = rawJson.status === 'needs_clarification' ? 'needs_clarification' : 'ok';
  const rawCases = Array.isArray(rawJson.testCases) ? rawJson.testCases : [];
  const cap = inputPayload.maxCases || 15;

  const seenSignatures = new Set(
    (inputPayload.existingTestCases || []).map((tc) => normalizeSignature(tc.title, tc.steps || []))
  );
  const seenTitles = new Set(
    (inputPayload.existingTestCases || []).map((tc) =>
      String(tc.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    )
  );

  const normalizedCases = [];
  for (const item of rawCases) {
    if (!item || typeof item !== 'object') continue;
    const title = String(item.title || '').trim().slice(0, 180);
    const steps = Array.isArray(item.steps)
      ? item.steps.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 12)
      : [];
    const expectedResult = String(item.expectedResult || item.expected || '').trim().slice(0, 500);

    if (!title || steps.length === 0 || !expectedResult) continue;

    const titleKey = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const sig = normalizeSignature(title, steps);
    if (seenTitles.has(titleKey) || seenSignatures.has(sig)) continue;
    seenTitles.add(titleKey);
    seenSignatures.add(sig);

    const typeRaw = String(item.type || 'positive').toLowerCase().trim();
    const type = VALID_TYPES.has(typeRaw) ? typeRaw : 'positive';
    const priorityRaw = String(item.priority || 'P2').toUpperCase().trim();
    const priority = VALID_PRIORITIES.has(priorityRaw) ? priorityRaw : 'P2';
    const basisRaw = String(item.basis || 'requirement').toLowerCase().trim();
    const basis = VALID_BASIS.has(basisRaw) ? basisRaw : 'requirement';

    const permanentId = `TC-${String(normalizedCases.length + 1).padStart(3, '0')}`;
    const validAttachmentIds = new Set((inputPayload.attachments || []).map((a) => a.id));
    const evidenceRefs = Array.isArray(item.evidenceRefs)
      ? item.evidenceRefs.map((ref) => String(ref || '').trim()).filter((ref) => validAttachmentIds.has(ref))
      : [];

    normalizedCases.push({
      id: permanentId,
      title,
      module: String(item.module || inputPayload.module || 'General').trim().slice(0, 80),
      type,
      priority,
      basis,
      requirementRef: String(item.requirementRef || '').trim().slice(0, 140),
      evidenceRefs,
      preconditions: Array.isArray(item.preconditions)
        ? item.preconditions.map((p) => String(p || '').trim()).filter(Boolean).slice(0, 6)
        : [],
      testData: String(item.testData || '').trim().slice(0, 240),
      steps,
      expectedResult,
      expected: expectedResult, // Legacy Qualia TestCasesPage & CSV compatibility
      executionStatus: 'unexecuted',
    });

    if (normalizedCases.length >= cap) break;
  }

  // Group into Qualia's existing 3 tabs (positive / negative / edge) while preserving full metadata
  const positive = [];
  const negative = [];
  const edge = [];

  for (const tc of normalizedCases) {
    if (tc.type === 'positive') {
      positive.push(tc);
    } else if (tc.type === 'negative' || tc.type === 'permission' || tc.type === 'security') {
      negative.push(tc);
    } else {
      edge.push(tc);
    }
  }

  const clarifications = Array.isArray(rawJson.clarifications)
    ? rawJson.clarifications.map((c) => String(c || '').trim()).filter(Boolean).slice(0, 8)
    : [];
  const remainingCoverage = Array.isArray(rawJson.remainingCoverage)
    ? rawJson.remainingCoverage.map((r) => String(r || '').trim()).filter(Boolean).slice(0, 5)
    : [];

  return {
    status,
    coverageMode: inputPayload.coverageMode,
    testCases: normalizedCases,
    positive,
    negative,
    edge,
    clarifications,
    coverageLimited: Boolean(rawJson.coverageLimited),
    remainingCoverage,
  };
}

export function computeRequestCacheKey({ uid, orgId, inputPayload, imageBase64, skillVersion, model }) {
  const imageHash = imageBase64
    ? crypto.createHash('sha256').update(imageBase64).digest('hex').slice(0, 16)
    : 'none';
  const raw = JSON.stringify({
    uid,
    orgId: orgId || '',
    inputPayload,
    imageHash,
    skillVersion,
    model,
  });
  return crypto.createHash('sha256').update(raw).digest('hex');
}
