import { RecordBodyService } from './RecordBodyService';

const entity = (
  kind: string,
  ann: Record<string, string> = {
    'decisions.backstage.io/source-location':
      'url:https://github.com/a/b/blob/main/x.md',
    'backstage.io/managed-by-location':
      'url:https://github.com/a/b/blob/main/x.md',
    'backstage.io/view-url': 'https://github.com/a/b/blob/main/x.md',
    'backstage.io/edit-url': 'https://github.com/a/b/edit/main/x.md',
  },
) => ({
  apiVersion: 'decisions.backstage.io/v1alpha1',
  kind,
  metadata: { name: 'n', annotations: ann },
  spec: {},
});

describe('RecordBodyService', () => {
  const credentials = { principal: { type: 'user' } } as any;

  it('reads the source file of an ADR or RFC and strips its frontmatter', async () => {
    const catalog = { getEntityByRef: jest.fn(async () => entity('ADR')) };
    const read = jest.fn(
      async () => '---\nstatus: accepted\n---\n\n# Title\n\nBody',
    );
    const svc = new RecordBodyService(catalog, read);
    expect(await svc.get(credentials, 'adr', 'default', 'n')).toEqual({
      markdown: '\n# Title\n\nBody',
      viewUrl: 'https://github.com/a/b/blob/main/x.md',
      editUrl: 'https://github.com/a/b/edit/main/x.md',
    });
    expect(catalog.getEntityByRef).toHaveBeenCalledWith(
      { kind: 'ADR', namespace: 'default', name: 'n' },
      { credentials },
    );
    expect(read).toHaveBeenCalledWith(
      'url:https://github.com/a/b/blob/main/x.md',
    );
  });

  it('returns files without frontmatter unchanged', async () => {
    const svc = new RecordBodyService(
      { getEntityByRef: async () => entity('RFC') as any },
      async () => '# Plain',
    );
    expect((await svc.get(credentials, 'rfc', 'default', 'n')).markdown).toBe(
      '# Plain',
    );
  });

  it('404s unknown records and records of other kinds, and records without a source', async () => {
    const none = new RecordBodyService(
      { getEntityByRef: async () => undefined },
      async () => '',
    );
    await expect(none.get(credentials, 'adr', 'default', 'n')).rejects.toThrow(
      /not found/,
    );
    await expect(
      none.get(credentials, 'component', 'default', 'n'),
    ).rejects.toThrow(/ADR or RFC/);
    const bare = new RecordBodyService(
      {
        getEntityByRef: async () => ({
          apiVersion: 'v',
          kind: 'ADR',
          metadata: { name: 'n' },
        }),
      },
      async () => '',
    );
    await expect(bare.get(credentials, 'adr', 'default', 'n')).rejects.toThrow(
      /no source location/,
    );
    const nosrc = new RecordBodyService(
      { getEntityByRef: async () => entity('ADR', {}) as any },
      async () => '',
    );
    await expect(nosrc.get(credentials, 'adr', 'default', 'n')).rejects.toThrow(
      /no source location/,
    );
  });

  it('T-BE-API-5 refuses to read a file the catalog does not say manages the entity', async () => {
    const read = jest.fn(async () => 'secret');
    const run = (ann: Record<string, string>) =>
      new RecordBodyService(
        { getEntityByRef: async () => entity('ADR', ann) as any },
        read,
      ).get(credentials, 'adr', 'default', 'n');
    const own = 'url:https://github.com/a/b/blob/main/x.md';
    // an annotation that points somewhere else than the managed-by location
    await expect(
      run({
        'decisions.backstage.io/source-location':
          'url:https://github.com/other/private/blob/main/secret.md',
        'backstage.io/managed-by-location': own,
      }),
    ).rejects.toThrow(/not managed by the location it names/);
    // no managed-by location at all
    await expect(
      run({ 'decisions.backstage.io/source-location': own }),
    ).rejects.toThrow(/not managed by the location it names/);
    expect(read).not.toHaveBeenCalled();
  });
});
