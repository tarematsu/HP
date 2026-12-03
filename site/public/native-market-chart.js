(function(){
'use strict';
var API_BASE=window.location.origin+'/api';
var INDEX_API=API_BASE+'/market-index';
var VOLATILITY_API=API_BASE+'/market-volatility';
var OPEN_INTEREST_API=API_BASE+'/market-open-interest';
var TURNOVER_API=API_BASE+'/market-turnover';
var canvas=document.getElementById('market'),ctx=canvas.getContext('2d');
var message=document.getElementById('message'),status=document.getElementById('status');
var detail=document.getElementById('detail');
var currentRange='6mo',deviation=1,selectedDays=30,chartData=null,indexData=null,marketVolData=null,openInterestData=null,turnoverData=null;
var SETTINGS_KEY='nikkei-market-chart-settings-v1';
function readSettings(){
 try{var raw=window.localStorage.getItem(SETTINGS_KEY);if(!raw)return;var saved=JSON.parse(raw);
  if(saved&&['1mo','3mo','6mo','1y','2y','5y','10y'].includes(saved.range))currentRange=saved.range;
  if(saved&&(saved.sigma===1||saved.sigma===2))deviation=saved.sigma;
  if(saved&&[30,90,180].includes(saved.selectedDays))selectedDays=saved.selectedDays;
 }catch(_error){currentRange='6mo';deviation=1;selectedDays=30;}
}
function saveSettings(){
 try{window.localStorage.setItem(SETTINGS_KEY,JSON.stringify({range:currentRange,sigma:deviation,selectedDays:selectedDays}));}catch(_error){}
}
readSettings();
var rangeButtons=Array.from(document.querySelectorAll('[data-range]'));
var sigmaButtons=Array.from(document.querySelectorAll('[data-sigma]'));
var horizonButtons=Array.from(document.querySelectorAll('[data-days]'));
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
function makeDailyCandles(daily){
 return (daily||[]).map(function(item){var date=jstDate(item.time);return {date:date,time:item.time,open:item.open,high:item.high,low:item.low,close:item.close};}).filter(function(bar){return Number.isFinite(bar.close)&&bar.close>0;});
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
 var oiItems=chartData.openInterest?chartData.openInterest.items:[],hasOi=oiItems.length>0;
 ctx.clearRect(0,0,w,h);
 var left=52,right=hasOi?150:56,top=10,mainBottom=h*.55,rsiTop=h*.62,rsiBottom=h*.74,turnoverTop=h*.82,turnoverBottom=h-23,plotW=w-left-right;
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
  var curve=points.map(function(p){var b=selectedBounds(p);return {x:x(p.time),y:y(isUpper?b.upper:b.lower)};});
  var last=curve[curve.length-1];
  function trace(){
   ctx.moveTo(anchorX,anchorY);
   if(curve.length===1)ctx.lineTo(last.x,last.y);
   else{
    for(var i=0;i<curve.length-1;i++){
     var a=curve[i],b=curve[i+1];
     ctx.quadraticCurveTo(a.x,a.y,(a.x+b.x)/2,(a.y+b.y)/2);
    }
    ctx.lineTo(last.x,last.y);
   }
   ctx.lineTo(w-right,last.y);
  }
  ctx.beginPath();trace();ctx.lineTo(w-right,anchorY);ctx.closePath();
  ctx.fillStyle=color;ctx.fill();
  ctx.beginPath();trace();
  ctx.strokeStyle=isUpper?'#60a5fa':'#fb7185';ctx.lineWidth=2;ctx.setLineDash([]);
  ctx.stroke();
  curve.forEach(function(point){ctx.beginPath();ctx.arc(point.x,point.y,2.5,0,Math.PI*2);ctx.fillStyle=isUpper?'#60a5fa':'#fb7185';ctx.fill();});
 }
 ctx.save();ctx.beginPath();ctx.rect(left,top,plotW,mainBottom-top);ctx.clip();
 drawCone('upper');drawCone('lower');
 ctx.setLineDash([4,4]);ctx.strokeStyle='#d6deea';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(anchorX,anchorY);ctx.lineTo(x(points[points.length-1].time),anchorY);ctx.stroke();ctx.setLineDash([]);
 ctx.restore();
 var finalBounds=selectedBounds(points[points.length-1]);
 if(!hasOi){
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
 }else{
  var oiOriginX=w-48,oiMaxWidth=Math.max(20,right-60);
  var visibleOi=oiItems.filter(function(item){return item.strike>=min&&item.strike<=max;});
  var maxAbs=Math.max(1,...visibleOi.map(function(item){return Math.abs(item.netDifference);}));
  ctx.fillStyle='#8293aa';ctx.font='bold 9px Arial';ctx.textAlign='center';ctx.textBaseline='top';
  ctx.fillText('建玉差分',w-right/2,top-1);
  ctx.font='8px Arial';ctx.textAlign='right';ctx.fillText('0',oiOriginX+2,top+11);
  ctx.strokeStyle='#52647b';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(oiOriginX,top+22);ctx.lineTo(oiOriginX,mainBottom);ctx.stroke();
  ctx.save();ctx.beginPath();ctx.rect(w-right+4,top+20,right-8,mainBottom-top-20);ctx.clip();
  var lastLabelY=-Infinity;
  visibleOi.slice().sort(function(a,b){return b.strike-a.strike;}).forEach(function(item){
   var barY=y(item.strike),barWidth=Math.abs(item.netDifference)/maxAbs*oiMaxWidth;
   if(barWidth>0.5){
    ctx.fillStyle=item.netDifference>=0?'#3985c8':'#e58b48';
    ctx.fillRect(oiOriginX-barWidth,barY-2.5,barWidth,5);
   }
   if(barY-lastLabelY>=13){
    ctx.fillStyle='#cbd5e1';ctx.font='8px Arial';ctx.textAlign='right';ctx.textBaseline='middle';
    ctx.fillText(formatPrice(item.strike),w-3,barY);lastLabelY=barY;
   }
  });
  ctx.restore();
 }
 ctx.fillStyle='#8293aa';ctx.textAlign='center';ctx.textBaseline='top';
 var turnoverItems=chartData.turnover&&chartData.turnover.items?chartData.turnover.items:[];
 ctx.strokeStyle='#33465e';ctx.beginPath();ctx.moveTo(left,turnoverTop-7);ctx.lineTo(w-right,turnoverTop-7);ctx.stroke();
 ctx.fillStyle='#9eafc4';ctx.textAlign='left';ctx.textBaseline='top';ctx.font='bold 9px Arial';
 ctx.fillText('東証3市場 売買代金（兆円・直近30営業日）',left+4,turnoverTop-4);
 var visibleTurnover=turnoverItems.filter(function(item){var t=dateTime(item.date)+12*3600;return t>=start&&t<=end;});
 var turnoverMax=Math.max(1,...visibleTurnover.map(function(item){return item.value;}));
 [0,turnoverMax].forEach(function(value){
  var yy=turnoverBottom-(value/turnoverMax)*(turnoverBottom-turnoverTop-15);
  ctx.strokeStyle='#243348';ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(w-right,yy);ctx.stroke();
  ctx.fillStyle='#8293aa';ctx.textAlign='right';ctx.textBaseline='middle';ctx.font='8px Arial';ctx.fillText(value.toFixed(1),left-6,yy);
 });
 var turnoverWidth=Math.max(1,Math.min(7,plotW/Math.max(1,bars.length)*.62));
 visibleTurnover.forEach(function(item){
  var xx=x(dateTime(item.date)+12*3600),barHeight=(item.value/turnoverMax)*(turnoverBottom-turnoverTop-15);
  ctx.fillStyle='#647fa8';ctx.fillRect(xx-turnoverWidth/2,turnoverBottom-barHeight,turnoverWidth,barHeight);
 });
 if(visibleTurnover.length){
  var latestTurnover=visibleTurnover[visibleTurnover.length-1];
  ctx.fillStyle='#dbeafe';ctx.textAlign='right';ctx.textBaseline='top';ctx.font='bold 9px Arial';
  ctx.fillText(latestTurnover.value.toFixed(2)+'兆円',w-right-3,turnoverTop-4);
 }
 ctx.fillStyle='#8293aa';ctx.textAlign='center';ctx.textBaseline='top';
 for(var k=0;k<=5;k++){var tx=start+(end-start)*k/5;ctx.fillText(jstDate(tx),x(tx),turnoverBottom+4);}
 ctx.strokeStyle='#33465e';ctx.beginPath();ctx.moveTo(left,rsiTop-7);ctx.lineTo(w-right,rsiTop-7);ctx.stroke();
 function ry(v){return rsiBottom-(v/100)*(rsiBottom-rsiTop);}
 [30,50,70].forEach(function(v){ctx.strokeStyle=v===50?'#26384d':'#33465e';ctx.setLineDash(v===50?[]:[3,4]);ctx.beginPath();ctx.moveTo(left,ry(v));ctx.lineTo(w-right,ry(v));ctx.stroke();});
 ctx.setLineDash([]);ctx.fillStyle='#8293aa';ctx.textAlign='right';ctx.textBaseline='middle';
 [30,70].forEach(function(v){ctx.fillText(String(v),left-6,ry(v));});
 ctx.strokeStyle='#a78bfa';ctx.lineWidth=1.4;ctx.beginPath();var started=false;
 chartData.rsi.forEach(function(v,i){if(v===null)return;var xx=x(bars[i].time),yy=ry(v);if(!started){ctx.moveTo(xx,yy);started=true;}else ctx.lineTo(xx,yy);});ctx.stroke();
 ctx.fillStyle='#dbeafe';ctx.textAlign='left';ctx.textBaseline='top';ctx.font='bold 11px Arial';
 ctx.fillText('日経平均 '+formatPrice(bars[bars.length-1].close),left+5,top+4);
 ctx.fillStyle='#93c5fd';ctx.fillText('オプションIV '+formatPrice(spot)+' / '+chartData.move.sourceDate,left+5,top+19);
 var latest=points.find(function(point){return point.days===selectedDays;})||points[0],bounds=selectedBounds(latest);
 status.textContent='日経平均 '+formatPrice(bars[bars.length-1].close)+'　／　日経225 VI '+(chartData.move.annualizedVol*100).toFixed(1)+'%　／　'+latest.targetDate+' '+deviation+'σ '+formatPrice(bounds.lower)+'–'+formatPrice(bounds.upper)+(chartData.openInterest?'　／　建玉 '+chartData.openInterest.sourceDate:'　／　建玉データなし')+(chartData.turnover&&chartData.turnover.latest?'　／　東証売買代金 '+chartData.turnover.latest.value.toFixed(2)+'兆円':'　／　売買代金データなし');
}
var rangeDays={'1mo':30,'3mo':90,'6mo':180,'1y':365,'2y':730,'5y':1825,'10y':3650};
function horizonLabel(days){return days===30?'1か月':days===90?'3か月':'6か月';}
function showDetail(point){
 var bounds=selectedBounds(point),move=chartData.move.spot;
 detail.textContent=point.targetDate+'（予測 '+horizonLabel(point.days)+'）  日経225 VI '+(chartData.move.annualizedVol*100).toFixed(1)+'%  予想幅 '+formatPrice(bounds.lower)+' ～ '+formatPrice(bounds.upper)+'（±'+formatPct((bounds.upper/move-1)*100)+'）';
 detail.style.display='block';
}
function render(){
 if(!indexData)return;
 try{
  var allBars=indexData.indexDaily?makeDailyCandles(indexData.indexDaily):makeCandles(indexData.indexHourly||[]);
  if(allBars.length<22)throw new Error('日経平均の価格データが不足しています');
  var moveData=window.NikkeiVolatilityForecast.buildExpectedMove(allBars,180,marketVolData);
  var lastTime=allBars[allBars.length-1].time;
  var cutoff=lastTime-rangeDays[currentRange]*86400;
  var bars=allBars.filter(function(bar){return bar.time>=cutoff;});
  chartData={bars:bars,rsi:calculateRsi(bars),move:moveData,openInterest:openInterestData,turnover:turnoverData,expiries:moveData.expiries.map(function(point){return Object.assign({},point,{time:dateTime(point.targetDate)});})};
  message.style.display='none';draw();
  if(chartData.expiries.length){var selected=chartData.expiries.find(function(point){return point.days===selectedDays;})||chartData.expiries[0];selectedDays=selected.days;horizonButtons.forEach(function(button){button.classList.toggle('active',Number(button.dataset.days)===selectedDays);});showDetail(selected);}
 }catch(error){
  chartData=null;message.style.display='flex';message.textContent='予想変動幅を計算できません。\n'+String(error.message||error);status.textContent='オプション市場の予想変動率を取得できません';
 }
}
async function load(range){
 currentRange=range;saveSettings();rangeButtons.forEach(function(b){b.classList.toggle('active',b.dataset.range===range);});
 detail.style.display='none';
 if(indexData&&indexData.range===range&&marketVolData){render();return;}
 message.style.display='flex';message.textContent='日経平均データを取得しています…';status.textContent='日経平均とオプション市場データを取得しています…';
 try{
  var results=await Promise.all([
   fetch(INDEX_API+'?range='+encodeURIComponent(range)).then(function(response){if(!response.ok)throw new Error('日経平均API HTTP '+response.status);return response.json();}),
   fetch(VOLATILITY_API).then(function(response){if(!response.ok)throw new Error('オプションIV API HTTP '+response.status);return response.json();}),
   fetch(OPEN_INTEREST_API).then(function(response){if(!response.ok)throw new Error('オプション建玉API HTTP '+response.status);return response.json();}).catch(function(){return null;}),
   fetch(TURNOVER_API).then(function(response){if(!response.ok)throw new Error('東証売買代金API HTTP '+response.status);return response.json();}).catch(function(){return null;})
  ]);
  if(!results[0].ok)throw new Error(results[0].error||'日経平均データ取得に失敗');
  if(!results[1].ok)throw new Error(results[1].error||'オプション市場の予想変動率を取得できません');
  indexData=results[0];marketVolData=results[1];openInterestData=results[2]&&results[2].ok?window.NikkeiVolatilityForecast.normalizeOpenInterest(results[2]):null;turnoverData=results[3]&&results[3].ok?results[3]:null;render();
 }catch(error){
  indexData=null;chartData=null;message.style.display='flex';message.textContent='日経平均データを取得できません。\n'+String(error.message||error);status.textContent='日経平均データ取得エラー';
 }
}
rangeButtons.forEach(function(b){b.addEventListener('click',function(){if(currentRange!==b.dataset.range)load(b.dataset.range);});});
horizonButtons.forEach(function(b){b.addEventListener('click',function(){selectedDays=Number(b.dataset.days)||30;saveSettings();horizonButtons.forEach(function(x){x.classList.toggle('active',x===b);});if(chartData){var point=chartData.expiries.find(function(item){return item.days===selectedDays;});if(point){showDetail(point);draw();}}});});
sigmaButtons.forEach(function(b){b.addEventListener('click',function(){deviation=Number(b.dataset.sigma)||1;saveSettings();sigmaButtons.forEach(function(x){x.classList.toggle('active',x===b);});draw();if(chartData&&chartData.expiries.length){var selected=chartData.expiries.find(function(point){return point.days===selectedDays;})||chartData.expiries[0];showDetail(selected);}});});
canvas.addEventListener('click',function(event){
 if(!chartData||!chartData.expiries.length)return;
 var rect=canvas.getBoundingClientRect(),left=52,right=chartData.openInterest?150:56;
 var start=chartData.bars[0].time,end=Math.max(chartData.expiries[chartData.expiries.length-1].time,chartData.bars[chartData.bars.length-1].time+14*86400);
 var time=start+(event.clientX-rect.left-left)/Math.max(1,rect.width-left-right)*(end-start);
 var point=chartData.expiries.reduce(function(best,p){return Math.abs(p.time-time)<Math.abs(best.time-time)?p:best;},chartData.expiries[0]);
 selectedDays=point.days;saveSettings();horizonButtons.forEach(function(button){button.classList.toggle('active',Number(button.dataset.days)===selectedDays);});showDetail(point);draw();
});
sigmaButtons.forEach(function(b){b.classList.toggle('active',Number(b.dataset.sigma)===deviation);});
horizonButtons.forEach(function(b){b.classList.toggle('active',Number(b.dataset.days)===selectedDays);});
if(window.ResizeObserver)new ResizeObserver(draw).observe(document.getElementById('plot'));else window.addEventListener('resize',draw);
load(currentRange);
})();