import { screen } from '@testing-library/react';
import { DecisionSearchResult } from './DecisionSearchResult';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

const doc = {
  title: 'Run Kafka as the event bus',
  text: 'We run Kafka as the shared event bus for every team. '.repeat(10),
  location: '/catalog/default/adr/run-kafka',
  kind: 'ADR',
  number: 4,
  statusLabel: 'Accepted',
  statusCategory: 'accepted',
  org: 'group:default/payments',
  orgPath: ['group:default/payments'],
  repo: 'github.com/acme/arch',
  owner: 'group:default/platform',
  updatedAt: '2026-11-29T00:00:00Z',
  health: 80,
  openPr: true,
  commentCount: 3,
  diagramTypes: ['mermaid'],
  diagramText: 'Kafka Broker',
};

const render = (props: object) =>
  renderWith(
    <DecisionSearchResult result={doc as never} {...props} />,
    makeApi({}),
  );

describe('DecisionSearchResult', () => {
  it('T-SRCH-FE-1 shows the title as a link, the type and status as text, the places and a metadata line, and passes axe', async () => {
    const { container } = await render({});
    expect(
      screen.getByRole('link', { name: 'Run Kafka as the event bus' }),
    ).toHaveAttribute('href', '/catalog/default/adr/run-kafka');
    expect(screen.getByText('ADR 4')).toBeInTheDocument();
    expect(screen.getByText('Accepted')).toBeInTheDocument();
    expect(
      screen.getByText('group:default/payments · github.com/acme/arch'),
    ).toBeInTheDocument();
    const meta = screen.getByText(/Owner group:default\/platform/);
    expect(meta).toHaveTextContent('Health 80');
    expect(meta).toHaveTextContent('open pull request');
    expect(meta).toHaveTextContent('3 comments');
    expect(screen.queryByText(/Match in/)).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('T-SRCH-FE-1 marks the highlighted words, as marks and never as HTML, and says when the diagram matched', async () => {
    const { container } = await render({
      highlight: {
        preTag: '<tag>',
        postTag: '</tag>',
        fields: {
          title: 'Run <tag>Kafka</tag> as the <b>event</b> bus',
          diagramText: '<tag>Kafka</tag> Broker',
        },
      },
    });
    const marks = container.querySelectorAll('mark');
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent('Kafka');
    expect(container.querySelector('b')).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Run Kafka as the <b>event</b> bus' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Match in mermaid diagram')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('uses the highlighted snippet when there is one, and cuts a long text', async () => {
    const marked = await render({
      highlight: {
        preTag: '<tag>',
        postTag: '</tag>',
        fields: { text: 'the <tag>Kafka</tag> bus' },
      },
    });
    expect(marked.container.querySelector('p')).toHaveTextContent(
      'the Kafka bus',
    );
    marked.unmount();
    const long = await render({});
    expect(long.container.querySelector('p')?.textContent).toMatch(/…$/);
  });

  it('copes with a bare document: no number, no places, no metadata, no diagrams', async () => {
    const { container } = await renderWith(
      <DecisionSearchResult
        result={
          {
            title: 'Bare',
            text: '',
            location: '/x',
            kind: 'RFC',
            statusLabel: 'Open',
            statusCategory: 'open',
          } as never
        }
        highlight={{
          preTag: '<tag>',
          postTag: '</tag>',
          fields: { diagramText: '<tag>x</tag>' },
        }}
      />,
      makeApi({}),
    );
    expect(screen.getByText('RFC')).toBeInTheDocument();
    expect(screen.getByText('Match in diagram')).toBeInTheDocument();
    expect(screen.queryByText(/Owner/)).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('renders nothing without a result', async () => {
    const { container } = await renderWith(
      <DecisionSearchResult />,
      makeApi({}),
    );
    expect(container).toBeEmptyDOMElement();
  });
});
