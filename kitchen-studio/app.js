'use strict';
const $=id=>document.getElementById(id), video=$('video');
const state={mode:'dataset',dataset:null,demo:null,time:515,duration:747.591,chart:'temperature',stream:null,busy:false,segmentEnd:null,marks:[],objectURL:null,initialSeek:515,epoch:0,cameraStarted:0};
const clock=t=>{t=Math.max(0,Math.floor(Number(t)||0));return `${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;};
const icon=name=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');const u=document.createElementNS(s.namespaceURI,'use');u.setAttribute('href',`#i-${name}`);s.append(u);s.setAttribute('aria-hidden','true');return s;};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const provenance={measured:'数据集声明实测',manual:'人工录入',inferred:'模型估计',reference:'参考值',unknown:'来源未声明'};
function stepSource(s){return s?.provenance==='human_reviewed'?'人工审阅':s?.provenance==='model_inferred'?(state.dataset?.model==='ChatGPT'?'ChatGPT 分析 · 待复核':'模型生成 · 待复核'):state.dataset?.isDemo?'视频审阅标注':'导入标注';}
function stepEvidence(s){
 const out={};if(['model_inferred','human_reviewed'].includes(s.provenance))out.provenance=s.provenance;
 for(const k of ['action_key','boundary_note'])if(typeof s[k]==='string')out[k]=s[k].slice(0,200);
 if(Number.isFinite(s.frame_s)&&s.frame_s>=s.start_s&&s.frame_s<=s.end_s)out.frame_s=s.frame_s;
 if(Array.isArray(s.evidence_frames))out.evidence_frames=s.evidence_frames.filter(t=>Number.isFinite(t)&&t>=s.start_s&&t<=s.end_s);
 if(typeof s.image==='string'&&/^(?:assets\/[a-zA-Z0-9_-]+\.(?:jpg|png)|\/api\/video\/jobs\/[0-9a-f]{32}\/frames\/\d{4}-\d{8}\.jpg)$/.test(s.image))out.image=s.image;
 out.needs_review=s.provenance!=='human_reviewed';out.uncertainty=typeof s.uncertainty==='string'?s.uncertainty.slice(0,1600):'';return out;
}
function analysisMetadata(data){
 const out={};
 for(const k of ['model','prompt_version','video_sha256','analysis_job','title_provenance','provenance','note'])if(typeof data[k]==='string')out[k]=data[k].slice(0,500);
 if(data.alignment?.applied_method==='supplied_csv_video_time_seconds'&&data.alignment.max_sample_distance_s===0.6)out.alignment=JSON.parse(JSON.stringify(data.alignment));
 if(typeof data.needs_review==='boolean')out.needs_review=data.needs_review;
 if(Number.isInteger(data.schema_version))out.schema_version=data.schema_version;
 return out;
}
function toast(message){$('toast').firstElementChild.textContent=message;$('toast').hidden=false;}
$('toast').lastElementChild.onclick=()=>{$('toast').hidden=true;};
function openDialog(id){$(id).showModal();}
document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openDialog(b.dataset.open));
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
$('preview-origin').textContent=location.origin;
function currentStep(){return state.dataset?.steps.find(s=>state.time>=s.start_s&&state.time<s.end_s)|| (state.time>=state.duration?state.dataset?.steps.at(-1):null);}
function sampleAt(key,t){
 if(state.mode!=='dataset')return null;
 if(state.dataset?.alignment){
  const rows=state.dataset.telemetry||[];
  if(!rows.length||t<rows[0].t_s||t>rows.at(-1).t_s)return null;
  let lo=0,hi=rows.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid].t_s<t)lo=mid+1;else hi=mid;}
  const choices=rows.slice(Math.max(0,lo-1),Math.min(rows.length,lo+1));
  choices.sort((a,b)=>Math.abs(a.t_s-t)-Math.abs(b.t_s-t));const p=choices[0],age=Math.abs(p.t_s-t);
  return age<=0.6&&Number.isFinite(p[key])?{value:p[key],provenance:p.provenance,age,sample:p}:null;
 }
 if(state.dataset?.isDemo&&key==='temperature_c'){
  const a=state.dataset.temperature?.anchors||[];
  if(!a.length||t<a[0].video_time_s||t>a.at(-1).video_time_s)return null;
  for(let i=1;i<a.length;i++)if(t<=a[i].video_time_s){const p=a[i-1],q=a[i];let u=(t-p.video_time_s)/(q.video_time_s-p.video_time_s);u=u*u*(3-2*u);return{value:p.temperature_c+(q.temperature_c-p.temperature_c)*u,provenance:'reference',age:0};}
 }
 const samples=state.dataset?.telemetry||[];let found=null;
 for(const x of samples){if(x.t_s>t)break;if(Number.isFinite(x[key]))found=x;}
 if(!found||t-found.t_s>5)return null;
 return {value:found[key],provenance:found.provenance||'unknown',age:t-found.t_s};
}
function renderIngredients(){
 const list=state.mode==='dataset'?(state.dataset?.ingredients||[]):[];
 $('ingredient-chips').replaceChildren(...list.slice(0,6).map(i=>el('span',i.name)));
 $('ingredient-count').textContent=list.length?`${list.length} 种${list.some(i=>i.provenance==='model_inferred')?'候选':''}食材`:'等待识别或录入';
 $('ingredients-table').replaceChildren();
 for(const i of list){const row=el('div',undefined,'ingredient-row'),name=el('div',undefined,'ingredient-name');name.append(el('span',i.name.slice(0,1),'ingredient-initial'),el('span',i.name));row.append(name,el('span',Number.isFinite(i.quantity)?`${i.quantity} ${i.unit||''}`:'用量未核定','ingredient-amount'));$('ingredients-table').append(row);}
 if(!list.length)$('ingredients-table').append(el('p','没有食材记录。导入带食材信息的会话后，在这里查看。','quiet'));
}
function renderSteps(){
 $('timeline').replaceChildren();$('moment-cards').replaceChildren();
 const steps=state.mode==='dataset'?(state.dataset?.steps||[]):[];
 $('moments-description').textContent=steps.length?`${steps.length} 个关键节点。选择一个时刻，回到当时的画面。`:'尚无步骤记录。可标记当前时刻，或导入带步骤的会话数据。';
 for(const [i,s]of steps.entries()){
  const tab=el('button',`${String(i+1).padStart(2,'0')} ${s.phase||'步骤'}`);tab.dataset.step=i;tab.setAttribute('aria-label',`跳转到第${i+1}步：${s.title}`);tab.append(el('span',clock(s.start_s)));tab.onclick=()=>seek(s.start_s);$('timeline').append(tab);
  const card=el('article',undefined,'moment-card');card.dataset.step=i;
  const picture=el('button',undefined,'moment-image');picture.setAttribute('aria-label',`播放第${i+1}段：${s.title}`);
  if(s.image){const img=el('img');img.src=s.image;img.alt=s.title+'关键帧';img.loading='lazy';picture.append(img);}else{const placeholder=el('span','本地视频 · 未提取关键帧');placeholder.style.color='#e5e9e6';picture.append(placeholder);}
  const play=el('span',undefined,'frame-play');play.append(icon('play'));picture.append(el('span',String(i+1).padStart(2,'0'),'frame-index'),el('span',`${clock(s.start_s)} — ${clock(s.end_s)}`,'frame-time'),play);picture.onclick=()=>playSegment(s);
  const content=el('div',undefined,'moment-content'),meta=el('div',undefined,'moment-meta');meta.append(el('span',s.phase||'烹饪步骤'),el('span',stepSource(s)));
  const footer=el('div',undefined,'moment-footer'),btn=el('button','回看这一步 →','text-button');btn.onclick=()=>playSegment(s);footer.append(el('span',`时长 ${clock(s.end_s-s.start_s)}`),btn);content.append(meta,el('h3',s.title),el('p',s.action||'暂无动作说明'),footer);card.append(picture,content);$('moment-cards').append(card);
 }
 renderMarks();
}
function renderMarks(){const marks=state.marks.filter(m=>m.session===state.dataset?.id&&m.mode===state.mode);$('annotations').hidden=!marks.length;$('annotation-list').replaceChildren();for(const m of marks){const row=el('div',undefined,'annotation-row'),b=el('button',clock(m.time),'text-button');b.onclick=()=>state.mode==='dataset'?seek(m.time):toast('这是直播人工标记；原型未录制视频，不能回放。');row.append(b,el('strong',m.text),el('span','人工标记'));$('annotation-list').append(row);}}
function update(){
 const live=state.mode==='live',s=live?null:currentStep(),steps=state.dataset?.steps||[],idx=s?steps.indexOf(s):-1;
 $('time').textContent=clock(state.time);$('scrubber').value=state.time;$('chart-slider').value=state.time;
 $('step-number').textContent=s?`${String(idx+1).padStart(2,'0')} / ${String(steps.length).padStart(2,'0')}`:'—';
 $('step-title').textContent=s?s.title:live?'等待实时分析':'当前时刻暂无步骤标注';
 $('step-description').textContent=s?s.action||'暂无动作说明':live?'可以预览本机摄像头。连接 Agent 推理服务后，识别结果会出现在这里。':'为这段视频导入步骤 JSON，或添加人工标记。';
 $('step-range').textContent=s?`${clock(s.start_s)} — ${clock(s.end_s)}`:'—';
 $('step-provenance').textContent=live?'AI 推理未接入':stepSource(s);
 $('step-progress').style.width=s?`${Math.min(100,Math.max(0,100*(state.time-s.start_s)/(s.end_s-s.start_s)))}%`:'0%';
 $('step-cue').textContent=s?(s.cue||'这一步没有额外视觉线索。')+(s.uncertainty?' 待确认：'+s.uncertainty:''):live?'预览不等于识别；不会自动生成食材、温度或库存记录。':'当前没有对应的视觉线索。';
 $('step-elapsed').textContent=clock(s?state.time-s.start_s:live?state.time:0);
 $('elapsed-label').textContent=live?'预览已进行':'步骤已进行';
 $('elapsed-note').textContent=live?'本机摄像头会话':'与视频时间同步';
 $('media-step').textContent=s?`${String(idx+1).padStart(2,'0')} / ${s.phase||s.title}`:live?(state.stream?'本机摄像头 · 仅预览':'实时来源 · 未连接'):'数据集回放';
 $('next-step').disabled=live||!steps.length||idx===steps.length-1;
 document.querySelectorAll('[data-step]').forEach(x=>{x.classList.toggle('active',Number(x.dataset.step)===idx);if(x.tagName==='BUTTON')x.setAttribute('aria-current',Number(x.dataset.step)===idx?'step':'false');});
 const temp=sampleAt('temperature_c',state.time),weight=sampleAt('weight_g',state.time);
 $('temperature').textContent=temp?Math.round(temp.value):'—';$('temp-badge').textContent=temp?provenance[temp.provenance]:'无数据';
 $('temp-note').textContent=temp?(temp.provenance==='reference'?(state.dataset.isDemo?'依据视频事件推演，非实测':'导入参考值，非实测'):`${provenance[temp.provenance]} · ${temp.age.toFixed(1)} 秒前`):live?'温度传感器未接入':'此时刻没有有效温度数据';
 $('weight').textContent=weight?Number(weight.value.toFixed(1)):'—';$('weight-note').textContent=weight?`${provenance[weight.provenance]} · 稳定性未核定`:'连接电子秤后显示稳定净重';
 const weightBadge=$('weight').closest('.reading').querySelector('small');weightBadge.textContent=weight?provenance[weight.provenance]:'待接入';
 updateChartCursor();
}
function chartSamples(){if(state.mode!=='dataset')return[];if(state.chart==='temperature'&&state.dataset?.isDemo)return(state.dataset.temperature?.samples||[]).map(x=>({t:x.video_time_s,v:x.temperature_c}));const key=state.chart==='temperature'?'temperature_c':'weight_g';return(state.dataset?.telemetry||[]).filter(x=>Number.isFinite(x[key])).map(x=>({t:x.t_s,v:x[key]}));}
function drawChart(){const points=chartSamples(),ns='http://www.w3.org/2000/svg';const add=(tag,attrs,txt)=>{const n=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(txt)n.textContent=txt;return n;};const grid=$('chart-grid');grid.replaceChildren();state.chartMax=points.length?Math.max(50,Math.ceil(points.reduce((max,p)=>Math.max(max,p.v),0)*1.15/50)*50):200;const X=t=>40+t/state.duration*730,Y=v=>155-v/state.chartMax*135;
 for(let i=0;i<5;i++){const v=state.chartMax*i/4;grid.append(add('line',{x1:40,x2:770,y1:Y(v),y2:Y(v),stroke:'currentColor','stroke-opacity':'.08'}),add('text',{x:29,y:Y(v)+4,'text-anchor':'end'},String(Math.round(v))));}
 for(let i=0;i<=5;i++){const t=state.duration*i/5;grid.append(add('text',{x:X(t),y:180,'text-anchor':i===0?'start':i===5?'end':'middle'},clock(t)));}
 let path='',prev=null;for(const p of points){path+=`${!prev||p.t-prev.t>(state.dataset?.alignment?1.2:5)?'M':'L'} ${X(p.t)} ${Y(p.v)} `;prev=p;}
 $('chart-line').setAttribute('d',path);$('chart-area').setAttribute('d',state.mode==='dataset'&&state.dataset?.isDemo&&state.chart==='temperature'&&points.length?`M ${X(points[0].t)} 155 ${path.replace(/^M/,'L')} L ${X(points.at(-1).t)} 155 Z`:'');
 $('chart-empty').hidden=!!points.length;$('chart-empty').querySelector('strong').textContent=state.chart==='weight'?'等待重量数据':'等待温度数据';$('chart-empty').querySelector('span').textContent=state.mode==='live'?'传感器尚未接入，当前不显示参考值。':'可随视频导入对应的传感器序列。';
 $('chart-subtitle').textContent=state.chart==='weight'?'食材净重 · 与当前视频时间同步':state.dataset?.isDemo&&state.mode==='dataset'?'锅面温度 · 根据视频事件推演，非传感器实测':'温度序列 · 按导入数据的来源显示';
 $('chart').setAttribute('aria-label',state.chart==='weight'?'重量随时间变化曲线':'温度随时间变化曲线');$('chart-slider').disabled=state.mode==='live';updateChartCursor();
}
function updateChartCursor(){const key=state.chart==='temperature'?'temperature_c':'weight_g',v=sampleAt(key,state.time),unit=state.chart==='temperature'?'°C':'g';$('chart-value').replaceChildren(document.createTextNode(v?String(Math.round(v.value)):'—'),el('small',unit));$('chart-time').textContent=`${clock(state.time)}${currentStep()&&state.mode==='dataset'?' · '+(currentStep().phase||'步骤'):''}`;$('chart-legend').textContent=v?provenance[v.provenance]:'暂无有效数据';const x=40+state.time/state.duration*730;$('chart-cursor').setAttribute('x1',x);$('chart-cursor').setAttribute('x2',x);$('chart-dot').style.display=v?'':'none';if(v){$('chart-dot').setAttribute('cx',x);$('chart-dot').setAttribute('cy',155-v.value/(state.chartMax||200)*135);}$('chart').setAttribute('aria-label',`${state.chart==='temperature'?'温度':'重量'}，当前 ${clock(state.time)}：${v?Math.round(v.value)+unit+'，'+provenance[v.provenance]:'无数据'}`);}
function seek(t){if(state.mode!=='dataset')return;state.segmentEnd=null;state.time=Math.max(0,Math.min(state.duration,Number(t)));if(video.readyState>=1)video.currentTime=state.time;else state.initialSeek=state.time;update();}
async function playSegment(s){seek(s.start_s);state.segmentEnd=s.end_s;try{await video.play();$('workspace').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}catch{toast('视频尚未准备好，或此格式无法播放。请导入本地 MP4 / WebM。');}}
function releaseCamera(){state.epoch++;state.stream?.getTracks().forEach(t=>t.stop());state.stream=null;video.srcObject=null;$('camera-connect').disabled=false;state.busy=false;}
function setMode(mode){video.pause();releaseCamera();state.mode=mode;state.segmentEnd=null;state.time=mode==='live'?0:Math.min(state.time,state.duration);state.initialSeek=state.time;$('video-error').hidden=true;const live=mode==='live';$('mode-dataset').setAttribute('aria-pressed',!live);$('mode-live').setAttribute('aria-pressed',live);$('camera-empty').hidden=!live;$('scrubber').disabled=live;$('speed').disabled=live;$('play').disabled=live;$('camera-error').textContent='';
 if(live){video.removeAttribute('src');video.removeAttribute('poster');video.load();$('recipe-title').textContent='我的厨房';$('recipe-description').textContent='开启摄像头预览，等待真实的画面与测量。';$('session-badge').textContent='实时会话';$('session-number').textContent='LOCAL CAMERA';$('source-status').textContent='本机摄像头 · 未连接';$('media-label').textContent='摄像头预览';$('caption').textContent='画面仅在浏览器预览，不上传、不保存';$('source-kind').textContent='AI 未连接';$('duration').textContent='LIVE';}else applyDataset();renderIngredients();renderSteps();drawChart();update();}
function applyDataset(){const d=state.dataset;$('recipe-title').textContent=d.title;$('recipe-description').textContent=d.isDemo?'清爽苦瓜，裹上柔软蛋香。把一段真实烹饪，拆成可回看的细节。':'已导入本机会话。画面、步骤和测量按时间对齐。';$('session-badge').textContent=d.isDemo?'参考会话':'已导入';$('session-number').textContent=d.isDemo?'NO. 144':'LOCAL DATASET';$('source-status').textContent=d.isDemo?'示例会话 · 本地回放':'已导入 · 本地回放';$('media-label').textContent=d.filename||'本地视频';$('caption').textContent='回放画面 · 未进行实时 AI 推理';$('source-kind').textContent='本地视频';$('duration').textContent=clock(state.duration);if(d.isDemo)video.poster='assets/stir.jpg';else video.removeAttribute('poster');video.src=d.videoURL;video.load();$('scrubber').max=state.duration;$('chart-slider').max=state.duration;}
async function connectCamera(){if(state.busy)return;state.busy=true;$('camera-connect').disabled=true;$('camera-connect').textContent='正在请求摄像头…';const epoch=state.epoch;
 try{if(!navigator.mediaDevices?.getUserMedia)throw new Error('unsupported');const stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720}},audio:false});if(state.mode!=='live'||epoch!==state.epoch){stream.getTracks().forEach(t=>t.stop());return;}state.stream=stream;video.srcObject=stream;video.muted=true;await video.play();state.cameraStarted=performance.now();$('camera-empty').hidden=true;$('source-status').textContent='本机摄像头 · 预览中';$('caption').textContent='实时预览 · 未连接 AI 分析或传感器';$('play').disabled=false;$('play').setAttribute('aria-label','停止摄像头');$('play').replaceChildren(icon('pause'));stream.getVideoTracks()[0].onended=()=>{if(state.mode==='live'){releaseCamera();$('camera-empty').hidden=false;$('camera-error').textContent='摄像头连接已结束，请重新开启。';$('source-status').textContent='本机摄像头 · 已断开';}};
 }catch(e){if(epoch!==state.epoch)return;const names={NotAllowedError:'未获得摄像头权限，请允许访问后重试。',NotFoundError:'没有发现可用摄像头。',NotReadableError:'摄像头无法读取，可能被其他程序占用。'};$('camera-error').textContent=names[e.name]||'无法开启摄像头。请使用 localhost 或 HTTPS，并检查设备连接。';}finally{if(epoch===state.epoch){state.busy=false;$('camera-connect').disabled=false;$('camera-connect').textContent='开启本机摄像头';}}}
$('mode-live').onclick=()=>setMode('live');$('mode-dataset').onclick=()=>setMode('dataset');$('camera-connect').onclick=connectCamera;
$('open-local-camera').onclick=()=>{$('connections').close();setMode('live');$('workspace').scrollIntoView();};
$('play').onclick=async()=>{if(state.mode==='live'){setMode('live');return;}if(video.paused){try{await video.play();}catch{toast('视频暂时无法播放，请导入一个本地视频。');}}else video.pause();};
video.addEventListener('loadedmetadata',()=>{if(state.mode!=='dataset')return;if(Number.isFinite(video.duration)&&video.duration>0){state.duration=video.duration;$('duration').textContent=clock(state.duration);$('scrubber').max=state.duration;$('chart-slider').max=state.duration;drawChart();}if(state.initialSeek!==null){video.currentTime=Math.min(state.initialSeek,state.duration);state.initialSeek=null;}});
video.addEventListener('timeupdate',()=>{if(state.mode!=='dataset')return;state.time=video.currentTime;if(state.segmentEnd!==null&&state.time>=state.segmentEnd){video.pause();const end=state.segmentEnd;state.segmentEnd=null;video.currentTime=end;state.time=end;}update();});
video.addEventListener('play',()=>{if(state.mode==='dataset'){$('play').replaceChildren(icon('pause'));$('play').setAttribute('aria-label','暂停');}});
video.addEventListener('pause',()=>{if(state.mode==='dataset'){$('play').replaceChildren(icon('play'));$('play').setAttribute('aria-label','播放');}});
video.addEventListener('error',()=>{if(state.mode==='dataset')$('video-error').hidden=false;});
$('scrubber').oninput=e=>seek(e.target.value);$('chart-slider').oninput=e=>seek(e.target.value);$('speed').onchange=e=>{video.playbackRate=Number(e.target.value);};
$('next-step').onclick=()=>{const steps=state.dataset.steps,idx=steps.indexOf(currentStep());if(steps[idx+1])seek(steps[idx+1].start_s);};
$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('viewport').requestFullscreen();}catch{toast('当前浏览器不支持此全屏操作。');}};
document.querySelectorAll('[data-chart]').forEach(b=>b.onclick=()=>{state.chart=b.dataset.chart;document.querySelectorAll('[data-chart]').forEach(x=>x.setAttribute('aria-pressed',x===b));drawChart();});
$('data-details').onclick=()=>{const v=sampleAt(state.chart==='temperature'?'temperature_c':'weight_g',state.time);toast(v?`${clock(state.time)} · ${v.value.toFixed(1)} ${state.chart==='temperature'?'°C':'g'} · ${provenance[v.provenance]}${v.provenance==='reference'?'，不用于真实温度判断':''}`:'当前时刻没有有效数据。缺失数据不会自动填为 0。');};
function download(name,data){const u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=el('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
$('export').onclick=()=>download('shike-session.json',{...analysisMetadata(state.dataset||{}),schema_version:1,title:state.mode==='live'?'本机摄像头会话':state.dataset.title,mode:state.mode,video:state.mode==='dataset'?state.dataset.filename:null,ai_connected:false,telemetry:state.mode==='dataset'?state.dataset.telemetry||[]:[],temperature_reference:state.mode==='dataset'&&state.dataset.isDemo?state.dataset.temperature:null,steps:state.mode==='dataset'?state.dataset.steps:[],marks:state.marks.filter(m=>m.session===state.dataset.id&&m.mode===state.mode),note:'未导出视频；参考温度不是实测数据。'});
$('mark-event').onclick=()=>{$('mark-time').textContent=clock(state.time);$('mark-text').value='';state.markTime=state.time;openDialog('mark');};
$('mark-form').onsubmit=e=>{e.preventDefault();const text=$('mark-text').value.trim();if(!text)return;state.marks.push({session:state.dataset.id,mode:state.mode,time:state.markTime,text,provenance:'manual'});$('mark').close();renderMarks();toast('已添加人工标记，导出会话即可保存。');};
const template={title:'我的烹饪记录',ingredients:[{name:'示例食材',quantity:null,unit:'g'}],steps:[{title:'加入食材',phase:'投料',start_s:0,end_s:10,action:'这里填写实际动作说明。',cue:'这里填写可核对的画面线索。'}],telemetry:[{t_s:0,temperature_c:100,weight_g:200,provenance:'reference'},{t_s:5,temperature_c:110,weight_g:200,provenance:'reference'},{t_s:10,temperature_c:105,weight_g:250,provenance:'reference'}],note:'这些读数仅用于测试导入，不是真实测量。'};
$('download-template').onclick=()=>download('session-template.json',template);
function validate(data){if(!data||typeof data!=='object'||Array.isArray(data))throw Error('JSON 必须是会话对象。');if(data.title!==undefined&&(typeof data.title!=='string'||data.title.length>120))throw Error('标题必须是 120 字以内的文本。');const steps=data.steps||[];if(!Array.isArray(steps)||steps.length>300)throw Error('步骤必须是数组，最多 300 步。');let end=0;for(const s of steps){if(!s||typeof s.title!=='string'||!Number.isFinite(s.start_s)||!Number.isFinite(s.end_s)||s.start_s<0||s.end_s<=s.start_s||s.start_s<end)throw Error('步骤需要有效标题、顺序且不重叠的起止时间。');end=s.end_s;}const samples=data.telemetry||[];if(!Array.isArray(samples)||samples.length>100000)throw Error('传感器数据必须是数组，最多 100000 条。');for(const x of samples){if(!x||!Number.isFinite(x.t_s)||x.t_s<0)throw Error('传感器时间 t_s 必须为非负秒数。');for(const key of ['temperature_c','weight_g'])if(x[key]!=null&&!Number.isFinite(x[key]))throw Error(`${key} 必须是数字或 null。`);if(x.provenance&&!Object.hasOwn(provenance,x.provenance))throw Error('不支持的数据来源类型。');}const ingredients=data.ingredients||[];if(!Array.isArray(ingredients)||ingredients.length>100||ingredients.some(i=>!i||typeof i.name!=='string'||i.name.length>120||i.quantity!=null&&!Number.isFinite(i.quantity)))throw Error('食材格式不正确。');return{...analysisMetadata(data),title:data.title||'我的烹饪记录',steps:steps.map((s,i)=>({...stepEvidence(s),id:i+1,title:s.title.slice(0,160),start_s:s.start_s,end_s:s.end_s,phase:String(s.phase||'步骤').slice(0,20),action:String(s.action||'').slice(0,2000),cue:String(s.cue||'').slice(0,1000)})),telemetry:samples.map(x=>({...x,provenance:x.provenance||'unknown'})).sort((a,b)=>a.t_s-b.t_s),ingredients};}
async function importFiles(files){const list=[...files],media=list.find(f=>/\.(mp4|webm)$/i.test(f.name)),json=list.find(f=>/\.json$/i.test(f.name));if(!media){$('import-status').textContent='请选择一个视频，可同时选配一个 JSON 会话文件。';return;}if(list.filter(f=>/\.(mp4|webm)$/i.test(f.name)).length>1||list.filter(f=>/\.json$/i.test(f.name)).length>1){$('import-status').textContent='每次只导入一个视频和一个 JSON。';return;}
 try{if(json&&json.size>20*1024*1024)throw Error('JSON 文件最大为 20 MB。');const info=json?validate(JSON.parse(await json.text())):validate({title:media.name.replace(/\.[^.]+$/,'')});const url=URL.createObjectURL(media);video.pause();if(state.objectURL)URL.revokeObjectURL(state.objectURL);state.objectURL=url;state.dataset={...info,id:crypto.randomUUID(),isDemo:false,filename:media.name,videoURL:url};state.time=0;state.duration=Math.max(1,info.steps.at(-1)?.end_s||60);setMode('dataset');$('import-status').textContent='';$('import').close();toast(json?'视频与会话数据已导入。数据来源按文件声明显示。':'视频已导入。温度、重量与步骤保持为空。');}catch(e){$('import-status').textContent=`导入失败：${e.message}`;}}
$('import-files').onchange=e=>importFiles(e.target.files);
$('dropzone').ondragover=e=>{e.preventDefault();};$('dropzone').ondrop=e=>{e.preventDefault();importFiles(e.dataTransfer.files);};
$('load-demo').onclick=()=>{state.dataset=structuredClone(state.demo);state.duration=state.dataset.source.duration_s;state.time=515;state.initialSeek=515;if(state.objectURL){URL.revokeObjectURL(state.objectURL);state.objectURL=null;}setMode('dataset');$('import').close();toast('已恢复参考视频；锅温为参考值，重量未接入。');};
document.addEventListener('visibilitychange',()=>{if(document.hidden)video.pause();});
window.addEventListener('pagehide',releaseCamera);
setInterval(()=>{if(state.mode==='live'&&state.stream){state.time=(performance.now()-state.cameraStarted)/1000;update();}},1000);
async function init(){try{const r=window.HOMEAGENT_LOCAL_DATA?{ok:true,json:async()=>structuredClone(window.HOMEAGENT_LOCAL_DATA.reference)}:await fetch('reference-recipe.json');if(!r.ok)throw Error('无法读取参考会话');const d=await r.json();d.isDemo=true;d.videoURL='assets/full.mp4';d.filename=d.source.filename;d.telemetry=[];state.demo=structuredClone(d);state.dataset=d;state.duration=d.source.duration_s;applyDataset();renderIngredients();renderSteps();drawChart();update();}catch(e){toast(`初始化失败：${e.message}`);}}
init();
