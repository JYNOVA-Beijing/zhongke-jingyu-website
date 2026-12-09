'use strict';
// A persistent local recording; no upload or model call is needed to replay it.
const recordingLink=el('a','打开 11月5日视频与实测温度','button secondary');
const recordingURL=new URL(location.href);recordingURL.search='?mode=dataset&clip=aligned-nov05&t=172.21';recordingLink.href=recordingURL.href;
$('load-demo').after(recordingLink);
const alignmentPanel=el('section',undefined,'panel');
alignmentPanel.id='recording-alignment';alignmentPanel.style.cssText='margin:16px 0;padding:20px';
const alignmentTitle=el('h2','视频与温度对齐'),alignmentWarning=el('p'),alignmentValues=el('p');
alignmentPanel.append(alignmentTitle,alignmentWarning,alignmentValues);$('data').before(alignmentPanel);
const beforeRecordingUpdate=update;
update=function(){
 beforeRecordingUpdate();
 const a=state.mode==='dataset'&&state.dataset?.alignment;
 alignmentPanel.hidden=!a;
 if(!a)return;
 alignmentWarning.textContent=a.warning;
 const p=sampleAt('temperature_c',state.time);
 alignmentValues.textContent=p?.sample?`最高 ${p.sample.max_c.toFixed(1)} °C · 最低 ${p.sample.min_c.toFixed(1)} °C · 平均 ${p.sample.mean_c.toFixed(1)} °C · 探头 ${p.sample.sensor_c.toFixed(1)} °C · 原始采集时间 ${p.sample.observed_at_local}`:'此时刻没有有效温度记录。';
 $('temp-badge').textContent=p?'实测记录 · 对齐待复核':'无数据';
 $('temp-note').textContent=p?`红外视野最高温 · 最近样本相距 ${p.age.toFixed(3)} 秒 · 对齐待复核`:'温度记录未覆盖当前时刻，或处于采集缺口';
 $('chart-subtitle').textContent='红外视野最高温 · 保留原包时间索引 · 对齐待复核';
};
