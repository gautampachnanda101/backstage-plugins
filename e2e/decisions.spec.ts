import { expect, test } from './offline';
import { API, getJson, open, token, waitForDecisions } from './helpers';

test.describe('decision records journeys', () => {
  // A fresh server fills its catalog in the background, so every journey starts once the example records are there.
  test.beforeEach(async ({ page }) => {
    await open(page, '/');
    await waitForDecisions(page);
  });

  test('T-TST-E2E-1 the catalog lists the fixture ADRs and RFCs, and a record page shows its panels', async ({
    page,
  }) => {
    const adrs = await getJson<{ totalItems: number }>(
      page,
      '/catalog/entities/by-query?filter=kind=adr&limit=1',
    );
    // 17 from the demo repositories, 5 of the decision formats (examples/decision-formats), and 7 of the scopes
    // example (scripts/demo-scope-records.mjs)
    expect(adrs.totalItems).toBe(29);
    const rfcs = await getJson<{ totalItems: number }>(
      page,
      '/catalog/entities/by-query?filter=kind=rfc&limit=1',
    );
    // 4 from the demo repositories, and 2 from the scope examples
    expect(rfcs.totalItems).toBe(6);

    await open(page, '/catalog?filters[kind]=adr');
    await page
      .getByRole('link', { name: 'Adopt OpenTelemetry for tracing' })
      .first()
      .click();
    await page.getByRole('link', { name: 'Decision', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Lifecycle' }),
    ).toBeVisible();
    for (const panel of [
      'About this record',
      'Health',
      'Engagement',
      'Connections',
    ]) {
      await expect(
        page.getByRole('heading', { name: panel, exact: true }),
      ).toBeVisible();
    }
    // the Engagement panel always has its text form: figures or a sentence saying nothing has touched the record
    await expect(
      page.getByText('Comments', { exact: true }).first(),
    ).toBeVisible();
  });

  test('T-TST-E2E-4 the dashboard shows the numbers the API reports', async ({
    page,
  }) => {
    const dash = await getJson<{
      kpis: { records: number; openProposals: number };
    }>(page, '/decision-records/metrics/dashboard');
    expect(dash.kpis.records).toBe(35);
    await open(page, '/decisions/dashboard');
    await expect(
      page.getByRole('heading', { name: 'Key figures' }),
    ).toBeVisible();
    const records = page
      .locator('dt', { hasText: /^Decision records$/ })
      .locator('xpath=following-sibling::dd[1]');
    await expect(records).toHaveText(String(dash.kpis.records));
  });

  test('T-TST-E2E-7 the Engagement tab lists records and offers the same figures as a table', async ({
    page,
  }) => {
    await open(page, '/decisions/engagement');
    await expect(
      page.getByRole('heading', { name: 'Engagement by record' }),
    ).toBeVisible();
    const table = page.getByRole('table', {
      name: /^Showing \d+ of \d+ records$/,
    });
    await expect(table).toBeVisible();
    await expect(
      table.getByRole('columnheader', { name: 'Hours to first review' }),
    ).toBeVisible();
    await page.getByLabel('Sort by').selectOption('title');
    await expect(table).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Top contributors' }),
    ).toBeVisible();
  });

  test('T-TST-E2E-8 the Quality tab shows compliance, review waits, links and impact, each as text', async ({
    page,
  }) => {
    await open(page, '/decisions/quality');
    for (const name of [
      'Template compliance',
      'Review waits',
      'Links between records',
      'Impact',
    ]) {
      await expect(
        page.getByRole('heading', { name, exact: true }),
      ).toBeVisible();
    }
    await expect(
      page.getByText(/an indicator to read together with the record/),
    ).toBeVisible();
    await expect(
      page.getByRole('table', { name: 'Records ranked by impact' }),
    ).toBeVisible();
  });

  test('T-TST-E2E-10 a record that names a component shows the repository behind it, as text', async ({
    page,
  }) => {
    await open(page, '/');
    await waitForDecisions(page);
    const found = await getJson<{
      items: Array<{ metadata: { name: string } }>;
    }>(
      page,
      '/catalog/entities/by-query?filter=kind=adr,relations.decisionFor=component:default/payments-api&fields=metadata.name&limit=1',
    );
    await open(
      page,
      `/catalog/default/adr/${found.items[0].metadata.name}/decision`,
    );
    await expect(
      page.getByRole('heading', { name: 'What this decision is about' }),
    ).toBeVisible();
    await expect(
      page.getByRole('table', { name: 'Repositories behind this decision' }),
    ).toBeVisible();
    await expect(page.getByText('acme/payments-api').first()).toBeVisible();
  });

  test('T-TST-E2E-11 the Decisions tab of a component lists every decision about it, as many as the Overview card', async ({
    page,
  }) => {
    await open(page, '/');
    await waitForDecisions(page);
    await open(page, '/catalog/default/component/checkout-web');
    const card = page
      .getByRole('region', { name: 'Decisions' })
      .or(page.locator('section[aria-labelledby="decisions-h"]'));
    await expect(card.getByRole('link').first()).toBeVisible();
    const onOverview = await card.getByRole('link').count();
    expect(onOverview).toBeGreaterThanOrEqual(3);
    await open(page, '/catalog/default/component/checkout-web/decisions');
    await expect(
      page.getByRole('heading', { name: 'Decisions', exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.locator('section[aria-labelledby="decisions-h"]').getByRole('link'),
    ).toHaveCount(onOverview);
    await expect(page.getByRole('tab', { name: 'ADRs' })).toHaveCount(0);
  });

  test('T-TST-E2E-2 an organisation unit created in the UI becomes a Group entity in the catalog, and goes when it is deleted', async ({
    page,
  }) => {
    await open(page, '/organisations');
    await page.getByLabel('Identifier').fill('e2e-unit');
    await page.getByLabel('Name', { exact: true }).fill('E2E unit');
    await page.getByRole('combobox', { name: 'Type' }).selectOption('team');
    await page.getByRole('button', { name: 'Add unit' }).click();
    await expect(page.getByText('E2E unit').first()).toBeVisible();
    const headers = { Authorization: `Bearer ${await token(page)}` };
    // one provider cycle, on demand: the scheduler's own trigger for the organisation refresh
    const cycle = () =>
      page.request.post(
        `${API}/catalog/.backstage/scheduler/v1/tasks/decision-records-org-refresh/trigger`,
        { headers },
      );
    const group = async () => {
      await cycle();
      return (
        await page.request.get(
          `${API}/catalog/entities/by-name/group/default/e2e-unit`,
          { headers },
        )
      ).status();
    };
    await expect
      .poll(group, { timeout: 90_000, intervals: [1_000, 2_000, 5_000] })
      .toBe(200);
    await page.getByRole('button', { name: 'Delete E2E unit' }).click();
    await expect
      .poll(group, { timeout: 90_000, intervals: [1_000, 2_000, 5_000] })
      .toBe(404);
  });

  test('T-TST-E2E-9 the tabs are reachable and operable with the keyboard alone', async ({
    page,
  }) => {
    await open(page, '/decisions');
    const engagement = page.getByRole('tab', {
      name: 'Engagement',
      exact: true,
    });
    await engagement.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/decisions\/engagement/);
    await expect(
      page.getByRole('heading', { name: 'Engagement by record' }),
    ).toBeVisible();
  });
});

test.describe('search journeys', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, '/');
    await waitForDecisions(page);
  });

  test('T-TST-E2E-3 a search for kafka finds records, including a diagram-label match, and the facets narrow the results', async ({
    page,
  }) => {
    // Lunr answers 500 until its first index run, which comes a little after the catalog has the records
    await expect
      .poll(
        async () => {
          const r = await page.request.get(
            `${API}/search/query?term=kafka&types%5B0%5D=adr`,
            { headers: { Authorization: `Bearer ${await token(page)}` } },
          );
          return r.ok() ? (await r.json()).results.length : 0;
        },
        { timeout: 120_000, intervals: [2_000, 5_000] },
      )
      .toBeGreaterThanOrEqual(3);

    await open(page, '/search?query=kafka');
    // each record once: the catalog collator leaves ADRs and RFCs to the decision-records module
    await expect(
      page.getByRole('link', { name: 'Run Kafka as the shared event bus' }),
    ).toHaveCount(1);
    await expect(
      page.getByRole('link', {
        name: 'Kafka or Pulsar for the event backbone',
      }),
    ).toBeVisible();
    // the OpenTelemetry record names Kafka only inside its diagram
    await expect(
      page.getByRole('link', { name: 'Adopt OpenTelemetry for tracing' }),
    ).toBeVisible();
    await expect(
      page.getByText('Match in mermaid diagram').first(),
    ).toBeVisible();

    // the facets narrow: only accepted records stay, so the rejected Pulsar comparison goes
    await page.getByRole('button', { name: 'Kind and status' }).click();
    await page.getByRole('checkbox', { name: 'Accepted' }).check();
    await expect(
      page.getByRole('link', {
        name: 'Kafka or Pulsar for the event backbone',
      }),
    ).toBeHidden();
    await expect(
      page.getByRole('link', { name: 'Run Kafka as the shared event bus' }),
    ).toBeVisible();
    // and the chip says so, and can be removed
    await expect(
      page.getByRole('list', { name: 'Active filters' }),
    ).toContainText('Status: Accepted');
    await page.getByRole('button', { name: 'Clear all' }).click();
    await expect(
      page.getByRole('link', {
        name: 'Kafka or Pulsar for the event backbone',
      }),
    ).toBeVisible();
  });
});
