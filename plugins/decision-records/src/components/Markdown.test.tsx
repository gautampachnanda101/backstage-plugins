import { render, screen } from '@testing-library/react';
import { Markdown } from './Markdown';
import { expectNoA11yViolations } from '../testUtils';

jest.mock('mermaid', () => ({
  __esModule: true,
  default: {
    initialize: jest.fn(),
    render: async () => ({
      svg: '<svg xmlns="http://www.w3.org/2000/svg"><title>d</title></svg>',
    }),
  },
}));

describe('Markdown', () => {
  it('renders headings, tables and links, and opens links safely', async () => {
    const { container } = render(
      <Markdown
        source={
          '# Title\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n[docs](https://example.com)\n\n`inline`'
        }
      />,
    );
    expect(screen.getByRole('heading', { name: 'Title' })).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'docs' })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
    expect(screen.getByText('inline').tagName).toBe('CODE');
    await expectNoA11yViolations(container);
  });

  it('strips scripts, event handlers and javascript: URLs', () => {
    const { container } = render(
      <Markdown
        source={
          '<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[x](javascript:alert(1))'
        }
      />,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(
      container.querySelector('a')?.getAttribute('href') ?? '',
    ).not.toMatch(/javascript:/i);
  });

  it('renders mermaid fences as diagrams and other fences as code', async () => {
    const { container } = render(
      <Markdown
        source={'```mermaid\ngraph TD\n A-->B\n```\n\n```ts\nconst a = 1;\n```'}
      />,
    );
    expect(
      await screen.findByText(
        'Diagram source (text alternative)',
        {},
        { timeout: 8000 },
      ),
    ).toBeInTheDocument();
    expect(container.querySelector('code.language-ts')).not.toBeNull();
    // the diagram is not boxed in a code block (FE-REC-8)
    expect(container.querySelector('pre figure')).toBeNull();
  });

  it('sets a fenced code block apart from the text, and lets the keyboard scroll it (FE-REC-8)', async () => {
    const { container } = render(
      <Markdown source={'text\n\n```kotlin\nclass A\n```\n\nand `inline`'} />,
    );
    const block = screen.getByRole('region', { name: 'Code: kotlin' });
    expect(block.tagName).toBe('PRE');
    expect(block).toHaveAttribute('tabindex', '0');
    expect(block).toHaveStyle({
      overflowX: 'auto',
      padding: '12px',
      borderRadius: '6px',
    });
    expect(block.style.border).toContain('color-mix');
    expect(block.style.background).toContain('color-mix');
    expect(block).toHaveTextContent('class A');
    // inline code is not a block
    expect(container.querySelectorAll('pre')).toHaveLength(1);
    await expectNoA11yViolations(container);
  });

  it('names a block without a language "Code"', () => {
    render(<Markdown source={'```\nplain\n```'} />);
    expect(screen.getByRole('region', { name: 'Code' })).toBeInTheDocument();
  });
});
