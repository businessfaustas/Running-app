import { expect, signInAsSample, test } from './fixtures'

/** Everything that isn't the calendar is one tap away from the Veikla tab. */
test.describe('Veikla hub', () => {
  test('links to pricing, rankings, plans, messages, statistics and organizer tools', async ({
    page,
    errors,
  }) => {
    await signInAsSample(page)
    await page.goto('/')
    await page
      .getByRole('navigation', { name: 'Pagrindinis meniu' })
      .getByRole('link', { name: 'Veikla' })
      .click()
    await expect(page).toHaveURL(/\/hub$/)
    const targets: [string, string][] = [
      ['Žinutės', '/inbox'],
      ['Planai', '/plans'],
      ['Statistika', '/stats'],
      ['Lyderiai', '/leaderboard'],
      ['Ženkliukai', '/badges'],
      ['Mityba', '/fueling'],
      ['Progresas', '/inspire'],
      ['Treniruokis link tikslo', '/plus'],
      ['Pasirink savo klubą', '/clubs'],
    ]
    for (const [name, href] of targets) {
      await expect(
        page.locator(`a[href="${href}"]`).filter({ hasText: name }).first(),
        name,
      ).toBeVisible()
    }
    expect(errors).toEqual([])
  })

  test('the Veikla tab stays lit on the pages it leads to', async ({ page }) => {
    await signInAsSample(page)
    await page.goto('/plans')
    const tab = page
      .getByRole('navigation', { name: 'Pagrindinis meniu' })
      .getByRole('link', { name: 'Veikla' })
    await expect(tab).toHaveClass(/bg-volt/)
  })
})
