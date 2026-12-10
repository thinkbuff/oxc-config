type Locator = {
  click: () => Promise<void>;
  getByRole: (role: string, options?: { name?: string | RegExp; exact?: boolean }) => Locator;
  getByText: (text: string) => Locator;
};

type Page = {
  addInitScript: <T>(fn: (arg: T) => void, arg: T) => Promise<void>;
  goto: (url: string) => Promise<void>;
  reload: () => Promise<void>;
  locator: (selector: string) => Locator;
  getByRole: (role: string, options?: { name?: string | RegExp; exact?: boolean }) => Locator;
  getByText: (text: string) => Locator;
};

declare const test: {
  (name: string, fn: (fixtures: { page: Page }) => Promise<void>): void;
  describe: (name: string, fn: () => void) => void;
};

function seedStorageBlob(page: Page, blob: unknown, key = 'workspace-state') {
  return page.addInitScript(({ k, v }) => window.localStorage.setItem(k, v), { k: key, v: JSON.stringify(blob) });
}

function faultStorage(page: Page, faults: { get?: boolean; set?: boolean }) {
  return page.addInitScript((f) => {
    const origSetItem = Storage.prototype.setItem;

    Storage.prototype.setItem = function setItemWithFault(key: string, value: string) {
      if (key === 'workspace-state' && f.set) {
        throw new Error('QuotaExceededError injected');
      }

      return origSetItem.call(this, key, value);
    };
  }, faults);
}

test.describe('persistence', () => {
  test('single-navigation seed with prototype fault injection and exact locators', async ({ page }) => {
    await seedStorageBlob(page, { version: 4 });
    await faultStorage(page, { set: true });
    await page.goto('/');
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('button', { name: /Option A/ }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Grid', exact: true }).click();
  });

  test('prototype fault injection alone stays safe across reload', async ({ page }) => {
    await faultStorage(page, { get: true });
    await page.goto('/');
    await page.reload();
    await page.getByRole('button', { name: 'Select row 1', exact: true }).click();
  });
});
