import { AttentionList } from './AttentionList';
import { Panel, TextLink } from './ui';

/** The four lists in the order a reader weighs them. */
export const ATTENTION_KINDS = ['adr', 'rfc', 'component', 'service'] as const;

/** The top ten of each kind on the Dashboard, with a link to the Attention tab (FE-ATT-1). */
export function AttentionSection(props: { unit?: string }) {
  return (
    <Panel
      id="attention"
      title="Fix these first"
      description="The ten of each kind that most need work, with the checks they fail."
    >
      <p style={{ marginTop: 0 }}>
        <TextLink to="../attention" relative="path">See all, and choose how to rank them</TextLink>
      </p>
      {ATTENTION_KINDS.map(kind => (
        <AttentionList
          key={kind}
          kind={kind}
          unit={props.unit}
          limit={10}
        />
      ))}
    </Panel>
  );
}
