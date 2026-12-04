import { NotFoundError } from '@backstage/errors';
import { ScmProvider, ScmProviderRegistry } from './index';

const provider = (type: ScmProvider['type'], host: string): ScmProvider =>
  ({ type, supports: (h: string) => h === host } as unknown as ScmProvider);

describe('ScmProviderRegistry', () => {
  it('T-NODE-SCM-2 finds the provider for a repo host', () => {
    const reg = new ScmProviderRegistry();
    const gh = provider('github', 'github.com');
    const gl = provider('gitlab', 'gitlab.com');
    reg.register(gh);
    reg.register(gl);
    expect(
      reg.forRepo({ scm: 'gitlab', host: 'gitlab.com', owner: 'a', name: 'b' }),
    ).toBe(gl);
    expect(reg.all()).toEqual([gh, gl]);
  });

  it('T-NODE-SCM-2 throws NotFoundError when nothing supports the host', () => {
    expect(() =>
      new ScmProviderRegistry().forRepo({
        scm: 'github',
        host: 'x.io',
        owner: 'a',
        name: 'b',
      }),
    ).toThrow(NotFoundError);
  });
});
