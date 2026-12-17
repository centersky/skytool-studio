import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { unzipSync } from 'fflate';

export async function applyAndDownloadLightChanges(page: Page, editor: Locator, destination: string) {
  const validation = page.waitForResponse(response => response.url().endsWith('/api/emergency-lights')
    && response.ok() && response.headers()['content-type']?.includes('application/zip'), { timeout: 300000 });
  await editor.getByRole('button', { name: 'Apply light changes', exact: true }).click();
  const validatedPatch = unzipSync(new Uint8Array(await (await validation).body()));
  await expect(page.getByTestId('studio-status')).toContainText('Applied light changes', { timeout: 300000 });
  const exported = page.getByTestId('export-applied-vehicle');
  await expect(exported).toBeEnabled({ timeout: 300000 });
  const downloadWait = page.waitForEvent('download', { timeout: 300000 });
  await exported.click();
  await (await downloadWait).saveAs(destination);
  const file = unzipSync(await readFile(destination));
  const assets = Object.fromEntries(Object.entries(file).map(([name, data]) => [name.split('/').at(-1)!, data]));
  return { assets, validatedPatch };
}
