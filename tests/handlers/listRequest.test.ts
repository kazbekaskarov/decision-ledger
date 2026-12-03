import { describe, expect, it } from 'vitest';
import { parseListRequest } from '../../src/handlers/listRequest';

describe('parseListRequest', () => {
  it('scopes to the project the page is opened in, ignoring a projectKey in the payload', () => {
    const filter = parseListRequest({ projectKey: 'OTHER' }, 'PAY');
    expect(filter.projectKey).toBe('PAY');
  });

  it('uses the payload projectKey when there is no page context', () => {
    expect(parseListRequest({ projectKey: 'PAY' }, undefined).projectKey).toBe('PAY');
    expect(parseListRequest({}, undefined).projectKey).toBeUndefined();
  });

  it('keeps only known statuses', () => {
    const filter = parseListRequest({ status: ['active', 'bogus', 'superseded', 42] }, 'PAY');
    expect(filter.status).toEqual(['active', 'superseded']);
  });

  it('drops an empty status list and a blank query', () => {
    const filter = parseListRequest({ status: ['bogus'], q: '   ' }, 'PAY');
    expect(filter.status).toBeUndefined();
    expect(filter.q).toBeUndefined();
  });

  it('trims the query and caps it at 200 characters', () => {
    expect(parseListRequest({ q: '  graphql ' }, 'PAY').q).toBe('graphql');
    expect(parseListRequest({ q: 'x'.repeat(500) }, 'PAY').q).toHaveLength(200);
  });

  it('defaults limit to 20, clamps it to 1..100 and offset to >= 0', () => {
    expect(parseListRequest({}, 'PAY')).toMatchObject({ limit: 20, offset: 0 });
    expect(parseListRequest({ limit: 1000, offset: -5 }, 'PAY')).toMatchObject({ limit: 100, offset: 0 });
    expect(parseListRequest({ limit: 'abc', offset: 'x' }, 'PAY')).toMatchObject({ limit: 20, offset: 0 });
    expect(parseListRequest({ limit: 0 }, 'PAY').limit).toBe(1);
  });
});

describe('linkedSpaces', () => {
  it('returns the spaces mapped to the project', async () => {
    const { linkedSpaces } = await import('../../src/handlers/listRequest');
    expect(linkedSpaces({ ENG: 'PAY', OPS: 'PAY', HR: 'PEOPLE' }, 'PAY')).toEqual(['ENG', 'OPS']);
    expect(linkedSpaces({ ENG: 'PAY' }, undefined)).toEqual([]);
  });
});
