import { handoffUrl } from './handoff-data.js';

export function implementationUrl(value) {
  if (typeof value !== 'string') throw new Error('Implementation link must be text.');
  if (value === '') return '';
  const raw = handoffUrl(value, 'Implementation link');
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.port ||
      url.pathname.split('/').filter(Boolean).length < 2) {
    throw new Error('Use an HTTPS GitHub repository, folder or file link.');
  }
  return raw;
}

export function isFunctionBlock(node) {
  return !!node && (['suggestion', 'activity', 'provider'].includes(node.kind) || !!node.functionId);
}

export function blockDisplayTitle(node) {
  return node.title.replace(/^(Capture|Connect|Calculate|Check|Compare|Communicate)\s*:\s*/i, '') || node.title;
}
