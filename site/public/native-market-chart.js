(function(){
'use strict';
var API='https://skrzk.pages.dev/api/market-43bull';
var canvas=document.getElementById('market'),ctx=canvas.getContext('2d');
var message=document.getElementById('message'),status=document.getElementById('status');
var currentRange='6mo',payload=null,renderData=null;
var buttons=Array.from(document.querySelectorAll('[data-range]'));
function jstDate(time){return new Date(time*1000+9*3600000).toISOString().slice(0,10);}
function formatPct(value){var pct=value-100;return (pct>=0?'+':'')+pct.toFixed(1)+'%';}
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
function prepare(data){
 var bars=makeCandles(data.indexHourly||[]),fund=data.fundNav||[];
 var fundMap=new Map(fund.map(function(x){return [x.date,x.nav];}));
 var commonDate=bars.find(function(x){return fundMap.has(x.date);});
 if(!commonDate)throw new Error('日経平均と4.3倍ブルの共通期間がありません');
 bars=bars.filter(function(x){return x.date>=commonDate.date;});
 var dayLast=new Map();
 bars.forEach(function(x){dayLast.set(x.date,x);});
 var baseIndex=dayLast.get(commonDate.date).close,baseFund=fundMap.get(commonDate.date);
 if(!(baseIndex>0&&baseFund>0))throw new Error('比較基準値を取得できません');
 bars=bars.map(function(x){return Object.assign({},x,{open:x.open/baseIndex*100,high:x.high/baseIndex*100,low:x.low/baseIndex*100,close:x.close/baseIndex*100});});
 var fundPoints=fund.filter(function(x){return dayLast.has(x.date)&&x.date>=commonDate.date;}).map(function(x){
  return {time:Date.parse(x.date+'T00:00:00Z')/1000+23400,value:x.nav/baseFund*100,date:x.date};
 });
 if(bars.length<20||fundPoints.length<10)throw new Error('比較データが不足しています');
 return {bars:bars,fundPoints:fundPoints,rsi:calculateRsi(bars),commonDate:commonDate.date};
}
function draw(){
 if(!renderData)return;
 var rect=canvas.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);
 var width=Math.max(1,Math.floor(rect.width*dpr)),height=Math.max(1,Math.floor(rect.height*dpr));
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
 ctx.setTransform(dpr,0,0,dpr,0,0);
 var w=rect.width,h=rect.height,bars=renderData.bars,points=renderData.fundPoints;
 ctx.clearRect(0,0,w,h);
 var left=42,right=10,top=9,mainBottom=h*.69,rsiTop=h*.77,rsiBottom=h-23;
 var plotW=w-left-right;
 var min=Infinity,max=-Infinity;
 bars.forEach(function(b){min=Math.min(min,b.low);max=Math.max(max,b.high);});
 points.forEach(function(p){min=Math.min(min,p.value);max=Math.max(max,p.value);});
 var pad=Math.max(1,(max-min)*.08);min-=pad;max+=pad;
 var start=bars[0].time,end=bars[bars.length-1].time+3*3600;
 function x(t){return left+(t-start)/Math.max(1,end-start)*plotW;}
 function y(v){return top+(max-v)/(max-min)*(mainBottom-top);}
 ctx.font='10px Arial';ctx.textAlign='right';ctx.textBaseline='middle';
 for(var g=0;g<=4;g++){
  var val=min+(max-min)*g/4,yy=y(val);
  ctx.strokeStyle='#243348';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(w-right,yy);ctx.stroke();
  ctx.fillStyle='#8293aa';ctx.fillText(val.toFixed(0),left-6,yy);
 }
 var candleW=Math.max(2,Math.min(7,plotW/bars.length*.55));
 bars.forEach(function(b){
  var xx=x(b.time),yo=y(b.open),yc=y(b.close),yh=y(b.high),yl=y(b.low);
  var up=b.close>=b.open;ctx.strokeStyle=up?'#2dd4a4':'#fb7185';ctx.fillStyle=ctx.strokeStyle;
  ctx.beginPath();ctx.moveTo(xx,yh);ctx.lineTo(xx,yl);ctx.stroke();
  var body=Math.max(1,Math.abs(yc-yo));ctx.fillRect(xx-candleW/2,Math.min(yo,yc),candleW,body);
 });
 ctx.strokeStyle='#fbbf24';ctx.lineWidth=2;ctx.beginPath();
 points.forEach(function(p,i){var xx=x(p.time),yy=y(p.value);if(i===0)ctx.moveTo(xx,yy);else ctx.lineTo(xx,yy);});
 ctx.stroke();
 ctx.fillStyle='#8293aa';ctx.textAlign='center';ctx.textBaseline='top';
 for(var k=0;k<=4;k++){var tx=start+(end-start)*k/4;ctx.fillText(jstDate(tx),x(tx),mainBottom+5);}
 ctx.strokeStyle='#33465e';ctx.beginPath();ctx.moveTo(left,rsiTop-7);ctx.lineTo(w-right,rsiTop-7);ctx.stroke();
 function ry(v){return rsiBottom-(v/100)*(rsiBottom-rsiTop);}
 [30,50,70].forEach(function(v){ctx.strokeStyle=v===50?'#26384d':'#33465e';ctx.setLineDash(v===50?[]:[3,4]);ctx.beginPath();ctx.moveTo(left,ry(v));ctx.lineTo(w-right,ry(v));ctx.stroke();});
 ctx.setLineDash([]);ctx.fillStyle='#8293aa';ctx.textAlign='right';ctx.textBaseline='middle';
 [30,70].forEach(function(v){ctx.fillText(String(v),left-6,ry(v));});
 ctx.strokeStyle='#a78bfa';ctx.lineWidth=1.4;ctx.beginPath();var started=false;
 renderData.rsi.forEach(function(v,i){if(v===null)return;var xx=x(bars[i].time),yy=ry(v);if(!started){ctx.moveTo(xx,yy);started=true;}else ctx.lineTo(xx,yy);});
 ctx.stroke();
 var lastIndex=bars[bars.length-1].close,lastFund=points[points.length-1];
 status.textContent='日経平均 '+formatPct(lastIndex)+'　／　4.3ブル '+formatPct(lastFund.value)+'　／　基準日 '+renderData.commonDate+'　／　基準価額 '+lastFund.date;
}
async function load(range){
 currentRange=range;buttons.forEach(function(b){b.classList.toggle('active',b.dataset.range===range);});
 message.style.display='flex';message.textContent='データを取得しています…';status.textContent='楽天証券・日経平均のデータを取得しています…';
 try{
  var response=await fetch(API+'?range='+encodeURIComponent(range),{cache:'no-store'});
  if(!response.ok)throw new Error('データAPI HTTP '+response.status);
  payload=await response.json();if(!payload.ok)throw new Error(payload.error||'データ取得に失敗しました');
  renderData=prepare(payload);message.style.display='none';draw();
 }catch(error){renderData=null;message.style.display='flex';message.textContent='チャートを読み込めません。\\n'+String(error.message||error);status.textContent='データ取得エラー';}
}
buttons.forEach(function(b){b.addEventListener('click',function(){if(currentRange!==b.dataset.range)load(b.dataset.range);});});
if(window.ResizeObserver)new ResizeObserver(draw).observe(document.getElementById('plot'));else window.addEventListener('resize',draw);
load(currentRange);
})();
