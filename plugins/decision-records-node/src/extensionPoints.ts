import { createExtensionPoint } from '@backstage/backend-plugin-api';
import type {
  Lifecycle,
  TemplateDefinition,
} from '@backstage-community/plugin-decision-records-common';
import type { DecisionRecordPublisher } from './publish/types';
import type { DiagramRenderer } from './render/types';
import type { ScmProvider } from './scm/types';

/** @public */
export interface DecisionTemplatesExtensionPoint {
  addTemplates(...templates: TemplateDefinition[]): void;
  addLifecycles(...lifecycles: Lifecycle[]): void;
}
/** @public */
export interface DecisionScmExtensionPoint {
  addScmProvider(provider: ScmProvider): void;
}
/**
 * Where the decision-records backend plugin gets the providers it opens pull requests with. The catalog module has its
 * own `decisionScmExtensionPoint` for discovery; the two plugins keep separate sets (ADR020).
 * @public
 */
export interface DecisionAuthoringScmExtensionPoint {
  addScmProvider(provider: ScmProvider): void;
}
/** @public */
export interface DecisionPublishersExtensionPoint {
  addPublisher(publisher: DecisionRecordPublisher): void;
}
/** @public */
export interface DecisionRenderersExtensionPoint {
  addRenderer(renderer: DiagramRenderer): void;
}

/** @public */
export const decisionTemplatesExtensionPoint =
  createExtensionPoint<DecisionTemplatesExtensionPoint>({
    id: 'decision-records.templates',
  });
/** @public */
export const decisionScmExtensionPoint =
  createExtensionPoint<DecisionScmExtensionPoint>({
    id: 'decision-records.scm',
  });
/** @public */
export const decisionAuthoringScmExtensionPoint =
  createExtensionPoint<DecisionAuthoringScmExtensionPoint>({
    id: 'decision-records.authoring-scm',
  });
/** @public */
export const decisionPublishersExtensionPoint =
  createExtensionPoint<DecisionPublishersExtensionPoint>({
    id: 'decision-records.publishers',
  });
/** @public */
export const decisionRenderersExtensionPoint =
  createExtensionPoint<DecisionRenderersExtensionPoint>({
    id: 'decision-records.renderers',
  });
