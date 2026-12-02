// Native WebView2 media host lifecycle, navigation and playback watchdogs.
class NativeMediaPanelHost final {
 public:
  explicit NativeMediaPanelHost(const fs::path& dataDir)
      : userDataFolder_(dataDir / L"webview2-youtube-mv"),
        alive_(std::make_shared<std::atomic<bool>>(true)) {
    chartMode_ = gNativeMediaChartMode;
  }

  void Attach(HWND hwnd) noexcept { hostWindow_ = hwnd; }

  bool IsChartMode() const noexcept { return chartMode_; }

  void SetChartMode(bool enabled) noexcept {
    if (chartMode_ == enabled) return;
    chartMode_ = enabled;
    if (!webview_) return;
    StopYoutubeMonitors();
    StopTverPlaybackMonitor();
    StopNavigationRetry();
    startupXActive_ = false;
    if (hostWindow_ && IsWindow(hostWindow_)) KillTimer(hostWindow_, kNativeMediaPhaseTimer);
    if (chartMode_) {
      NavigateChart();
    } else {
      phase_ = Phase::YouTube;
      NavigateCurrentPhase();
      ArmPhaseTimer();
    }
  }

  void ApplyPowerSavingMode() noexcept {
    if (!phaseStarted_) return;
    // Power-saving transitions only reconcile the existing phase timer.
    // Startup X is not gated by power mode or the current local time.
    OnTimer(kNativeMediaPhaseTimer);
  }

  void SetMuted(bool muted) noexcept {
    muted_ = muted;
    if (!webview_) return;
    ComPtr<ICoreWebView2_8> audio;
    if (SUCCEEDED(webview_.As(&audio)) && audio) {
      audio->put_IsMuted(muted ? TRUE : FALSE);
    }
  }

  void Start() noexcept {
    if (!hostWindow_ || !IsWindow(hostWindow_)) return;
    const auto alive = alive_;
    try {
      SharedWebViewEnvironment::Instance().Acquire(
          userDataFolder_, false, false,
          [this, alive](HRESULT result, ICoreWebView2Environment* environment) {
            if (!alive->load(std::memory_order_acquire) || FAILED(result) ||
                !environment || !hostWindow_ || !IsWindow(hostWindow_)) {
              Fail();
              return;
            }
            environment_ = environment;
            phase_ = Phase::YouTube;
            startupXActive_ = !IsErrorDialogRestartLaunch();
            if (!chartMode_) startupXActive_ = false;
            CreateControllerForCurrentPhase();
            if (!chartMode_) ArmPhaseTimer();
          });
    } catch (...) {
      Fail();
    }
  }

  void Resize() noexcept {
    if (!controller_ || !hostWindow_ || !IsWindow(hostWindow_)) return;
    RECT client{};
    if (!GetClientRect(hostWindow_, &client)) return;
    const LONG width = client.right - client.left;
    const LONG height = client.bottom - client.top;
    if (width <= 0 || height <= 0) return;

    // Power-saving monitor routing may clip the host HWND to 1x1. Keep the
    // WebView viewport at its normal video size so responsive page layout and
    // DOM coordinates remain stable while the surface is behind the dashboard.
    if (width <= 1 || height <= 1) {
      HWND parent = GetParent(hostWindow_);
      RECT parentClient{};
      if (parent && IsWindow(parent) && GetClientRect(parent, &parentClient) &&
          parentClient.right > parentClient.left &&
          parentClient.bottom > parentClient.top) {
        LONG videoTop = parentClient.top;
        HWND status = FindWindowExW(
            parent, nullptr, L"HomePanelNativeSpotifyStatus", nullptr);
        if (status && IsWindow(status)) {
          RECT statusBounds{};
          if (GetWindowRect(status, &statusBounds) &&
              MapWindowPoints(nullptr, parent,
                              reinterpret_cast<POINT*>(&statusBounds), 2)) {
            videoTop = std::clamp<LONG>(
                statusBounds.bottom, parentClient.top, parentClient.bottom - 1);
          }
        }
        client = RECT{
            0,
            0,
            std::max<LONG>(1, parentClient.right - parentClient.left),
            std::max<LONG>(1, parentClient.bottom - videoTop)};
      }
    }
    // Windows can send repeated WM_SIZE events for the same effective WebView
    // viewport (notably when the host is clipped to 1x1). Avoid repeatedly
    // invoking the cross-process controller layout path for identical bounds.
    if (hasAppliedControllerBounds_ &&
        EqualRect(&lastAppliedControllerBounds_, &client)) return;
    if (SUCCEEDED(controller_->put_Bounds(client))) {
      lastAppliedControllerBounds_ = client;
      hasAppliedControllerBounds_ = true;
    } else {
      // Do not trust even the previous rectangle after a failed controller
      // update: the COM implementation may have changed its internal bounds.
      hasAppliedControllerBounds_ = false;
    }
  }

  bool OnTimer(UINT_PTR timerId) noexcept {
    if (chartMode_) {
      if (timerId == kNativeMediaNavigationRetryTimer) {
        StopNavigationRetry();
        NavigateChart();
      }
      return timerId == kNativeMediaPhaseTimer ||
          timerId == kNativeMediaNavigationRetryTimer ||
          timerId == kNativeMediaYoutubeWatchdogTimer ||
          timerId == kNativeMediaTverWatchdogTimer;
    }
    if (timerId == kNativeMediaPhaseTimer) {
      const UINT duration = startupXActive_ ? kNativeMediaStartupXPhaseMs : kNativeMediaPhaseMs;
      if (phaseStarted_ && GetTickCount64() - phaseStartedAt_ < duration) {
        ArmPhaseTimer(false);
        return true;
      }
      if (startupXActive_) {
        startupXActive_ = false;
        StopNavigationRetry();
        NavigateCurrentPhase();
        ArmPhaseTimer();
        return true;
      }
      phase_ == Phase::YouTube ? SwitchToTver() : SwitchToYouTube();
      return true;
    }
    if (startupXActive_ && (timerId == kNativeMediaYoutubeWatchdogTimer ||
                            timerId == kNativeMediaTverWatchdogTimer)) return true;
    if (timerId == kNativeMediaNavigationRetryTimer) {
      StopNavigationRetry();
      NavigateCurrentPhase();
      return true;
    }
    if (timerId == kNativeMediaYoutubeWatchdogTimer) {
      ProbeYoutubeWatchdog();
      return true;
    }
    if (timerId == kNativeMediaTverWatchdogTimer) {
      ProbeTverWatchdog();
      return true;
    }
    return false;
  }

  void Paint() noexcept {
    PAINTSTRUCT paint{};
    HDC dc = BeginPaint(hostWindow_, &paint);
    if (!dc) return;
    RECT client{};
    GetClientRect(hostWindow_, &client);
    FillRect(dc, &client, static_cast<HBRUSH>(GetStockObject(BLACK_BRUSH)));
    if (failed_) {
      SetBkMode(dc, TRANSPARENT);
      SetTextColor(dc, RGB(220, 225, 232));
      DrawTextW(dc, L"動画を読み込めません", -1, &client,
                DT_CENTER | DT_SINGLELINE | DT_VCENTER | DT_NOPREFIX);
    }
    EndPaint(hostWindow_, &paint);
  }

  void Shutdown() noexcept {
    alive_->store(false, std::memory_order_release);
    NativeMediaTverEndQueuePhase();
    StopYoutubeMonitors();
    StopTverPlaybackMonitor();
    StopNavigationRetry();
    if (hostWindow_ && IsWindow(hostWindow_)) {
      KillTimer(hostWindow_, kNativeMediaPhaseTimer);
    }
    CloseController();
    environment_.Reset();
    hostWindow_ = nullptr;
  }

 private:
  enum class Phase { YouTube, Tver };
  enum class RecoveryState { Healthy, Suspect, Recovering, Reloading };

  static constexpr ULONGLONG kYoutubeWatchdogTimeoutMs = 5ULL * 1000ULL;
  static constexpr ULONGLONG kTverWatchdogTimeoutMs = 5ULL * 1000ULL;
  static constexpr UINT kNavigationRetryMaxMs = 30U * 1000U;
  static constexpr UINT kTverWatchdogHealthyMs = 60U * 1000U;
  static constexpr UINT kTverWatchdogRecoveryMs = 5U * 1000U;
  static constexpr ULONG kMediaTimerToleranceMs = 100;

  UINT_PTR ArmTimer(UINT_PTR timerId, UINT intervalMs) noexcept {
    if (!hostWindow_ || !IsWindow(hostWindow_)) return 0;
    if (timerId == kNativeMediaTverWatchdogTimer) {
      return ArmNativeMediaTrustedWakeTimer(
          hostWindow_, webview_.Get(), controller_.Get(), timerId, intervalMs);
    }
    // Phase switches and healthy YouTube watchdogs do not require sub-100ms
    // precision. Allow the OS to merge their wakes with existing timers.
    // Leave startup/recovery retry timers exact, and retain the SetTimer
    // fallback on systems where coalescing is unavailable.
    if (intervalMs >= 5'000 &&
        (timerId == kNativeMediaPhaseTimer ||
         timerId == kNativeMediaYoutubeWatchdogTimer)) {
      const UINT_PTR coalesced = SetCoalescableTimer(
          hostWindow_, timerId, intervalMs, nullptr, kMediaTimerToleranceMs);
      if (coalesced) return coalesced;
    }
    return ::SetTimer(hostWindow_, timerId, intervalMs, nullptr);
  }

  HRESULT ExecutePolicyScript(
      ICoreWebView2* view, const wchar_t* script,
      ICoreWebView2ExecuteScriptCompletedHandler* handler) noexcept {
    if (!view) return E_POINTER;
    return ExecuteNativeMediaPolicyScript(
        view, hostWindow_, alive_, script, handler);
  }

  UINT DispatchTrustedInput(
      UINT count, LPINPUT inputs, int inputSize) noexcept {
    return NativeMediaDispatchTrustedInput(
        phase_ == Phase::Tver, webview_.Get(), controller_.Get(), hostWindow_,
        count, inputs, inputSize);
  }

  const wchar_t* CurrentProfileName() const noexcept {
    return kNativeMediaProfile;
  }

  void SetRecoveryState(RecoveryState state, UINT cooldownMs = 0) noexcept {
    recoveryState_ = state;
    recoveryNotBeforeTick_ = 0;
    if (state != RecoveryState::Recovering || cooldownMs == 0) return;
    ULONGLONG now = GetTickCount64();
    if (now == 0) now = 1;
    recoveryNotBeforeTick_ = now + cooldownMs;
  }

  bool RecoveryCoolingDown(ULONGLONG now) const noexcept {
    return recoveryState_ == RecoveryState::Recovering &&
           recoveryNotBeforeTick_ != 0 && now < recoveryNotBeforeTick_;
  }

  void ResetNavigationRetryBackoff() noexcept {
    navigationRetryMs_ = kNativeMediaNavigationRetryMs;
  }

  void CloseController() noexcept {
    ++controllerGeneration_;
    controllerCreating_ = false;
    if (webview_) {
      if (navigationCompletedToken_.value != 0) {
        webview_->remove_NavigationCompleted(navigationCompletedToken_);
      }
      if (newWindowToken_.value != 0) {
        webview_->remove_NewWindowRequested(newWindowToken_);
      }
    }
    navigationCompletedToken_ = {};
    newWindowToken_ = {};
    webview_.Reset();
    if (controller_) controller_->Close();
    controller_.Reset();
    hasAppliedControllerBounds_ = false;
  }

  void CreateControllerForCurrentPhase() noexcept {
    if (!environment_ || controller_ || controllerCreating_ ||
        !hostWindow_ || !IsWindow(hostWindow_)) {
      return;
    }
    controllerCreating_ = true;
    const Phase requestedPhase = phase_;
    const uint64_t generation = ++controllerGeneration_;
    const auto alive = alive_;
    try {
      ComPtr<ICoreWebView2Environment10> environment10;
      if (FAILED(environment_->QueryInterface(IID_PPV_ARGS(&environment10))) ||
          !environment10) {
        controllerCreating_ = false;
        ScheduleNavigationRetry();
        return;
      }
      ComPtr<ICoreWebView2ControllerOptions> options;
      if (FAILED(environment10->CreateCoreWebView2ControllerOptions(&options)) ||
          !options ||
          FAILED(options->put_ProfileName(CurrentProfileName())) ||
          FAILED(options->put_IsInPrivateModeEnabled(FALSE))) {
        controllerCreating_ = false;
        ScheduleNavigationRetry();
        return;
      }

      const auto ready =
          Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
              [this, alive, requestedPhase, generation](
                  HRESULT controllerResult,
                  ICoreWebView2Controller* controller) -> HRESULT {
                if (!alive->load(std::memory_order_acquire) ||
                    generation != controllerGeneration_ ||
                    requestedPhase != phase_) {
                  if (controller) controller->Close();
                  return S_OK;
                }
                controllerCreating_ = false;
                if (FAILED(controllerResult) || !controller) {
                  if (controller) controller->Close();
                  ScheduleNavigationRetry();
                  return S_OK;
                }
                controller_ = controller;
                hasAppliedControllerBounds_ = false;
                controller_->get_CoreWebView2(&webview_);
                if (!webview_) {
                  controller_->Close();
                  controller_.Reset();
                  ScheduleNavigationRetry();
                  return S_OK;
                }
                Configure();
                return S_OK;
              });
      if (FAILED(environment10->CreateCoreWebView2ControllerWithOptions(
              hostWindow_, options.Get(), ready.Get()))) {
        controllerCreating_ = false;
        ScheduleNavigationRetry();
      }
    } catch (...) {
      controllerCreating_ = false;
      ScheduleNavigationRetry();
    }
  }

  void Configure() noexcept {
    try {
      SetMuted(muted_);
      ComPtr<ICoreWebView2Controller2> controller2;
      if (SUCCEEDED(controller_.As(&controller2)) && controller2) {
        COREWEBVIEW2_COLOR background{255, 0, 0, 0};
        controller2->put_DefaultBackgroundColor(background);
      }
      ApplyMediaWebViewFeaturePolicy(
          controller_.Get(), webview_.Get(), false);

      const auto alive = alive_;
      webview_->add_NewWindowRequested(
          Callback<ICoreWebView2NewWindowRequestedEventHandler>(
              [](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args)
                  -> HRESULT {
                if (args) args->put_Handled(TRUE);
                return S_OK;
              }).Get(),
          &newWindowToken_);

      webview_->AddScriptToExecuteOnDocumentCreated(
          kNativeMediaYoutubeCleanPlayerScript, nullptr);
      // Install the full YouTube runtime once per document. The native
      // watchdog then uses only a compact cached-function invocation.
      webview_->AddScriptToExecuteOnDocumentCreated(
          kNativeMediaYoutubeControlRecoveryScript, nullptr);
      webview_->AddScriptToExecuteOnDocumentCreated(
          kNativeMediaCursorSuppressionScript, nullptr);

      webview_->add_NavigationCompleted(
          Callback<ICoreWebView2NavigationCompletedEventHandler>(
              [this, alive](ICoreWebView2*,
                            ICoreWebView2NavigationCompletedEventArgs* args)
                  -> HRESULT {
                if (!alive->load(std::memory_order_acquire) || !args) return S_OK;
                BOOL succeeded = FALSE;
                if (FAILED(args->get_IsSuccess(&succeeded)) || !succeeded) {
                  if (chartMode_) {
                    ScheduleNavigationRetry();
                    return S_OK;
                  }
                  SetRecoveryState(RecoveryState::Suspect);
                  StopYoutubeMonitors();
                  StopTverPlaybackMonitor();
                  ScheduleNavigationRetry();
                  return S_OK;
                }
                failed_ = false;
                StopNavigationRetry();
                if (chartMode_) {
                  SetRecoveryState(RecoveryState::Healthy);
                  return S_OK;
                }
                ResetNavigationRetryBackoff();
                SetRecoveryState(RecoveryState::Healthy);
                if (phase_ == Phase::YouTube) {
                  ExecutePolicyScript(
                      webview_.Get(), kNativeMediaYoutubeCleanPlayerScript, nullptr);
                }
                if (phase_ == Phase::Tver && IsTverPage()) {
                  StopYoutubeMonitors();
                  // BeginTverPlaybackMonitor immediately runs the same TVer
                  // policy. Do not inject a second copy on navigation.
                  BeginTverPlaybackMonitor();
                } else if (phase_ == Phase::YouTube && IsYoutubePlaylistPage()) {
                  StopTverPlaybackMonitor();
                  StopYoutubePlaybackMonitors();
                  BeginYoutubePlaylistFallback();
                } else if (phase_ == Phase::YouTube && IsYoutubeWatchPage()) {
                  StopTverPlaybackMonitor();
                  BeginYoutubePlaybackMonitors();
                } else {
                  StopYoutubeMonitors();
                  StopTverPlaybackMonitor();
                }
                return S_OK;
              }).Get(),
          &navigationCompletedToken_);

      Resize();
      controller_->put_IsVisible(TRUE);
      ComPtr<ICoreWebView2> startupView = webview_;
      const uint64_t generation = controllerGeneration_;
      ResetWebViewStartupCaches(
          startupView.Get(),
          [this, alive, startupView, generation](HRESULT) {
            if (!alive->load(std::memory_order_acquire) ||
                generation != controllerGeneration_ ||
                webview_.Get() != startupView.Get()) {
              return;
            }
            if (chartMode_) NavigateChart();
            else NavigateCurrentPhase();
          });
    } catch (...) {
      Fail();
    }
  }

  void ArmPhaseTimer(bool reset = true) noexcept {
    if (chartMode_ || !hostWindow_ || !IsWindow(hostWindow_)) return;
    const ULONGLONG now = GetTickCount64();
    if (reset) {
      phaseStartedAt_ = now;
      phaseStarted_ = true;
    }
    const ULONGLONG elapsed = now - phaseStartedAt_;
    const UINT duration = startupXActive_ ? kNativeMediaStartupXPhaseMs : kNativeMediaPhaseMs;
    KillTimer(hostWindow_, kNativeMediaPhaseTimer);
    const UINT remaining = elapsed < duration
        ? static_cast<UINT>(duration - elapsed) : 1U;
    if (ArmTimer(kNativeMediaPhaseTimer, remaining) == 0) Fail();
  }

  void SwitchToYouTube() noexcept {
    phase_ = Phase::YouTube;
    NativeMediaTverEndQueuePhase();
    failed_ = false;
    StopYoutubeMonitors();
    StopTverPlaybackMonitor();
    StopNavigationRetry();
    ResetNavigationRetryBackoff();
    SetRecoveryState(RecoveryState::Suspect);
    NavigateCurrentPhase();
    ArmPhaseTimer();
  }

  void SwitchToTver() noexcept {
    phase_ = Phase::Tver;
    failed_ = false;
    StopYoutubeMonitors();
    StopTverPlaybackMonitor();
    StopNavigationRetry();
    ResetNavigationRetryBackoff();
    SetRecoveryState(RecoveryState::Suspect);
    NativeMediaTverBeginQueuePhase(hostWindow_, alive_);
    NavigateCurrentPhase();
    ArmPhaseTimer();
  }

  void NavigateChart() noexcept {
    if (!webview_) {
      CreateControllerForCurrentPhase();
      ScheduleNavigationRetry();
      return;
    }
    static constexpr wchar_t kChartHtml[] = LR"HTML(<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}html,body,#chart{width:100%;height:100%;margin:0;background:#080d16;color:#e5edf7;overflow:hidden;font-family:Arial,"Yu Gothic UI",sans-serif}
#chart{display:flex;flex-direction:column;padding:8px 10px 5px;gap:5px}
header{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:27px;flex-wrap:wrap}
#title{font-size:13px;font-weight:700;white-space:nowrap}
#ranges{display:flex;gap:4px}
button{background:#182538;color:#b9c7d9;border:1px solid #31445e;border-radius:4px;padding:4px 8px;font-size:11px}
button.active{background:#245b78;color:#fff;border-color:#4b9cc0}
#status{font-size:11px;color:#9eafc4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#plot{flex:1;min-height:0;position:relative}
canvas{width:100%;height:100%;display:block}
#message{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;color:#c4cfdd;font-size:13px;padding:16px;pointer-events:none}
footer{font-size:10px;line-height:1.35;color:#8293aa;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
</style></head><body>
<div id="chart">
<header><div id="title">日経平均 4時間足 × 楽天日本株4.3倍ブル</div>
<div id="ranges"><button data-range="1mo">1か月</button><button data-range="3mo">3か月</button><button data-range="6mo" class="active">6か月</button></div></header>
<div id="status">データを取得しています…</div>
<div id="plot"><canvas id="market"></canvas><div id="message">市場データを取得しています…</div></div>
<footer><span>基準日=100　ローソク足:日経平均／黄線:4.3ブル／紫線:RSI</span><span>楽天証券公式NAV（日足）／Yahoo Finance 1時間足→4時間足</span></footer>
</div>
<script>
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
</script></body></html>)HTML";
    StopNavigationRetry();
    if (FAILED(webview_->NavigateToString(kChartHtml))) ScheduleNavigationRetry();
  }

  void NavigateCurrentPhase() noexcept {
    if (chartMode_) {
      NavigateChart();
      return;
    }
    if (!webview_) {
      CreateControllerForCurrentPhase();
      ScheduleNavigationRetry();
      return;
    }
    if (startupXActive_) {
      if (FAILED(webview_->Navigate(kNativeMediaStartupXUrl))) ScheduleNavigationRetry();
      return;
    }
    if (phase_ == Phase::YouTube) {
      if (FAILED(webview_->Navigate(kNativeMediaYoutubeUrl))) {
        ScheduleNavigationRetry();
      }
      return;
    }

    const std::wstring url =
        NativeMediaTverCurrentEpisodeUrl(hostWindow_, alive_);
    if (url.empty()) {
      ScheduleNavigationRetry();
      return;
    }
    if (FAILED(webview_->Navigate(url.c_str()))) {
      ScheduleNavigationRetry();
      return;
    }
    NativeMediaTverMarkNavigationStarted(url);
    if (hostWindow_ && IsWindow(hostWindow_)) {
      ArmTimer(kNativeMediaTverWatchdogTimer, kTverWatchdogRecoveryMs);
    }
  }

  void ReloadYoutubePlaylist() noexcept {
    if (phase_ != Phase::YouTube || !webview_) return;
    SetRecoveryState(RecoveryState::Reloading);
    StopYoutubeMonitors();
    if (FAILED(webview_->Navigate(kNativeMediaYoutubeUrl))) {
      ScheduleNavigationRetry();
    }
  }

  bool IsYoutubePlaylistPage() noexcept {
    return SourceContains(L"youtube.com/playlist", L"list=PLMWqSdpIVl30");
  }

  bool IsYoutubeWatchPage() noexcept {
    return SourceContains(L"youtube.com/watch", L"list=PLMWqSdpIVl30");
  }

  bool IsTverPage() noexcept { return SourceContains(L"tver.jp/"); }

  bool SourceContains(std::wstring_view needle,
                      std::wstring_view required = {}) noexcept {
    if (!webview_) return false;
    LPWSTR source = nullptr;
    const HRESULT result = webview_->get_Source(&source);
    if (FAILED(result) || !source) {
      if (source) CoTaskMemFree(source);
      return false;
    }
    // Inspect the COM-owned URL in place, before freeing it. YouTube's
    // playlist/watch page checks need one get_Source rather than two, and
    // neither platform allocates an unnecessary std::wstring copy.
    const std::wstring_view value(source);
    const bool matches =
        value.find(needle) != std::wstring_view::npos &&
        (required.empty() || value.find(required) != std::wstring_view::npos);
    CoTaskMemFree(source);
    return matches;
  }

  bool ScheduleNavigationRetry() noexcept {
    if (!hostWindow_ || !IsWindow(hostWindow_)) return false;
    if (navigationRetryArmed_) return true;
    KillTimer(hostWindow_, kNativeMediaNavigationRetryTimer);
    const UINT delayMs = navigationRetryMs_;
    if (ArmTimer(kNativeMediaNavigationRetryTimer, delayMs) == 0) return false;
    navigationRetryArmed_ = true;
    navigationRetryMs_ = std::min(kNavigationRetryMaxMs, delayMs * 2U);
    SetRecoveryState(RecoveryState::Suspect);
    return true;
  }

  void StopNavigationRetry() noexcept {
    if (hostWindow_ && IsWindow(hostWindow_)) {
      KillTimer(hostWindow_, kNativeMediaNavigationRetryTimer);
    }
    navigationRetryArmed_ = false;
  }

  void BeginYoutubePlaylistFallback() noexcept {
    if (phase_ != Phase::YouTube || !webview_ || !IsYoutubePlaylistPage()) return;
    ExecutePolicyScript(webview_.Get(), kNativeMediaPlayAllScript, nullptr);
  }

  void InvalidateYoutubeWatchdog() noexcept {
    ++youtubeWatchdogRequestGeneration_;
    if (youtubeWatchdogRequestGeneration_ == 0) {
      ++youtubeWatchdogRequestGeneration_;
    }
    youtubeWatchdogInFlight_ = false;
    youtubeWatchdogStartedTick_ = 0;
  }

  void InvalidateTverWatchdog() noexcept {
    ++tverWatchdogRequestGeneration_;
    if (tverWatchdogRequestGeneration_ == 0) {
      ++tverWatchdogRequestGeneration_;
    }
    tverWatchdogInFlight_ = false;
    tverWatchdogStartedTick_ = 0;
  }

  void BeginYoutubePlaybackMonitors() noexcept {
    if (!hostWindow_ || !IsWindow(hostWindow_)) return;
    InvalidateYoutubeWatchdog();
    SetRecoveryState(RecoveryState::Suspect);
    KillTimer(hostWindow_, kNativeMediaYoutubeWatchdogTimer);
    ArmTimer(kNativeMediaYoutubeWatchdogTimer,
             kNativeMediaYoutubeWatchdogRecoveryMs);
    ProbeYoutubeWatchdog();
  }

  void StopYoutubePlaybackMonitors() noexcept {
    if (hostWindow_ && IsWindow(hostWindow_)) {
      KillTimer(hostWindow_, kNativeMediaYoutubeWatchdogTimer);
    }
    InvalidateYoutubeWatchdog();
  }

  void StopYoutubeMonitors() noexcept {
    StopYoutubePlaybackMonitors();
  }

  void BeginTverPlaybackMonitor() noexcept {
    if (!hostWindow_ || !IsWindow(hostWindow_)) return;
    InvalidateTverWatchdog();
    SetRecoveryState(RecoveryState::Suspect);
    KillTimer(hostWindow_, kNativeMediaTverWatchdogTimer);
    ArmTimer(kNativeMediaTverWatchdogTimer, kTverWatchdogRecoveryMs);
    ProbeTverWatchdog();
  }

  void StopTverPlaybackMonitor() noexcept {
    if (hostWindow_ && IsWindow(hostWindow_)) {
      KillTimer(hostWindow_, kNativeMediaTverWatchdogTimer);
    }
    InvalidateTverWatchdog();
  }

  static bool ParseNormalizedPoint(LPCWSTR json, int* x, int* y) noexcept {
    if (!json || !x || !y) return false;
    try {
      const std::wstring value(json);
      if (value.size() < 5 || value.front() != L'[') return false;
      const size_t comma = value.find(L',');
      const size_t close = value.find(
          L']', comma == std::wstring::npos ? 0 : comma + 1);
      if (comma == std::wstring::npos || close == std::wstring::npos) return false;
      const int parsedX = std::stoi(value.substr(1, comma - 1));
      const int parsedY = std::stoi(value.substr(comma + 1, close - comma - 1));
      if (parsedX < 0 || parsedX > 10000 || parsedY < 0 || parsedY > 10000) {
        return false;
      }
      *x = parsedX;
      *y = parsedY;
      return true;
    } catch (...) {
      return false;
    }
  }

  static bool ParseCssPoint(LPCWSTR json, double* x, double* y) noexcept {
    if (!json || !x || !y) return false;
    try {
      const std::wstring value(json);
      if (value.size() < 5 || value.front() != L'[') return false;
      const size_t comma = value.find(L',');
      const size_t close = value.find(
          L']', comma == std::wstring::npos ? 0 : comma + 1);
      if (comma == std::wstring::npos || close == std::wstring::npos) return false;
      const double parsedX = std::stod(value.substr(1, comma - 1));
      const double parsedY = std::stod(value.substr(comma + 1, close - comma - 1));
      if (!(parsedX >= 0.0 && parsedX <= 100000.0) ||
          !(parsedY >= 0.0 && parsedY <= 100000.0)) {
        return false;
      }
      *x = parsedX;
      *y = parsedY;
      return true;
    } catch (...) {
      return false;
    }
  }

  void DispatchMediaCssPoint(
      ICoreWebView2* webview, double cssX, double cssY,
      bool runTverPostClick) noexcept {
    if (!webview || !(cssX >= 0.0 && cssX <= 100000.0) ||
        !(cssY >= 0.0 && cssY <= 100000.0)) {
      return;
    }

    const ULONGLONG clickToken = NativeMediaAcquireTrustedClick();
    if (clickToken == 0) return;

    ComPtr<ICoreWebView2> view = webview;
    const auto alive = alive_;
    const std::wstring moved =
        NativeMediaTrustedMouseParams(L"mouseMoved", cssX, cssY, false);
    const HRESULT dispatched = view->CallDevToolsProtocolMethod(
        L"Input.dispatchMouseEvent", moved.c_str(),
        Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
            [alive, view, cssX, cssY, runTverPostClick, clickToken](
                HRESULT moveResult, LPCWSTR) -> HRESULT {
              if (!alive->load(std::memory_order_acquire) ||
                  FAILED(moveResult) || !view) {
                NativeMediaReleaseTrustedClick(clickToken);
                return S_OK;
              }
              const std::wstring pressed =
                  NativeMediaTrustedMouseParams(
                      L"mousePressed", cssX, cssY, true);
              const HRESULT pressDispatched = view->CallDevToolsProtocolMethod(
                  L"Input.dispatchMouseEvent", pressed.c_str(),
                  Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
                      [alive, view, cssX, cssY, runTverPostClick, clickToken](
                          HRESULT pressedResult, LPCWSTR) -> HRESULT {
                        if (!alive->load(std::memory_order_acquire) ||
                            FAILED(pressedResult) || !view) {
                          NativeMediaReleaseTrustedClick(clickToken);
                          return S_OK;
                        }
                        const std::wstring released =
                            NativeMediaTrustedMouseParams(
                                L"mouseReleased", cssX, cssY, false);
                        const HRESULT releaseDispatched =
                            view->CallDevToolsProtocolMethod(
                                L"Input.dispatchMouseEvent", released.c_str(),
                                Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
                                    [view, runTverPostClick, clickToken](
                                        HRESULT releaseResult,
                                        LPCWSTR) -> HRESULT {
                                      NativeMediaReleaseTrustedClick(clickToken);
                                      if (runTverPostClick &&
                                          SUCCEEDED(releaseResult) && view) {
                                        view->ExecuteScript(
                                            kNativeMediaTverForceFullscreenAdSafeScript,
                                            nullptr);
                                      }
                                      return S_OK;
                                    }).Get());
                        if (FAILED(releaseDispatched)) {
                          NativeMediaReleaseTrustedClick(clickToken);
                        }
                        return S_OK;
                      }).Get());
              if (FAILED(pressDispatched)) {
                NativeMediaReleaseTrustedClick(clickToken);
              }
              return S_OK;
            }).Get());
    if (FAILED(dispatched)) {
      NativeMediaReleaseTrustedClick(clickToken);
    }
  }

  HRESULT HandleYoutubeWatchdogResult(
      HRESULT result, LPCWSTR json,
      const ComPtr<ICoreWebView2>& requestView,
      uint64_t requestGeneration) noexcept {
    if (!alive_->load(std::memory_order_acquire) ||
        requestGeneration != youtubeWatchdogRequestGeneration_ ||
        webview_.Get() != requestView.Get()) return S_OK;
    if (SUCCEEDED(result) && json &&
        std::wstring_view(json) == L"\"bootstrap\"") {
      // Document-start injection can miss an already-open SPA document.
      // Install the full reusable probe just once, without reloading media.
      const auto alive = alive_;
      const HRESULT bootstrap = ExecutePolicyScript(
          requestView.Get(), kNativeMediaYoutubeControlRecoveryScript,
          Callback<ICoreWebView2ExecuteScriptCompletedHandler>(
              [this, alive, requestView, requestGeneration](
                  HRESULT nextResult, LPCWSTR nextJson) -> HRESULT {
                if (!alive->load(std::memory_order_acquire)) return S_OK;
                return HandleYoutubeWatchdogResult(
                    nextResult, nextJson, requestView, requestGeneration);
              }).Get());
      if (SUCCEEDED(bootstrap)) return S_OK;
      result = bootstrap;
    }
    youtubeWatchdogInFlight_ = false;
    youtubeWatchdogStartedTick_ = 0;
    if (phase_ != Phase::YouTube || !IsYoutubeWatchPage()) return S_OK;
    if (SUCCEEDED(result) && json &&
        std::wstring_view(json) == L"\"reload\"") {
      SetRecoveryState(RecoveryState::Reloading);
      ReloadYoutubePlaylist();
      return S_OK;
    }
    double cssX = 0.0;
    double cssY = 0.0;
    if (SUCCEEDED(result) &&
        ParseCssPoint(json, &cssX, &cssY)) {
      SetRecoveryState(
          RecoveryState::Recovering,
          kNativeMediaYoutubeWatchdogRecoveryMs);
      DispatchMediaCssPoint(requestView.Get(), cssX, cssY, false);
      if (hostWindow_ && IsWindow(hostWindow_)) {
        ArmTimer(kNativeMediaYoutubeWatchdogTimer,
                 kNativeMediaYoutubeWatchdogRecoveryMs);
      }
      return S_OK;
    }
    if (SUCCEEDED(result)) {
      SetRecoveryState(RecoveryState::Healthy);
      if (hostWindow_ && IsWindow(hostWindow_)) {
        ArmTimer(kNativeMediaYoutubeWatchdogTimer,
                 kNativeMediaYoutubeWatchdogHealthyMs);
      }
    } else {
      SetRecoveryState(RecoveryState::Suspect);
      if (hostWindow_ && IsWindow(hostWindow_)) {
        ArmTimer(kNativeMediaYoutubeWatchdogTimer,
                 kNativeMediaYoutubeWatchdogRecoveryMs);
      }
    }
    return S_OK;
  }

  void ProbeYoutubeWatchdog() noexcept {
    if (phase_ != Phase::YouTube || !webview_ || !IsYoutubeWatchPage()) return;

    ULONGLONG now = GetTickCount64();
    if (now == 0) now = 1;
    if (RecoveryCoolingDown(now)) return;
    if (youtubeWatchdogInFlight_) {
      if (youtubeWatchdogStartedTick_ != 0 &&
          now - youtubeWatchdogStartedTick_ < kYoutubeWatchdogTimeoutMs) {
        return;
      }
      InvalidateYoutubeWatchdog();
      SetRecoveryState(RecoveryState::Suspect);
    }

    ++youtubeWatchdogRequestGeneration_;
    if (youtubeWatchdogRequestGeneration_ == 0) {
      ++youtubeWatchdogRequestGeneration_;
    }
    const uint64_t requestGeneration = youtubeWatchdogRequestGeneration_;
    youtubeWatchdogInFlight_ = true;
    youtubeWatchdogStartedTick_ = now;
    if (hostWindow_ && IsWindow(hostWindow_)) {
      ArmTimer(kNativeMediaYoutubeWatchdogTimer,
               static_cast<UINT>(kYoutubeWatchdogTimeoutMs));
    }
    const auto alive = alive_;
    ComPtr<ICoreWebView2> requestView = webview_;
    const HRESULT started = ExecutePolicyScript(
        requestView.Get(), kNativeMediaYoutubeWatchdogScript,
        Callback<ICoreWebView2ExecuteScriptCompletedHandler>(
            [this, alive, requestView, requestGeneration](
                HRESULT result, LPCWSTR json) -> HRESULT {
              if (!alive->load(std::memory_order_acquire)) return S_OK;
              return HandleYoutubeWatchdogResult(
                  result, json, requestView, requestGeneration);
            }).Get());
    if (FAILED(started) &&
        requestGeneration == youtubeWatchdogRequestGeneration_ &&
        webview_.Get() == requestView.Get()) {
      youtubeWatchdogInFlight_ = false;
      youtubeWatchdogStartedTick_ = 0;
      SetRecoveryState(RecoveryState::Suspect);
      if (hostWindow_ && IsWindow(hostWindow_)) {
        ArmTimer(kNativeMediaYoutubeWatchdogTimer,
                 kNativeMediaYoutubeWatchdogRecoveryMs);
      }
    }
  }

  void ProbeTverWatchdog() noexcept {
    if (phase_ != Phase::Tver || !webview_) return;

    ULONGLONG now = GetTickCount64();
    if (now == 0) now = 1;
    if (RecoveryCoolingDown(now)) return;
    if (tverWatchdogInFlight_) {
      if (tverWatchdogStartedTick_ != 0 &&
          now - tverWatchdogStartedTick_ < kTverWatchdogTimeoutMs) {
        return;
      }
      InvalidateTverWatchdog();
      SetRecoveryState(RecoveryState::Suspect);
    }
    // The URL is needed for both page validation and the startup watchdog.
    // Fetch it once and borrow the COM buffer rather than allocating a second
    // string and then fetching the URL again on every event-driven wake.
    LPWSTR rawSource = nullptr;
    const HRESULT sourceResult = webview_->get_Source(&rawSource);
    const std::unique_ptr<wchar_t, decltype(&CoTaskMemFree)> sourceOwner(
        rawSource, &CoTaskMemFree);
    const std::wstring_view source = SUCCEEDED(sourceResult) && rawSource
        ? std::wstring_view(rawSource) : std::wstring_view{};
    if (source.find(L"tver.jp/") == std::wstring_view::npos) {
      SetRecoveryState(RecoveryState::Reloading);
      NavigateCurrentPhase();
      return;
    }
    if (NativeMediaTverStartupExpired(source, now)) {
      SetRecoveryState(RecoveryState::Reloading);
      if (NativeMediaTverAdvanceEpisode(source)) {
        NavigateCurrentPhase();
      } else {
        ScheduleNavigationRetry();
      }
      return;
    }

    ++tverWatchdogRequestGeneration_;
    if (tverWatchdogRequestGeneration_ == 0) {
      ++tverWatchdogRequestGeneration_;
    }
    const uint64_t requestGeneration = tverWatchdogRequestGeneration_;
    tverWatchdogInFlight_ = true;
    tverWatchdogStartedTick_ = now;
    if (hostWindow_ && IsWindow(hostWindow_)) {
      ArmTimer(kNativeMediaTverWatchdogTimer,
               static_cast<UINT>(kTverWatchdogTimeoutMs));
    }
    const auto alive = alive_;
    ComPtr<ICoreWebView2> requestView = webview_;
    const HRESULT started = ExecutePolicyScript(
        requestView.Get(), kNativeMediaTverWatchdogScript,
        Callback<ICoreWebView2ExecuteScriptCompletedHandler>(
            [this, alive, requestView, requestGeneration](
                HRESULT result, LPCWSTR json) -> HRESULT {
              if (!alive->load(std::memory_order_acquire) ||
                  requestGeneration != tverWatchdogRequestGeneration_ ||
                  webview_.Get() != requestView.Get()) {
                return S_OK;
              }
              tverWatchdogInFlight_ = false;
              tverWatchdogStartedTick_ = 0;
              if (phase_ != Phase::Tver || !IsTverPage()) return S_OK;
              if (SUCCEEDED(result) && json &&
                  std::wstring_view(json) == L"\"restart\"") {
                SetRecoveryState(RecoveryState::Reloading);
                NavigateCurrentPhase();
                return S_OK;
              }
              double cssX = 0.0;
              double cssY = 0.0;
              if (SUCCEEDED(result) &&
                  ParseCssPoint(json, &cssX, &cssY)) {
                SetRecoveryState(
                    RecoveryState::Recovering, kTverWatchdogRecoveryMs);
                DispatchMediaCssPoint(requestView.Get(), cssX, cssY, true);
                if (hostWindow_ && IsWindow(hostWindow_)) {
                  ArmTimer(kNativeMediaTverWatchdogTimer,
                           kTverWatchdogRecoveryMs);
                }
                return S_OK;
              }
              if (SUCCEEDED(result)) {
                SetRecoveryState(RecoveryState::Healthy);
                if (hostWindow_ && IsWindow(hostWindow_)) {
                  ArmTimer(kNativeMediaTverWatchdogTimer,
                           kTverWatchdogHealthyMs);
                }
              } else {
                SetRecoveryState(RecoveryState::Suspect);
                if (hostWindow_ && IsWindow(hostWindow_)) {
                  ArmTimer(kNativeMediaTverWatchdogTimer,
                           kTverWatchdogRecoveryMs);
                }
              }
              return S_OK;
            }).Get());
    if (FAILED(started) &&
        requestGeneration == tverWatchdogRequestGeneration_ &&
        webview_.Get() == requestView.Get()) {
      tverWatchdogInFlight_ = false;
      tverWatchdogStartedTick_ = 0;
      SetRecoveryState(RecoveryState::Suspect);
      if (hostWindow_ && IsWindow(hostWindow_)) {
        ArmTimer(kNativeMediaTverWatchdogTimer,
                 kTverWatchdogRecoveryMs);
      }
    }
  }

  static LONG AbsoluteMouseCoordinate(int value, int origin, int span) noexcept {
    if (span <= 1) return 0;
    long long scaled =
        (static_cast<long long>(value - origin) * 65535LL) / (span - 1);
    scaled = std::max(0LL, std::min(65535LL, scaled));
    return static_cast<LONG>(scaled);
  }

  void ClickNormalizedPoint(int xTenThousandths,
                            int yTenThousandths) noexcept {
    if (!hostWindow_ || !IsWindow(hostWindow_)) return;
    RECT client{};
    GetClientRect(hostWindow_, &client);
    const LONG width = client.right - client.left;
    const LONG height = client.bottom - client.top;
    if (width <= 0 || height <= 0) return;
    POINT target{};
    target.x = client.left + static_cast<LONG>(
        (static_cast<long long>(width) * xTenThousandths) / 10000);
    target.y = client.top + static_cast<LONG>(
        (static_cast<long long>(height) * yTenThousandths) / 10000);
    target.x = std::max(client.left, std::min(client.right - 1, target.x));
    target.y = std::max(client.top, std::min(client.bottom - 1, target.y));
    if (!ClientToScreen(hostWindow_, &target)) return;

    const int virtualLeft = GetSystemMetrics(SM_XVIRTUALSCREEN);
    const int virtualTop = GetSystemMetrics(SM_YVIRTUALSCREEN);
    const int virtualWidth = GetSystemMetrics(SM_CXVIRTUALSCREEN);
    const int virtualHeight = GetSystemMetrics(SM_CYVIRTUALSCREEN);
    if (virtualWidth <= 1 || virtualHeight <= 1) return;
    auto setMove = [&](INPUT* input, const POINT& point) noexcept {
      input->type = INPUT_MOUSE;
      input->mi.dx = AbsoluteMouseCoordinate(point.x, virtualLeft, virtualWidth);
      input->mi.dy = AbsoluteMouseCoordinate(point.y, virtualTop, virtualHeight);
      input->mi.dwFlags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE |
                          MOUSEEVENTF_VIRTUALDESK;
    };
    INPUT inputs[4]{};
    setMove(&inputs[0], target);
    inputs[1].type = INPUT_MOUSE;
    inputs[1].mi.dwFlags = MOUSEEVENTF_LEFTDOWN;
    inputs[2].type = INPUT_MOUSE;
    inputs[2].mi.dwFlags = MOUSEEVENTF_LEFTUP;
    POINT previous{};
    UINT count = 3;
    if (GetCursorPos(&previous)) {
      setMove(&inputs[3], previous);
      count = 4;
    }
    DispatchTrustedInput(count, inputs, sizeof(INPUT));
  }

  void Fail() noexcept {
    failed_ = true;
    NativeMediaTverEndQueuePhase();
    StopYoutubeMonitors();
    StopTverPlaybackMonitor();
    StopNavigationRetry();
    if (hostWindow_ && IsWindow(hostWindow_)) {
      KillTimer(hostWindow_, kNativeMediaPhaseTimer);
      InvalidateRect(hostWindow_, nullptr, FALSE);
    }
  }

  HWND hostWindow_ = nullptr;
  fs::path userDataFolder_;
  std::shared_ptr<std::atomic<bool>> alive_;
  ComPtr<ICoreWebView2Environment> environment_;
  ComPtr<ICoreWebView2Controller> controller_;
  RECT lastAppliedControllerBounds_{};
  bool hasAppliedControllerBounds_ = false;
  ComPtr<ICoreWebView2> webview_;
  EventRegistrationToken newWindowToken_{};
  EventRegistrationToken navigationCompletedToken_{};
  Phase phase_ = Phase::YouTube;
  ULONGLONG phaseStartedAt_ = 0;
  bool phaseStarted_ = false;
  bool startupXActive_ = true;
  bool chartMode_ = true;
  RecoveryState recoveryState_ = RecoveryState::Healthy;
  uint64_t controllerGeneration_ = 0;
  uint64_t youtubeWatchdogRequestGeneration_ = 0;
  uint64_t tverWatchdogRequestGeneration_ = 0;
  ULONGLONG youtubeWatchdogStartedTick_ = 0;
  ULONGLONG tverWatchdogStartedTick_ = 0;
  ULONGLONG recoveryNotBeforeTick_ = 0;
  UINT navigationRetryMs_ = kNativeMediaNavigationRetryMs;
  bool controllerCreating_ = false;
  bool navigationRetryArmed_ = false;
  bool youtubeWatchdogInFlight_ = false;
  bool tverWatchdogInFlight_ = false;
  bool muted_ = true;
  bool failed_ = false;
};
