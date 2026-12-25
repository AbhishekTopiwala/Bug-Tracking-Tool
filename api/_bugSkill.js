import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { validateAttachmentImage } from './_testCaseSkill.js';

let cachedBugSkill = null;

const PRIORITY_MAP = {
  P0: 'Critical',
  P1: 'High',
  P2: 'Medium',
  P3: 'Low',
  CRITICAL: 'Critical',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
};

/**
 * Load and cache skills/bug-generation/SKILL.md, stripping YAML frontmatter and developer integration notes.
 */
export function loadBugReportSkill() {
  if (cachedBugSkill) return cachedBugSkill;

  const filePath = path.resolve(process.cwd(), 'skills/bug-generation/SKILL.md');
  if (!fs.existsSync(filePath)) {
    throw new Error('Bug generation SKILL.md not found on server.');
  }

  const raw = fs.readFileSync(filePath, 'utf8');
  const versionMatch = raw.match(/^version:\s*([^\r\n]+)/m);
  const version = versionMatch ? versionMatch[1].trim() : '1.1.0';

  let body = raw.replace(/^---[\s\S]*?---\s*/m, '');
  const devSectionIdx = body.indexOf('## Application integration');
  if (devSectionIdx !== -1) {
    body = body.slice(0, devSectionIdx);
  }

  cachedBugSkill = {
    version,
    systemInstruction: body.trim(),
  };
  return cachedBugSkill;
}

export function buildBugSkillInputPayload(body = {}, attachment = null) {
  const observation = String(body.note || body.observation || '').trim().slice(0, 4000);
  return {
    observation: observation || undefined,
    attachments: attachment
      ? [{ id: attachment.id, kind: attachment.kind, status: attachment.status }]
      : [],
    module: body.module ? String(body.module).trim().slice(0, 120) : undefined,
    platform: body.platform ? String(body.platform).trim().slice(0, 60) : undefined,
    allowedEnums: {
      priority: ['Low', 'Medium', 'High', 'Critical'],
      severity: ['critical', 'major', 'minor', 'trivial'],
    },
  };
}

export function validateAndMapBugReport(rawJson, inputPayload) {
  if (!rawJson || typeof rawJson !== 'object' || Array.isArray(rawJson)) {
    throw new Error('Model response must be a JSON object.');
  }

  const status = rawJson.status === 'needs_clarification' ? 'needs_clarification' : 'ok';
  const bug = rawJson.bug && typeof rawJson.bug === 'object' ? rawJson.bug : null;

  const missingInformation = Array.isArray(rawJson.missingInformation)
    ? rawJson.missingInformation.map((m) => String(m || '').trim()).filter(Boolean).slice(0, 5)
    : [];
  const otherObservations = Array.isArray(rawJson.otherObservations)
    ? rawJson.otherObservations.map((o) => String(o || '').trim()).filter(Boolean).slice(0, 3)
    : [];

  if (!bug) {
    return {
      status: 'needs_clarification',
      title: 'Clarification Needed',
      description: missingInformation.join(' ') || 'Please provide more details about the observed defect.',
      stepsToReproduce: [],
      expectedResult: '',
      actualResult: '',
      priority: 'Medium',
      missingInformation,
      otherObservations,
    };
  }

  const rawPriority = String(bug.priority || 'Medium').toUpperCase().trim();
  const priority = PRIORITY_MAP[rawPriority] || 'Medium';

  const validAttachmentIds = new Set((inputPayload.attachments || []).map((a) => a.id));
  const evidenceRefs = Array.isArray(bug.evidenceRefs)
    ? bug.evidenceRefs.map((ref) => String(ref || '').trim()).filter((ref) => validAttachmentIds.has(ref))
    : [];

  return {
    status,
    title: String(bug.title || 'Untitled Bug').trim().slice(0, 160),
    description: String(bug.description || '').trim().slice(0, 1500),
    stepsToReproduce: Array.isArray(bug.stepsToReproduce)
      ? bug.stepsToReproduce.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 10)
      : [],
    expectedResult: bug.expectedResult ? String(bug.expectedResult).trim().slice(0, 600) : '',
    actualResult: bug.actualResult ? String(bug.actualResult).trim().slice(0, 600) : '',
    priority,
    severity: bug.severity || null,
    category: bug.category || null,
    module: bug.module || null,
    expectedResultBasis: bug.expectedResultBasis || 'unknown',
    evidenceRefs,
    missingInformation,
    otherObservations,
  };
}

export function computeBugCacheKey({ uid, orgId, inputPayload, imageBase64, skillVersion, model }) {
  const imageHash = imageBase64
    ? crypto.createHash('sha256').update(imageBase64).digest('hex').slice(0, 16)
    : 'none';
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ uid, orgId: orgId || '', inputPayload, imageHash, skillVersion, model }))
    .digest('hex');
}

export { validateAttachmentImage };
