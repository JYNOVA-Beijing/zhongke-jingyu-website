'use strict';
// AGX source adapter. Dataset state remains separate from live evidence.
const agx={active:false,local:false,epoch:0,status:null,received:0,frameURL:null,frameTime:0,frameSeq:null,frameBusy:false,statusBusy:false,start:0,history:[],visionKey:''};
provenance.device_reported='设备上报';
const frame=el('img',undefined,'agx-frame');frame.id='agx-frame';frame.alt='AGX 摄像头实时画面';frame.hidden=true;$('viewport').insertBefore(frame,$('viewport').firstChild);
const bar=el('div',undefined,'agx-health');bar.id='agx-health';bar.hidden=true;bar.setAttribute('role','status');$('workspace').insertBefore(bar,document.querySelector('.workspace-panel'));
const observeButton=el('button','分析当前画面','button primary');observeButton.id='agx-observe';observeButton.hidden=true;document.querySelector('.session-summary').append(observeButton);
const replayResult=el('div',undefined,'observation');replayResult.id='replay-result';replayResult.setAttribute('role','status');replayResult.hidden=true;document.querySelector('.session-summary').append(replayResult);
const videoCredit=el('p',undefined,'ingredient-note');videoCredit.hidden=true;document.querySelector('.media-column').append(videoCredit);
const replayPicker=el('div',undefined,'replay-picker');replayPicker.hidden=true;
const replayLabel=el('label','选择回放视频');replayLabel.htmlFor='replay-video';
const replaySelect=el('select');replaySelect.id='replay-video';
for(const [value,title] of [['aligned-nov05','11月5日 · 视频与实测温度 · 12:50'],['reference','苦瓜炒蛋 · 12:27'],['mushroom-eggs','Mushroom Eggs · 蘑菇芝士炒蛋 · 01:36']]){
 const option=el('option',title);option.value=value;replaySelect.append(option);
}
const importedReplay=el('option','当前导入视频');importedReplay.value='imported';importedReplay.disabled=true;importedReplay.hidden=true;replaySelect.append(importedReplay);
replayPicker.append(replayLabel,replaySelect);document.querySelector('.workspace-toolbar').after(replayPicker);
replaySelect.onchange=()=>{
 if(!['reference','mushroom-eggs','aligned-nov05'].includes(replaySelect.value))return;
 const url=new URL(location.href);url.searchParams.set('mode','dataset');url.searchParams.set('t','0');url.searchParams.set('autoplay','1');
 url.searchParams.set('clip',replaySelect.value);
 url.hash='workspace';location.assign(url.href);
};
const baseUpdate=update,baseSampleAt=sampleAt,baseChartSamples=chartSamples,baseSetMode=setMode,baseExport=$('export').onclick;
function liveAge(sample){return sample?sample.age_s+Math.max(0,Date.now()/1000-agx.received):Infinity;}
function freshReading(key){const s=agx.status?.sensors?.latest?.[key];if(s?.device_id==='yf_rs485_640'&&!agx.status?.thermal?.fresh)return null;return s&&s.fresh&&liveAge(s)<=5?{value:s.value,provenance:'device_reported',age:liveAge(s),device:s.device_id,stable:s.stable}:null;}
sampleAt=function(key,t){return state.mode==='live'&&!agx.local?freshReading(key):baseSampleAt(key,t);};
chartSamples=function(){if(state.mode!=='live'||agx.local)return baseChartSamples();const key=state.chart==='temperature'?'temperature_c':'weight_g';return agx.history.filter(p=>Number.isFinite(p.readings[key])).map(p=>({t:p.captured_at-agx.start,v:p.readings[key]})).filter(p=>p.t>=0);};
function visionText(v){
 if(agx.status?.agent?.model?.connected===false&&v?.status!=='complete')return '做菜视觉模型尚未连接；手部子 Agent 可独立开启。';
 if(!v)return '尚未分析当前画面。';
 if(v.status==='running')return `正在分析帧 #${v.frame?.seq}，实时预览继续运行。`;
 if(v.status==='error')return v.error==='model_response_rejected'?'模型服务未返回有效结果，本帧分析失败。可换一个时刻重试。':`本次视觉分析未成功（${v.error}）。可重新分析。`;
 if(v.status!=='complete')return '点击“分析当前画面”，调用 AGX 上的视觉模型。';
 const r=v.result||{},items=r.objects||r.visual_evidence?.objects||[];
 if(items.length)return items.map(x=>`${x.category||x.label||'物体'} · ${x.state||'状态未确定'}`).join('；');
 if(r.facts?.length)return r.facts.map(x=>`${x.item||''} ${x.value||x.evidence||''}`).join('；');
 return '这帧没有返回可用的目标证据；不代表画面中没有食材。';
}
update=function(){
 baseUpdate();
 replayPicker.hidden=state.mode!=='dataset';
 const replaySource=state.dataset?.analysisSource||(state.dataset?.id==='mushroom-eggs'?'mushroom-eggs':state.dataset?.id===state.demo?.id?'reference':'imported');
 const builtInReplay=['reference','mushroom-eggs','aligned-nov05'].includes(replaySource);
 importedReplay.hidden=builtInReplay;importedReplay.textContent=state.dataset?.filename||'当前导入视频';replaySelect.value=builtInReplay?replaySource:'imported';
 videoCredit.hidden=state.mode!=='dataset'||state.dataset?.id!=='mushroom-eggs';
 replayResult.hidden=state.mode!=='dataset';
 if(state.mode==='dataset'){
  const online=!!agx.status&&Date.now()/1000-agx.received<5,v=agx.status?.vision;
  observeButton.hidden=false;observeButton.disabled=!online||!agx.status?.agent?.connected||agx.status?.agent?.model?.connected===false||video.readyState<2||v?.status==='running';
  observeButton.textContent=v?.status==='running'?'正在分析…':'分析当前视频帧';
  replayResult.replaceChildren();const content=el('div');content.append(el('strong','视频帧分析'));
  if(window.HOMEAGENT_LOCAL_DATA){content.append(el('p','本机视频已载入；本机视觉推理服务尚未配置。'));replayResult.append(content);return;}
  if(v?.frame?.source==='dataset'&&v.frame.filename===state.dataset.filename){
   content.append(el('p',`${v.frame.filename} · ${clock(v.frame.video_time_s)} · ${v.status==='running'?'分析中':v.status==='complete'?`耗时 ${v.latency_s} 秒`:'分析失败'}`));
   content.append(el('p',v.status==='running'?'正在 AGX 上分析所选视频帧。':visionText(v)));
   content.append(el('p','离线视频帧证据；不代表实时摄像头，不推断温度或重量。'));
  }else content.append(el('p','暂停到想看的时刻，点击上方按钮。画面仅发送到你的 AGX 本地模型。'));
  replayResult.append(content);return;
 }
 if(state.mode!=='live'||agx.local)return;
 if(!agx.active){video.hidden=true;$('caption').textContent='实时画面连接已停止';$('media-step').textContent='AGX 预览已停止';$('source-status').textContent='AGX 预览已停止';$('camera-empty').hidden=false;$('camera-empty').querySelector('h2').textContent='实时连接已停止';$('camera-empty').querySelector('p').textContent='点击重连，继续查看 AGX 画面。';$('camera-connect').textContent='连接 AGX';$('camera-connect').onclick=startAGX;$('play').disabled=false;$('play').setAttribute('aria-label','连接 AGX');$('play').replaceChildren(icon('play'));return;}
 const s=agx.status,cam=s?.camera,agent=s?.agent,age=Date.now()/1000-agx.received,online=!!s&&age<5;
 const cameraOK=online&&cam?.connected&&agx.frameTime&&Date.now()/1000-agx.frameTime<3;
 $('recipe-title').textContent='AGX 实时厨房';$('recipe-description').textContent='相机画面、设备上报和 Agent 证据，在同一处查看。';
 $('source-status').textContent=cameraOK?'AGX 摄像头 · 实时连接':online?'AGX 摄像头 · 等待画面':'AGX · 连接中断';
 $('caption').textContent=cameraOK?`实时 RGB · 帧 #${agx.frameSeq} · 不录像`:'等待新鲜画面；旧帧不作为当前证据';
 $('source-kind').textContent=online&&agent?.connected?'Agent 已连接':'Agent 未连接';
 $('media-label').textContent='Orbbec / AGX';$('session-number').textContent=agent?.scene_id||'AGX LIVE';
 $('elapsed-label').textContent='直播已进行';$('elapsed-note').textContent='当前浏览器连接会话';
 $('media-step').textContent=cameraOK?`${cam.width} × ${cam.height} · 采集 ${cam.fps} fps`:'实时来源 · 等待连接';
 $('camera-empty').hidden=cameraOK;frame.hidden=!cameraOK;video.hidden=true;
 $('camera-empty').querySelector('h2').textContent=online?'等待 AGX 摄像头':'正在连接 AGX';
 $('camera-empty').querySelector('p').textContent=online?(cam?.error||'正在获取第一帧。'):'检查网线与 SSH 隧道；会自动重连。';
 $('camera-connect').textContent='重连 AGX';$('camera-connect').disabled=false;
 $('play').disabled=false;$('play').setAttribute('aria-label',agx.active?'停止实时连接':'连接 AGX');
 $('play').replaceChildren(icon(agx.active?'pause':'play'));
 const v=s?.vision?.frame?.source==='dataset'?null:s?.vision;
 $('step-title').textContent=v?.status==='complete'?'最近一次视觉分析':v?.status==='running'?'正在分析画面':'视觉 Agent';
 $('step-description').textContent=visionText(v);
 $('step-provenance').textContent=v?.status==='complete'?'模型推断 · 非库存确认':'当前画面按需分析';
 $('step-range').textContent=v?.frame?`帧 #${v.frame.seq} · ${new Date(v.frame.captured_at*1000).toLocaleTimeString()}`:'尚无分析帧';
 $('step-cue').textContent=v?.status==='complete'?`分析耗时 ${v.latency_s} 秒。结果属于上述历史帧，不代表当前画面，也不替代测温或称重。`:'实时预览独立于模型分析；温度来自外接红外探头，电子秤尚未接入。';
 const temp=freshReading('temperature_c'),weight=freshReading('weight_g'),power=freshReading('power_w');
 $('temp-note').textContent=temp?`${temp.device==='yf_rs485_640'?'红外视野最高温':temp.device} · ${temp.age.toFixed(1)} 秒前`:(s?.sensors?.latest?.temperature_c?'读数已过期，等待新数据':'温度传感器尚未连接');
 $('weight-note').textContent=weight?`${weight.device} · ${weight.stable===true?'称重稳定':weight.stable===false?'称重未稳定':'稳定性未知'}`:(s?.sensors?.latest?.weight_g?'读数已过期，等待新数据':'电子秤尚未连接');
 $('heat').textContent=power?`${Math.round(power.value)} W`:'未接入';$('heat').closest('.reading').querySelector('small').textContent=power?'设备上报':'待接入';
 $('chart-subtitle').textContent=(state.chart==='temperature'?'温度 °C':'净重 g')+' · 设备上报，与 AGX 时间同步';
 $('chart-empty').querySelector('span').textContent='硬件尚未连接；接收接口已就绪，不生成模拟读数。';
 const cpu=s?.device_health?.temperatures_c?.['cpu-thermal'];
 bar.replaceChildren(el('span',online?'AGX 在线':'AGX 离线',online?'online':'offline'),el('span',online&&agent?.connected?`Agent · ${agent.scene_id} / v${agent.model_version}`:'等待 Agent'),el('span',online&&Number.isFinite(cpu)?`AGX CPU ${cpu.toFixed(1)} °C · 非锅温`:'设备温度未知'));
 observeButton.disabled=!online||!cameraOK||!agent?.connected||agent?.model?.connected===false||v?.status==='running';
 observeButton.textContent=v?.status==='running'?'正在分析…':'分析当前画面';
 $('agx-camera-status').textContent=cameraOK?'实时连接':online?'等待画面':'连接中断';
 $('agx-temp-status').textContent=temp?'正在上报':'未连接 / 无新鲜数据';$('agx-weight-status').textContent=weight?'正在上报':'未连接 / 无新鲜数据';
};
function clearFrame(){if(agx.frameURL)URL.revokeObjectURL(agx.frameURL);agx.frameURL=null;agx.frameTime=0;frame.removeAttribute('src');frame.hidden=true;}
function stopAGX(){agx.epoch++;agx.active=false;clearFrame();observeButton.hidden=true;bar.hidden=true;video.hidden=false;}
function startAGX(){clearFrame();agx.local=false;agx.active=true;agx.start=agx.status?.server_time||0;agx.epoch++;agx.history=[];state.time=0;state.duration=60;bar.hidden=false;observeButton.hidden=false;video.hidden=true;$('camera-connect').onclick=()=>{agx.status=null;agx.received=0;pollAGX();fetchFrame();};pollAGX();fetchFrame();update();}
setMode=function(mode){stopAGX();baseSetMode(mode);if(mode==='live')startAGX();else{$('heat').textContent='未接入';$('heat').closest('.reading').querySelector('small').textContent='待接入';}};
async function pollAGX(){
 if(window.HOMEAGENT_LOCAL_DATA)return;
 if(agx.statusBusy)return;agx.statusBusy=true;
 try{const r=await fetch('/api/status',{cache:'no-store',signal:AbortSignal.timeout(4500)});if(!r.ok)throw Error('offline');const s=await r.json();agx.status=s;agx.received=Date.now()/1000;
  if(agx.active){if(!agx.start)agx.start=s.server_time;agx.history=s.sensors.history;state.time=Math.max(0,s.server_time-agx.start);state.duration=Math.max(60,state.time);drawChart();}
 }catch{agx.received=0;if(agx.active)clearFrame();}finally{agx.statusBusy=false;if(state.dataset&&!agx.local)update();}
}
async function fetchFrame(){
 if(window.HOMEAGENT_LOCAL_DATA)return;
 if(!agx.active||agx.frameBusy||document.hidden)return;agx.frameBusy=true;const epoch=agx.epoch;
 try{const r=await fetch('/api/camera/frame',{cache:'no-store',signal:AbortSignal.timeout(3000)});if(!r.ok)throw Error('camera_offline');const blob=await r.blob();if(!agx.active||epoch!==agx.epoch)return;
  const url=URL.createObjectURL(blob),old=agx.frameURL;frame.src=url;agx.frameURL=url;agx.frameTime=Number(r.headers.get('X-Captured-At'))+(agx.received-(agx.status?.server_time||agx.received));agx.frameSeq=r.headers.get('X-Frame-Sequence');if(old)URL.revokeObjectURL(old);
 }catch{if(epoch===agx.epoch)clearFrame();}finally{agx.frameBusy=false;if(agx.active)update();}
}
$('mode-live').onclick=()=>setMode('live');$('mode-dataset').onclick=()=>setMode('dataset');
$('open-local-camera').onclick=()=>{$('connections').close();stopAGX();agx.local=true;baseSetMode('live');$('camera-connect').onclick=connectCamera;$('camera-connect').textContent='开启本机摄像头';$('camera-empty').querySelector('h2').textContent='浏览器本机摄像头';$('camera-empty').querySelector('p').textContent='只在当前浏览器预览。';};
$('open-agx-camera').onclick=()=>{$('connections').close();setMode('live');};
const datasetPlay=$('play').onclick;$('play').onclick=()=>{if(state.mode==='live'&&!agx.local){if(agx.active){stopAGX();$('source-status').textContent='AGX 预览已停止';$('play').disabled=false;$('play').setAttribute('aria-label','连接 AGX');$('play').replaceChildren(icon('play'));$('camera-empty').hidden=false;update();}else startAGX();}else datasetPlay();};
observeButton.onclick=async()=>{observeButton.disabled=true;try{
 let payload={};
 if(state.mode==='dataset'){
  video.pause();if(video.readyState<2||video.seeking)throw Error('frame_not_ready');
  const canvas=document.createElement('canvas'),scale=Math.min(1,640/video.videoWidth,640/video.videoHeight);
  canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
  canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
  payload={image_base64:canvas.toDataURL('image/jpeg',0.85).split(',')[1],video_time_s:video.currentTime,filename:state.dataset.filename||'video'};
 }
 const r=await fetch('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json','X-Workbench':'1'},body:JSON.stringify(payload),signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('request_failed');toast('已提交当前帧给 AGX 视觉模型。');await pollAGX();}catch{toast('分析请求未成功，请等待画面就绪并检查 AGX 连接。');observeButton.disabled=false;}};
$('export').onclick=()=>{if(state.mode!=='live'||agx.local)return baseExport();download('shike-agx-session.json',{schema_version:1,mode:'agx-live',session_started_at:agx.start,exported_at:Date.now()/1000,agent:agx.status?.agent,telemetry:agx.history,vision:agx.status?.vision,marks:state.marks.filter(m=>m.mode==='live'),note:'无视频录像；设备温度不是锅温；模型结果是历史帧证据。'});};
setInterval(pollAGX,1000);setInterval(fetchFrame,200);window.addEventListener('pagehide',stopAGX);
// Wait for the existing reference loader before selecting the real AGX source.
const ready=setInterval(async()=>{if(state.demo){
 clearInterval(ready);const params=new URLSearchParams(location.search);
 if(window.HOMEAGENT_LOCAL_DATA){params.set('mode','dataset');if(!params.has('clip')){params.set('clip','aligned-nov05');params.set('t','172.21');}}
 const t=Number(params.get('t'));
 if(params.get('clip')==='aligned-nov05'){
  try{
   const response=window.HOMEAGENT_LOCAL_DATA?{ok:true,json:async()=>structuredClone(window.HOMEAGENT_LOCAL_DATA.recording)}:await fetch('assets/aligned-nov05.json');if(!response.ok)throw Error('recording_missing');
   const data=await response.json();
   state.dataset={...validate(data),id:'aligned-nov05',isDemo:false,filename:'aligned-nov05.mp4',videoURL:'assets/aligned-nov05.mp4',analysisSource:'aligned-nov05'};
   state.duration=data.duration_s||data.telemetry.at(-1).t_s;state.time=0;state.initialSeek=0;
   videoCredit.textContent='本地视频与红外实测记录 · 对齐待复核';
  }catch{toast('未找到已导入的 11月5日视频数据。');return;}
 }
 if(params.get('clip')==='mushroom-eggs'){
  state.dataset={...validate({title:'蘑菇芝士炒蛋',ingredients:[],steps:[],telemetry:[]}),id:'mushroom-eggs',isDemo:false,filename:'mushroom-eggs.webm',videoURL:'assets/mushroom-eggs.webm'};
  state.duration=96.25;state.time=0;state.initialSeek=0;
  const credit=el('a','视频：Laila Alsabah · Wikimedia Commons');credit.href='https://commons.wikimedia.org/wiki/File:Scrambled_eggs_with_mushrooms_and_cheese.webm';credit.target='_blank';credit.rel='noopener noreferrer';
  const license=el('a','CC BY-SA 4.0');license.href='https://creativecommons.org/licenses/by-sa/4.0/';license.target='_blank';license.rel='noopener noreferrer';
  videoCredit.replaceChildren(credit,document.createTextNode(' · '),license,document.createTextNode(' · 原片，未修改'));
 }
 if(params.has('t')&&Number.isFinite(t)&&t>=0&&t<state.duration){state.time=t;state.initialSeek=t;}
 setMode(params.get('mode')==='dataset'?'dataset':'live');
 if(state.mode==='dataset'&&params.get('autoplay')==='1'){video.muted=true;video.play().catch(()=>toast('视频已就绪，点击播放即可观看。'));}
}},100);
