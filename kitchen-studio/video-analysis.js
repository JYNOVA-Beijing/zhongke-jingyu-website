'use strict';
const analysisUI={job:null,source:null,file:null,busy:false,polling:false,applied:'',jobs:[],showReference:false};
const jobPanel=el('section',undefined,'panel video-analysis-panel');jobPanel.id='video-analysis-panel';
const jobHeader=el('div',undefined,'panel-heading'),jobHeading=el('div');jobHeading.append(el('h2','把视频，变成步骤。'),el('p','在 AGX 本地分析连续画面，生成可回看的步骤草稿。'));
jobHeader.append(jobHeading);jobPanel.append(jobHeader);
const jobStatus=el('p','选择视频后开始分析。','analysis-status');jobStatus.setAttribute('role','status');
const jobProgress=el('progress');jobProgress.max=1;jobProgress.value=0;jobProgress.setAttribute('aria-label','整段视频分析进度');
const jobModel=el('p','当前基线：Qwen3.5-4B · 模型生成内容需复核','quiet');
const jobActions=el('div',undefined,'dialog-actions'),analyzeAll=el('button','分析整段视频','button primary'),cancelJob=el('button','取消任务','button secondary'),resumeJob=el('button','继续 / 重试失败片段','button secondary'),reviewJob=el('button','修改步骤','button secondary');
jobActions.append(analyzeAll,cancelJob,resumeJob,reviewJob);jobPanel.append(jobStatus,jobProgress,jobModel,jobActions);document.querySelector('.workspace-panel').after(jobPanel);
const referenceToggle=el('button','对照人工参考','button secondary');referenceToggle.hidden=true;jobActions.append(referenceToggle);
referenceToggle.onclick=()=>{analysisUI.showReference=!analysisUI.showReference;analysisUI.applied='';if(analysisUI.showReference){state.dataset={...structuredClone(state.demo),analysisSource:'reference'};$("recipe-title").textContent=state.dataset.title;$("recipe-description").textContent='人工审阅参考；用于对照模型生成步骤。';renderIngredients();renderSteps();drawChart();update();}else if(analysisUI.job)applyJob(analysisUI.job);renderAnalysis();};
const reviewDialog=el('dialog');reviewDialog.id='review-video-steps';const reviewTitle=el('h2','复核生成步骤'),reviewHelp=el('p','修改标题、动作和画面线索。修改项标记为人工审阅，未修改项继续保留待复核。'),reviewForm=el('form'),reviewFields=el('div'),reviewError=el('p',undefined,'form-status');
const reviewActions=el('div',undefined,'dialog-actions'),reviewClose=el('button','返回','button secondary'),reviewSave=el('button','保存修改','button primary');reviewClose.type='button';reviewSave.type='submit';reviewClose.onclick=()=>reviewDialog.close();reviewActions.append(reviewClose,reviewSave);reviewForm.append(reviewFields,reviewError,reviewActions);reviewDialog.append(reviewTitle,reviewHelp,reviewForm);document.body.append(reviewDialog);

function videoSource(){return state.dataset?.analysisSource||(state.dataset?.isDemo?'reference':state.dataset?.id==='mushroom-eggs'?'mushroom-eggs':null);}
async function jobAPI(path,body){const r=await fetch('/api/video/'+path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json','X-Workbench':'1'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000)});const data=await r.json();if(!r.ok)throw Error(data.error||'request_failed');return data;}
const beforeVideoImport=importFiles;
importFiles=async function(files){const media=[...files].find(f=>/\.(mp4|webm)$/i.test(f.name)),old=state.dataset;await beforeVideoImport(files);if(state.dataset!==old&&media){analysisUI.file=media;analysisUI.job=null;analysisUI.source=null;analysisUI.applied='';analysisUI.showReference=false;state.dataset.analysisUpload=media;renderAnalysis();}};
function applyJob(j){
 if(!j.result||!j.result.steps.length)return;
 if(j.source==='reference'&&analysisUI.showReference)return;
 const stamp=j.id+':'+j.completed_clips+':'+j.revision+':'+j.status;if(analysisUI.applied===stamp)return;
 const data=validate(j.result);
 state.dataset={...state.dataset,title:data.title,title_provenance:"model_inferred",steps:data.steps,ingredients:data.ingredients,telemetry:state.dataset.isDemo?[]:(state.dataset.telemetry||[]),isDemo:false,analysisSource:j.source,analysisJob:j.id,analysisModel:j.model,analysisResult:j.result};
 delete state.dataset.temperature;$("recipe-title").textContent=data.title;$("recipe-description").textContent="根据连续画面生成的步骤草稿；菜名、食材和时间边界需复核。";analysisUI.applied=stamp;
 renderIngredients();renderSteps();drawChart();update();
}
function renderAnalysis(){
 jobPanel.hidden=state.mode!=='dataset';if(jobPanel.hidden)return;
 if(window.HOMEAGENT_LOCAL_DATA){
  const saved=state.dataset?.model==='ChatGPT'&&state.dataset?.steps?.length;
  analyzeAll.disabled=true;cancelJob.hidden=resumeJob.hidden=reviewJob.hidden=referenceToggle.hidden=true;
  jobHeading.lastElementChild.textContent=saved?'ChatGPT 已根据视频关键帧整理步骤，点击下方卡片可回看对应片段。':'查看已保存的烹饪步骤与视频回放。';
  jobStatus.textContent=saved?`已载入 ChatGPT 分析 · ${state.dataset.steps.length} 个步骤与配图 · 时间边界和调料名称待复核`:'本机尚未配置自动分析服务；已保存的步骤可正常查看。';
  jobProgress.value=saved?1:0;
  jobModel.textContent=saved?'ChatGPT · 视频关键帧分析 · 已保留原有温度记录 · 片尾未见出锅装盘':'本机回放 · 不连接 AGX';
  return;
 }
 const source=videoSource(),j=analysisUI.job&&analysisUI.job.source===source?analysisUI.job:null,active=j&&['queued','running'].includes(j.status);
 referenceToggle.hidden=source!=='reference'||!j?.result?.steps?.length;referenceToggle.textContent=analysisUI.showReference?'返回模型步骤':'对照人工参考';
 analyzeAll.disabled=analysisUI.busy||!!active||(!source&&!state.dataset?.analysisUpload);
 cancelJob.hidden=!active;resumeJob.hidden=!j||!['failed','interrupted','canceled','partial'].includes(j.status);reviewJob.hidden=!j?.result?.steps?.length||active;
 jobProgress.value=j?.progress||0;jobModel.textContent=`${j?.model||'Qwen/Qwen3.5-4B'} · 模型生成 / 待复核 · 无测温、称重或库存写入`;
 if(analysisUI.busy){jobStatus.textContent='正在准备视频并提交任务…';return;}
 if(!j){jobStatus.textContent='分析整段视频后，在下方生成步骤时间轴。上传视频仅传到你的 AGX。';return;}
 const names={queued:'排队中',running:'正在分析',complete:'分析完成 · 待复核',partial:'部分完成 · 可重试失败片段',failed:'分析失败',canceled:'已取消',interrupted:'分析中断 · 可继续'};
 jobStatus.textContent=`${names[j.status]||j.status} · ${j.completed_clips}/${j.total_clips} 个片段 · ${j.result?.steps?.length||0} 个步骤${j.elapsed_s?` · 累计 ${Math.round(j.elapsed_s)} 秒`:''}${j.error?' · '+j.error:''}`;
}
analyzeAll.onclick=async()=>{
 analysisUI.busy=true;renderAnalysis();try{
  let source=videoSource();
  if(!source){const file=state.dataset.analysisUpload;if(!file)throw Error('请重新选择视频');if(file.size>300*1024*1024)throw Error('视频最大 300 MB');const r=await fetch('/api/video/upload?name='+encodeURIComponent(file.name),{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Workbench':'1'},body:file,signal:AbortSignal.timeout(180000)});const uploaded=await r.json();if(!r.ok)throw Error(uploaded.error);source=uploaded.source;state.dataset.analysisSource=source;}
  analysisUI.job=await jobAPI('jobs',{source});analysisUI.source=source;applyJob(analysisUI.job);
 }catch(e){toast('提交失败：'+e.message);}finally{analysisUI.busy=false;renderAnalysis();}
};
cancelJob.onclick=async()=>{try{analysisUI.job=await jobAPI('jobs/'+analysisUI.job.id+'/cancel',{});toast('已请求取消；当前推理结束后停止。');}catch(e){toast(e.message);}renderAnalysis();};
resumeJob.onclick=async()=>{try{analysisUI.job=await jobAPI('jobs/'+analysisUI.job.id+'/resume',{});}catch(e){toast(e.message);}renderAnalysis();};
reviewJob.onclick=()=>{
 reviewFields.replaceChildren();reviewError.textContent='';
 for(const s of analysisUI.job.result.steps){const field=el('fieldset'),legend=el('legend',`${s.id} · ${clock(s.start_s)}—${clock(s.end_s)}`);field.append(legend);
  for(const [key,label] of [['title','标题'],['action','动作说明'],['cue','观察线索']]){const l=el('label',label),input=el(key==='title'?'input':'textarea');input.name=s.id+'-'+key;input.value=s[key];input.required=true;input.maxLength=1600;l.append(input);field.append(l);}reviewFields.append(field);
 }reviewDialog.showModal();
};
reviewForm.onsubmit=async e=>{e.preventDefault();reviewSave.disabled=true;try{const steps=analysisUI.job.result.steps.map(s=>({id:s.id,start_s:s.start_s,end_s:s.end_s,title:reviewForm.elements.namedItem(s.id+'-title').value.trim(),action:reviewForm.elements.namedItem(s.id+'-action').value.trim(),cue:reviewForm.elements.namedItem(s.id+'-cue').value.trim()}));analysisUI.job=await jobAPI('jobs/'+analysisUI.job.id+'/review',{revision:analysisUI.job.revision,steps});applyJob(analysisUI.job);reviewDialog.close();}catch(err){reviewError.textContent=err.message;}finally{reviewSave.disabled=false;}};
const preAnalysisExport=$('export').onclick;
$('export').onclick=()=>{const d=state.dataset;if(state.mode!=='dataset'||(!d.analysisJob&&!d.model))return preAnalysisExport();const result=analysisUI.job?.id===d.analysisJob?analysisUI.job.result:d.analysisResult||{};download('cooking-analysis-'+(d.analysisJob||'imported')+'.json',{...result,...analysisMetadata(d),title:d.title,analysis_job:d.analysisJob||d.analysis_job,model:d.analysisModel||d.model,ai_connected:!!d.analysisJob,video:d.filename,ingredients:d.ingredients,telemetry:d.telemetry||[],steps:d.steps,marks:state.marks.filter(m=>m.session===d.id&&m.mode==='dataset')});};
async function pollVideoJobs(){
 if(window.HOMEAGENT_LOCAL_DATA)return;
 if(analysisUI.polling||!state.dataset)return;analysisUI.polling=true;
 try{const source=videoSource();if(source){const listing=await jobAPI('jobs');analysisUI.jobs=listing.jobs;const candidate=listing.jobs.find(j=>j.source===source);if(candidate){analysisUI.job=await jobAPI('jobs/'+candidate.id);analysisUI.source=source;if(videoSource()===source)applyJob(analysisUI.job);}else analysisUI.job=null;}renderAnalysis();}catch{jobStatus.textContent='暂时无法连接 AGX 分析服务；已完成的步骤仍可查看。';}finally{analysisUI.polling=false;}
}
setInterval(pollVideoJobs,2500);setInterval(renderAnalysis,800);
