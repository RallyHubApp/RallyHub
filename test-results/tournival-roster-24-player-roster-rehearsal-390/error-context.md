# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tournival-roster.spec.mjs >> 24-player roster rehearsal 390
- Location: e2e/tournival-roster.spec.mjs:2:31

# Error details

```
Test timeout of 120000ms exceeded.
```

```
Error: locator.click: Test timeout of 120000ms exceeded.
Call log:
  - waiting for getByRole('button', { name: 'Rehearse This Tournament' })

```

# Page snapshot

```yaml
- main [ref=e3]:
  - heading "Full Tournival host journey — simulated backend" [level=1] [ref=e4]
  - generic [ref=e5]:
    - status [ref=e6]: LIVE TOURNAMENT MODE — Changes affect actual tournament records.
    - generic [ref=e7]:
      - generic [ref=e8]:
        - generic [ref=e9]: RALLYHUB / TOURNIVAL
        - heading "Tournival Host Control Centre" [level=2] [ref=e16]
        - paragraph [ref=e17]: Tournival Full Host Journey
        - paragraph
        - generic [ref=e18]:
          - generic [ref=e19]:
            - paragraph [ref=e20]: Players
            - strong [ref=e21]: "16"
          - generic [ref=e22]:
            - paragraph [ref=e23]: Courts
            - strong [ref=e24]: —
          - generic [ref=e25]:
            - paragraph [ref=e26]: Stage
            - strong [ref=e27]: Setup
      - region "Next host action" [ref=e28]:
        - paragraph [ref=e29]: Next host action
        - paragraph [ref=e30]: Rank the confirmed roster and prepare fixtures before play.
        - button "Confirm seed order" [ref=e31] [cursor=pointer]
      - generic "Match day controls" [ref=e32]:
        - button "Draw & Courts" [disabled]
        - button "Live Scoring" [disabled]
        - button "Standings" [disabled]
        - button "Knockout" [disabled]
        - button "Health & Safety" [ref=e33] [cursor=pointer]
      - generic [ref=e34]:
        - group [ref=e35]:
          - generic "People & Access" [ref=e36] [cursor=pointer]
        - group [ref=e37]:
          - generic "Communications" [ref=e38] [cursor=pointer]
        - group [ref=e39]:
          - generic "Displays & Reports" [ref=e40] [cursor=pointer]
        - group [ref=e41]:
          - generic "Event Setup" [ref=e42] [cursor=pointer]
          - generic [ref=e43]:
            - button "Setup" [ref=e44] [cursor=pointer]
            - button "Schedule" [disabled]
        - group [ref=e45]:
          - generic "Testing & Administration" [ref=e46] [cursor=pointer]
      - button "Participant Contacts" [ref=e48] [cursor=pointer]
    - generic [ref=e49]:
      - generic [ref=e50]:
        - generic [ref=e55]:
          - paragraph [ref=e56]: Tournival Setup
          - paragraph [ref=e57]: 16 players registered
        - generic [ref=e58]:
          - generic [ref=e59]:
            - paragraph [ref=e60]: "16"
            - paragraph [ref=e61]: Players
          - generic [ref=e62]:
            - paragraph [ref=e63]: "16"
            - paragraph [ref=e64]: Active
          - generic [ref=e65]:
            - paragraph [ref=e66]: "0"
            - paragraph [ref=e67]: Bench
          - generic [ref=e68]:
            - paragraph [ref=e69]: 2h 7m
            - paragraph [ref=e70]: Est. duration
      - generic [ref=e71]:
        - heading "Player link · staged publication" [level=3] [ref=e72]
        - paragraph [ref=e73]: "Galway-style journey: registration, venue and contact first. Competition sections stay hidden until you release them. The player's personal link never changes."
        - text: Information visible to players
        - combobox "Information visible to players" [ref=e74] [cursor=pointer]:
          - generic: Registration & Venue only (default)
        - button "Use approved St Joseph's Doora Barefield directions" [ref=e77] [cursor=pointer]
        - text: Venue and address
        - textbox "Venue and address" [ref=e78]
        - text: Google Maps directions URL
        - textbox "Google Maps directions URL" [ref=e79]
        - text: Parking and entrance instructions
        - textbox "Parking and entrance instructions" [ref=e80]
        - text: Event contact phone
        - textbox "Event contact phone" [ref=e81]
        - generic [ref=e82]:
          - generic [ref=e83]:
            - text: Start time
            - textbox "Start time" [ref=e84]
          - generic [ref=e85]:
            - text: Finish time
            - textbox "Finish time" [ref=e86]
        - button "Save player link & release stage" [ref=e87] [cursor=pointer]
      - generic [ref=e88]:
        - heading "Event entry fee · Clare Pickleball SumUp (club account)" [level=3] [ref=e89]
        - paragraph [ref=e90]: Choose the fee for this tournament only. Free events do not create a SumUp checkout. The amount is locked once the first registration is received.
        - generic [ref=e91]:
          - generic [ref=e92]:
            - text: Entry fee (€)
            - spinbutton "Entry fee (€)" [ref=e93]: "0"
          - button "Save event fee" [ref=e94] [cursor=pointer]
        - paragraph [ref=e95]: Payment account is selected from this event's tenant and host club at checkout, not from a manually entered merchant ID.
      - generic [ref=e96]:
        - heading "Session Configuration" [level=3] [ref=e97]
        - generic [ref=e98]:
          - generic [ref=e99]:
            - text: Number of Courts
            - spinbutton [ref=e100]: "4"
          - generic [ref=e101]:
            - text: Qualification matches per player
            - combobox [ref=e102] [cursor=pointer]:
              - generic: 4 matches
        - generic [ref=e106]:
          - text: Pairs qualifying for knockout stage
          - combobox [ref=e107] [cursor=pointer]:
            - generic: 8 pairs — Quarter-finals, semi-finals + final
        - generic [ref=e110]:
          - generic [ref=e111]:
            - text: Venue booked (minutes)
            - combobox [ref=e112] [cursor=pointer]:
              - generic: 180 min
          - generic [ref=e115]:
            - text: Changeover (minutes)
            - spinbutton [ref=e116]: "2"
          - generic [ref=e117]:
            - text: Estimated match duration (minutes)
            - spinbutton [ref=e118]: "15"
            - paragraph [ref=e119]: Planning estimate, not a match time limit.
        - generic [ref=e120]:
          - generic [ref=e121]: Match Format
          - generic [ref=e122]:
            - generic [ref=e123] [cursor=pointer]:
              - radio "10-min timed Most points wins" [ref=e124]
              - generic [ref=e128]:
                - paragraph [ref=e129]: 10-min timed
                - paragraph [ref=e130]: Most points wins
            - generic [ref=e131] [cursor=pointer]:
              - radio "15-min timed Most points wins" [ref=e132]
              - generic [ref=e136]:
                - paragraph [ref=e137]: 15-min timed
                - paragraph [ref=e138]: Most points wins
            - generic [ref=e139] [cursor=pointer]:
              - radio "First to 11 Win by 1" [checked] [ref=e140]
              - generic [ref=e144]:
                - paragraph [ref=e145]: First to 11
                - paragraph [ref=e146]: Win by 1
            - generic [ref=e147] [cursor=pointer]:
              - radio "First to 11 Win by 2" [ref=e148]
              - generic [ref=e152]:
                - paragraph [ref=e153]: First to 11
                - paragraph [ref=e154]: Win by 2
      - generic [ref=e155]:
        - 'checkbox "DUPR reporting: Off. Optional reporting review after the event; unrated or unlinked players can participate." [ref=e156]'
        - generic [ref=e157]: "DUPR reporting: Off. Optional reporting review after the event; unrated or unlinked players can participate."
      - generic [ref=e158]:
        - button "Save Setup" [ref=e159] [cursor=pointer]
        - status [ref=e160]: Tournament settings have unsaved changes.
      - generic [ref=e161]:
        - generic [ref=e162]:
          - generic [ref=e163]:
            - generic [ref=e164]:
              - heading "Seed Order" [level=3] [ref=e165]
              - generic [ref=e166]: Not confirmed
            - paragraph [ref=e167]: Rank all 16 players. Drag, use the arrows, or choose a position.
          - generic [ref=e168]:
            - button "Sort by ranking" [ref=e169] [cursor=pointer]
            - button "Randomise" [ref=e170] [cursor=pointer]
            - button "Reset" [ref=e171] [cursor=pointer]
        - generic [ref=e172]:
          - generic [ref=e173]:
            - button [ref=e174]
            - generic [ref=e182]: "#1"
            - paragraph [ref=e184]: Simulated Player 1
            - generic [ref=e185]:
              - button "Move Simulated Player 1 up" [disabled]
              - button "Move Simulated Player 1 down" [ref=e186] [cursor=pointer]
              - combobox "Seed position for Simulated Player 1" [ref=e187]:
                - option "1" [selected]
                - option "2"
                - option "3"
                - option "4"
                - option "5"
                - option "6"
                - option "7"
                - option "8"
                - option "9"
                - option "10"
                - option "11"
                - option "12"
                - option "13"
                - option "14"
                - option "15"
                - option "16"
          - generic [ref=e188]:
            - button [ref=e189]
            - generic [ref=e197]: "#2"
            - paragraph [ref=e199]: Simulated Player 2
            - generic [ref=e200]:
              - button "Move Simulated Player 2 up" [ref=e201] [cursor=pointer]
              - button "Move Simulated Player 2 down" [ref=e202] [cursor=pointer]
              - combobox "Seed position for Simulated Player 2" [ref=e203]:
                - option "1"
                - option "2" [selected]
                - option "3"
                - option "4"
                - option "5"
                - option "6"
                - option "7"
                - option "8"
                - option "9"
                - option "10"
                - option "11"
                - option "12"
                - option "13"
                - option "14"
                - option "15"
                - option "16"
          - generic [ref=e204]:
            - button [ref=e205]
            - generic [ref=e213]: "#3"
            - paragraph [ref=e215]: Simulated Player 3
            - generic [ref=e216]:
              - button "Move Simulated Player 3 up" [ref=e217] [cursor=pointer]
              - button "Move Simulated Player 3 down" [ref=e218] [cursor=pointer]
              - combobox "Seed position for Simulated Player 3" [ref=e219]:
                - option "1"
                - option "2"
                - option "3" [selected]
                - option "4"
                - option "5"
                - option "6"
                - option "7"
                - option "8"
                - option "9"
                - option "10"
                - option "11"
                - option "12"
                - option "13"
                - option "14"
                - option "15"
                - option "16"
          - generic [ref=e220]:
            - button [ref=e221]
            - generic [ref=e229]: "#4"
            - paragraph [ref=e231]: Simulated Player 4
            - generic [ref=e232]:
              - button "Move Simulated Player 4 up" [ref=e233] [cursor=pointer]
              - button "Move Simulated Player 4 down" [ref=e234] [cursor=pointer]
              - combobox "Seed position for Simulated Player 4" [ref=e235]:
                - option "1"
                - option "2"
                - option "3"
                - option "4" [selected]
                - option "5"
                - option "6"
                - option "7"
                - option "8"
                - option "9"
                - option "10"
                - option "11"
                - option "12"
                - option "13"
                - option "14"
                - option "15"
                - option "16"
          - generic [ref=e236]:
            - button [ref=e237]
            - generic [ref=e245]: "#5"
            - paragraph [ref=e247]: Simulated Player 5
            - generic [ref=e248]:
              - button "Move Simulated Player 5 up" [ref=e249] [cursor=pointer]
              - button "Move Simulated Player 5 down" [ref=e250] [cursor=pointer]
              - combobox "Seed position for Simulated Player 5" [ref=e251]:
                - option "1"
                - option "2"
                - option "3"
                - option "4"
                - option "5" [selected]
                - option "6"
                - option "7"
                - option "8"
                - option "9"
                - option "10"
                - option "11"
                - option "12"
                - option "13"
                - option "14"
                - option "15"
                - option "16"
          - generic [ref=e252]:
            - button [ref=e253]
            - generic [ref=e261]: "#6"
            - paragraph [ref=e263]: Simulated Player 6
            - generic [ref=e264]:
              - button "Move Simulated Player 6 up" [ref=e265] [cursor=pointer]
              - button "Move Simulated Player 6 down" [ref=e266] [cursor=pointer]
              - combobox "Seed position for Simulated Player 6" [ref=e267]:
                - option "1"
                - option "2"
                - option "3"
                - option "4"
                - option "5"
                - option "6" [selected]
                - option "7"
                - option "8"
                - option "9"
                - option "10"
                - option "11"
                - option "12"
                - option "13"
                - option "14"
                - option "15"
                - option "16"
          - generic [ref=e268]:
            - button [ref=e269]
            - generic [ref=e277]: "#7"
            - paragraph [ref=e279]: Simulated Player 7
            - generic [ref=e280]:
              - button "Move Simulated Player 7 up" [ref=e281] [cursor=pointer]
              - button "Move Simulated Player 7 down" [ref=e282] [cursor=pointer]
              - combobox "Seed position for Simulated Player 7" [ref=e283]:
                - option "1"
                - option "2"
                - option "3"
                - option "4"
                - option "5"
                - option "6"
                - option "7" [selected]
                - option "8"
                - option "9"
                - option "10"
                - option "11"
                - option "12"
                - option "13"
                - option "14"
                - option "15"
                - option "16"
          - generic [ref=e284]:
            - button [ref=e285]
            - generic [ref=e293]: "#8"
            - paragraph [ref=e295]: Simulated Player 8
            - generic [ref=e296]:
              - button "Move Simulated Player 8 up" [ref=e297] [cursor=pointer]
              - button "Move Simulated Player 8 down" [ref=e298] [cursor=pointer]
              - combobox "Seed position for Simulated Player 8" [ref=e299]:
                - option "1"
                - option "2"
                - option "3"
                - option "4"
                - option "5"
                - option "6"
                - option "7"
                - option "8" [selected]
                - option "9"
                - option "10"
                - option "11"
                - option "12"
                - option "13"
                - option "14"
                - option "15"
                - option "16"
          - generic [ref=e300]:
            - button [ref=e301]
            - generic [ref=e309]: "#9"
            - paragraph [ref=e311]: Simulated Player 9
            - generic [ref=e312]:
              - button "Move Simulated Player 9 up" [ref=e313] [cursor=pointer]
              - button "Move Simulated Player 9 down" [ref=e314] [cursor=pointer]
              - combobox "Seed position for Simulated Player 9" [ref=e315]:
                - option "1"
                - option "2"
                - option "3"
                - option "4"
                - option "5"
                - option "6"
                - option "7"
                - option "8"
                - option "9" [selected]
                - option "10"
                - option "11"
                - option "12"
                - option "13"
                - option "14"
                - option "15"
                - option "16"
          - generic [ref=e316]:
            - button [ref=e317]
            - generic [ref=e325]: "#10"
            - paragraph [ref=e327]: Simulated Player 10
            - generic [ref=e328]:
              - button "Move Simulated Player 10 up" [ref=e329] [cursor=pointer]
              - button "Move Simulated Player 10 down" [ref=e330] [cursor=pointer]
              - combobox "Seed position for Simulated Player 10" [ref=e331]:
                - option "1"
                - option "2"
                - option "3"
                - option "4"
                - option "5"
                - option "6"
                - option "7"
                - option "8"
                - option "9"
                - option "10" [selected]
                - option "11"
                - option "12"
                - option "13"
                - option "14"
                - option "15"
                - option "16"
          - generic [ref=e332]:
            - button [ref=e333]
            - generic [ref=e341]: "#11"
            - paragraph [ref=e343]: Simulated Player 11
            - generic [ref=e344]:
              - button "Move Simulated Player 11 up" [ref=e345] [cursor=pointer]
              - button "Move Simulated Player 11 down" [ref=e346] [cursor=pointer]
              - combobox "Seed position for Simulated Player 11" [ref=e347]:
                - option "1"
                - option "2"
                - option "3"
                - option "4"
                - option "5"
                - option "6"
                - option "7"
                - option "8"
                - option "9"
                - option "10"
                - option "11" [selected]
                - option "12"
                - option "13"
                - option "14"
                - option "15"
                - option "16"
          - generic [ref=e348]:
            - button [ref=e349]
            - generic [ref=e357]: "#12"
            - paragraph [ref=e359]: Simulated Player 12
            - generic [ref=e360]:
              - button "Move Simulated Player 12 up" [ref=e361] [cursor=pointer]
              - button "Move Simulated Player 12 down" [ref=e362] [cursor=pointer]
              - combobox "Seed position for Simulated Player 12" [ref=e363]:
                - option "1"
                - option "2"
                - option "3"
                - option "4"
                - option "5"
                - option "6"
                - option "7"
                - option "8"
                - option "9"
                - option "10"
                - option "11"
                - option "12" [selected]
                - option "13"
                - option "14"
                - option "15"
                - option "16"
          - generic [ref=e364]:
            - button [ref=e365]
            - generic [ref=e373]: "#13"
            - paragraph [ref=e375]: Simulated Player 13
            - generic [ref=e376]:
              - button "Move Simulated Player 13 up" [ref=e377] [cursor=pointer]
              - button "Move Simulated Player 13 down" [ref=e378] [cursor=pointer]
              - combobox "Seed position for Simulated Player 13" [ref=e379]:
                - option "1"
                - option "2"
                - option "3"
                - option "4"
                - option "5"
                - option "6"
                - option "7"
                - option "8"
                - option "9"
                - option "10"
                - option "11"
                - option "12"
                - option "13" [selected]
                - option "14"
                - option "15"
                - option "16"
          - generic [ref=e380]:
            - button [ref=e381]
            - generic [ref=e389]: "#14"
            - paragraph [ref=e391]: Simulated Player 14
            - generic [ref=e392]:
              - button "Move Simulated Player 14 up" [ref=e393] [cursor=pointer]
              - button "Move Simulated Player 14 down" [ref=e394] [cursor=pointer]
              - combobox "Seed position for Simulated Player 14" [ref=e395]:
                - option "1"
                - option "2"
                - option "3"
                - option "4"
                - option "5"
                - option "6"
                - option "7"
                - option "8"
                - option "9"
                - option "10"
                - option "11"
                - option "12"
                - option "13"
                - option "14" [selected]
                - option "15"
                - option "16"
          - generic [ref=e396]:
            - button [ref=e397]
            - generic [ref=e405]: "#15"
            - paragraph [ref=e407]: Simulated Player 15
            - generic [ref=e408]:
              - button "Move Simulated Player 15 up" [ref=e409] [cursor=pointer]
              - button "Move Simulated Player 15 down" [ref=e410] [cursor=pointer]
              - combobox "Seed position for Simulated Player 15" [ref=e411]:
                - option "1"
                - option "2"
                - option "3"
                - option "4"
                - option "5"
                - option "6"
                - option "7"
                - option "8"
                - option "9"
                - option "10"
                - option "11"
                - option "12"
                - option "13"
                - option "14"
                - option "15" [selected]
                - option "16"
          - generic [ref=e412]:
            - button [ref=e413]
            - generic [ref=e421]: "#16"
            - paragraph [ref=e423]: Simulated Player 16
            - generic [ref=e424]:
              - button "Move Simulated Player 16 up" [ref=e425] [cursor=pointer]
              - button "Move Simulated Player 16 down" [disabled]
              - combobox "Seed position for Simulated Player 16" [ref=e426]:
                - option "1"
                - option "2"
                - option "3"
                - option "4"
                - option "5"
                - option "6"
                - option "7"
                - option "8"
                - option "9"
                - option "10"
                - option "11"
                - option "12"
                - option "13"
                - option "14"
                - option "15"
                - option "16" [selected]
        - button "Confirm seed order" [ref=e428] [cursor=pointer]
      - generic [ref=e429]:
        - paragraph [ref=e430]: Estimated Timeline
        - generic [ref=e431]:
          - generic [ref=e432]:
            - generic [ref=e433]: Group stage (4 matches each; 4 court waves)
            - generic [ref=e434]: 66min
          - generic [ref=e435]:
            - generic [ref=e436]: Knockout including final and bronze playoff (8 matches)
            - generic [ref=e437]: 49min
          - generic [ref=e438]:
            - generic [ref=e439]: Setup and changeover allowance
            - generic [ref=e440]: 12min
          - generic [ref=e442]:
            - generic [ref=e443]: Total
            - generic [ref=e444]: 2h 7m
      - button "Confirm seed order first" [disabled]
```

# Test source

```ts
  1  | import {test,expect} from '@playwright/test';
  2  | for(const width of [390,1280])test('24-player roster rehearsal '+width,async({page})=>{
  3  |  test.setTimeout(120000);
  4  |  await page.setViewportSize({width,height:850});
  5  |  await page.goto('/e2e/tournivalHostHarness.html');
> 6  |  await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
     |                                                                   ^ Error: locator.click: Test timeout of 120000ms exceeded.
  7  |  await page.getByRole('button',{name:'Check in all eligible players'}).click();
  8  |  await expect(page.getByText('Roster check-in · 24 ready')).toBeVisible();
  9  |  await page.getByRole('button',{name:'Open rehearsal host controls'}).click();
  10 |  await page.getByRole('button',{name:'Health & Safety',exact:true}).click();
  11 |  await page.getByRole('button',{name:'Report Hazard',exact:true}).click();
  12 |  await page.getByRole('dialog').locator('textarea').fill('Fictional rehearsal hazard');
  13 |  await page.getByRole('button',{name:'Submit hazard report'}).click();
  14 |  await expect(page.getByText('Simulated report completed. Nothing saved.')).toBeVisible();
  15 |  await page.keyboard.press('Escape');
  16 | 
  17 |  const seeds=page.getByTestId('seed-order-list');
  18 |  await expect(seeds.locator('select')).toHaveCount(24);
  19 |  expect(await seeds.evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBeTruthy();
  20 |  const first=seeds.locator('select').first();
  21 |  const name=await first.getAttribute('aria-label');
  22 |  await first.selectOption('24');
  23 |  await expect(seeds.locator('select').last()).toHaveAttribute('aria-label',name);
  24 |  await seeds.getByRole('button',{name:'Move '+name.replace('Seed position for ','')+' up',exact:true}).click();
  25 |  await expect(seeds.getByLabel(name,{exact:true})).toHaveValue('23');
  26 |  await page.reload();
  27 |  await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
  28 |  await page.getByRole('button',{name:'Check in all eligible players'}).click();
  29 |  await page.getByRole('button',{name:'Open rehearsal host controls'}).click();
  30 |  await expect(seeds.getByLabel(name,{exact:true})).toHaveValue('23');
  31 |  await seeds.getByLabel(name,{exact:true}).selectOption('1');
  32 | 
  33 |  await page.getByRole('button',{name:'Confirm seed order',exact:true}).click();
  34 |  await page.getByText('Generate Fixtures & Start').click();
  35 |  await page.getByRole('button',{name:'Live Scoring',exact:true}).click();
  36 | 
  37 |  await expect(page.getByLabel('Tournament Time Tracker')).toBeVisible();
  38 |  await expect(page.getByRole('button',{name:'Live Scoring',exact:true})).toHaveCount(1);
  39 |  await page.getByRole('button',{name:'Allocate free courts'}).click();
  40 |  await expect(page.getByText('Recommended next — get ready')).toBeVisible();
  41 |  await expect(page.getByText('All four players ready').first()).toBeVisible();
  42 |  await expect(page.getByText(/Proceed to Court 1/)).toBeVisible();
  43 |  for(let i=0;i<24;i++){
  44 |  const active=page.locator('article').filter({has:page.getByText('Save score')}).first();
  45 |  if(!await active.count())await page.getByRole('button',{name:'Allocate free courts'}).click();
  46 |  await active.getByRole('spinbutton',{name:/A score/}).fill('11');
  47 |  await active.getByRole('spinbutton',{name:/B score/}).fill('4');
  48 |  await active.getByText('Save score').click();
  49 |  }
  50 |  await page.getByRole('button',{name:'Live Scoring',exact:true}).click();
  51 |  await expect(page.getByText(/Qualification complete/)).toBeVisible();
  52 |  await page.getByText('Correct completed scores').click();
  53 |  await page.getByRole('button',{name:/Edit score qualification/}).first().click();
  54 |  await page.getByLabel('Corrected A score').fill('11');
  55 |  await page.getByLabel('Corrected B score').fill('5');
  56 |  page.once('dialog',d=>d.accept('Rehearsal score correction'));
  57 |  await page.getByRole('button',{name:'Confirm correction'}).click();
  58 |  await expect(page.getByText(/· 11–5/).first()).toBeVisible();
  59 |  await page.getByRole('button',{name:'Standings',exact:true}).first().click();
  60 |  await expect(page.getByRole('button',{name:'Confirm & Generate Knockout Draw'})).toHaveCount(0);
  61 |  await page.getByRole('button',{name:'Validate qualification results'}).click();
  62 |  await expect(page.getByText(/Scores and match counts validated/)).toBeVisible();
  63 |  await page.getByRole('button',{name:'Confirm & Generate Knockout Draw'}).click();
  64 |  await page.getByRole('button',{name:'Knockout',exact:true}).click();
  65 |  for(let i=0;i<8;i++){
  66 |  const save=page.getByRole('button',{name:'Save Result'}).first();
  67 |  const card=save.locator('xpath=ancestor::div[contains(@class, "glass")][1]');
  68 |  await card.getByPlaceholder('P1').fill('11');
  69 |  await card.getByPlaceholder('P2').fill('4');
  70 |  await save.click();
  71 |  }
  72 |  await expect(page.getByTestId('tournival-podium')).toContainText('Gold:');
  73 |  await expect(page.getByTestId('tournival-podium')).toContainText('Silver:');
  74 |  await expect(page.getByTestId('tournival-podium')).toContainText('Bronze:');
  75 |  await expect(page.getByTestId('server-revision')).toHaveText('0');
  76 |  await page.getByRole('button',{name:'Reset rehearsal'}).click();
  77 |  await expect(page.getByText('Roster check-in · 0 ready')).toBeVisible();
  78 |  await page.getByRole('button',{name:'Exit rehearsal'}).click();
  79 |  await expect(page.getByRole('button',{name:'Rehearse This Tournament'})).toBeVisible();
  80 | });
  81 | 
```