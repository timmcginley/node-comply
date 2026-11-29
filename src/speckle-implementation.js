import { isFunctionBlock } from './implementation-data.js';

export const SPECKLE_SUGGESTIONS = {
  'speckle.capture-model': { category: 'Capture', name: 'Model reference' },
  'speckle.read-properties': { category: 'Capture', name: 'Read model data' },
  'ifc.capture-elements': { category: 'Capture', name: 'Select IFC elements' },
  'ifc.filter-elements': { category: 'Capture', name: 'Select IFC elements' },
  'elements.count': { category: 'Calculate', name: 'Count elements' },
  'communicate.display-value': { category: 'Communicate', name: 'Display result' }
};

export const hasSpeckleImplementation = node => !!node && Object.hasOwn(SPECKLE_SUGGESTIONS, node.functionId);
export const speckleEnabled = (node, functionId = node?.functionId) =>
  hasSpeckleImplementation(node) && node.functionId === functionId && node.implementationMode === 'speckle';

export function validateImplementationMode(node) {
  if (node.implementationMode !== undefined &&
      (!isFunctionBlock(node) || !['planning', 'github', 'speckle'].includes(node.implementationMode) ||
       node.implementationMode === 'speckle' && !hasSpeckleImplementation(node) ||
       node.implementationMode === 'github' && !node.analysisLink)) {
    throw new Error('Invalid implementation approach. GitHub requires a linked A4 analysis; Speckle requires a predefined implementation.');
  }
}

export function convertSpeckleSuggestions(records) {
  let converted = 0;
  records.toolbenchNodes = records.toolbenchNodes.map(node => {
    validateImplementationMode(node);
    if (!hasSpeckleImplementation(node) || node.kind === 'suggestion' && node.implementationMode !== undefined) return node;
    ++converted;
    return { ...node, kind: 'suggestion', category: node.category || SPECKLE_SUGGESTIONS[node.functionId].category,
      owner: node.owner || '', implementationMode: node.implementationMode || 'planning' };
  });
  return converted;
}
