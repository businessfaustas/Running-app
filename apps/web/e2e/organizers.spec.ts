import { expect, settled, signInAsSample, test } from './fixtures'

const CLUB = '/clubs/vilniaus-begimo-klubas'

test.describe('club organizers', () => {
  test('someone not signed in is asked to sign in before requesting access', async ({ page }) => {
    await page.goto(CLUB)
    await expect(page.getByRole('heading', { name: 'Organizatoriams' })).toBeVisible()
    await page.getByRole('link', { name: /Prisijunk, kad paprašytum/ }).click()
    await expect(page).toHaveURL(/signin/)
  })

  test('asking to organise opens the organizer dashboard and the weekly series form', async ({
    page,
    errors,
  }) => {
    await signInAsSample(page)
    await page.goto(CLUB)
    await page.getByRole('button', { name: /Prašyti organizatoriaus teisių/ }).click()
    // Preview mode approves at once.
    await page.getByRole('link', { name: /Atidaryti organizatoriaus skydelį/ }).click()
    await expect(page).toHaveURL(/\/clubs\/vilniaus-begimo-klubas\/organize$/)
    await settled(page)
    await expect(page.getByRole('heading', { name: 'Organizatoriaus skydelis' })).toBeVisible()
    await expect(page.getByText('Dar nieko nepaskelbei')).toBeVisible()
    await page.getByRole('link', { name: /Paskelbti savaitinę seriją/ }).click()
    await expect(page).toHaveURL(/\/workouts\/new\?club=vilniaus-begimo-klubas/)
    expect(errors).toEqual([])
  })

  test('the dashboard is closed to people who are not approved', async ({ page }) => {
    await signInAsSample(page)
    await page.goto(`${CLUB}/organize`)
    await expect(page.getByText('Reikia patvirtinimo')).toBeVisible()
  })
})
