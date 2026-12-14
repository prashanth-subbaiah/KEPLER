import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium} from 'playwright';

// Exercise the browser export/import loop with a synthetic response held only in this test.
const allowed = new Map([['/study.html','text/html'],['/study.js','text/javascript'],['/style.css','text/css']]);
const server=createServer(async (req,res)=>{
  if(req.url==='/'){res.end('Fictional demo tab');return;}
  if(!allowed.has(req.url)){res.writeHead(404).end();return;}
  res.setHeader('Content-Type',allowed.get(req.url));
  res.end(await readFile(new URL('../portfolio-demo'+req.url,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.KEPLER_CHROME_PATH||undefined});
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:'+server.address().port+'/study.html');
  await page.getByRole('checkbox',{name:/I agree/}).check();
  await page.getByText('Begin first task').click();
  for(const month of [4,6]){
    const [popup]=await Promise.all([page.context().waitForEvent('page'),page.getByText('Open demo and start timer').click()]);
    await popup.close();
    await page.getByLabel('Earliest affordable month').fill(String(month));
    await page.getByLabel('Your explanation').fill('Synthetic test fixture');
    await page.getByText('Finish task').click();
  }
  const [response]=await Promise.all([page.waitForEvent('download'),page.getByText('Download anonymous response').click()]);
  const data=await readFile(await response.path());
  assert.deepEqual(JSON.parse(data).answers.map(a=>a.month),[4,6]);
  await page.reload();await page.getByText('Facilitator results').click();
  await page.getByLabel('Response files').setInputFiles(['a','b'].map(name=>({name:name+'.json',mimeType:'application/json',buffer:data})));
  await page.getByText(/1 unique sessions loaded. 1 duplicates/).waitFor();
  await page.getByLabel(/Does the original explanation/).selectOption('understood');
  const [summary]=await Promise.all([page.waitForEvent('download'),page.getByText('Download scored summary').click()]);
  const scores=JSON.parse(await readFile(await summary.path(),'utf8'));
  assert.deepEqual([scores.sessions,scores.originalUnaided,scores.reviewedUnaided,scores.explanationsUnderstood],[1,1,1,1]);
  console.log('Participant export, deduplication and facilitator scoring passed.');
}finally{await browser?.close();server.close();}
