import { test, expect } from '@playwright/test'

// Smoke-level "golden path": exercises routing, navbar, footer and the public
// pages without needing the backend (no assertions on fetched data). Mirrors
// the fire-academy golden-path, adapted to climbing's routes and behaviour.
test.describe('Golden Path', () => {
  test('should load home with correct title', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle(/Next Step Pro Climbing/)
  })

  test('should navigate from home to courses page', async ({ page }) => {
    await page.goto('/')
    const coursesLink = page.locator('a[href="/kursy"]').first()
    if (await coursesLink.isVisible()) {
      await coursesLink.click()
      await expect(page).toHaveURL(/\/kursy/)
    }
  })

  test('should load courses page', async ({ page }) => {
    await page.goto('/kursy')
    await expect(page).toHaveURL(/\/kursy/)
  })

  test('should load news page', async ({ page }) => {
    await page.goto('/aktualnosci')
    await expect(page).toHaveURL(/\/aktualnosci/)
  })

  test('should load calendar page', async ({ page }) => {
    await page.goto('/calendar')
    await expect(page).toHaveURL(/\/calendar/)
  })

  test('should load contact page', async ({ page }) => {
    await page.goto('/kontakt')
    await expect(page).toHaveURL(/\/kontakt/)
  })

  test('should navigate via navbar', async ({ page }) => {
    await page.goto('/')
    const navLinks = page.locator('nav a')
    const count = await navLinks.count()
    expect(count).toBeGreaterThanOrEqual(3)
  })

  // The link shrinks while pressed, so a click near its edge used to be released beside it and lost.
  test('should follow a navbar link clicked right at its edge', async ({ page }) => {
    await page.goto('/')
    const link = page.locator('nav a[href="/calendar"]:visible').first()
    await expect(link).toBeVisible()
    // The click itself is checked, not the page behind it: loading that one is another matter.
    await link.evaluate(el => el.addEventListener('click', event => {
      event.preventDefault()
      el.setAttribute('data-clicked', '')
    }))
    await page.evaluate(() => document.fonts.ready)
    const box = (await link.boundingBox())!

    await page.mouse.move(box.x + 1, box.y + box.height / 2)
    await page.mouse.down()
    // Fully shrunk first: released halfway, the link is still under the pointer.
    await expect.poll(() => link.evaluate(el => getComputedStyle(el).scale)).toBe('0.95')
    await page.mouse.up()
    await expect(link).toHaveAttribute('data-clicked')
  })

  test('should show footer', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('footer')).toBeVisible()
  })

  test('should show privacy policy page', async ({ page }) => {
    await page.goto('/polityka-prywatnosci')
    await expect(page.locator('h1, h2').first()).toBeVisible()
  })

  // climbing's AdminRoute redirects unauthenticated users to "/" (home),
  // unlike fire-academy which goes to /admin/login.
  test('should redirect /admin to home when not authenticated', async ({ page }) => {
    await page.goto('/admin')
    await expect(page).toHaveURL(/\/$/)
  })
})
