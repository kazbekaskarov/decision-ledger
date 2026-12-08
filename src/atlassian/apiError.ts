export type AtlassianProduct = 'Jira' | 'Confluence';

const NOT_INSTALLED = /not installed/i;

/**
 * Error text for a failed Atlassian REST call. A 403 "app is not installed" from a product means the
 * site has the app in one product only; that gets an instruction an admin can act on.
 */
export function apiErrorMessage(status: number, body: string, product?: AtlassianProduct): string {
  if (status === 403 && product && NOT_INSTALLED.test(body)) {
    return (
      `Decision Ledger is not installed in ${product} on this site, so it cannot read ${product} content. ` +
      `Open the app's installation link again, choose this site, tick ${product}, and click Install.`
    );
  }
  return `Atlassian API ${status}: ${body}`;
}
