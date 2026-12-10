import { expect, type Page } from '@playwright/test';

export const API = 'http://localhost:17007/api';

/** Signs in as the guest and opens `path`. */
export async function open(page: Page, path: string) {
  await page.goto(path);
  const home = page.getByRole('link', { name: 'Home', exact: true });
  const enter = page.getByRole('button', { name: 'Enter', exact: true });
  await home.or(enter).first().waitFor();
  if (await enter.isVisible()) await enter.click();
  await expect(home).toBeVisible();
}

/** A guest token for calling the backend directly, to compare what the screen shows with what the API says. */
export async function token(page: Page): Promise<string> {
  const r = await page.request.get(`${API}/auth/guest/refresh`);
  return (await r.json()).backstageIdentity.token;
}

export async function getJson<T>(page: Page, path: string): Promise<T> {
  const r = await page.request.get(`${API}${path}`, {
    headers: { Authorization: `Bearer ${await token(page)}` },
  });
  expect(r.ok(), `${path} answered ${r.status()}`).toBe(true);
  return r.json();
}
