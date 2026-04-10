const { chromium } = require('playwright');

(async() => {
  const browser = await chromium.launch({headless:true});
  const context = await browser.newContext({
    geolocation: { latitude: 60.39, longitude: 5.32 },
    permissions: ['geolocation']
  });
  const page = await context.newPage();

  // mock Leaflet assets
  await page.route('https://unpkg.com/leaflet@1.9.4/dist/leaflet.css', route => route.fulfill({status:200, contentType:'text/css', body:''}));
  await page.route('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', route => route.fulfill({
    status:200,
    contentType:'application/javascript',
    body: `
    (() => {
      function makeMap(id){
        const handlers = {};
        const map = {
          _id:id,
          _removed:false,
          setView(){ return map; },
          fitBounds(){ return map; },
          pad(){ return map; },
          on(name, cb){ handlers[name] = cb; return map; },
          remove(){ map._removed = true; },
          removeLayer(){},
          addLayer(){ return map; },
          emitClick(lat, lng){ if (handlers.click) handlers.click({ latlng: { lat, lng } }); }
        };
        window.__lastMap = map;
        return map;
      }
      function chain(){ return { addTo(){ return this; }, bindTooltip(){ return this; }, getBounds(){ return { isValid(){ return true; }, pad(){ return this; } }; } }; }
      window.L = {
        map: makeMap,
        tileLayer(){ return chain(); },
        layerGroup(){ return { addTo(){ return this; }, clearLayers(){}, addLayer(){ return this; } }; },
        marker(){ return chain(); },
        polyline(){ return { addTo(){ return this; }, getBounds(){ return { isValid(){ return true; }, pad(){ return this; } }; } }; },
        latLngBounds(){ return { pad(){ return this; }, isValid(){ return true; } }; },
      };
    })();`
  }));

  const errors = [];
  page.on('pageerror', err => errors.push('pageerror: ' + err.message));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push('console: ' + msg.text());
  });

  await page.goto('http://127.0.0.1:8765/index.html');
  await page.waitForLoadState('domcontentloaded');

  // Create tour
  await page.getByText('Lag tur').click();
  await page.fill('#tour-name-input', 'Testtur');
  await page.evaluate(() => { window.__lastMap.emitClick(60.39, 5.32); });
  await page.fill('#step-title-input', 'Stopp 1');
  await page.fill('#step-story-input', 'Historie 1');
  await page.click('#save-step-btn');
  await page.evaluate(() => { window.__lastMap.emitClick(60.391, 5.321); });
  await page.fill('#step-title-input', 'Stopp 2');
  await page.fill('#step-story-input', 'Historie 2');
  await page.click('#save-step-btn');
  await page.click('#save-tour-btn');

  // Verify in tours list
  await page.getByText('Testtur').waitFor();

  // Share flow
  await page.getByRole('button', {name:'Send'}).first().click();
  const linkText = await page.locator('.link-box').innerText();
  if (!linkText.includes('#tour=')) throw new Error('Share link missing #tour=');
  await page.getByRole('button', {name:'Tilbake'}).click();

  // Play flow unlock near first stop
  await page.getByRole('button', {name:'Spill'}).first().click();
  await page.getByRole('button', {name:'Sjekk om jeg er her'}).click();
  await page.getByText('Låst opp').waitFor();
  await page.getByRole('button', {name:'Neste stopp'}).click();
  await page.getByText('Stopp 2').waitFor();

  // Test JSON export button exists
  await page.getByRole('button', {name:'Tilbake'}).click();

  await browser.close();

  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log('Playwright smoke test OK');
})();
