import api, { route } from '@forge/api';
import { apiErrorMessage, type AtlassianProduct } from './apiError';

let baseUrl: Promise<string> | null = null;
let appAccountId: Promise<string> | null = null;

interface ApiResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}

async function json<T>(response: ApiResponse, product?: AtlassianProduct): Promise<T> {
  if (!response.ok) throw new Error(apiErrorMessage(response.status, await response.text(), product));
  return (await response.json()) as T;
}

/** Site base URL such as https://example.atlassian.net, cached per function instance. */
export function getBaseUrl(): Promise<string> {
  if (!baseUrl) {
    baseUrl = api
      .asApp()
      .requestJira(route`/rest/api/3/serverInfo`)
      .then((r) => json<{ baseUrl: string }>(r))
      .then((info) => info.baseUrl.replace(/\/$/, ''))
      .catch((error: unknown) => {
        baseUrl = null;
        throw error;
      });
  }
  return baseUrl;
}

/** Account id of the app's own bot user, used to ignore events the app caused itself. */
export function getAppAccountId(): Promise<string> {
  if (!appAccountId) {
    appAccountId = api
      .asApp()
      .requestJira(route`/rest/api/3/myself`)
      .then((r) => json<{ accountId: string }>(r))
      .then((me) => me.accountId)
      .catch((error: unknown) => {
        appAccountId = null;
        throw error;
      });
  }
  return appAccountId;
}

export { json as readJson };
