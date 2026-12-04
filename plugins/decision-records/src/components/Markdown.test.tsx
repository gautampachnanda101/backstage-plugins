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
  });
});
