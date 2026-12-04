import {
  decisionAuthoringScmExtensionPoint,
  decisionRenderersExtensionPoint,
  decisionPublishersExtensionPoint,
  decisionScmExtensionPoint,
  decisionTemplatesExtensionPoint,
} from './extensionPoints';

describe('extension points', () => {
  it('T-NODE-EXT-1 ids are the documented strings', () => {
    expect(decisionTemplatesExtensionPoint.id).toBe(
      'decision-records.templates',
    );
    expect(decisionScmExtensionPoint.id).toBe('decision-records.scm');
    expect(decisionAuthoringScmExtensionPoint.id).toBe(
      'decision-records.authoring-scm',
    );
    expect(decisionPublishersExtensionPoint.id).toBe(
      'decision-records.publishers',
    );
    expect(decisionRenderersExtensionPoint.id).toBe(
      'decision-records.renderers',
    );
  });
});
