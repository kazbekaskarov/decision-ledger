import { describe, expect, it } from 'vitest';
import { DEMO_ISSUES, DEMO_PAGES, DEMO_REVERSAL_PAGE } from '../../src/atlassian/demoContent';
import { adfToText, extractNativeDecisions } from '../../src/core/adf';

describe('demo content', () => {
  it('has an ADR log with at least three native DECIDED decision items', () => {
    const adr = DEMO_PAGES.find((p) => p.title.includes('Architecture Decision Log'));
    expect(adr).toBeDefined();
    expect(extractNativeDecisions(adr!.adf).length).toBeGreaterThanOrEqual(3);
  });

  it('covers the five demo topics across pages and issues', () => {
    const all = [...DEMO_PAGES.map((p) => adfToText(p.adf)), ...DEMO_ISSUES.map((i) => [i.description, ...i.comments].join(' '))]
      .join(' ')
      .toLowerCase();
    for (const topic of ['graphql', 'postgres', 'safari', 'feature flag', 'versioning']) {
      expect(all).toContain(topic);
    }
  });

  it('seeds six issues with comments and three pages', () => {
    expect(DEMO_ISSUES).toHaveLength(6);
    expect(DEMO_ISSUES.some((i) => i.comments.length > 0)).toBe(true);
    expect(DEMO_PAGES).toHaveLength(3);
  });

  it('does not seed the GraphQL endpoint issue that judges create themselves', () => {
    expect(DEMO_ISSUES.some((i) => /graphql endpoint/i.test(i.summary))).toBe(false);
  });

  it('has a later page that reverses the Safari decision', () => {
    expect(adfToText(DEMO_REVERSAL_PAGE.adf).toLowerCase()).toContain('safari');
    const adr = DEMO_PAGES.find((p) => p.title.includes('Architecture Decision Log'))!;
    expect(extractNativeDecisions(adr.adf).some((d) => /safari/i.test(d.statement))).toBe(true);
  });
});

describe('projectOptions', () => {
  it('lists projects as picker options, leaving out Product Discovery projects where the issue panel is not shown', async () => {
    const { projectOptions } = await import('../../src/atlassian/demoContent');
    expect(
      projectOptions([
        { key: 'PLAT', name: 'Platform Development', projectTypeKey: 'software' },
        { key: 'CX', name: 'Core Experience', projectTypeKey: 'product_discovery' },
        { key: 'HR', name: 'Human Resources', projectTypeKey: 'business' },
      ]),
    ).toEqual([
      { label: 'Platform Development (PLAT)', value: 'PLAT' },
      { label: 'Human Resources (HR)', value: 'HR' },
    ]);
  });
});
