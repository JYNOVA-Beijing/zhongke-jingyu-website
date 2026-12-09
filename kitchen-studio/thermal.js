'use strict';
(() => {
  const panel=el('section',undefined,'panel');panel.id='thermal-panel';panel.style.cssText='margin:24px 0;padding:24px';
  const heading=el('h2','红外温度传感器');
  const status=el('p','正在读取连接状态…');status.id='thermal-status';status.setAttribute('role','status');
  const values=el('p');values.style.cssText='font-size:18px;line-height:1.8';
  const canvas=el('canvas');canvas.width=32;canvas.height=24;canvas.hidden=true;canvas.id='thermal-map';
  canvas.style.cssText='width:320px;max-width:100%;image-rendering:pixelated;border-radius:12px';
  canvas.setAttribute('aria-label','32×24 红外温度热力图');
  const scale=el('p');const note=el('p','数值来自实时红外探头。主温度卡显示视野内最高温；请把探头对准目标，热图尚未与 RGB 画面标定。','ingredient-note');
  panel.append(heading,status,values,canvas,scale,note);$('data').before(panel);
  const messages={waiting_sensor:'USB 转接器已连接，等待温度探头回应。请检查探头供电和 A/B 接线。',
    adapter_disconnected:'未检测到温度转接器，请连接到原来的 USB 端口。',
    collector_offline:'温度采集服务没有更新，等待恢复。',not_configured:'温度采集服务正在准备。'};
  function render(){
    panel.hidden=state.mode!=='live'||agx.local;
    const label=$('temperature').closest('.reading').querySelector('.reading-label');
    for(const node of label.childNodes)if(node.nodeType===Node.TEXT_NODE&&node.textContent.trim())node.textContent=panel.hidden?(state.dataset?.alignment?'红外最高温 ':'温度 '):'红外最高温 ';
    if(panel.hidden)return;
    const data=agx.status?.thermal;
    const online=agx.received&&Date.now()/1000-agx.received<5;
    const fresh=online&&data?.fresh&&data.measurements&&Array.isArray(data.matrix_c)&&data.matrix_c.length===24;
    canvas.hidden=!fresh;values.textContent='';scale.textContent='';
    if(!fresh){status.textContent=!online?'AGX 连接中断，等待恢复。':messages[data?.status]||'等待新的温度数据。';return;}
    const m=data.measurements;
    status.textContent=`YF-RS485-640 已连接 · ${new Date(data.captured_at*1000).toLocaleTimeString()} · 768 个测温点`;
    values.textContent=`最高 ${m.max_c.toFixed(1)} °C　最低 ${m.min_c.toFixed(1)} °C　平均 ${m.mean_c.toFixed(1)} °C`;
    scale.textContent=`色阶 ${m.min_c.toFixed(1)}–${m.max_c.toFixed(1)} °C（每帧自动缩放）· 探头自身 ${m.sensor_c.toFixed(1)} °C`;
    const ctx=canvas.getContext('2d');const low=m.min_c,span=Math.max(1,m.max_c-low);
    data.matrix_c.forEach((row,y)=>row.forEach((v,x)=>{const n=Math.max(0,Math.min(1,(v-low)/span));ctx.fillStyle=`hsl(${240*(1-n)},90%,50%)`;ctx.fillRect(x,y,1,1);}));
  }
  render();setInterval(render,1000);
})();
