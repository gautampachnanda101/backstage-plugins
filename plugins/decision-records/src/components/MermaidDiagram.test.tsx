import { render, screen, waitFor } from '@testing-library/react';
import { MermaidDiagram } from './MermaidDiagram';
import { expectNoA11yViolations } from '../testUtils';

const mermaid = { initialize: jest.fn(), render: jest.fn() };
jest.mock('mermaid', () => ({
  __esModule: true,
  default: {
    initialize: (...a: unknown[]) => mermaid.initialize(...a),
    render: (...a: unknown[]) => mermaid.render(...a),
  },
}));

describe('MermaidDiagram', () => {
  beforeEach(() => {
    mermaid.initialize.mockClear();
    mermaid.render.mockResolvedValue({
      svg: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    });
  });

  it('draws with the dark theme when the page text is light, so the lines and boxes read on a dark page (FE-DIA-12)', async () => {
    render(
      <div style={{ color: 'rgb(255, 255, 255)' }}>
        <MermaidDiagram source="graph TD" />
      </div>,
    );
    await waitFor(() =>
      expect(mermaid.initialize).toHaveBeenCalledWith(
        expect.objectContaining({ theme: 'dark' }),
      ),
    );
  });

  it('draws again with the other theme when the page theme changes (FE-DIA-12)', async () => {
    const { container } = render(
      <div id="host" style={{ color: 'rgb(0, 0, 0)' }}>
        <MermaidDiagram source="graph TD" />
      </div>,
    );
    await waitFor(() =>
      expect(mermaid.initialize).toHaveBeenLastCalledWith(
        expect.objectContaining({ theme: 'default' }),
      ),
    );
    container.querySelector<HTMLElement>('#host')!.style.color =
      'rgb(240, 240, 240)';
    document.documentElement.setAttribute('data-theme-mode', 'dark');
    await waitFor(() =>
      expect(mermaid.initialize).toHaveBeenLastCalledWith(
        expect.objectContaining({ theme: 'dark' }),
      ),
    );
    document.documentElement.removeAttribute('data-theme-mode');
  });

  it('draws the sanitised SVG in strict mode and always offers the source as text', async () => {
    mermaid.render.mockResolvedValue({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><rect width="10" height="10" onclick="x()"/></svg>',
    });
    const { container } = render(
      <MermaidDiagram source={'graph TD\n A-->B'} />,
    );
    await waitFor(() => expect(container.querySelector('svg')).not.toBeNull());
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('rect')?.getAttribute('onclick')).toBeNull();
    expect(mermaid.initialize).toHaveBeenCalledWith({
      startOnLoad: false,
      securityLevel: 'strict',
      // HTML labels live in <foreignObject>, which the SVG policy strips, leaving empty boxes (FE-DIA-6)
      htmlLabels: false,
      // dark text on the page means a light theme (FE-DIA-12)
      theme: 'default',
    });
    expect(
      screen.getByText('Diagram source (text alternative)'),
    ).toBeInTheDocument();
    expect(screen.getByText(/A-->B/)).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Diagram source', hidden: true }),
    ).toHaveAttribute('tabindex', '0');
    await expectNoA11yViolations(container);
  });

  it('shows the error and keeps the source when the diagram cannot be drawn', async () => {
    mermaid.render.mockRejectedValue(new Error('Parse error on line 2'));
    const { container } = render(<MermaidDiagram source="not a diagram" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Parse error on line 2',
    );
    expect(screen.getByText('not a diagram')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('does not update after being removed', async () => {
    let done: (v: unknown) => void = () => {};
    mermaid.render.mockReturnValue(
      new Promise(r => {
        done = r;
      }),
    );
    const view = render(<MermaidDiagram source="graph TD" />);
    await waitFor(() => expect(mermaid.render).toHaveBeenCalled());
    view.unmount();
    done({ svg: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
    await Promise.resolve();
  });

  it('ignores a late failure after removal', async () => {
    let fail: (e: Error) => void = () => {};
    mermaid.render.mockReturnValue(
      new Promise((_, r) => {
        fail = r;
      }),
    );
    const view = render(<MermaidDiagram source="graph LR" />);
    await waitFor(() => expect(mermaid.render).toHaveBeenCalled());
    view.unmount();
    fail(new Error('late'));
    await Promise.resolve();
  });
});
