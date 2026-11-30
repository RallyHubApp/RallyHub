# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tournival-public-journeys.spec.mjs >> Tournival public registration consent and checkout preview 1280px
- Location: e2e/tournival-public-journeys.spec.mjs:3:2

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Tournival Sandbox Event')
Expected: visible
Error: strict mode violation: getByText('Tournival Sandbox Event') resolved to 2 elements:
    1) <p data-dynamic-content="true" class="text-[11px] sm:text-sm text-muted-foreground leading-snug mt-1" data-source-location="src/components/sporting/BrandedHostFrame.jsx:19:129">Tournival Sandbox Event</p> aka getByTestId('sporting-host-brand-header').getByText('Tournival Sandbox Event')
    2) <h2 data-dynamic-content="true" data-collection-item-id="test" data-collection-item-field="name" class="text-lg sm:text-xl font-black" data-source-location="src/pages/PublicTournivalRegistration.jsx:63:6">Tournival Sandbox Event</h2> aka getByRole('heading', { name: 'Tournival Sandbox Event' })

Call log:
  - Expect "toBeVisible" getByText('Tournival Sandbox Event') with timeout 3000ms
  - waiting for getByText('Tournival Sandbox Event')

```

# Page snapshot

```yaml
- generic [ref=e3]:
  - banner [ref=e4]:
    - generic [ref=e5]:
      - img "Clare Pickleball logo" [ref=e6]
      - generic [ref=e7]:
        - heading "Christmas Tournival 🎄" [level=1] [ref=e8]
        - paragraph [ref=e9]: Tournival Sandbox Event
        - paragraph [ref=e10]: PLAY • CONNECT • BELONG
  - navigation "Player session navigation" [ref=e15]:
    - button "Registration" [ref=e17] [cursor=pointer]
  - generic [ref=e20]:
    - generic [ref=e21]: Player View
    - generic [ref=e26]:
      - button "Auto" [pressed] [ref=e27] [cursor=pointer]
      - button "Light" [ref=e39] [cursor=pointer]
      - button "Hall" [ref=e46] [cursor=pointer]
      - button "Dark" [ref=e50] [cursor=pointer]
  - main [ref=e53]:
    - generic [ref=e54]:
      - region "Christmas Tournival promotional artwork" [ref=e55]:
        - img "Clare Pickleball Christmas Tournival — Play. Compete. Celebrate. A festive pickleball night for all abilities, with changing partners, knockouts and medals." [ref=e56]
      - generic [ref=e57]:
        - generic [ref=e58]:
          - generic [ref=e59]:
            - heading "You're invited to Clare Pickleball's Christmas Tournival!" [level=2] [ref=e60]
            - paragraph [ref=e61]: Join us for a festive evening of pickleball, friendly competition and plenty of Christmas spirit.
            - paragraph [ref=e62]: Whether you're a social player, an improver or a more experienced competitor, everyone is welcome. Enjoy 3–4 rounds with different partners, followed by exciting knockout matches and medals for our winners.
            - paragraph [ref=e63]: Wear your Christmas jumper or Santa hat and come ready for a great night!
          - heading "Tournival Sandbox Event" [level=2] [ref=e64]
          - generic [ref=e65]:
            - paragraph [ref=e66]: 2026-10-22
            - paragraph [ref=e69]: 7:00 pm – 10:00 pm
            - paragraph [ref=e73]: Simulation Hall
            - paragraph [ref=e77]: 12 of 16 places reserved · 2 on waiting list
          - generic [ref=e83]:
            - generic [ref=e84]: Entry fee
            - generic [ref=e85]: €5.00
        - generic [ref=e86]:
          - heading "Join the Christmas Tournival" [level=2] [ref=e87]
          - generic [ref=e88]:
            - text: Full name
            - textbox "Full name" [ref=e89]
          - generic [ref=e90]:
            - text: Email
            - textbox "Email" [ref=e91]
          - generic [ref=e92]:
            - text: Mobile
            - textbox "Mobile" [ref=e93]
          - generic [ref=e94]:
            - checkbox "I consent to my details being used for this tournament and agree to follow the published competition rules and organiser safety instructions." [ref=e95]
            - generic [ref=e96]: I consent to my details being used for this tournament and agree to follow the published competition rules and organiser safety instructions.
          - generic [ref=e97]:
            - 'checkbox "Optional: I consent to eligible tournament results being prepared for DUPR reporting. A DUPR account is not required to participate, and reporting is subject to organiser and DUPR rules." [ref=e98]'
            - generic [ref=e99]: "Optional: I consent to eligible tournament results being prepared for DUPR reporting. A DUPR account is not required to participate, and reporting is subject to organiser and DUPR rules."
          - button "Register for the Christmas Tournival" [disabled]
  - contentinfo [ref=e100]:
    - link "Powered by RallyHub" [ref=e101] [cursor=pointer]:
      - /url: https://rallyhub.ie/
      - generic [ref=e102]: Powered by
      - img "RallyHub" [ref=e103]
```

# Test source

```ts
  1  | import {test,expect} from '@playwright/test';
  2  | for(const viewport of [{width:390,height:844},{width:1280,height:800}]) {
  3  |  test(`Tournival public registration consent and checkout preview ${viewport.width}px`,async({page})=>{
  4  |   await page.setViewportSize(viewport);
  5  |   await page.goto('/e2e/tournivalPublicHarness.html?kind=register');
> 6  |   await expect(page.getByText('Tournival Sandbox Event')).toBeVisible();
     |                                                           ^ Error: expect(locator).toBeVisible() failed
  7  |   await page.getByRole('textbox',{name:'Full name'}).fill('Sandbox Attendee');
  8  |   await page.getByRole('textbox',{name:'Email'}).fill('sandbox@example.com');
  9  |   await page.getByRole('button',{name:'Register for Tournival'}).click({force:true});
  10 |   await expect(page.getByText('Registration received')).toHaveCount(0);
  11 |   await page.getByRole('checkbox',{name:/I consent to my details/}).check();
  12 |   await page.getByRole('button',{name:'Register for Tournival'}).click();
  13 |   await expect(page.getByText('Registration received')).toBeVisible();
  14 |   await expect(page.getByText('Proceed to secure payment')).toBeVisible();
  15 |   await expect(page.getByText(/Payment is confirmed only when the provider verifies it/)).toBeVisible();
  16 |  });
  17 |  test(`Tournival personalised player link ${viewport.width}px`,async({page})=>{
  18 |   await page.setViewportSize(viewport);
  19 |   await page.goto('/e2e/tournivalPublicHarness.html?kind=player');
  20 |   await expect(page.getByText('Test Player 1')).toBeVisible();
  21 |   await expect(page.getByText('Payment: paid')).toBeVisible();
  22 |   await expect(page.getByText('Check-in: Checked in')).toBeVisible();
  23 |   await page.getByRole('button',{name:'Fixtures'}).click();
  24 |   await expect(page.getByText('8–5')).toBeVisible();
  25 |   await expect(page.getByText(/Partner: Test Player 2/).first()).toBeVisible();
  26 |   await expect(page.getByText(/Opponents: Test Player 3 & Test Player 4/).first()).toBeVisible();
  27 |  });
  28 |  test(`Tournival spectator Live Hall redacted ${viewport.width}px`,async({page})=>{
  29 |   await page.setViewportSize(viewport);
  30 |   await page.goto('/e2e/tournivalPublicHarness.html?kind=hall');
  31 |   await expect(page.getByText('Tournival Sandbox Event — Live Hall')).toBeVisible();
  32 |   await expect(page.getByText('Court 1')).toBeVisible();
  33 |   const contents=await page.locator('body').innerText();
  34 |   expect(contents).not.toContain('sandbox@example.com');
  35 |   expect(contents).not.toContain('checkoutUrl');
  36 |   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  37 |   expect(overflow).toBeLessThanOrEqual(1);
  38 |  });
  39 | }
  40 | 
```