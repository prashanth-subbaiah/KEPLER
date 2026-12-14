const $ = id => document.getElementById(id);
const prompts = [
  ['Original forecast', 'Sora wants to pay $20,000 per month for an engineer. Using the original forecast, find the earliest start that protects $100,000 through month 24 in at least 90% of outcomes. Explain what the outcome count means and why the preceding month misses.'],
  ['After month one closes', 'Switch the decision date to the first monthly close. Which start month would you now choose for the same offer? Explain what changed.']
];
const format = 'kepler-usability-v1';
let answers = [], started = null, timer, sessionId;
let records = [];
const ratings = new Map();
function saveFile(filename, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)], {type:'application/json'}));
  const link=document.createElement('a');
  link.href=url; link.download=filename; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function showTask() {
  const [title,prompt] = prompts[answers.length];
  $('title').textContent=title; $('prompt').textContent=prompt;
  $('task').hidden=false; $('start').hidden=false; $('response').hidden=true;
  $('response').reset(); $('clock').textContent='';
  $('start').focus();
}
function finishTask() {
  if(started===null)return;
  const elapsed=performance.now()-started;
  started=null; clearInterval(timer);
  answers.push({month:$('month').value ? Number($('month').value) : null, explanation:$('explain').value.trim(),
    helped:$('help').checked, timedOut:elapsed>=180000, seconds:Math.min(180,Math.round(elapsed/100)/10)});
  if(answers.length===1) {showTask();return;}
  $('task').hidden=true; $('finish').hidden=false;
  $('done').textContent='Both tasks recorded. You can review the file before sharing it.';
  $('feedback').focus();
}
$('enrol').onsubmit=e=>{
  e.preventDefault(); sessionId=crypto.randomUUID();
  $('intro').hidden=true; $('facilitator').hidden=true; showTask();
};
$('start').onclick=()=>{
  started=performance.now(); $('start').hidden=true; $('response').hidden=false;
  $('clock').textContent='3:00 remaining. Return to this tab to submit your answer.';

  timer=setInterval(()=>{
    const left=Math.max(0,Math.ceil((180000-(performance.now()-started))/1000));
    if(!left){finishTask();return;}
    $('clock').textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+' remaining.';
  },250);
};
$('response').onsubmit=e=>{e.preventDefault();finishTask();};
$('download').onclick=()=>saveFile('kepler-response-'+sessionId+'.json',{format,id:sessionId,answers,feedback:$('feedback').value.trim()});

function validAnswer(a) {
  return a && (a.month===null || Number.isInteger(a.month)&&a.month>=1&&a.month<=24)
    && typeof a.explanation==='string' && a.explanation.length<=600 && typeof a.helped==='boolean'
    && typeof a.timedOut==='boolean' && Number.isFinite(a.seconds) && a.seconds>=0 && a.seconds<=180;
}
function validRecord(r) {
  return r?.format===format && typeof r.id==='string' && /^[\da-f-]{36}$/i.test(r.id) && Array.isArray(r.answers)
    && r.answers.length===2 && r.answers.every(validAnswer) && typeof r.feedback==='string' && r.feedback.length<=600;
}
function unaided(a,month){return a.month===month && !a.helped && !a.timedOut;}
function summarize() {
  const times=records.filter(r=>unaided(r.answers[0],4)).map(r=>r.answers[0].seconds).sort((a,b)=>a-b);
  const n=times.length;
  return {sessions:records.length, originalUnaided:n, medianSeconds:n?(times[(n-1)>>1]+times[n>>1])/2:null,
    reviewedUnaided:records.filter(r=>unaided(r.answers[1],6)).length,
    explanationsRated:records.filter(r=>ratings.get(r.id)).length,
    explanationsUnderstood:records.filter(r=>ratings.get(r.id)==='understood').length};
}
function refresh() {
  const s=summarize();
  $('summary').textContent=s.sessions ? s.originalUnaided+' of '+s.sessions+' found the original month unaided; '+s.reviewedUnaided+' found the reviewed month unaided. Median time for successful unaided original attempts: '+(s.medianSeconds===null?'unavailable':s.medianSeconds.toFixed(1)+' seconds')+' (n='+s.originalUnaided+'). Explanations understood: '+s.explanationsUnderstood+' of '+s.explanationsRated+' rated.' : 'No responses loaded.';
  $('export').disabled=!records.length || s.explanationsRated!==s.sessions;
}
function displayRecords() {
  $('records').replaceChildren();
  records.forEach((r,i)=>{
    const article=document.createElement('article'); article.className='panel';
    function line(tag,text){const el=document.createElement(tag);el.textContent=text;article.append(el);}
    line('h3','Participant '+(i+1));
    r.answers.forEach((a,index)=>line('p',prompts[index][0]+' · Month '+(a.month??'unspecified')+' · '+a.seconds+' s · '+(a.timedOut?'timed out':a.helped?'assisted':'unassisted')+'. '+a.explanation));
    line('p','Feedback: '+(r.feedback||'None entered.'));
    const label=document.createElement('label');label.textContent='Does the original explanation connect simulated paths to the reserve and identify why month 3 misses the target?';
    const select=document.createElement('select');
    for(const [value,text] of [['','Choose a rating'],['understood','Understood'],['partial','Partial'],['unclear','Unclear or missing']])select.add(new Option(text,value));
    select.value=ratings.get(r.id)||'';select.onchange=()=>{ratings.set(r.id,select.value);refresh();};
    label.append(select);article.append(label);$('records').append(article);
  });
  refresh();
}
$('files').onchange=async()=>{
  const batch=new Map();let rejected=0, duplicates=0;
  for(const file of $('files').files)try{
    if(file.size>16384)throw Error();
    const r=JSON.parse(await file.text());
    if(!validRecord(r))throw Error();
    if(batch.has(r.id)){duplicates++;continue;}
    batch.set(r.id,r);
  }catch{rejected++;}
  records=[...batch.values()]; ratings.clear();
  $('message').textContent=records.length+' unique sessions loaded. '+duplicates+' duplicates and '+rejected+' invalid files skipped.';
  displayRecords();
};
$('export').onclick=()=>saveFile('kepler-study-summary.json',{...summarize(),sessionsScored:records.map(r=>({...r,comprehension:ratings.get(r.id)}))});
