(function(){
'use strict';
var INDEX_API='https://skrzk.pages.dev/api/market-index';
var canvas=document.getElementById('market'),ctx=canvas.getContext('2d');
var message=document.getElementById('message'),status=document.getElementById('status');
var detail=document.getElementById('detail');
var currentRange='6mo',deviation=1,chartData=null,indexData=null,moveData=null;
var rangeButtons=Array.from(document.querySelectorAll('[data-range]'));
var sigmaButtons=Array.from(document.querySelectorAll('[data-sigma]'));
function jstDate(time){return new Date(time*1000+9*3600000).toISOString().slice(0,10);}
function dateTime(date){return Date.parse(date+'T00:00:00+09:00')/1000;}
function formatPrice(value){return Math.round(value).toLocaleString('ja-JP');}
function formatPct(value){return (value>=0?'+':'')+value.toFixed(1)+'%';}
function makeCandles(hourly){
 var groups=new Map();
 hourly.forEach(function(item){
  var date=jstDate(item.time),hour=new Date(item.time*1000+9*3600000).getUTCHours();
  if(hour<9||hour>15)return;
  var slot=hour<13?9:13,key=date+'-'+slot;
  var time=Date.parse(date+'T00:00:00Z')/1000+(slot-9)*3600;
  var bar=groups.get(key);
  if(!bar){groups.set(key,{date:date,time:time,open:item.open,high:item.high,low:item.low,close:item.close});return;}
  bar.high=Math.max(bar.high,item.high);bar.low=Math.min(bar.low,item.low);bar.close=item.close;
 });
 return Array.from(groups.values()).sort(function(a,b){return a.time-b.time;});
}
function calculateRsi(bars){
 var values=new Array(bars.length).fill(null),period=14;
 if(bars.length<=period)return values;
 var gain=0,loss=0;
 for(var i=1;i<=period;i++){var d=bars[i].close-bars[i-1].close;if(d>0)gain+=d;else loss-=d;}
 var avgGain=gain/period,avgLoss=loss/period;
 values[period]=avgLoss===0?100:100-100/(1+avgGain/avgLoss);
 for(var j=period+1;j<bars.length;j++){
  var delta=bars[j].close-bars[j-1].close;
  avgGain=(avgGain*(period-1)+Math.max(0,delta))/period;
  avgLoss=(avgLoss*(period-1)+Math.max(0,-delta))/period;
  values[j]=avgLoss===0?100:100-100/(1+avgGain/avgLoss);
 }
 return values;
}
function selectedBounds(point){
 return {upper:chartData.move.spot+(point.upper-chartData.move.spot)*deviation,
  lower:chartData.move.spot-(chartData.move.spot-point.lower)*deviation};
}
function draw(){
 if(!chartData)return;
 var rect=canvas.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);
 var width=Math.max(1,Math.floor(rect.width*dpr)),height=Math.max(1,Math.floor(rect.height*dpr));
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
 ctx.setTransform(dpr,0,0,dpr,0,0);
 var w=rect.width,h=rect.height,bars=chartData.bars,points=chartData.expiries,spot=chartData.move.spot;
 ctx.clearRect(0,0,w,h);
 var left=52,right=56,top=10,mainBottom=h*.70,rsiTop=h*.78,rsiBottom=h-24,plotW=w-left-right;
 var start=bars[0].time,end=Math.max(points[points.length-1].time,bars[bars.length-1].time+4*3600);
 end=Math.max(end,bars[bars.length-1].time+14*86400);
 var anchorTime=dateTime(chartData.move.sourceDate)+16*3600;
 function x(t){return left+(t-start)/Math.max(1,end-start)*plotW;}
 var min=Infinity,max=-Infinity;
 bars.forEach(function(b){min=Math.min(min,b.low);max=Math.max(max,b.high);});
 points.forEach(function(p){var b=selectedBounds(p);min=Math.min(min,b.lower);max=Math.max(max,b.upper);});
 min=Math.min(min,spot);max=Math.max(max,spot);
 var pad=Math.max(80,(max-min)*.09);min-=pad;max+=pad;
 function y(v){return top+(max-v)/(max-min)*(mainBottom-top);}
 ctx.font='10px Arial';ctx.textAlign='right';ctx.textBaseline='middle';
 for(var g=0;g<=4;g++){
  var val=min+(max-min)*g/4,yy=y(val);
  ctx.strokeStyle='#243348';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(w-right,yy);ctx.stroke();
  ctx.fillStyle='#8293aa';ctx.fillText(formatPrice(val),left-6,yy);
 }
 var candleW=Math.max(1,Math.min(7,plotW/bars.length*.55));
 bars.forEach(function(b){
  var xx=x(b.time),yo=y(b.open),yc=y(b.close),yh=y(b.high),yl=y(b.low);
  var up=b.close>=b.open;ctx.strokeStyle=up?'#2dd4a4':'#fb7185';ctx.fillStyle=ctx.strokeStyle;
  ctx.beginPath();ctx.moveTo(xx,yh);ctx.lineTo(xx,yl);ctx.stroke();
  ctx.fillRect(xx-candleW/2,Math.min(yo,yc),candleW,Math.max(1,Math.abs(yc-yo)));
 });
 var anchorX=x(anchorTime),anchorY=y(spot);
 function drawCone(side){
  var isUpper=side==='upper',color=isUpper?'rgba(59,130,246,.18)':'rgba(248,113,113,.16)';
  ctx.beginPath();ctx.moveTo(anchorX,anchorY);
  points.forEach(function(p){var b=selectedBounds(p);ctx.lineTo(x(p.time),y(isUpper?b.upper:b.lower));});
  ctx.lineTo(x(points[points.length-1].time),anchorY);ctx.closePath();
  ctx.fillStyle=color;ctx.fill();
  ctx.beginPath();ctx.moveTo(anchorX,anchorY);
  points.forEach(function(p){var b=selectedBounds(p);ctx.lineTo(x(p.time),y(isUpper?b.upper:b.lower));});
  ctx.strokeStyle=isUpper?'#60a5fa':'#fb7185';ctx.lineWidth=2;ctx.setLineDash([]);
  ctx.stroke();
  points.forEach(function(p){var b=selectedBounds(p);ctx.beginPath();ctx.arc(x(p.time),y(isUpper?b.upper:b.lower),2.5,0,Math.PI*2);ctx.fillStyle=isUpper?'#60a5fa':'#fb7185';ctx.fill();});
 }
 ctx.save();ctx.beginPath();ctx.rect(left,top,plotW,mainBottom-top);ctx.clip();
 drawCone('upper');drawCone('lower');
 ctx.setLineDash([4,4]);ctx.strokeStyle='#d6deea';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(anchorX,anchorY);ctx.lineTo(x(points[points.length-1].time),anchorY);ctx.stroke();ctx.setLineDash([]);
 ctx.restore();
 var finalBounds=selectedBounds(points[points.length-1]);
 function priceTag(value,color,offset){
  var tagY=Math.max(top+8,Math.min(mainBottom-8,y(value)+offset));
  ctx.fillStyle=color;ctx.fillRect(w-right+5,tagY-8,48,16);
  ctx.fillStyle='#fff';ctx.font='bold 9px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText(formatPrice(value),w-right+29,tagY);
 }
 var upperTagY=y(finalBounds.upper),lowerTagY=y(finalBounds.lower);
 var tagOffset=Math.abs(upperTagY-lowerTagY)<20?10:0;
 priceTag(finalBounds.upper,'#2563eb',-tagOffset);
 priceTag(finalBounds.lower,'#be123c',tagOffset);
 ctx.fillStyle='#8293aa';ctx.textAlign='center';ctx.textBaseline='top';
 for(var k=0;k<=5;k++){var tx=start+(end-start)*k/5;ctx.fillText(jstDate(tx),x(tx),mainBottom+5);}
 ctx.strokeStyle='#33465e';ctx.beginPath();ctx.moveTo(left,rsiTop-7);ctx.lineTo(w-right,rsiTop-7);ctx.stroke();
 function ry(v){return rsiBottom-(v/100)*(rsiBottom-rsiTop);}
 [30,50,70].forEach(function(v){ctx.strokeStyle=v===50?'#26384d':'#33465e';ctx.setLineDash(v===50?[]:[3,4]);ctx.beginPath();ctx.moveTo(left,ry(v));ctx.lineTo(w-right,ry(v));ctx.stroke();});
 ctx.setLineDash([]);ctx.fillStyle='#8293aa';ctx.textAlign='right';ctx.textBaseline='middle';
 [30,70].forEach(function(v){ctx.fillText(String(v),left-6,ry(v));});
 ctx.strokeStyle='#a78bfa';ctx.lineWidth=1.4;ctx.beginPath();var started=false;
 chartData.rsi.forEach(function(v,i){if(v===null)return;var xx=x(bars[i].time),yy=ry(v);if(!started){ctx.moveTo(xx,yy);started=true;}else ctx.lineTo(xx,yy);});ctx.stroke();
 ctx.fillStyle='#dbeafe';ctx.textAlign='left';ctx.textBaseline='top';ctx.font='bold 11px Arial';
 ctx.fillText('日経平均 '+formatPrice(bars[bars.length-1].close),left+5,top+4);
 ctx.fillStyle='#93c5fd';ctx.fillText('IV基準 '+formatPrice(spot)+' / '+chartData.move.sourceDate,left+5,top+19);
 var latest=points[points.length-1],bounds=selectedBounds(latest);
 status.textContent='日経平均 '+formatPrice(bars[bars.length-1].close)+'　／　IV基準 '+chartData.move.sourceDate+' '+formatPrice(spot)+'　／　'+latest.expiry+' '+deviation+'σ '+formatPrice(bounds.lower)+'–'+formatPrice(bounds.upper);
}
function showDetail(point){
 var bounds=selectedBounds(point),move=chartData.move.spot;
 detail.textContent=point.expiry+'（残 '+point.days+'日）  予想幅 '+formatPrice(bounds.lower)+' ～ '+formatPrice(bounds.upper)+'（±'+formatPct((bounds.upper/move-1)*100)+'）';
 detail.style.display='block';
}
function render(){
 if(!indexData)return;
 if(!moveData){
  chartData=null;message.style.display='flex';message.textContent='JPXオプション情報を取得しています…';status.textContent='オプション市場データを端末内で計算しています…';return;
 }
 try{
  var bars=makeCandles(indexData.indexHourly||[]);
  if(bars.length<20)throw new Error('日経平均の4時間足データが不足しています');
  chartData={bars:bars,rsi:calculateRsi(bars),move:moveData,expiries:moveData.expiries.map(function(p){return Object.assign({},p,{time:dateTime(p.expiry)});})};
  message.style.display='none';draw();
  if(chartData.expiries.length)showDetail(chartData.expiries[chartData.expiries.length-1]);
 }catch(error){
  chartData=null;message.style.display='flex';message.textContent='予想変動幅を表示できません。\\n'+String(error.message||error);status.textContent='データ取得エラー（推計値での代用はしていません）';
 }
}
function onNativeMessage(event){
 var data=event&&event.data;
 if(!data||typeof data!=='object')return;
 if(data.type==='jpx-options-csv'){
  try{
   moveData=window.NikkeiOptionsExpectedMove.buildExpectedMove(data.csv,data.sourceDate,30);
   render();
  }catch(error){
   moveData=null;chartData=null;message.style.display='flex';
   message.textContent='JPXオプション情報を解析できません。\\n'+String(error.message||error);
   status.textContent='JPX日次データの解析エラー';
  }
 }else if(data.type==='jpx-options-error'){
  moveData=null;chartData=null;message.style.display='flex';
  message.textContent='JPXオプション情報を取得できません。\\n'+String(data.message||'通信エラー');
  status.textContent='オプションIVデータなし（推計値での代用はしていません）';
 }
}
if(window.chrome&&window.chrome.webview)window.chrome.webview.addEventListener('message',onNativeMessage);
async function load(range){
 currentRange=range;rangeButtons.forEach(function(b){b.classList.toggle('active',b.dataset.range===range);});
 message.style.display='flex';message.textContent='日経平均とJPXオプション情報を取得しています…';status.textContent='日経平均データを取得しています…';detail.style.display='none';
 try{
  var response=await fetch(INDEX_API+'?range='+encodeURIComponent(range));
  if(!response.ok)throw new Error('日経平均API HTTP '+response.status);
  var result=await response.json();
  if(!result.ok)throw new Error(result.error||'日経平均データ取得に失敗');
  indexData=result;
  render();
 }catch(error){
  indexData=null;chartData=null;message.style.display='flex';message.textContent='日経平均データを取得できません。\\n'+String(error.message||error);status.textContent='日経平均データ取得エラー';
 }
}
rangeButtons.forEach(function(b){b.classList.toggle('active',b.dataset.range===range);});
 message.style.display='flex';message.textContent='日経平均とオプションIVを取得しています…';status.textContent='市場データを取得しています…';detail.style.display='none';
 try{
  var responses=await Promise.all([
   fetch(INDEX_API+'?range='+encodeURIComponent(range)),
   fetch(MOVE_API+'?horizon=30')
  ]);
  if(!responses[0].ok)throw new Error('日経平均API HTTP '+responses[0].status);
  if(!responses[1].ok)throw new Error('オプションIV API HTTP '+responses[1].status);
  var results=await Promise.all([responses[0].json(),responses[1].json()]);
  if(!results[0].ok)throw new Error(results[0].error||'日経平均データ取得に失敗');
  if(!results[1].ok)throw new Error(results[1].error||'オプションIV取得に失敗');
  var bars=makeCandles(results[0].indexHourly||[]);
  if(bars.length<20)throw new Error('日経平均の4時間足データが不足しています');
  chartData={bars:bars,rsi:calculateRsi(bars),move:results[1],expiries:results[1].expiries.map(function(p){return Object.assign({},p,{time:dateTime(p.expiry)});})};
  message.style.display='none';draw();
  if(chartData.expiries.length)showDetail(chartData.expiries[chartData.expiries.length-1]);
 }catch(error){
  chartData=null;message.style.display='flex';message.textContent='予想変動幅を表示できません。\\n'+String(error.message||error);status.textContent='データ取得エラー（推計値での代用はしていません）';
 }
}
rangeButtons.forEach(function(b){b.addEventListener('click',function(){if(currentRange!==b.dataset.range)load(b.dataset.range);});});
sigmaButtons.forEach(function(b){b.addEventListener('click',function(){deviation=Number(b.dataset.sigma)||1;sigmaButtons.forEach(function(x){x.classList.toggle('active',x===b);});draw();if(chartData&&chartData.expiries.length)showDetail(chartData.expiries[chartData.expiries.length-1]);});});
canvas.addEventListener('click',function(event){
 if(!chartData||!chartData.expiries.length)return;
 var rect=canvas.getBoundingClientRect(),left=52,right=56;
 var start=chartData.bars[0].time,end=Math.max(chartData.expiries[chartData.expiries.length-1].time,chartData.bars[chartData.bars.length-1].time+14*86400);
 var time=start+(event.clientX-rect.left-left)/Math.max(1,rect.width-left-right)*(end-start);
 var point=chartData.expiries.reduce(function(best,p){return Math.abs(p.time-time)<Math.abs(best.time-time)?p:best;},chartData.expiries[0]);
 showDetail(point);
});
if(window.ResizeObserver)new ResizeObserver(draw).observe(document.getElementById('plot'));else window.addEventListener('resize',draw);
load(currentRange);
})();