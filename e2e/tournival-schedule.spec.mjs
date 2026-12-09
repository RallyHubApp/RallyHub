import { test, expect } from '@playwright/test';

async function openSetup(page, query = '?schedule') {
  await page.route('**/*', route => {
    const { hostname } = new URL(route.request().url());
    return ['127.0.0.1', 'localhost'].includes(hostname) ? route.continue() : route.abort();
  });
  await page.goto('/e2e/tournivalHostHarness.html' + query);
  await page.getByRole('button', { name: 'Event Setup', exact: true }).click();
  await page.getByRole('region', { name: 'Event Setup tools' }).getByRole('button', { name: 'Setup', exact: true }).click();
}

test('organiser saves the existing event times independently of stage and sport', async ({ page }) => {
  await openSetup(page);
  const form = page.getByRole('form', { name: 'Event times' });
  await expect(form.getByLabel('Scheduled start')).toHaveValue('19:00');
  const end = form.getByLabel('Scheduled end');
  await expect(end).toHaveValue('22:00');
  await end.fill('18:30');
  await form.getByRole('button', { name: 'Save event times' }).click();
  await expect(form.getByRole('alert')).toHaveText('Enter both times. End time must be after start time.');
  expect(await page.evaluate(() => window.syntheticScheduleCalls)).toEqual([]);
  await end.fill('21:45');
  await form.getByRole('button', { name: 'Save event times' }).click();
  await expect(form.getByRole('status')).toHaveText('Event times saved.');
  await expect(page.getByText('Booked venue: 19:00–21:45 Dublin time.')).toBeVisible();
  expect(await page.evaluate(() => window.syntheticScheduleCalls)).toEqual([{
    action: 'set_tournival_schedule', tournamentId: 'tournival-test', startTime: '19:00', endTime: '21:45',
    expectedStartTime: '19:00', expectedEndTime: '22:00'
  }]);
  await page.getByRole('button', { name: 'Save player link & release stage' }).click();
  await expect.poll(() => page.evaluate(() => window.syntheticPlayerLinkCalls.length)).toBe(1);
  expect(await page.evaluate(() => window.syntheticPlayerLinkCalls[0])).not.toHaveProperty('endTime');
  await expect(end).toHaveValue('21:45');
  await page.reload();
  await page.getByRole('button', { name: 'Event Setup', exact: true }).click();
  await page.getByRole('region', { name: 'Event Setup tools' }).getByRole('button', { name: 'Setup', exact: true }).click();
  await expect(form.getByLabel('Scheduled end')).toHaveValue('21:45');
  await expect(page.getByTestId('server-revision')).toHaveText('0');
});

test('yellow rehearsal shows the booked times without a live save control', async ({ page }) => {
  await openSetup(page, '?schedule&schedule-rehearsal');
  const form = page.getByRole('form', { name: 'Event times' });
  await expect(form.getByLabel('Scheduled start')).toHaveValue('19:00');
  await expect(form.getByLabel('Scheduled end')).not.toBeEditable();
  await expect(form.getByRole('button', { name: 'Save event times' })).toHaveCount(0);
  expect(await page.evaluate(() => window.syntheticScheduleCalls)).toEqual([]);
});
