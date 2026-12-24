import { studentReentryHref } from '@/lib/room-navigation';
import { escape, fieldHTML, stimulusHTML, languageHTML } from './task-ui.js';
import { translate, translateError, format, localizeTrial, normalizeLanguage, documentLanguage, TRANSLATION_VERSION } from './i18n.js';
import { createTimedAttempt, captureTimedInput, finishTimedAttempt } from './timed-response.js';
import { rankingHTML, mountRanking, RANKING_CONTROL } from './ranking.js';
import { createPreviewState, previewRun } from './preview-state.js';

export function mountJudgment(app,{studentStore,report,code='',isPreview=false,protocols=[],onPreviewState=()=>{},initialLanguage,onLanguageChange=()=>{},onLanguageDisabled=()=>{}}={}) {
let disposed=false;const controller=new AbortController();
app.innerHTML='<p class="loading">読み込み中…</p>';
const $=(selector,root=app)=>root.querySelector(selector);
const $$=(selector,root=app)=>[...root.querySelectorAll(selector)];
const scrollHost=()=>app.closest('.judgment-preview')||window;
const previewMemory=new Map(),prefix='judgment.'+code+'.';
const storage={
  get(key,fallback=null){if(isPreview)return previewMemory.get(key)??fallback;try{return JSON.parse(localStorage.getItem(prefix+key))??fallback;}catch{return fallback;}},
  set(key,value){if(isPreview)previewMemory.set(key,value);else localStorage.setItem(prefix+key,JSON.stringify(value));},
  remove(key){if(isPreview)previewMemory.delete(key);else localStorage.removeItem(prefix+key);}
};
let language=normalizeLanguage(initialLanguage??storage.get('language','ja'));
let cleanup=()=>{}, changeLanguage=null;
let studentToken=code,studentId='',currentRun=null,view='entry',sending=false,polling=false;
let preview=null;
const t=text=>translate(text,language);
const f=(text,values)=>format(text,language,values);
const mark='<span class="brand-icon" aria-hidden="true"><i></i><i></i><i></i></span>';
const header=progress=>{
  const status=progress?'<span class="student-progress">'+progress+'</span>':'';
  if(isPreview)return status?'<div class="preview-progress">'+status+'</div>':'';
  return '<header class="site-header student-topbar"><div class="header-inner"><div class="header-content"><span class="header-left student-brand">'+mark+escape(t('実験'))+'</span>'+
    (status?'<div class="header-right">'+status+'</div>':'')+'</div>'+languageHTML(language)+'</div></header>';
};
function setLanguage(next){
  language=normalizeLanguage(next);storage.set('language',language);
  app.lang=documentLanguage(language);
}
function languageListener(change){
  changeLanguage=change;
  $('#language-select')?.addEventListener('change',event=>{
    change(event.target.value);
    onLanguageChange(language);
  });
}
function setLanguageDisabled(disabled){
  const select=$('#language-select');
  if(select)select.disabled=disabled;
  onLanguageDisabled(disabled);
}
function reportError(element,message=''){
  if(disposed||!element)return;
  element.dataset.message=message;element.textContent=message?translateError(message,language):'';
}
async function api(path,data){
  let response;
  const route=path.startsWith('classroom/student/')?'':('/'+path);
  try{response=await fetch('/api/rooms/'+code+'/judgment'+route+'?session=student',{signal:controller.signal,cache:'no-store',...(data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})});}
  catch{throw Object.assign(new Error('接続できませんでした。もう一度お試しください。'),{status:0});}
  const result=await response.json();
  if(!response.ok)throw Object.assign(new Error(result.error||'送信できませんでした。もう一度お試しください。'),{status:response.status});
  return result;
}
function reset(){cleanup();cleanup=()=>{};changeLanguage=null;}
function showEntry(message=''){
  if(disposed)return;reset();view='entry';currentRun=null;
  app.innerHTML=header()+'<main class="student-entry"><section class="entry-card"><h1>'+escape(t('ログイン'))+'</h1><p class="form-error" role="alert">'+escape(message)+'</p><a class="button primary" href="'+escape(studentReentryHref(code))+'">'+escape(t('ログイン'))+'</a><button class="text-button" id="retry">'+escape(t('もう一度送信する'))+'</button></section></main>';
  setLanguageDisabled(false);
  languageListener(next=>{setLanguage(next);showEntry(message);$('#language-select')?.focus();});
  $('#retry').onclick=()=>{app.innerHTML='<p class="loading">読み込み中…</p>';boot();};
}
async function boot(){
  setLanguage(language);
  $('.loading').textContent=t('読み込み中…');
  if(!studentToken)return showEntry();
  try{
    let state=await api('classroom/student/'+studentToken);
    const id=state.run?.id,pending=id&&storage.get('pending.'+id);
    if(pending){
      try{await api('runs/'+id+'/answers',pending);storage.remove('pending.'+id);}
      catch(error){
        if(error.status===400||error.status===409)storage.remove('pending.'+id);
        else throw error;
      }
      state=await api('classroom/student/'+studentToken);
    }
    applyClassroom(state);
  }catch(error){
    if(error.status===401||error.status===404){studentToken=null;storage.remove('studentToken');}
    showEntry(error.message);
  }
}
async function bootPreview(){
  setLanguage(language);$('.loading').textContent=t('読み込み中…');
  try{
    preview=createPreviewState(protocols);
    render(previewRun(preview));
  }catch{
    app.innerHTML=header()+'<main id="main" class="loading" role="alert">'+escape(t('プレビューを読み込めませんでした。'))+'</main>';

  }
}
function previewMove(direction,skip=false){
  if(!preview)return;
  const form=$('#answer-form');
  if(form)preview.drafts[preview.index]=captureDraft(form);
  if(skip)delete preview.answers[preview.index];
  preview.index=Math.max(0,Math.min(preview.pages.length,preview.index+direction));
  render(previewRun(preview),{draft:preview.drafts[preview.index]});
}
function showWaiting(message=''){
  if(disposed)return;
  reset();view='waiting';currentRun=null;
  app.innerHTML=header(escape(studentId))+'<main id="main" class="waiting-main"><section class="panel student-waiting-card"><div class="student-waiting-icon" aria-hidden="true"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M12 6v6l4 2"></path></svg></div><p class="student-waiting-eyebrow">'+escape(t('待機中'))+'</p><h1>'+escape(t('開始をお待ちください。'))+'</h1><p id="waiting-error" class="form-error" role="status"></p><button id="logout" class="button secondary">'+escape(t('ログアウト'))+'</button></section></main>';
  reportError($('#waiting-error'),message);
  setLanguageDisabled(false);
  languageListener(next=>{setLanguage(next);showWaiting(message);$('#language-select')?.focus();});
  $('#logout').onclick=()=>{studentToken=null;storage.remove('studentToken');showEntry();};
}
function applyClassroom(state){
  if(disposed)return;
  studentId=state.studentId;
  if(state.run?.status==='active'&&state.phase==='running'){
    if(currentRun?.id!==state.run.id||currentRun.currentIndex<state.run.currentIndex||view!=='running')render(state.run);
  }else if(state.run&&storage.get('dismissed.'+state.run.id)!==true){
    if(currentRun?.id!==state.run.id||view!=='finished')render(state.run);
  }else if(view!=='waiting')showWaiting();
}
async function pollClassroom(){
  if(disposed||!studentToken||polling||sending||view==='entry')return;
  polling=true;const token=studentToken;
  try{
    const state=await api('classroom/student/'+token);
    if(token===studentToken&&!sending){applyClassroom(state);if(view==='waiting')reportError($('#waiting-error'));}
  }catch(error){
    if(error.status===401||error.status===404){studentToken=null;storage.remove('studentToken');showEntry();}
    else if(view==='waiting')reportError($('#waiting-error'),error.message);
  }finally{polling=false;}
}
function captureDraft(form){
  return $$('input,textarea',form).map(input=>({
    key:input.dataset.na?'na:'+input.dataset.na:input.name,
    type:input.type,value:input.value,checked:input.checked
  }));
}
function restoreDraft(form,draft=[]){
  for(const input of $$('input,textarea',form)){
    if(isPreview&&input.readOnly)continue;
    const key=input.dataset.na?'na:'+input.dataset.na:input.name;
    const previous=draft.find(item=>item.key===key&&item.type===input.type&&(input.type!=='radio'||item.value===input.value));
    if(!previous)continue;
    if(input.type==='radio'||input.type==='checkbox')input.checked=previous.checked;
    else input.value=previous.value;
  }
}
function validateForm(form,error){
  for(const input of $$('input,textarea',form)){
    input.removeAttribute('aria-invalid');
    if(input.disabled||input.checkValidity())continue;
    const validity=input.validity;
    let message='入力内容を確認してください。';
    if(validity.valueMissing)message='この項目に回答してください。';
    else if(input.name==='pairCode')message='ペア番号は8桁の英数字です。';
    else if(validity.rangeUnderflow||validity.rangeOverflow){
      message=format('{min}〜{max}の数値を入力してください。','ja',{min:input.min,max:input.max});
    }
    else if(validity.stepMismatch)message='整数を入力してください。';
    else if(validity.tooShort||validity.tooLong)message='文字数を確認してください。';
    reportError(error,message);input.setAttribute('aria-invalid','true');input.focus();return false;
  }
  return true;
}
function render(state,resume={}){
  if(disposed)return;
  reset();
  currentRun=state;view=state.status==='active'?'running':'finished';
  if(isPreview)onPreviewState({index:state.currentIndex,total:state.totalTrials,status:state.status});
  if(!isPreview)report?.({task:state.id,ended:state.endReason==="teacher_end"});
  if(state.status!=='active'){
    if(!isPreview)studentStore?.discard("judgment");
    return finish(state);
  }
  const trial=localizeTrial(state.trial,language);
  if(state.studentId?.startsWith('#')&&trial.fields.some(f=>f.id==='partnerStudentId')){
    const labels={ja:'話し相手の参加番号',zh:'交谈对象的参与编号',en:'Partner’s participant number'};
    const own={ja:'自分',zh:'自己',en:'You'};
    trial.fields=trial.fields.map(f=>f.id==='partnerStudentId'?{...f,label:labels[language]+' ('+own[language]+' '+state.studentId.slice(1)+')'}:f);
  }
  const timedKey='timed.'+state.id+'.'+state.currentIndex;
  const reloadedTimed=trial.responseWindowMs&&!resume.runtime?storage.get(timedKey):null;
  const percentage=Math.round(state.currentIndex/state.totalTrials*100);
  const nextLabel=trial.startTimedTask?'開始する':state.currentIndex+1===state.totalTrials?'送信する':'次へ';
  const fields=trial.fields.filter(field=>!trial.rankFields?.includes(field.id));
  const scaleGrid=fields.length>1&&fields.every(field=>field.control==='scale');
  const manyNumbers=fields.length>=12&&fields.every(field=>field.type==='number'&&!field.control);
  const textResponse=fields.some(field=>field.type==='text'&&!field.singleLine);
  const fieldLayout='answer-fields'+(fields.length>1?' field-grid':'')+(scaleGrid?(fields.length>=20||fields.every(field=>field.label.length<=28)?' scale-grid short-scales':' scale-grid long-scales'):'')+(manyNumbers?' many-numbers':'');
  app.innerHTML=header((state.currentIndex+1)+' / '+state.totalTrials)+
    '<main id="main" class="participant-main'+(trial.rankFields?' ranking-main':'')+(textResponse?' text-response-main':'')+'"><div class="progress-track" role="progressbar" aria-label="'+escape(t('進行状況'))+'" aria-valuenow="'+percentage+'" aria-valuemin="0" aria-valuemax="100"><span style="width:'+percentage+'%"></span></div>'+
    '<article class="task-panel"><h1 id="trial-title" tabindex="-1">'+escape(trial.title)+'</h1>'+
    (trial.body?'<div class="task-body">'+trial.body.split(/\n{2,}/).filter(Boolean).map(paragraph=>'<p>'+escape(paragraph)+'</p>').join('')+'</div>':'')+(reloadedTimed?'<p>'+escape(t('この項目は終了しました。'))+'</p>':stimulusHTML(trial.stimulus,language))+
    '<form id="answer-form" novalidate>'+(trial.rankFields?rankingHTML(trial,language):'')+(fields.length?'<div class="'+fieldLayout+'">'+fields.map(field=>fieldHTML(field,language)).join('')+'</div>':'')+
    (state.pairSetup?'<div id="pair-field" class="pair-entry" hidden><label class="field-label" for="pair-code">'+escape(t('ペア番号'))+'</label><input id="pair-code" name="pairCode" maxlength="8" pattern="[A-Za-z0-9]{8}" autocomplete="off"><p class="hint">'+escape(t('相手から受け取った番号を入力してください。先に回答する場合は空欄にしてください。'))+'</p></div>':'')+
    (state.pairCode?'<p class="pair-code">'+escape(t('ペア番号'))+' <strong>'+escape(state.pairCode)+'</strong><span>'+escape(t('相手にこの番号を伝えてください。'))+'</span></p>':'')+
    (trial.sumFields?'<p id="sum-indicator" class="sum-indicator" aria-live="polite"></p>':'')+
    '<p id="answer-error" class="form-error" role="alert"></p><div class="submit-row"><span id="exposure-status" class="small muted"></span><button id="next" type="submit" class="button primary large">'+escape(t(nextLabel))+'</button></div></form></article>'+
    '<div class="task-bottom"><button id="withdraw" class="text-button">'+escape(t('中止する'))+'</button></div>'+
    '<dialog id="withdraw-dialog" aria-labelledby="withdraw-title"><h2 id="withdraw-title">'+escape(t('ここで実験を終了しますか。'))+'</h2><div class="dialog-actions"><button id="keep-going" class="button secondary">'+escape(t('戻る'))+'</button><button id="confirm-withdraw" class="button primary">'+escape(t('終了する'))+'</button></div><p id="withdraw-error" class="form-error" role="alert"></p></dialog></main>';
  const form=$('#answer-form'),next=$('#next'),error=$('#answer-error'),dialog=$('#withdraw-dialog');
  // Timed trials keep their existing interruption and deadline rules.
  if(!isPreview){
    const key=state.id+"."+state.currentIndex;
    const saved=studentStore?.draft("judgment",key);
    if(trial.responseWindowMs||!saved)studentStore?.discard("judgment");
    if(!trial.responseWindowMs){
      resume.draft??=saved?.inputs;
      const remember=()=>studentStore?.save("judgment",key,{inputs:captureDraft(form).filter(item=>item.key!=="partnerStudentId"&&item.key!=="pairCode")});
      form.addEventListener("input",remember);
      form.addEventListener("change",remember);
    }
  }
  restoreDraft(form,resume.draft);reportError(error,resume.error||'');
  const ranking=trial.rankFields?mountRanking($('.ranking-board',form),trial,{language,scroll:resume.rankingScroll}):null;
  let busy=false,frozen=storage.get('pending.'+state.id);
  let runtime=resume.runtime;
  if(!runtime){
    const visits='visits.'+state.id+'.'+state.currentIndex;
    const reloadCount=storage.get(visits,0);storage.set(visits,reloadCount+1);
    runtime={started:performance.now(),last:performance.now(),clientStartedAt:new Date().toISOString(),
      activeMs:0,focusLosses:0,reloadCount,languageHistory:[{language,atActiveMs:0}]};
    if(trial.responseWindowMs&&!isPreview){
      runtime.timed=createTimedAttempt(trial.responseWindowMs,runtime.started);
      if(reloadedTimed)runtime.timed.startedAt-=Math.max(0,Math.min(86400000,Date.now()-reloadedTimed.startedAt));
      else storage.set(timedKey,{startedAt:Date.now()});
    }
  }
  let exposureActive=!document.hidden&&!dialog.open;
  let previousSeconds,previousLine=-1,wheelFinished=false;
  function accountExposure(now){
    if(exposureActive)runtime.activeMs+=now-runtime.last;
    runtime.last=now;
  }
  function tick(){
    const now=performance.now();
    accountExposure(now);
    const remaining=isPreview?0:runtime.timed?Math.max(0,trial.responseWindowMs-(now-runtime.timed.startedAt)):Math.max(0,(trial.minViewMs||0)-runtime.activeMs);
    const disabled=busy||Boolean(runtime.interruptPending)||(!runtime.timed&&remaining>0);
    if(next.disabled!==disabled)next.disabled=disabled;
    const seconds=Math.ceil(remaining/1000);
    if(seconds!==previousSeconds){
      previousSeconds=seconds;
      $('#exposure-status').textContent=seconds?f('あと{seconds}秒',{seconds}):'';
    }
    if(trial.stimulus?.kind==='wheel'&&!wheelFinished){
      $('#wheel-disk').style.transform='rotate('+Math.min(1,runtime.activeMs/2200)*1080+'deg)';
      if(runtime.activeMs>=2200){wheelFinished=true;$('#wheel-value').textContent=trial.stimulus.value;}
    }
    if(trial.stimulus?.kind==='conversation'){
      const index=Math.min(trial.stimulus.lines.length-1,Math.floor(runtime.activeMs/4000));
      if(index!==previousLine){
        previousLine=index;
        const line=trial.stimulus.lines[index];
        $('#speaker').textContent=line.speaker;$('#speech-text').textContent=line.text;
        $('#conversation-position').textContent=(index+1)+' / '+trial.stimulus.lines.length;
        $$('.person').forEach(p=>p.classList.toggle('speaking',p.id==='person-'+line.speaker));
      }
    }
    if(runtime.timed&&!runtime.timed.ended&&!runtime.interruptPending&&remaining===0)completeTimed('deadline');
  }
  function visibility(){
    accountExposure(performance.now());
    exposureActive=!document.hidden&&!dialog.open;
    if(document.hidden){runtime.focusLosses++;if(runtime.timed&&!runtime.interruptPending)completeTimed('interrupted');}
  }
  document.addEventListener('visibilitychange',visibility);
  const needsClock=runtime.timed||(!isPreview&&trial.minViewMs)||['wheel','conversation'].includes(trial.stimulus?.kind);
  const timer=needsClock?setInterval(tick,25):undefined;
  cleanup=()=>{clearInterval(timer);document.removeEventListener('visibilitychange',visibility);ranking?.destroy();};
  function dependencies(){
    const value=key=>form.elements.namedItem(key)?.value;
    for(const field of trial.fields){
      if(trial.rankFields?.includes(field.id))continue;
      const element=$('[data-field="'+field.id+'"]');
      const on=!field.when||value(field.when.id)===field.when.equals;
      element.hidden=!on;
      $$('input,textarea',element).forEach(input=>input.disabled=!on||busy||Boolean(frozen)||Boolean(runtime.timed?.ended)||Boolean(runtime.interruptPending));
      if(on&&$('[data-na="'+field.id+'"]',element)?.checked)$('input[type=number]',element).disabled=true;
    }
    if(state.pairSetup){
      const on=value('cohabit')==='yes';
      $('#pair-field').hidden=!on;$('#pair-code').disabled=!on||busy||Boolean(frozen);
    }
    if(trial.sumFields){
      const sum=trial.sumFields.reduce((sum,key)=>sum+(Number(value(key))||0),0);
      $('#sum-indicator').textContent=f('合計：{value}%',{value:sum});
      $('#sum-indicator').classList.toggle('valid',sum===100);
    }
    setLanguageDisabled(busy||Boolean(frozen));
    ranking?.setDisabled(busy||Boolean(frozen));
  }
  form.addEventListener('input',event=>{
    if(runtime.timed)captureTimedInput(runtime.timed,form.elements.namedItem('estimate').value,performance.now());
    dependencies();reportError(error);event.target.removeAttribute('aria-invalid');
  });dependencies();
  languageListener(nextLanguage=>{
    if(busy||frozen)return;
    tick();
    if(busy||frozen)return;
    const draft=captureDraft(form),currentError=error.dataset.message,scrollY=scrollHost()===window?window.scrollY:scrollHost().scrollTop,rankingScroll=ranking?.scrollState();
    setLanguage(nextLanguage);
    runtime.languageHistory.push({language,atActiveMs:Math.floor(runtime.activeMs)});
    render(state,{runtime,draft,error:currentError,scrollY,rankingScroll});
  });
  if(resume.runtime){
    $('#language-select')?.focus({preventScroll:true});scrollHost().scrollTo({top:resume.scrollY||0,behavior:'instant'});
  }else{
    (runtime.timed&&!reloadedTimed?$('#field-estimate'):$('#trial-title')).focus({preventScroll:true});scrollHost().scrollTo({top:0,behavior:'instant'});
  }
  async function save(payload){
    busy=true;sending=true;next.disabled=true;dependencies();$('#withdraw').disabled=true;
    next.textContent=t('送信中…');reportError(error);
    try{
      const updated=await api('runs/'+state.id+'/answers',payload);
      storage.remove('pending.'+state.id);storage.remove(timedKey);render(updated);
    }catch(problem){
      if(disposed)return;
      if(problem.status===409){
        try{
          const current=await api('runs/'+state.id);
          storage.remove('pending.'+state.id);storage.remove(timedKey);render(current);return;
        }catch{/* Keep the same submission when the connection is unavailable. */}
      }
      busy=false;$('#withdraw').disabled=false;
      if(problem.status===400&&!runtime.timed){
        frozen=null;storage.remove('pending.'+state.id);next.textContent=t(nextLabel);
      }else{frozen=payload;next.textContent=t('もう一度送信する');}
      dependencies();reportError(error,problem.message);tick();
    }finally{sending=false;}
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();if(busy)return;if(frozen)return save(frozen);
    if(runtime.timed){
      if(performance.now()-runtime.timed.startedAt>=trial.responseWindowMs)return completeTimed('deadline');
      if(!validateForm(form,error))return;
      captureTimedInput(runtime.timed,form.elements.namedItem('estimate').value,performance.now());
      return completeTimed('submitted');
    }
    if(ranking&&!ranking.validate()){reportError(error,'すべての項目を順位に配置してください。');return;}
    if(!validateForm(form,error))return;
    const values=new FormData(form),answer={};
    for(const field of trial.fields){
      if(field.when&&values.get(field.when.id)!==field.when.equals)continue;
      if(field.allowNA&&$('[data-na="'+field.id+'"]').checked)answer[field.id]=null;
      else if(field.type==='number')answer[field.id]=Number(values.get(field.id));
      else answer[field.id]=values.get(field.id);
    }
    if(trial.sumFields&&Math.abs(trial.sumFields.reduce((sum,key)=>sum+answer[key],0)-100)>0.000001){reportError(error,'確率の合計を100%にしてください。');return;}
    if(trial.rankFields&&!trial.allowRankTies&&new Set(trial.rankFields.map(key=>answer[key])).size!==trial.rankFields.length){reportError(error,'各順位を一度ずつ使ってください。');return;}
    if(trial.rankFields&&trial.allowRankTies&&Math.min(...trial.rankFields.map(key=>answer[key]))!==1){reportError(error,'最も低い項目を1位にしてください。');return;}
    if(trial.ratioFields&&trial.ratioFields.every(key=>answer[key]===0)){reportError(error,'両方を0にはできません。');return;}
    if(trial.fields.some(field=>field.exclusiveMin&&answer[field.id]!==undefined&&answer[field.id]<=field.min)){reportError(error,'0より大きい数値を入力してください。');return;}
    tick();
    submitAnswer(answer,values);
  });
  function submitAnswer(answer,values,timed){
    if(isPreview){preview.answers[preview.index]=answer;previewMove(1);return;}
    const payload={trialIndex:state.currentIndex,trialId:trial.id,submissionId:crypto.randomUUID(),answer,
      metrics:{rtMs:Math.round(performance.now()-runtime.started),activeMs:Math.floor(runtime.activeMs),
        focusLosses:runtime.focusLosses,reloadCount:runtime.reloadCount,viewport:{width:innerWidth,height:innerHeight},
        clientStartedAt:runtime.clientStartedAt,language,translationVersion:TRANSLATION_VERSION,languageHistory:runtime.languageHistory,
        ...(timed?{timed}:{}),...(ranking?{responseControl:RANKING_CONTROL}:{})}};
    if(state.pairSetup)payload.pairCode=answer.cohabit==='yes'?(values.get('pairCode')||'').trim().toUpperCase():'';
    storage.set('pending.'+state.id,payload);frozen=payload;save(payload);
  }
  function hideTimedStimulus(){
    const stimulus=$('.multiplication-expression');if(stimulus)stimulus.hidden=true;
  }
  function completeTimed(reason){
    if(!runtime.timed||busy||frozen||runtime.timed.ended)return;
    const result=finishTimedAttempt(runtime.timed,reason,performance.now());if(!result)return;
    hideTimedStimulus();tick();submitAnswer({estimate:result.estimate},null,result.timed);
  }
  $('#withdraw').onclick=()=>{
    if(runtime.timed&&!runtime.timed.ended){runtime.interruptPending=true;hideTimedStimulus();dependencies();}
    accountExposure(performance.now());
    exposureActive=false;
    dialog.showModal();
  };
  // Closing is synchronous, but the browser may deliver the close event
  // after the student has resumed answering. Account for that interval once.
  const resumeExposure=()=>{
    accountExposure(performance.now());
    exposureActive=!document.hidden&&!dialog.open;
  };
  dialog.addEventListener('close',resumeExposure);
  const cancelWithdrawal=()=>{if(runtime.interruptPending){runtime.interruptPending=false;completeTimed('interrupted');}};
  $('#keep-going').onclick=()=>{dialog.close();resumeExposure();cancelWithdrawal();};
  dialog.addEventListener('cancel',cancelWithdrawal);
  $('#confirm-withdraw').onclick=async ()=>{
    if(isPreview){preview.index=preview.pages.length;render({...previewRun(preview),status:'withdrawn'});return;}
    $('#confirm-withdraw').disabled=true;sending=true;
    try{
      const updated=await api('runs/'+state.id+'/withdraw',{});
      storage.remove('pending.'+state.id);storage.remove(timedKey);render(updated);
    }catch(problem){
      if(disposed)return;reportError($('#withdraw-error'),problem.message);$('#confirm-withdraw').disabled=false;}finally{sending=false;}
  };
  if(runtime.timed&&(reloadedTimed||document.hidden))completeTimed('interrupted');else tick();
}
function finish(state,keepFocus=false){
  if(disposed)return;
  app.innerHTML=header()+'<main id="main" class="student-finish"><div class="completion-mark" aria-hidden="true">✓</div>'+
    '<h1 id="finish-title" tabindex="-1">'+escape(t(state.status==='completed'?'回答が完了しました。':'実験を終了しました。'))+'</h1><p class="thanks">'+escape(t('ありがとうございました。'))+'</p>'+
    (state.debrief?.length?'<div class="end-notes">'+state.debrief.map(note=>'<p>'+escape(t(note))+'</p>').join('')+'</div>':'')+
    '<button id="exit" class="button primary large">'+escape(t(isPreview?'最初に戻る':'待機に戻る'))+'</button></main>';
  setLanguageDisabled(false);
  languageListener(next=>{setLanguage(next);finish(state,true);$('#language-select')?.focus({preventScroll:true});});
  if(!keepFocus)$('#finish-title').focus({preventScroll:true});
  $('#exit').onclick=()=>{
    if(isPreview){preview.index=0;render(previewRun(preview),{draft:preview.drafts[0]});return;}
    storage.set('dismissed.'+state.id,true);storage.remove('pending.'+state.id);
    Object.keys(localStorage).filter(key=>key.startsWith(prefix+'visits.'+state.id+'.')).forEach(key=>localStorage.removeItem(key));
    showWaiting();pollClassroom();
  };
  if(!keepFocus)scrollHost().scrollTo({top:0,behavior:'instant'});
}
let pollTimer;
if(isPreview)bootPreview();
else {boot();pollTimer=setInterval(pollClassroom,1500);}
return {
  move:(direction,skip=false)=>{if(!disposed)previewMove(direction,skip);},
  setLanguage:next=>{if(!disposed&&next!==language)(changeLanguage??setLanguage)(next);},
  dispose:()=>{disposed=true;controller.abort();clearInterval(pollTimer);reset();app.replaceChildren();}
};
}
