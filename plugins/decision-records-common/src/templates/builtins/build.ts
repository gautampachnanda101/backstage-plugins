import type { TemplateDefinition, TemplateSection } from '../types';

/** [heading, required, guidance, aliases?, level?] */
export type Sec = [string, boolean, string, string[]?, (1 | 2 | 3)?];

function skeleton(opts: {
  frontmatter?: string[];
  sections: Sec[];
  annotated: boolean;
}): string {
  const fm = opts.frontmatter?.length
    ? `---\n${opts.frontmatter.join('\n')}\n---\n\n`
    : '';
  const body = opts.sections
    .map(([h, , guidance, , level]) => {
      const hashes = '#'.repeat(level ?? 2);
      return `${hashes} ${h}\n\n${
        opts.annotated && guidance ? `${guidance}\n\n` : ''
      }`;
    })
    .join('');
  return `${fm}# {{title}}\n\n${body}`;
}

function sectionsOf(secs: Sec[]): TemplateSection[] {
  return secs.map(([heading, required, , aliases, level]) => ({
    heading,
    required,
    ...(aliases ? { aliases } : {}),
    ...(level ? { level } : {}),
    // a status section legitimately holds a single word ("Accepted")
    ...(heading.toLowerCase() === 'status' ? { minChars: 1 } : {}),
  }));
}

export function def(
  p: Omit<TemplateDefinition, 'skeleton' | 'sections'> & {
    secs: Sec[];
    fm?: string[];
    annotated?: boolean;
    templateId?: boolean;
  },
): TemplateDefinition {
  const { secs, fm, annotated = true, templateId, ...rest } = p;
  const frontmatter = [
    ...(fm ?? []),
    ...(templateId ? [`template: ${p.id}`] : []),
  ];
  return {
    ...rest,
    sections: sectionsOf(secs),
    skeleton: skeleton({ frontmatter, sections: secs, annotated }),
  };
}
