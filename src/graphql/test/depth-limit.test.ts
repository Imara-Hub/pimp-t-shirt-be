import { buildSchema, parse, validate } from 'graphql';
import { describe, expect, it } from 'vitest';
import { execute } from '../../test/graphql.ts';
import { depthLimit } from '../depth-limit.ts';

/** A schema that nests forever, so any depth can be asked for. */
const schema = buildSchema('type Node { id: ID, child: Node } type Query { node: Node }');

/** `node { child { child { … id } } }`, `levels` fields deep. */
function nested(levels: number): string {
  let body = 'id';
  for (let level = 2; level < levels; level += 1) body = `child { ${body} }`;
  return `node { ${body} }`;
}

const problems = (query: string) => validate(schema, parse(query), [depthLimit(8)]).map((error) => error.message);

describe('depthLimit', () => {
  it('allows 8 levels and refuses 9, including through fragments', () => {
    expect(problems(`{ ${nested(8)} }`)).toEqual([]);
    expect(problems(`{ ${nested(9)} }`)).toEqual(['This query is nested 9 levels deep; the most allowed is 8.']);
    expect(problems(`{ node { ...Deep } } fragment Deep on Node { child { ... on Node { ${nested(7).replace(/^node/, 'child')} } } }`)).toEqual([
      'This query is nested 9 levels deep; the most allowed is 8.',
    ]);
  });

  it('does not count introspection, so GraphiQL can load the schema', () => {
    expect(problems('{ __schema { types { fields { type { ofType { ofType { ofType { ofType { ofType { name } } } } } } } } } }')).toEqual([]);
  });

  it('runs on every request to the API', async () => {
    const deep = '{ me { a { b { c { d { e { f { g { h { i } } } } } } } } } }';
    const messages = (await execute(deep)).errors?.map((error) => error.message);
    expect(messages).toContain('This query is nested 10 levels deep; the most allowed is 8.');
  });
});
