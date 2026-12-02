export const CONSENT_VERSION = 'flywheel-plan-follow-up-v1';
const roles = new Set(['coach', 'creator', 'designer']);
const stages = new Set(['attract', 'engage', 'convert', 'ascend']);

export function validateLead(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (value.website !== '' || value.consent !== true) return null;
  if (!roles.has(value.role) || !stages.has(value.stage)) return null;
  if (typeof value.email !== 'string') return null;
  const email = value.email.trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(email)) return null;
  const local = email.slice(0, email.indexOf('@'));
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return null;
  return { email, role: value.role, stage: value.stage };
}
