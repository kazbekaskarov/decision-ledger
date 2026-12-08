import { describe, expect, it } from 'vitest';
import { apiErrorMessage } from '../../src/atlassian/apiError';

const NOT_INSTALLED = '{"code":403,"message":"The app is not installed on this instance"}';

describe('apiErrorMessage', () => {
  it('tells the admin to install the app in Confluence when Confluence answers "not installed"', () => {
    const text = apiErrorMessage(403, NOT_INSTALLED, 'Confluence');

    expect(text).toContain('not installed in Confluence');
    expect(text).toContain('tick Confluence');
    expect(text).not.toContain('Atlassian API 403');
  });

  it('names Jira when Jira answers "not installed"', () => {
    expect(apiErrorMessage(403, NOT_INSTALLED, 'Jira')).toContain('not installed in Jira');
  });

  it('keeps the raw status and body for other errors', () => {
    expect(apiErrorMessage(404, 'Not Found', 'Confluence')).toBe('Atlassian API 404: Not Found');
  });

  it('keeps the raw message for a 403 that is about permissions, not installation', () => {
    expect(apiErrorMessage(403, 'You do not have permission', 'Confluence')).toBe(
      'Atlassian API 403: You do not have permission',
    );
  });

  it('keeps the raw message when the product is unknown', () => {
    expect(apiErrorMessage(403, NOT_INSTALLED)).toBe(`Atlassian API 403: ${NOT_INSTALLED}`);
  });
});
