'use strict';
// Independent controls for camera evidence and transient dataset replay results.
(() => {
  const panel = document.createElement('section');
  panel.className = 'observation'; panel.id = 'hand-motion-panel';
  const content = document.createElement('div'); content.style.width = '100%';
  const heading = document.createElement('strong'); heading.textContent = '手部动作子 Agent';
  const note = document.createElement('p'); note.textContent = '独立开关，默认关闭；不随做菜识别启动。';
  const status = document.createElement('p'); status.setAttribute('role', 'status');
  const detail = document.createElement('p');
  const controls = document.createElement('div'); controls.className = 'dialog-actions';
  const toggle = document.createElement('button'); toggle.className = 'button primary'; toggle.textContent = '启动手部建模'; toggle.disabled = true;
  const viewer = document.createElement('a'); viewer.className = 'button secondary'; viewer.textContent = '三维手部视图'; viewer.target = '_blank'; viewer.rel = 'noopener';
  viewer.href = `http://${location.hostname}:${location.port === '18767' ? '18988' : '18888'}`;
  const download = document.createElement('a'); download.className = 'text-button'; download.textContent = '导出本帧三维模型'; download.hidden = true;
  const trace = document.createElement('canvas'); trace.width = 480; trace.height = 130;
  trace.style.width = '100%'; trace.style.maxWidth = '480px'; trace.setAttribute('aria-label', '最近手腕图像轨迹，仅表示画面位置变化');
  const limitation = document.createElement('p'); limitation.className = 'ingredient-note';
  limitation.textContent = '显示手腕移动、手指弯曲和指尖距离。切菜、抓取、搅拌等语义动作尚未确认；单目三维尺寸为模型估计。模型历史有容量上限，重要结果请导出。';
  controls.append(toggle, viewer); content.append(heading, note, status, detail, controls, download, trace, limitation); panel.append(content);
  document.querySelector('.session-summary').append(panel);
  if(location.hash==='#hand-motion-panel') panel.scrollIntoView({block:'center'});
  let current = null, busy = false, polling = false;
  const labels = {right: '右手', left: '左手', moving: '移动', near_stationary: '接近静止', unknown: '待形成轨迹'};
  async function call(path, body) {
    const reply = await fetch('/api/hands/'+path, {cache:'no-store', signal:AbortSignal.timeout(15000),
      ...(body === undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json','X-Workbench':'1'},body:JSON.stringify(body)})});
    if (!reply.ok) throw new Error('手部子 Agent 暂不可用');
    return reply.json();
  }
  function paint(samples, session) {
    const ctx = trace.getContext('2d'); ctx.clearRect(0,0,480,130);
    ctx.strokeStyle = '#d4d9d4'; ctx.strokeRect(1,1,478,128);
    for (const side of ['left','right']) {
      ctx.strokeStyle = side === 'left' ? '#32746d' : '#bf743b'; ctx.lineWidth = 2; ctx.beginPath();
      let previous = null;
      for (const sample of [...samples].reverse()) {
        if (sample.session_id !== session) {previous=null;continue;}
        const hand = sample.hands.find(h=>h.side===side && h.track_id);
        if (!hand) {previous=null;continue;}
        const [x,y] = hand.wrist_normalized.map(v=>Math.max(0,Math.min(1,v)));
        if (previous!==hand.track_id) ctx.moveTo(x*478+1,y*128+1); else ctx.lineTo(x*478+1,y*128+1);
        previous=hand.track_id;
      }
      ctx.stroke();
    }
  }
  async function refresh() {
    panel.hidden=state.mode==='dataset';
    if(window.HOMEAGENT_LOCAL_DATA){toggle.disabled=true;status.textContent='本机手部建模服务尚未配置';return;}
    if (panel.hidden || polling) return; polling=true;
    try {
      current=await call('status');
      toggle.textContent=current.enabled?'停止手部建模':'启动手部建模';
      status.textContent=(current.enabled ? current.fresh?'正在建模':'已启动，等待新鲜画面' : '已关闭，不采集手部模型')+` · 已保留 ${current.retained_samples} / ${current.max_samples} 帧`;
      const sample=current.latest;
      detail.textContent=current.error ? '暂未取得可用手部证据：'+current.error : sample ?
        sample.hands.length ? sample.hands.map(h=>`${labels[h.side]}：${labels[h.motion]}${h.pinch_like?'，指尖接近':''}`).join('；') : '当前帧没有检测到手部；不代表手未参与操作。' : '停止时保留历史结果，再次启动会创建新会话。';
      const retained=sample||current.historical_latest;
      download.hidden=!retained;
      if(retained) {download.href='/api/hands/model?id='+encodeURIComponent(retained.evidence_id);download.textContent=sample?'导出本帧三维模型':'导出上一帧模型（历史）';}
      if(current.enabled) {const history=await call('recent?limit=30'); paint(history.samples,current.session_id);}
    } catch(error) {current=null;status.textContent=error.message;detail.textContent='连接恢复后可使用独立开关。';download.hidden=true;paint([],null);}
    finally {polling=false;toggle.disabled=busy||!current;}
  }
  toggle.onclick=async()=>{
    if(!current||busy)return;busy=true;toggle.disabled=true;
    try {await call('control',{enabled:!current.enabled});await refresh();}
    catch(error) {status.textContent=error.message;}
    finally {busy=false;toggle.disabled=!current;}
  };
  refresh(); setInterval(refresh,2000);
})();


// Replay frames come from the displayed HTML video, including browser imports.
(() => {
  const panel=el('section',undefined,'observation');panel.id='hand-replay-panel';
  const content=el('div');content.style.width='100%';
  const title=el('strong','回放视频 · 手部建模');
  const note=el('p','独立开关，默认关闭。开启后分析当前视频；暂停可查看指定帧，拖动进度条可换时间点。');
  const toggle=el('button','启动视频手部建模','button primary');toggle.id='hand-replay-toggle';
  const status=el('p','未开启视频建模');status.id='hand-replay-status';status.setAttribute('role','status');
  const stamp=el('p');const overlay=el('img');overlay.alt='所标时间点的手部重建叠加图';overlay.hidden=true;overlay.style.width='100%';
  const canvas=el('canvas');canvas.id='hand-replay-mesh';canvas.style.cssText='width:100%;height:280px;touch-action:none';canvas.setAttribute('aria-label','视频帧的三维手部模型，可拖动旋转');canvas.hidden=true;
  const hint=el('p','三维视图可拖动旋转、滚轮缩放、双击复位。多只手并排展示；尺寸为单目估计。','ingredient-note');hint.hidden=true;
  const save=el('button','导出该视频帧三维模型','button secondary');save.hidden=true;
  const scope=el('p','显示最近完成的抽样帧及其视频时间，不保证逐帧实时。仅保留当前结果，需保存请导出；不写入实时摄像头记录。','ingredient-note');
  content.append(title,note,toggle,status,stamp,overlay,canvas,hint,save,scope);panel.append(content);document.querySelector('.session-summary').append(panel);
  let enabled=false,busy=false,epoch=0,lastTime=-1,result=null,source='',controller=null,retryAfter=0;
  function sourceKey(){return state.dataset?.id+'|'+video.getAttribute('src');}
  function clearResult(){result=null;stamp.textContent='';overlay.hidden=true;overlay.removeAttribute('src');canvas.hidden=true;hint.hidden=true;save.hidden=true;mesh.update(null);}
  function invalidate(stop=false){epoch++;controller?.abort();lastTime=-1;retryAfter=0;clearResult();if(stop)enabled=false;toggle.textContent=enabled?'停止视频手部建模':'启动视频手部建模';status.textContent=enabled?'等待当前视频帧…':'未开启视频建模';}
  toggle.onclick=()=>{if(enabled){invalidate(true);return;}enabled=true;source=sourceKey();invalidate();sample();};
  save.onclick=()=>{if(result)download('video-hand-'+Math.round(result.video_time_seconds*1000)+'.json',result);};
  video.addEventListener('seeking',()=>{if(state.mode==='dataset')invalidate();});
  video.addEventListener('emptied',()=>invalidate(true));
  window.addEventListener('pagehide',()=>invalidate(true));
  async function sample(){
    panel.hidden=state.mode!=='dataset';
    if(window.HOMEAGENT_LOCAL_DATA){toggle.disabled=true;status.textContent='手部建模入口已保留；本机模型环境尚未配置。';return;}
    if(panel.hidden){if(enabled)invalidate(true);return;}
    if(source && source!==sourceKey()){source=sourceKey();invalidate(true);}
    if(!enabled||busy||document.hidden||video.seeking||Date.now()<retryAfter)return;
    if(video.readyState<2||!video.videoWidth){status.textContent='等待视频加载；可先点击播放。';return;}
    const t=video.currentTime;if(Math.abs(t-lastTime)<.15)return;
    busy=true;const token=epoch,key=sourceKey();controller=new AbortController();const timer=setTimeout(()=>controller?.abort(),55000);
    status.textContent=`正在重建 ${clock(t)} 的手部…`;
    try{
      const image=document.createElement('canvas'),scale=Math.min(1,960/video.videoWidth,960/video.videoHeight);image.width=Math.round(video.videoWidth*scale);image.height=Math.round(video.videoHeight*scale);image.getContext('2d').drawImage(video,0,0,image.width,image.height);
      const response=await fetch('/api/hands/replay',{method:'POST',headers:{'Content-Type':'application/json','X-Workbench':'1'},signal:controller.signal,body:JSON.stringify({image_base64:image.toDataURL('image/jpeg',.85).split(',')[1],filename:(state.dataset.filename||'video').slice(0,200),video_time_s:t})});
      const data=await response.json();if(!response.ok)throw Error(data.error||'视频手部建模失败');
      if(!enabled||token!==epoch||key!==sourceKey()||state.mode!=='dataset')return;
      result=data.result;lastTime=t;
      status.textContent=result.hands.length?`检测到 ${result.hands.length} 只手 · ${result.backend} · ${Math.round(result.inference_ms)} ms`:'该帧未检测到手部，可换一个手部更清晰的时间点。';
      stamp.textContent=`来源：${result.filename} · 视频 ${clock(result.video_time_seconds)}（${result.video_time_seconds.toFixed(2)} 秒）`;
      overlay.src='data:image/jpeg;base64,'+data.overlay_base64;overlay.hidden=false;canvas.hidden=!result.hands.length;hint.hidden=canvas.hidden;mesh.update(result);save.hidden=false;
    }catch(error){if(token===epoch&&enabled){status.textContent=error.name==='AbortError'?'本帧等待超时，稍后重试。':error.message;retryAfter=Date.now()+5000;}}
    finally{clearTimeout(timer);controller=null;busy=false;}
  }
class MeshViewer {
  constructor(canvas) {
    this.canvas = canvas;this.ctx = canvas.getContext('2d');this.yaw = -.25;this.pitch = -.25;this.zoom = 1;this.result = null;this.drag = null;
    new ResizeObserver(() => this.draw()).observe(canvas);
    canvas.onpointerdown = event => {this.drag = [event.clientX,event.clientY];canvas.setPointerCapture(event.pointerId);};
    canvas.onpointerup = canvas.onpointercancel = () => this.drag = null;
    canvas.onpointermove = event => {if(!this.drag)return;this.yaw += (event.clientX-this.drag[0])*.008;this.pitch += (event.clientY-this.drag[1])*.008;this.drag = [event.clientX,event.clientY];this.draw();};
    canvas.addEventListener('wheel',event => {event.preventDefault();this.zoom = Math.max(.2,Math.min(8,this.zoom*Math.exp(-event.deltaY*.001)));this.draw();},{passive:false});
    canvas.ondblclick = () => this.reset();
  }
  reset() {this.yaw=-.25;this.pitch=-.25;this.zoom=1;this.draw();}
  update(result) {this.result = result;this.draw();}
  draw() {
    const {canvas,ctx} = this, w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1,2);
    canvas.width = Math.round(w*dpr);canvas.height = Math.round(h*dpr);ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);
    ctx.strokeStyle = '#dfe7d966';ctx.lineWidth = 1;
    for(let x=0;x<w;x+=35){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}
    for(let y=0;y<h;y+=35){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
    if(!this.result?.hands.length)return;
    const index = 'all', hands = ['all','camera'].includes(index) ? this.result.hands : [this.result.hands[Number(index)]].filter(Boolean);
    let slot = 0;
    const meshes = hands.map(hand => {
      if (index !== 'all') return {hand,vertices:hand.vertices.map(v => v.map((n,i) => n+(index === 'camera' ? hand.cam_t[i] : 0)))};
      // Display translations keep each prediction visible despite differing
      // camera estimates. Vertex scale, pose and exported data stay unchanged.
      const lo = [0,1,2].map(i => Math.min(...hand.vertices.map(v => v[i])));
      const hi = [0,1,2].map(i => Math.max(...hand.vertices.map(v => v[i])));
      const center = lo.map((n,i) => (n+hi[i])/2), width = hi[0]-lo[0];
      const offset = slot+width/2; slot += width+.04;
      return {hand,vertices:hand.vertices.map(v => v.map((n,i) => n-center[i]+(i===0 ? offset : 0)))};
    });
    const min = [Infinity,Infinity,Infinity],max = [-Infinity,-Infinity,-Infinity];
    meshes.forEach(mesh => mesh.vertices.forEach(v => v.forEach((n,i)=>{min[i]=Math.min(min[i],n);max[i]=Math.max(max[i],n);})));const center = min.map((n,i)=>(n+max[i])/2), extent = Math.max(...max.map((n,i)=>n-min[i]),.01),scale = Math.min(w,h)*.75/extent*this.zoom;
    const cy=Math.cos(this.yaw),sy=Math.sin(this.yaw),cp=Math.cos(this.pitch),sp=Math.sin(this.pitch);
    const rotate=v=>{const a=v.map((n,i)=>n-center[i]),x=a[0]*cy+a[2]*sy,z=-a[0]*sy+a[2]*cy;return[x,a[1]*cp-z*sp,a[1]*sp+z*cp];};
    const triangles=[];
    meshes.forEach(({hand,vertices})=>{const pts=vertices.map(rotate);this.result.faces.forEach(face=>{const indices=hand.is_right?face:[face[0],face[2],face[1]],p=indices.map(i=>pts[i]);triangles.push({p,backend:hand.backend,z:p.reduce((sum,v)=>sum+v[2],0)/3});});});
    triangles.sort((a,b)=>b.z-a.z);
    for(const {p,backend} of triangles){const a=p[1].map((n,i)=>n-p[0][i]),b=p[2].map((n,i)=>n-p[0][i]),normal=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],length=Math.hypot(...normal)||1,light=.55+.45*Math.abs((normal[0]*-.3+normal[1]*-.5-normal[2]*.8)/length),base=backend==='wilor'?[50,158,174]:[229,100,143];
      ctx.beginPath();p.forEach((v,i)=>ctx[i?'lineTo':'moveTo'](w/2+v[0]*scale,h/2+v[1]*scale));ctx.closePath();ctx.fillStyle=`rgb(${base.map(n=>Math.round(n*light)).join(',')})`;ctx.fill();ctx.lineWidth=false?.45:.3;ctx.strokeStyle=false?'#18342b66':ctx.fillStyle;ctx.stroke();}
  }
}

  const mesh=new MeshViewer(canvas);
  panel.hidden=state.mode!=='dataset';setInterval(sample,1200);
})();
