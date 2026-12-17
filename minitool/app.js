/* --- 顶部避让（官方 §3.11 getWindowInfo）：胶囊/按钮矩形 + 安全区 --- */
  (function(){
    'use strict';
    var STYLE_ID = 'xhs-window-avoid-style';
    var CSS = '#topbar{top:var(--xhs-top,0px)!important}'
            + '.appbar{top:calc(var(--xhs-top,0px) + 4px)!important}'
            + '.sidebar{padding-top:var(--xhs-top,0px)!important}'
            + '.main{padding-top:calc(70px + var(--xhs-top,0px))!important}';
    function ensureStyle(){
      if(document.getElementById(STYLE_ID)) return;
      var st = document.createElement('style');
      st.id = STYLE_ID;
      st.appendChild(document.createTextNode(CSS));
      (document.head || document.documentElement).appendChild(st);
    }
    function visibleRect(r){ return r && Number(r.width) > 0 && Number(r.height) > 0 }
    function computeTop(info){
      if(!info) return null;
      var mb = info.menuButtons || {};
      var rects = visibleRect(mb.capsule) ? [mb.capsule]
                : [mb.back, mb.me, mb.share].filter(visibleRect);
      var top = Math.max(0, Number((info.safeArea || {}).top) || 0);
      for(var i = 0; i < rects.length; i++) top = Math.max(top, Number(rects[i].bottom) || 0);
      return top > 0 ? top + 8 : 0;
    }
    function apply(info){
      var top = computeTop(info);
      if(top !== null) document.documentElement.style.setProperty('--xhs-top', Math.round(top) + 'px');
    }
    function start(){
      ensureStyle();
      var xhs = window.xhs || {}, mini = xhs.miniTool;
      var env = (xhs.launchOptions || {}).miniToolEnv || {};
      if(env.windowInfo) apply(env.windowInfo);   /* 启动快照：先保首帧 */
      if(!mini || typeof mini.getWindowInfo !== 'function') return;  /* 非容器/低版本安全降级 */
      function onRes(res){ apply(res) }
      function call(){
        try{
          /* 官方 §3.1：传 success/fail 回调时用 options 对象；同时兜底 Promise 形态 */
          var ret = mini.getWindowInfo({ success: onRes, fail: function(){} });
          if(ret && typeof ret.then === 'function') ret.then(onRes).catch(function(){});
        }catch(e){}
      }
      call();
      window.addEventListener('resize', call);
      window.addEventListener('orientationchange', call);
      document.addEventListener('visibilitychange', function(){ if(!document.hidden) call() });
      if(document.readyState === 'complete') setTimeout(call, 200);
      else window.addEventListener('load', function(){ setTimeout(call, 200) });
    }
    /* 顶部避让必须最先执行：不依赖 DOMContentLoaded，也不依赖后续任何脚本。 */
    start();
  })();
;
/* ===== 无障碍树 & 读屏支持 =====
   - window.__a11ySay(msg)：向 aria-live 区播报，读屏用户可听到；AI 代理也可读取该节点取最新状态
   - 动态状态全部同步 aria 属性：目录开关 aria-expanded、收藏 aria-pressed、自测选项 aria-pressed、
     字号/主题 aria-pressed、抽屉 focus 圈闭（Tab 不跑出目录）、测试题 fieldset 化语义 */
(function(){
  'use strict';
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}

  /* --- live 播报器 --- */
  var live=$('#a11yLive');
  function say(msg){
    if(!live)return;
    live.textContent='';
    setTimeout(function(){live.textContent=msg},30);
  }
  window.__a11ySay=say;

  /* --- 目录抽屉：aria-expanded + focus 圈闭 + Esc 关闭 --- */
  var sidebar=$('.sidebar'),scrim=$('#scrim');
  var menuBtns=$$('[data-act="menu"]');
  function drawerOpen(){return !!(sidebar&&sidebar.classList&&sidebar.classList.contains('open'))}
  function syncMenuState(){
    menuBtns.forEach(function(b){
      b.setAttribute('aria-expanded',drawerOpen()?'true':'false');
      b.setAttribute('aria-controls','sidebarNav');
    });
    if(sidebar)sidebar.setAttribute('aria-hidden',drawerOpen()?'false':'true');
  }
  if(sidebar&&!sidebar.id){sidebar.id='sidebarNav'}
  var _origOpen=window.openDrawer,_origClose=window.closeDrawer;
  document.addEventListener('click',function(){
    /* classList 变化由原逻辑驱动，这里在下一帧同步 aria 状态 */
    setTimeout(syncMenuState,0);
  },true);
  document.addEventListener('keydown',function(e){
    if(e.key==='Escape'&&drawerOpen()){
      var c=$('.drawer-close',sidebar);if(c)c.click();
      var m=$('[data-act="menu"]');if(m)m.focus();
    }
    if(e.key==='Tab'&&drawerOpen()&&sidebar){
      /* focus trap：Tab 循环留在抽屉内 */
      var focusables=$$('button, a[href], [tabindex]:not([tabindex="-1"])',sidebar)
        .filter(function(el){return el.offsetParent!==null});
      if(!focusables.length)return;
      var first=focusables[0],last=focusables[focusables.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
    }
  });
  setTimeout(syncMenuState,0);

  /* --- 收藏按钮：aria-pressed 同步 --- */
  var _origRenderBtns=null;
  function syncFavPressed(){
    $$('.fav-btn').forEach(function(b){
      b.setAttribute('aria-pressed',b.classList.contains('on')?'true':'false');
      if(!b.getAttribute('aria-label'))b.setAttribute('aria-label','收藏本课');
    });
  }
  var _mo=new MutationObserver(function(){syncFavPressed()});
  function watchFavs(){
    $$('.lesson-head .fav-btn').forEach(function(b){
      if(!b || !b.dataset || !b.classList) return;if(b.dataset.a11yWatch)return;b.dataset.a11yWatch='1';_mo.observe(b,{attributes:true,attributeFilter:['class']});
    });
    syncFavPressed();
  }
  setInterval(watchFavs,3000);setTimeout(watchFavs,800);

  /* --- 自测选项：为读屏补题面语境（aria-label=题干+选项） --- */
  function labelQuiz(){
    $$('.quiz').forEach(function(q){
      var qn=$('.quiz-n',q),qtxt=qn?qn.nextSibling:null;
      var stem=qtxt&&qtxt.textContent?qtxt.textContent.trim():'';
      if(!stem){var qEl=$('.quiz-q',q);stem=qEl&&qEl.textContent?qEl.textContent.replace(/^自测\s*\d+\s*/,'').trim():''}
      $$('.q-opt',q).forEach(function(o){
        o.setAttribute('aria-label',stem.slice(0,60)+'。选项 '+o.textContent.trim());
      });
    });
  }
  setTimeout(labelQuiz,800);

  /* --- 考试区：题目切换播报 --- */
  var examQ=$('#examQ');
  if(examQ){
    var _lastQ='';
    var _examObs=new MutationObserver(function(){
      var t=$('.eq-q',examQ);
      if(t&&t.textContent!==_lastQ){
        _lastQ=t.textContent;
        say(t.textContent.replace(/\s+/g,' ').slice(0,80));
      }
    });
    if(typeof examQ.observe==='function' && examQ.nodeType===1){_examObs.observe(examQ,{childList:true,subtree:true})}
  }

  /* --- 成绩/结课/金卡：出现即播报 --- */
  ['scorecard','egg','goldCard','certActions'].forEach(function(id){
    var el=document.getElementById(id);
    if(!el)return;
    var _scoreObs=new MutationObserver(function(){
      if(id==='scorecard'&&el.classList.contains('show')){
        say('成绩已出：'+($('#scoreNum')?$('#scoreNum').textContent:'')+'，'+($('.cert-beat',el)?$('.cert-beat',el).textContent:''));
      }else if(id!=='scorecard'&&!el.hidden){
        say(id==='egg'?'恭喜，结课认证已达成':id==='goldCard'?'满分金卡已达成':'证书操作按钮已出现');
      }
    });
    if(el && el.nodeType===1){_scoreObs.observe(el,{attributes:true,attributeFilter:['hidden','class']})}
  });

  /* --- 术语气泡：弹出时播报解释 --- */
  document.addEventListener('click',function(e){
    var t=e.target.closest?e.target.closest('.term-link'):null;
    if(!t)return;
    var sec=t.closest('section.lesson');
    if(!sec||!/^c\d+$/.test(sec.id||''))return;
    if(t.closest('.quiz'))return;
    setTimeout(function(){
      var pop=$('#termPop');
      if(pop&&pop.classList.contains('show'))say(pop.textContent.replace(/\s+/g,' ').slice(0,120));
    },50);
  });

  /* --- toast 同步播报 --- */
  var _toastEl=null,_lastToast='';
  setInterval(function(){
    if(!_toastEl)_toastEl=$('#toast');
    if(_toastEl&&_toastEl.textContent&&_toastEl.textContent!==_lastToast&&_toastEl.style.opacity!=='0'){
      _lastToast=_toastEl.textContent;say(_lastToast);
    }
  },600);
})();
;
(function(){
  'use strict';
  var html=document.documentElement;
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
  var sidebar=$('.sidebar'),scrim=$('#scrim');

  function closeDrawer(){if(sidebar)sidebar.classList.remove('open');if(scrim)scrim.classList.remove('show')}
  function openDrawer(){if(sidebar)sidebar.classList.add('open');if(scrim)scrim.classList.add('show')}

  var _tick=false;
  var _lp=null;
  function lessonPos(){
    if(_lp)return _lp;
    _lp=$$('.lesson[id]').map(function(s){return {id:s.id,top:s.offsetTop}});
    _lp.sort(function(a,b){return a.top-b.top});
    return _lp;
  }
  window.addEventListener('resize',function(){_lp=null},{passive:true});
  function onScroll(){
    if(_tick)return;_tick=true;
    requestAnimationFrame(function(){_tick=false;onScrollNow()});
  }
  function onScrollNow(){
    var h=html.scrollHeight-window.innerHeight;
    var p=h>0?Math.max(0,Math.min(100,window.scrollY/h*100)):0;
    var bar=$('#progress');if(bar)bar.style.width=p+'%';
    var pct=$('#pct');if(pct)pct.textContent=Math.round(p)+'%';
    var y=window.scrollY+150,cur='hero';
    var arr=lessonPos();
    for(var i=0;i<arr.length;i++){if(arr[i].top<=y)cur=arr[i].id;else break}
    $$('.sidebar a').forEach(function(a){a.classList.toggle('active',a.getAttribute('href')==='#'+cur)});
    var title=$('#appbarTitle');
    if(title){var lb=$('.sidebar a.active .lbl');title.textContent=lb?lb.textContent:'Google Gemini 团队教你造AI智能体'}
    var top=$('#toTop');if(top)top.classList.toggle('show',window.scrollY>600);
    var fab=$('#noteFab');if(fab)fab.classList.toggle('show',window.scrollY>600);
  }
  window.addEventListener('scroll',onScroll,{passive:true});

  function lessonIds(){return $$('.sidebar a[href^="#c"]').map(function(a){return a.getAttribute('href').slice(1)})}
  function currentIndex(){
    var ids=lessonIds(),act=$('.sidebar a.active');
    var id=act?act.getAttribute('href').slice(1):'hero';
    return ids.indexOf(id);
  }
  function goLesson(delta){
    var ids=lessonIds();if(!ids.length)return;
    var i=currentIndex();
    var n=i<0?(delta>0?0:ids.length-1):Math.max(0,Math.min(ids.length-1,i+delta));
    location.hash='#'+ids[n];closeDrawer();
  }

  var fsSteps=[1,1.12,1.24],fsIdx=0;
  function cycleFont(){
    fsIdx=(fsIdx+1)%fsSteps.length;
    html.style.fontSize=(16*fsSteps[fsIdx])+'px';
    var b=$('[data-act="font"]');if(b)b.textContent=fsIdx===2?'A-':'A+';
  }
  function toggleTheme(){
    var d=html.getAttribute('data-theme')==='dark'?'light':'dark';
    html.setAttribute('data-theme',d);
  }

  document.addEventListener('click',function(e){
    var t=e.target;
    while(t&&t!==document&&!t.getAttribute){t=t.parentNode}
    if(!t||t===document)return;
    var act=t.getAttribute('data-act');
    if(!act){
      var a=t.closest?t.closest('a[href^="#"]'):null;
      if(a){closeDrawer()}
      return;
    }
    if(act==='menu'){openDrawer();return}
    if(act==='favs'){openDrawer();var fl=$('#favList');if(fl)setTimeout(function(){if(fl.scrollIntoView)fl.scrollIntoView({block:'start'})},80);return}
    if(act==='close'){closeDrawer();return}
    if(act==='prev'){goLesson(-1);return}
    if(act==='next'){goLesson(1);return}
    if(act==='top'){window.scrollTo(0,0);closeDrawer();return}
    if(act==='h1fun'){
      var h1=$('#heroH1');if(!h1)return;
      var st=Number(h1.getAttribute('data-mode')||'0');
      var near='距离谷歌AI团队更近了';
      if(st===0){
        h1.setAttribute('data-mode','1');
        h1.classList.add('mode-near');
        h1.innerHTML='<span class="grad">'+near+'</span>';
      }else if(st===1){
        h1.setAttribute('data-mode','2');
        h1.classList.remove('mode-near');h1.classList.add('mode-sign');
        h1.innerHTML='<span class="h1-sign"><img src="./avatar.png" alt=""><a target="_blank" rel="noopener">老王AI瞎bb · 小红书</a></span>';
      }else{
        h1.setAttribute('data-mode','0');
        h1.classList.remove('mode-near','mode-sign');
        h1.innerHTML='Google Gemini 团队<br><span class="grad">教你造AI智能体</span>';
      }
      return;
    }
    if(act==='font'){cycleFont();return}
    if(act==='theme'){toggleTheme();return}
  });
  onScroll();
}());



/* ===== 断点续读 + 自测（追加到 app.js / 内联脚本末尾） ===== */
/* 全站统一课程名解析器：任何 section id → 面向用户的课名（与目录完全一致） */
window.__lessonName=function(id){
  var a=document.querySelector('.sidebar a[href="#'+id+'"] .lbl');
  if(a)return a.textContent.trim();
  /* 兜底（理论上到不了）：直接读课头 */
  var sec=document.getElementById(id);
  if(sec){
    var num=sec.querySelector('.lesson-num'),h=sec.querySelector('h2');
    if(sec.id==='examroom'){
      /* 答题界面：跟随当前考试名 */
      var et=document.getElementById('examTitle');
      if(et)return et.textContent.trim();
    }
    if(num&&h)return num.textContent.trim()+' '+h.childNodes[0].textContent.trim();
    if(h)return h.textContent.trim();
  }
  return null;
};
(function(){
  'use strict';
  var KEY='aiagent_tutorial_progress_v1';
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
  /* 容器 Storage 适配：等待远端时也保留本地新写入，ready 后统一合并重放。 */
  var QUIZ_TOTAL=$$('.quiz').length;
  var LAST_Q=$$('.quiz').reduce(function(m,b){return Math.max(m,Number(b.getAttribute('data-quiz'))||0)},0);
  var LEGACY_CORRECT=[1,1,1,1,2,1,1,1,1,1,1,1,1,1,1,1,1,1,1];
  var _mem={},storageReady=false,localDirty=false,pendingAnswers={},pendingReset=false;
  function normalize(o){
    var out={answers:{},pos:0,lesson:'c0',ts:0};
    if(!o||typeof o!=='object'||Array.isArray(o))return out;
    if(o.answers&&typeof o.answers==='object'&&!Array.isArray(o.answers)){
      Object.keys(o.answers).forEach(function(q){
        if(!/^(0|[1-9]\d*)$/.test(q))return;
        var v=o.answers[q],box=$('.quiz[data-quiz="'+q+'"]');
        if(box&&(v===true||v===false||v===1||v===0))out.answers[q]=(v===true||v===1);
      })
    }
    var pos=Number(o.pos),ts=Number(o.ts);
    if(isFinite(pos)&&pos>=0&&pos<=10000000)out.pos=pos;
    if(isFinite(ts)&&ts>=0&&ts<=9999999999999)out.ts=ts;
    if(typeof o.lesson==='string'&&$$('.lesson[id]').some(function(s){return s.id===o.lesson}))out.lesson=o.lesson;
    return out;
  }
  function correctFor(box,q){
    var raw=box.getAttribute('data-correct');
    var n=raw===null?LEGACY_CORRECT[q]:Number(raw);
    return Number.isInteger(n)&&n>=0&&n<$$('.q-opt',box).length?n:-1;
  }
  function read(){
    try{var r=localStorage.getItem(KEY);if(r)return normalize(JSON.parse(r))}catch(e){}
    return normalize(_mem[KEY]||{});
  }
  function replayAnswers(d){
    answers={};
    $$('.quiz').forEach(function(box){
      box.removeAttribute('data-done');
      $$('.q-opt',box).forEach(function(o){o.disabled=false;o.classList.remove('right','wrong')});
      var x=$('[data-exp]',box);if(x)x.hidden=true;
    });
    Object.keys(d.answers).forEach(function(q){
      var qn=Number(q),box=$('.quiz[data-quiz="'+q+'"]');
      if(!box)return;
      var correct=correctFor(box,qn),opts=$$('.q-opt',box);
      opts.forEach(function(o,idx){if(idx===correct)o.classList.add('right');o.disabled=true});
      box.setAttribute('data-done',d.answers[q]?'1':'0');
      var exp=$('[data-exp="'+qn+'"]',box);if(exp)exp.hidden=false;
      answers[qn]=d.answers[q];
    });
    updateScore();
    var egg=$('#egg');if(egg)egg.hidden=!d.answers[LAST_Q];
  }
  function mergeProgress(remote,local){
    var hasRemote=!!(remote&&typeof remote==='object'&&!Array.isArray(remote)&&remote.answers&&typeof remote.answers==='object'&&!Array.isArray(remote.answers));
    var r=normalize(remote),l=normalize(local),out=normalize(hasRemote?r:l);
    if(hasRemote){
      if(pendingReset)out.answers={};
      Object.keys(pendingAnswers).forEach(function(q){out.answers[q]=pendingAnswers[q]});
      if(localDirty){out.pos=l.pos;out.lesson=l.lesson;out.ts=l.ts}
    }
    return out;
  }
  function write(o,hydrating){
    state=normalize(o);_mem[KEY]=state;
    if(!storageReady&&!hydrating)localDirty=true;
    if(window.__cstore){window.__cstore.set(KEY,state)}
    else{try{localStorage.setItem(KEY,JSON.stringify(state))}catch(e){}}
  }
  function hydrateProgress(){
    if(!window.__cstore)return;
    window.__cstore.get(KEY,function(remote){
      var merged=mergeProgress(remote,state);
      replayAnswers(merged);write(merged,true);
      pendingAnswers={};pendingReset=false;localDirty=false;storageReady=true;
      showResume();
    })
  }
  var state=read(),timer=null,answers={};
  document.addEventListener('cstore-ready',hydrateProgress);
  if(window.__cstore)hydrateProgress();

  function lessonNow(){
    var y=window.scrollY+150,cur='c0';
    $$('.lesson[id]').forEach(function(s){if(s.offsetTop<=y)cur=s.id});
    return cur;
  }
  function save(){
    state.pos=window.scrollY; state.lesson=lessonNow(); state.ts=Date.now();
    write(state);
  }
  window.addEventListener('scroll',function(){
    if(timer)clearTimeout(timer);
    timer=setTimeout(save,400);
  },{passive:true});

  var bar=$('#resumeBar');
  function showResume(){
    if(!bar||!state.pos||state.pos<300)return;
    var t=$('#resumeText');
    if(t){
      var name=window.__lessonName(state.lesson||'c0');
      var time=state.ts?new Date(state.ts).toLocaleDateString('zh-CN'):'';
      t.textContent=name?('上次读到「'+name+'」 · '+time+'，要接着看吗？')
                        :('上次读到 '+time+'，要接着看吗？');
    }
    bar.classList.add('show');
  }
  setTimeout(showResume,600);

  /* 自测：答案和完成阈值均来自实际 DOM，避免不同课程共用固定题数。 */
  $$('.q-opt').forEach(function(b){
    b.addEventListener('click',function(){
      var q=Number(b.getAttribute('data-q')),i=Number(b.getAttribute('data-i'));
      var box=b.closest('.quiz');if(!box||box.getAttribute('data-done'))return;
      var correct=correctFor(box,q);if(correct<0)return;
      var opts=$$('.q-opt',box);
      opts.forEach(function(o,idx){
        if(idx===correct)o.classList.add('right');
        else if(idx===i)o.classList.add('wrong');
        o.disabled=true;
      });
      box.setAttribute('data-done',i===correct?'1':'0');
      var exp=$('[data-exp="'+q+'"]',box);if(exp)exp.hidden=false;
      answers[q]=i===correct;
      if(q===LAST_Q&&i===correct){var egg=$('#egg');if(egg)egg.hidden=false}
      if(window.__buzz)window.__buzz(i===correct?'light':'medium');
      state.answers[q]=i===correct;
      if(!storageReady)pendingAnswers[q]=i===correct;
      write(state);updateScore(true);
    });
  });
  function updateScore(live){
    var card=$('#scorecard');if(!card||!QUIZ_TOTAL)return;
    var done=Object.keys(answers).length,right=0;
    for(var k in answers){if(answers[k])right++}
    if(done<QUIZ_TOTAL){
      card.classList.remove('show');
      var ca0=$('#certActions');if(ca0)ca0.hidden=true;
      var gold0=$('#goldCard');if(gold0)gold0.hidden=true;
      return;
    }
    var firstShow=!card.classList.contains('show');
    card.classList.add('show');
    if(window.__showCertActions)window.__showCertActions(right,QUIZ_TOTAL);
    if(live&&firstShow&&right<QUIZ_TOTAL&&window.__buzz)window.__buzz('medium');
    var num=$('#scoreNum'),msg=$('#scoreMsg');
    if(num)num.textContent=right+'/'+QUIZ_TOTAL;
    if(msg){
      if(right>=Math.ceil(QUIZ_TOTAL*.9))msg.textContent='🏆 优秀！你已经掌握了可靠智能体的核心框架。';
      else if(right>=Math.ceil(QUIZ_TOTAL*.7))msg.textContent='👍 不错！主要概念都通了，个别点可以回看对应课程。';
      else if(right>=Math.ceil(QUIZ_TOTAL*.4))msg.textContent='📚 入门了！建议把错题对应的课程再读一遍。';
      else msg.textContent='🌱 别急，先通读一遍再来测，进步会很快。';
    }
  }
  /* 恢复已答题状态；延后一次让证书和金卡包装器完成安装。 */
  replayAnswers(state);
  setTimeout(function(){updateScore()},0);

  document.addEventListener('click',function(e){
    var t=e.target;if(!t||!t.getAttribute)return;
    var a=t.getAttribute('data-act');
    if(a==='resume-go'){
      window.scrollTo(0,state.pos||0);bar.classList.remove('show');
    }else if(a==='resume-close'){
      bar.classList.remove('show');state.pos=0;write(state);
    }else if(a==='retest'){
      $$('.quiz').forEach(function(b){b.removeAttribute('data-done');$$('.q-opt',b).forEach(function(o){o.disabled=false;o.classList.remove('right','wrong')});var x=$('[data-exp]',b);if(x)x.hidden=true});
      answers={};state.answers={};
      if(!storageReady){pendingReset=true;pendingAnswers={}}
      write(state);updateScore();
      var sc=$('#scorecard');if(sc)sc.classList.remove('show');
      var ca=$('#certActions');if(ca)ca.hidden=true;var egg=$('#egg');if(egg)egg.hidden=true;window.scrollTo(0,0);
    }
  });
}());
var NOTE_COVER_IMG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/* ===== 图解分享 + 证书三出口 + 记笔记（小红书容器 API，浏览器内安全降级）===== */
(function(){
  'use strict';
  function $(s){return document.querySelector(s)}
  function xhs(){return (typeof window!=='undefined'&&window.xhs&&window.xhs.miniTool)?window.xhs.miniTool:null}
  function toast(msg){
    var t=$('#toast');if(!t){t=document.createElement('div');t.id='toast';
      t.style.cssText='position:fixed;left:50%;bottom:calc(120px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:rgba(27,32,56,.92);color:#fff;font-size:.78rem;padding:10px 16px;border-radius:10px;z-index:999;max-width:80vw;text-align:center';
      document.body.appendChild(t)}
    t.textContent=msg;t.style.opacity='1';t.style.display='block';
    clearTimeout(t._tm);t._tm=setTimeout(function(){t.style.opacity='0'},2200)
  }
  /* 场景检测：小红书容器 vs 浏览器（全局唯一判定入口） */
  function inXHS(){return !!(xhs()&&typeof xhs().postNote==='function')}
  /* 用图所在 DOM 截图：优先 html2canvas 思路不可用（无网络），改用 SVG 序列化 */
  function serializeFig(figEl){
    var svg=figEl.querySelector('svg');if(!svg)return null;
    var cap=figEl.parentElement?figEl.parentElement.querySelector('.cap'):null;
    var clone=svg.cloneNode(true);
    var vb=(svg.getAttribute('viewBox')||'0 0 760 420').split(/\s+/).map(Number);
    var W=vb[2]||760,H=vb[3]||420;
    clone.setAttribute('width',W);clone.setAttribute('height',H);
    var bg=getComputedStyle(document.body).getPropertyValue('background-color')||'#f5f6fa';
    var capText=cap?cap.textContent.trim():'Google Gemini 团队教你造AI智能体';
    var svgStr=new XMLSerializer().serializeToString(clone);
    var html='<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+(H+88)+'">'+
      '<rect width="100%" height="100%" fill="'+(bg.trim()||'#fff')+'"/>'+
      '<foreignObject x="0" y="'+(H+18)+'" width="'+W+'" height="60">'+
      '<div xmlns="http://www.w3.org/1999/xhtml" style="font:700 20px/1.5 -apple-system,system-ui,sans-serif;color:#5f6368;text-align:center;padding:0 30px">'+capText+'</div>'+
      '</foreignObject><g>'+svgStr.replace(/<svg[^>]*>|<\/svg>/g,'')+'</g></svg>';
    return {svg:html,w:W,h:H+88}
  }
  function figToCanvas(figEl,cb){
    var info=serializeFig(figEl);
    if(!info){cb(null);return}
    var img=new Image();
    var svg64='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(info.svg);
    img.onload=function(){
      var pad=48,capH=110;
      var cv=document.createElement('canvas');
      cv.width=info.w+pad*2;cv.height=info.h+pad*2+capH;
      var ctx=cv.getContext('2d');
      ctx.fillStyle='#ffffff';ctx.fillRect(0,0,cv.width,cv.height);
      var grad=ctx.createLinearGradient(0,0,cv.width,90);
      grad.addColorStop(0,'#4285F4');grad.addColorStop(.5,'#EA4335');grad.addColorStop(1,'#FBBC04');
      ctx.fillStyle=grad;ctx.fillRect(0,0,cv.width,6);
      ctx.drawImage(img,pad,pad+20,info.w,info.h);
      ctx.fillStyle='#202124';ctx.font='800 26px -apple-system,system-ui,sans-serif';
      ctx.textAlign='center';
      ctx.fillText('Google Gemini 团队教你造AI智能体',cv.width/2,info.h+pad+20+46);
      ctx.fillStyle='#80868b';ctx.font='600 20px -apple-system,system-ui,sans-serif';
      ctx.fillText('零基础图解 · 我正在学',cv.width/2,info.h+pad+20+78);
      cb(cv)
    };
    img.onerror=function(){cb(null)};
    img.src=svg64
  }
  function writeTemp(mini,dataUrl,cb){
    if(mini&&typeof mini.writeTempFile==='function'){
      mini.writeTempFile({data:dataUrl},function(r){cb(r&&r.filePath?r.filePath:null)})
    }else cb(null)
  }
  /* 图解分享：小红书容器内 postNote；浏览器兜底=下载 png（含精修白框） */
  function applyFigShareMode(){
    var xs=inXHS();
    document.querySelectorAll('.fig-share').forEach(function(b){
      b.classList.toggle('alt-mode',!xs);
      b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+(xs
        ?'<path d="M12 2C6.48 2 2 6.48 2 12c0 4.1 2.47 7.61 6 9.16-.08-.78-.16-1.97.03-2.82.17-.72 1.1-4.6 1.1-4.6s-.28-.56-.28-1.39c0-1.3.76-2.28 1.7-2.28.8 0 1.19.6 1.19 1.32 0 .8-.51 2.01-.78 3.13-.22.94.47 1.7 1.39 1.7 1.67 0 2.95-1.76 2.95-4.3 0-2.25-1.61-3.82-3.92-3.82-2.67 0-4.23 2-4.23 4.07 0 .8.31 1.67.7 2.14.08.09.09.18.07.27-.07.31-.24.98-.27 1.11-.04.18-.14.22-.33.13-1.25-.58-2.03-2.4-2.03-3.86 0-3.14 2.28-6.03 6.58-6.03 3.45 0 6.14 2.46 6.14 5.76 0 3.43-2.17 6.2-5.17 6.2-1.01 0-1.96-.53-2.29-1.15l-.62 2.37c-.22.87-.83 1.96-1.24 2.62.93.29 1.92.45 2.94.45 5.52 0 10-4.48 10-10S17.52 2 12 2z"/>'
        :'<path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/>')+'</svg>'+(xs?'分享':'存图');
      b.setAttribute('aria-label',xs?'分享这张图解':'下载这张图解');
    })
  }
  applyFigShareMode();
  document.addEventListener('cstore-ready',applyFigShareMode);
  document.addEventListener('click',function(e){
    var b=e.target.closest?e.target.closest('[data-figshare]'):null;
    if(!b)return;
    var n=Number(b.getAttribute('data-figshare'));
    var fig=document.querySelector('.diagram[data-fig="'+n+'"]');
    if(!fig)return;
    var mini=xhs();
    figToCanvas(fig,function(cv){
      if(!cv){toast('这张图暂时无法处理');return}
      var url=cv.toDataURL('image/png');
      if(mini&&typeof mini.postNote==='function'){
        writeTemp(mini,url,function(fp){
          var media=fp?{url:fp}:{url:url};
          mini.postNote({
            title:'Google Gemini 团队教你造AI智能体',
            content:'学到这里卡住了？这张图讲明白了「'+(fig.closest('figure').querySelector('.cap')||{textContent:''}).textContent.replace(/^图\s*[\d\-]+\s*/,'').slice(0,60)+'」。零基础图解课，一起学。',
            pageType:'photo_publish',
            mediaInfo:{image_resources:[media]}
          }).then(function(){toast('已为你打开发布页')}).catch(function(){toast('分享未完成，再试试')})
        })
      }else{
        /* 浏览器兜底：下载精修 png */
        var a=document.createElement('a');a.href=url;a.download='ai-agent-diagram-'+n+'.png';a.click();
        toast('已下载图解到本地')
      }
    })
  });
  /* 记笔记 FAB：仅小红书场景露出；浏览器隐藏（无对应能力，也不误导） */
  var fab=$('#noteFab');
  if(fab){
    if(!inXHS()){fab.style.display='none'}
    fab.addEventListener('click',function(){
      var mini=xhs();
      if(mini&&typeof mini.postNote==='function'){
        mini.postNote({
          title:'我的 AI 智能体学习笔记',
          content:'刚学完《Google Gemini 团队教你造AI智能体》，记点心得：',
          pageType:'photo_publish',
          mediaInfo:{image_resources:[{url:NOTE_COVER_IMG}]}
        }).then(function(){toast('已为你打开发布页')}).catch(function(){toast('发布未完成，再试试')})
      }
    })
  }
})();


/* ===== 每课分享：小红书容器发笔记卡片（点卡片直达本课）；浏览器复制链接+推荐语 ===== */
(function(){
  'use strict';
  function $s(s){return document.querySelector(s)}
  function mini(){return (window.xhs&&window.xhs.miniTool)?window.xhs.miniTool:null}
  function inXHS(){var m=mini();return !!(m&&typeof m.postNote==='function')}
  function toast(msg){
    var t=$s('#toast');if(!t){t=document.createElement('div');t.id='toast';
      t.style.cssText='position:fixed;left:50%;bottom:calc(120px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:rgba(27,32,56,.92);color:#fff;font-size:.78rem;padding:10px 16px;border-radius:10px;z-index:999;max-width:80vw;text-align:center';
      document.body.appendChild(t)}
    t.textContent=msg;t.style.opacity='1';t.style.display='block';
    clearTimeout(t._tm);t._tm=setTimeout(function(){t.style.opacity='0'},2200)
  }
  function courseName(id){return (window.__lessonName&&window.__lessonName(id))||id}
  function recText(id){
    var name=courseName(id);
    return '我在学《Google Gemini 团队教你造AI智能体》，这篇「'+name+'」讲得特别透：图解+白话，零基础也能看懂。推荐你也看看 → '
  }
  var ICON_SHARE='<path d="M12 2C6.48 2 2 6.48 2 12c0 4.1 2.47 7.61 6 9.16-.08-.78-.16-1.97.03-2.82.17-.72 1.1-4.6 1.1-4.6s-.28-.56-.28-1.39c0-1.3.76-2.28 1.7-2.28.8 0 1.19.6 1.19 1.32 0 .8-.51 2.01-.78 3.13-.22.94.47 1.7 1.39 1.7 1.67 0 2.95-1.76 2.95-4.3 0-2.25-1.61-3.82-3.92-3.82-2.67 0-4.23 2-4.23 4.07 0 .8.31 1.67.7 2.14.08.09.09.18.07.27-.07.31-.24.98-.27 1.11-.04.18-.14.22-.33.13-1.25-.58-2.03-2.4-2.03-3.86 0-3.14 2.28-6.03 6.58-6.03 3.45 0 6.14 2.46 6.14 5.76 0 3.43-2.17 6.2-5.17 6.2-1.01 0-1.96-.53-2.29-1.15l-.62 2.37c-.22.87-.83 1.96-1.24 2.62.93.29 1.92.45 2.94.45 5.52 0 10-4.48 10-10S17.52 2 12 2z"/>';
  var ICON_LINK='<path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z"/>';
  function applyMode(){
    var xs=inXHS();
    document.querySelectorAll('.lsn-share').forEach(function(b){
      b.classList.toggle('xhs-mode',xs);
      b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+(xs?ICON_SHARE:ICON_LINK)+'</svg>'+(xs?'分享':'分享课程');
      b.setAttribute('aria-label',xs?'分享这一课':'复制这一课的链接和推荐语');
    })
  }
  function build(){
    document.querySelectorAll('section.lesson[id]').forEach(function(sec){
      var id=sec.id;
      if(!/^c\d+$/.test(id))return;
      var head=sec.querySelector('.lesson-head');
      if(!head||head.querySelector('.lsn-share'))return;
      /* 分享按钮放进头部操作列，排在收藏按钮下方 */
      var act=head.querySelector('.head-actions');
      if(!act){act=document.createElement('div');act.className='head-actions';head.appendChild(act)}
      var fv=head.querySelector('.fav-btn');
      if(fv)act.appendChild(fv);
      var b=document.createElement('button');
      b.type='button';b.className='lsn-share';b.setAttribute('data-lsn',id);
      act.appendChild(b);
    });
    applyMode();
  }
  /* 复制三层兜底：异步 Clipboard → textarea+execCommand → 弹出手动复制框 */
  function legacyCopy(t){
    var ta=document.createElement('textarea');
    ta.value=t;ta.setAttribute('readonly','');
    ta.style.cssText='position:fixed;top:0;left:0;font-size:16px;opacity:0;pointer-events:none';
    document.body.appendChild(ta);
    var saved=[];
    try{var sel=window.getSelection&&window.getSelection();
      for(var i=0;i<sel.rangeCount;i++)saved.push(sel.getRangeAt(i))}catch(e){}
    ta.focus();ta.select();
    var ok=false;try{ok=document.execCommand('copy')}catch(e){}
    document.body.removeChild(ta);
    try{var sel2=window.getSelection&&window.getSelection();sel2.removeAllRanges();
      saved.forEach(function(r){sel2.addRange(r)})}catch(e){}
    if(!ok)throw new Error('copy failed');
  }
  function copyText(t){
    var p;
    if(navigator.clipboard&&navigator.clipboard.writeText){
      p=navigator.clipboard.writeText(t).catch(function(){legacyCopy(t)})
    }else{
      p=new Promise(function(res,rej){try{legacyCopy(t);res()}catch(e){rej(e)}})
    }
    return p.catch(function(){manualCopy(t)})
  }
  function manualCopy(t){
    /* 终极兜底：弹层展示全文，用户长按/全选手动复制 */
    var old=$('#copyFallback');if(old)old.remove();
    var m=document.createElement('div');m.id='copyFallback';
    m.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px';
    var box=document.createElement('div');
    box.style.cssText='background:#fff;border-radius:16px;max-width:340px;width:100%;padding:18px;box-shadow:0 12px 40px rgba(0,0,0,.25)';
    box.innerHTML='<p style="margin:0 0 10px;font-weight:800;font-size:.85rem;color:#202124">无法自动复制，请长按全选下面的文字</p>'+
      '<textarea readonly style="width:100%;height:110px;font-size:.8rem;line-height:1.6;padding:10px;border:1px solid #dadce0;border-radius:10px;color:#202124"></textarea>'+
      '<button type="button" style="margin-top:12px;width:100%;border:none;background:#1a73e8;color:#fff;font-weight:800;font-size:.8rem;padding:10px;border-radius:999px">关闭</button>';
    m.appendChild(box);document.body.appendChild(m);
    var ta2=box.querySelector('textarea');ta2.value=t;
    setTimeout(function(){ta2.focus();ta2.select()},80);
    box.querySelector('button').addEventListener('click',function(){m.remove()});
    m.addEventListener('click',function(e){if(e.target===m)m.remove()});
    throw new Error('manual copy shown');
  }
  document.addEventListener('click',function(e){
    var b=e.target.closest?e.target.closest('[data-lsn]'):null;
    if(!b)return;
    var id=b.getAttribute('data-lsn');
    var m=mini();
    if(inXHS()&&m){
      m.postNote({
        title:'教你造AI智能体 · '+courseName(id),
        content:recText(id),
        pageType:'photo_publish',
        mediaInfo:{image_resources:[{url:NOTE_COVER_IMG}]},
        miniToolSnapshotInfo:JSON.stringify({page:'lesson',lesson:id})
      }).then(function(){toast('已为你打开发布页，读者点卡片直达这一课')}).catch(function(){toast('分享未完成，再试试')})
    }else{
      var link=location.href.split('#')[0]+'#'+id;
      copyText(recText(id)+link)
        .then(function(){toast('课程链接和推荐语已复制，发给朋友即可直达这一课')})
        .catch(function(){/* 已弹出手动复制框，不再重复提示 */})
    }
  });
  /* 分享落地：?lesson=c5 直达对应课程 */
  function deepLink(){
    try{
      var q=new URLSearchParams(location.search);
      var id=q.get('lesson')||q.get('l');
      if(id&&/^c\d+$/.test(id)&&document.getElementById(id)){
        setTimeout(function(){
          var el=document.getElementById(id);
          if(el&&el.scrollIntoView)el.scrollIntoView({block:'start'});
          toast('已直达「'+courseName(id)+'」')
        },400);
      }
    }catch(e){}
  }
  build();
  deepLink();
  document.addEventListener('cstore-ready',applyMode);
})();

/* ===== 段位证书：Canvas 绘制（Google 设计语言）+ 三出口 ===== */
(function(){
  'use strict';
  function $(s){return document.querySelector(s)}
  function xhsMini(){return (window.xhs&&window.xhs.miniTool)?window.xhs.miniTool:null}
  function toast(msg){
    var t=$('#toast');if(!t){t=document.createElement('div');t.id='toast';
      t.style.cssText='position:fixed;left:50%;bottom:calc(120px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:rgba(27,32,56,.92);color:#fff;font-size:.78rem;padding:10px 16px;border-radius:10px;z-index:999;max-width:80vw;text-align:center';
      document.body.appendChild(t)}
    t.textContent=msg;clearTimeout(t._tm);t._tm=setTimeout(function(){t.style.opacity='0'},2400)
  }
  var GRADES=[
    {min:0, name:'入门学徒', sub:'Agent Novice'},
    {min:12, name:'架构学徒', sub:'Agent Apprentice'},
    {min:16, name:'可靠智能体工程师', sub:'Reliable Agent Engineer'},
    {min:19, name:'Google 预备役', sub:'Google Ready'}
  ];
  function gradeOf(right){var g=GRADES[0];for(var i=0;i<GRADES.length;i++){if(right>=GRADES[i].min)g=GRADES[i]}return g}

  function drawCert(right,total,kind){
    var K=kind||'score';
    var W=900,H=1272; /* 3:4 */
    var cv=document.createElement('canvas');cv.width=W;cv.height=H;
    var ctx=cv.getContext('2d');
    /* 背景：纯净白 + 细网格 */
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,W,H);
    ctx.strokeStyle='rgba(66,133,244,.06)';ctx.lineWidth=1;
    for(var x=60;x<W;x+=60){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke()}
    for(var y=60;y<H;y+=60){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke()}
    /* 顶部 Google 四色条 */
    var cols=['#4285F4','#EA4335','#FBBC04','#34A853'];
    var seg=W/4;
    for(var i=0;i<4;i++){ctx.fillStyle=cols[i];ctx.fillRect(i*seg,0,seg,10)}
    /* 边框 */
    ctx.strokeStyle='#dadce0';ctx.lineWidth=2;ctx.strokeRect(28,28,W-56,H-56);
    /* 认证字样 */
    ctx.textAlign='center';
    ctx.fillStyle='#5f6368';ctx.font='700 26px -apple-system,system-ui,sans-serif';
    ctx.fillText('C E R T I F I C A T E',W/2,150);
    /* 项目名（品牌蓝渐变） */
    ctx.fillStyle='#202124';ctx.font='800 44px -apple-system,system-ui,sans-serif';
    ctx.fillText('Google Gemini 团队',W/2,235);
    var pg=ctx.createLinearGradient(160,0,W-160,0);
    pg.addColorStop(0,'#174EA6');pg.addColorStop(.5,'#4285F4');pg.addColorStop(1,'#9B72CB');
    ctx.fillStyle=pg;ctx.font='800 56px -apple-system,system-ui,sans-serif';
    ctx.fillText('教你造AI智能体',W/2,305);
    /* 装饰分隔线 */
    var lg=ctx.createLinearGradient(140,0,W-140,0);
    lg.addColorStop(0,'rgba(66,133,244,0)');lg.addColorStop(.5,'#4285F4');lg.addColorStop(1,'rgba(66,133,244,0)');
    ctx.fillStyle=lg;ctx.fillRect(140,345,W-280,3);
    /* 主标题 */
    ctx.fillStyle='#202124';ctx.font='800 72px -apple-system,system-ui,sans-serif';
    ctx.fillText('我学会造了',W/2,470);
    ctx.fillStyle='#4285F4';ctx.font='800 88px -apple-system,system-ui,sans-serif';
    ctx.fillText('AI 智能体',W/2,580);
    /* 分数圆环（结课卡画绿色对勾章） */
    var cx=W/2,cy=790,R=110;
    if(K==='finish'){
      ctx.fillStyle='#34A853';ctx.beginPath();ctx.arc(cx,cy,R,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#fff';ctx.lineWidth=16;ctx.lineCap='round';ctx.lineJoin='round';
      ctx.beginPath();ctx.moveTo(cx-42,cy+8);ctx.lineTo(cx-10,cy+40);ctx.lineTo(cx+46,cy-32);ctx.stroke();
    }else{
      ctx.lineWidth=18;ctx.strokeStyle='#e8eaed';
      ctx.beginPath();ctx.arc(cx,cy,R,0,Math.PI*2);ctx.stroke();
      var pct=right/total;
      var ring=ctx.createLinearGradient(cx-R,cy-R,cx+R,cy+R);
      if(K==='gold'){ring.addColorStop(0,'#FBBC04');ring.addColorStop(1,'#EA4335')}
      else{ring.addColorStop(0,'#4285F4');ring.addColorStop(1,'#34A853')}
      ctx.strokeStyle=ring;ctx.lineCap='round';
      ctx.beginPath();ctx.arc(cx,cy,R,-Math.PI/2,-Math.PI/2+Math.PI*2*pct);ctx.stroke();
      ctx.fillStyle='#202124';ctx.font='800 64px -apple-system,system-ui,sans-serif';
      ctx.fillText(right+'/'+total,cx,cy+10);
      ctx.fillStyle='#80868b';ctx.font='600 22px -apple-system,system-ui,sans-serif';
      ctx.fillText('全书自测成绩',cx,cy+52);
    }
    /* 段位 */
    var g=K==='finish'?{name:'结课认证',sub:'Course Completed'}:gradeOf(right);
    ctx.fillStyle='#202124';ctx.font='800 46px -apple-system,system-ui,sans-serif';
    ctx.fillText(g.name,W/2,985);
    ctx.fillStyle='#80868b';ctx.font='600 24px -apple-system,system-ui,sans-serif';
    ctx.fillText(g.sub,W/2,1024);
    /* 超越感金句 pill */
    var BEAT={finish:'AI 时代，你已超越 98% 的人',score:'AI 时代，你已超越 99% 的人',gold:'AI 时代，你已超越 99.9% 的人'}[K]||'AI 时代，你已超越 99% 的人';
    ctx.font='800 27px -apple-system,system-ui,sans-serif';
    var bw=ctx.measureText(BEAT).width+96;
    var pillFill=K==='gold'?'#fff6dd':(K==='finish'?'#e6f4ea':'#e8f0fe');
    var pillLine=K==='gold'?'#f4c95d':(K==='finish'?'#ceead6':'#d2e3fc');
    var pillText=K==='gold'?'#b8860b':(K==='finish'?'#188038':'#1a73e8');
    ctx.fillStyle=pillFill;
    if(ctx.roundRect){ctx.beginPath();ctx.roundRect(W/2-bw/2,1044,bw,58,29);ctx.fill();ctx.strokeStyle=pillLine;ctx.lineWidth=2;ctx.stroke()}
    else{ctx.fillRect(W/2-bw/2,1044,bw,58);ctx.strokeStyle=pillLine;ctx.lineWidth=2;ctx.strokeRect(W/2-bw/2,1044,bw,58)}
    ctx.fillStyle=pillText;ctx.fillText(BEAT,W/2,1082);
    /* 日期 */
    var d=new Date();
    var ds=d.getFullYear()+' 年 '+(d.getMonth()+1)+' 月 '+d.getDate()+' 日';
    ctx.fillStyle='#5f6368';ctx.font='600 24px -apple-system,system-ui,sans-serif';
    ctx.fillText(ds,W/2,1128);
    /* 底部品牌署名条 */
    ctx.fillStyle='#f8f9fa';
    if(ctx.roundRect){
      ctx.beginPath();ctx.roundRect(70,1150,W-140,70,20);ctx.fill();
      ctx.strokeStyle='#e8eaed';ctx.lineWidth=2;ctx.stroke()
    }else{
      ctx.fillRect(70,1150,W-140,70);
      ctx.strokeStyle='#e8eaed';ctx.lineWidth=2;ctx.strokeRect(70,1150,W-140,70)
    }
    ctx.fillStyle='#ea4335';ctx.font='800 20px -apple-system,system-ui,sans-serif';
    ctx.fillText('✦',100,1186);
    ctx.fillStyle='#4285F4';ctx.fillText('✦',128,1186);
    ctx.fillStyle='#FBBC04';ctx.fillText('✦',156,1186);
    ctx.fillStyle='#34A853';ctx.fillText('✦',184,1186);
    ctx.fillStyle='#202124';ctx.font='700 24px -apple-system,system-ui,sans-serif';
    ctx.fillText('小红书 @老王AI瞎bb · GitHub @laowang-ai-xbb',W/2+25,1180);
    ctx.fillStyle='#80868b';ctx.font='600 19px -apple-system,system-ui,sans-serif';
    ctx.fillText('Gemini 团队实战手册中文图解版 · 已在 GitHub 开源',W/2+25,1208);
    return cv
  }

  var lastCert={right:0,total:document.querySelectorAll('.quiz').length||19};
  function showCertActions(right,total){
    lastCert={right:right,total:total};
    var bar=$('#certActions');if(bar)bar.hidden=false;
    /* 预生成相册 filePath，使写入调用能留在 click 手势回调第一层 */
    try{precacheCertFilePath(drawCert(right,total),xhsMini())}catch(e){}
    /* 场景化：晒成绩单/评论区打卡是小红书专属能力（发笔记/评论），容器内才露出；
       非小红书场景没有"晒"的通道，只保留保存证书，避免两个按钮都只会下载图 */
    var xs=!!(xhsMini()&&typeof xhsMini().postNote==='function');
    var note=$('#caNote'),com=$('#caComment');
    if(note)note.hidden=!xs;
    if(com)com.hidden=!xs;
  }

  /* 小红书安全规范 JS-MEDIA-001：相册写入调用必须位于 click/tap 手势回调第一层。
     下面只做「画布 -> filePath」的异步预取与浏览器兜底，不含任何相册写入调用。 */
  var _certFp=null;
  function precacheCertFilePath(cv,mini){
    var url=cv.toDataURL('image/png');
    if(mini&&typeof mini.writeTempFile==='function'){
      mini.writeTempFile({data:url},function(r){_certFp=r&&r.filePath?r.filePath:url})
    }else _certFp=url
  }
  function browserSave(cv){
    var a=document.createElement('a');a.href=cv.toDataURL('image/png');a.download='ai-agent-certificate.png';a.click();
    toast('已保存证书（浏览器演示模式）')
  }
  function postCertNote(cv,mini){
    var url=cv.toDataURL('image/png');
    if(mini&&typeof mini.postNote==='function'){
      var send=function(fp){
        mini.postNote({
          title:'我学会造了 AI 智能体',
          content:'在《Google Gemini 团队教你造AI智能体》全书自测拿到 '+lastCert.right+'/'+lastCert.total+'，段位：我学会造了 AI 智能体。零基础图解课，你也来试试。',
          pageType:'photo_publish',
          mediaInfo:{image_resources:[{url:fp||url}]}
        }).then(function(){toast('已为你打开发布页')}).catch(function(){toast('发布未完成，再试试')})
      };
      if(typeof mini.writeTempFile==='function'){
        mini.writeTempFile({data:url},function(r){send(r&&r.filePath?r.filePath:null)})
      }else send(null)
    }else{
      var a=document.createElement('a');a.href=cv.toDataURL('image/png');a.download='ai-agent-certificate.png';a.click();
      toast('浏览器演示模式：已下载证书图')
    }
  }
  function commentCert(cv,mini){
    if(!(mini&&typeof mini.interactionOpenApi==='function')){
      if(!inXHS()){toast('评论区打卡在小红书 App 内可用；证书图已为你下载');
        var a=document.createElement('a');a.href=cv.toDataURL('image/png');a.download='ai-agent-certificate.png';a.click();
        return}
      toast('需要小红书 9.49+ 才能评论打卡');return}
    var url=cv.toDataURL('image/png');
    var send=function(fp){
      mini.interactionOpenApi({
        payload:{
          action:'post_comment',
          content:'我用 '+lastCert.right+'/'+lastCert.total+' 学会造 AI 智能体，你也来测测',
          media_bean: fp?[{media_type:'image',cover_image_url:fp}]:undefined,
          miniToolSnapshotInfo: JSON.stringify({page:'scorecard',score:lastCert.right})
        },
        saveToAlbum:false
      }).then(function(r){toast(r&&r.routed?'评论区见！':'未完成打卡')}).catch(function(){toast('打卡未完成，再试试')})
    };
    if(typeof mini.writeTempFile==='function'){
      mini.writeTempFile({data:url},function(r){send(r&&r.filePath?r.filePath:null)})
    }else send(null)
  }

  function bindCert(){
    var note=$('#caNote'),com=$('#caComment'),alb=$('#caAlbum');
    if(!note)return;
    var get=function(){return drawCert(lastCert.right,lastCert.total)};
    note.addEventListener('click',function(){postCertNote(get(),xhsMini())});
    com.addEventListener('click',function(){commentCert(get(),xhsMini())});
    alb.addEventListener('click',function(){
      var mini=xhsMini(),cv=get(),fp;
      if(mini&&typeof mini.saveImageToPhotosAlbum==='function'){
        fp=_certFp||cv.toDataURL('image/png');
        mini.saveImageToPhotosAlbum({filePath:fp}).then(function(){toast('已保存到相册')}).catch(function(){toast('保存失败，请重试')})
      }else browserSave(cv)
    });
  }
  bindCert();

  /* ===== 三卡分享：结课卡/成绩单/满分金卡 ===== */
  var SHARE_COPY={
    finish:{title:'我的结课认证 · 教你造AI智能体',content:'我看完《Google Gemini 团队教你造AI智能体》全部课程，拿到结课认证！AI 时代，我已超越 98% 的人。零基础图解课，你也来。'},
    score:{title:'我的成绩单 · 教你造AI智能体',content:'《Google Gemini 团队教你造AI智能体》全书自测成绩出炉！AI 时代，我已超越 99% 的人。你也来测测。'},
    gold:{title:'满分金卡 · 教你造AI智能体',content:'满分 19/19！《Google Gemini 团队教你造AI智能体》金卡到手，AI 时代，我已超越 99.9% 的人 😎'}
  };
  function wt2(m,url,cb){
    if(m&&typeof m.writeTempFile==='function'){m.writeTempFile({data:url},function(r){cb(r&&r.filePath?r.filePath:null)})}
    else cb(null)
  }
  document.addEventListener('click',function(e){
    var b=e.target.closest?e.target.closest('[data-certshare]'):null;
    if(!b)return;
    var kind=b.getAttribute('data-certshare');
    var total=document.querySelectorAll('.quiz').length||lastCert.total;
    var p=kind==='finish'?{r:total,t:total}:{r:lastCert.right,t:lastCert.total};
    var cv=drawCert(p.r,p.t,kind);
    var m=xhsMini();
    var url=cv.toDataURL('image/png');
    if(m&&typeof m.postNote==='function'){
      wt2(m,url,function(fp){
        m.postNote({title:SHARE_COPY[kind].title,content:SHARE_COPY[kind].content,pageType:'photo_publish',
          mediaInfo:{image_resources:[{url:fp||url}]},
          miniToolSnapshotInfo:JSON.stringify({page:'scorecard',kind:kind})
        }).then(function(){toast('已为你打开发布页')}).catch(function(){toast('分享未完成，再试试')})
      })
    }else{
      /* 非小红书场景：引导保存图片；写入调用在本 click 回调第一层 */
      if(m&&typeof m.saveImageToPhotosAlbum==='function'){
        m.saveImageToPhotosAlbum({filePath:cv.toDataURL('image/png')}).then(function(){toast('已保存到相册')}).catch(function(){toast('保存失败，请重试')})
      }else browserSave(cv)
      toast('分享图已保存到本地，快去发出去吧')
    }
  });
  window.__showCertActions=showCertActions;
})();


/* ===== 小红书容器适配层：版本/Storage/振动/避让（浏览器安全降级）===== */
(function(){
  'use strict';
  var mini = (window.xhs && window.xhs.miniTool) ? window.xhs.miniTool : null;

  /* --- 版本探测（同步优先，异步回退）--- */
  function readBV(lo){
    var env = lo && lo.miniToolEnv;
    return Number(env && env.buildVersion) || 0;
  }
  function clientVersion(bv){ return Math.floor((Number(bv)||0)/1000) }
  var _ver = clientVersion(readBV(window.xhs && window.xhs.launchOptions));
  function versionReady(){ return _ver > 0 }
  if(!versionReady() && mini && typeof mini.getLaunchOptions==='function'){
    try{
      var p = mini.getLaunchOptions();
      if(p && typeof p.then==='function'){
        p.then(function(lo){ _ver=clientVersion(readBV(lo));upgradeStorage() }).catch(function(){})
      }else if(p && typeof p.then!=='function' && p){
        /* 部分实现走回调风格 */
      }
    }catch(e){}
  }
  function atLeast(v){ return versionReady() ? _ver>=v : false }

  /* --- Storage 适配：9.46+ 容器 Storage；低版本/浏览器 localStorage --- */
  var _mem = {};
  function sSet(k,v){
    try{ localStorage.setItem(k, JSON.stringify(v)) }catch(e){}
  }
  function sGet(k){
    try{ var r = localStorage.getItem(k); return r?JSON.parse(r):null }catch(e){ return null }
  }
  var CONTAINER_STORAGE=false,storageUpgrading=false;
  function upgradeStorage(){
    if(window.__cstore||storageUpgrading||!mini||!atLeast(946)||typeof mini.setStorage!=='function'||typeof mini.getStorage!=='function')return;
    storageUpgrading=true;CONTAINER_STORAGE=true;
    window.__cstore={
      get:function(k,cb){
        try{
          mini.getStorage({key:k},function(r){
            var d=null;
            if(r&&typeof r.data==='string'&&r.data){try{d=JSON.parse(r.data)}catch(e){}}
            else if(r&&r.data&&typeof r.data==='object')d=r.data;
            cb(d)
          })
        }catch(e){cb(null)}
      },
      set:function(k,v,cb){
        try{mini.setStorage({key:k,data:JSON.stringify(v)},cb||function(){})}
        catch(e){if(cb)cb(null)}
      }
    };
    /* 进度与收藏各自读取最新本地状态、合并等待期间的写入并回写，两个 key 都完成迁移。 */
    document.dispatchEvent(new CustomEvent('cstore-ready'))
  }
  upgradeStorage();

  /* --- 振动：9.50+ vibrateShort --- */
  window.__buzz = function(kind){
    if(!mini || typeof mini.vibrateShort!=='function') return;
    if(!atLeast(950)) return;
    try{ mini.vibrateShort({type: kind==='heavy'?'heavy':(kind==='light'?'light':'medium')}) }catch(e){}
  };

})();


/* ===== 高分彩蛋（全部课内自测满分金色卡）===== */
(function(){
  'use strict';
  function $(s){return document.querySelector(s)}
  function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  var TOTAL=$$('.quiz').length||19;
  function goldCard(){
    var host=$('#goldCard');
    if(host)return host;
    var d=document.createElement('div');
    d.id='goldCard';d.className='cert-card gold';d.hidden=true;
    d.innerHTML='<div class="cert-top" aria-hidden="true"></div><div class="cert-body">'+
      '<div class="cert-star" aria-hidden="true">✦</div>'+
      '<div class="cert-kicker">PERFECT SCORE · 满分荣耀</div>'+
      '<h3>满分！可以去应聘 Google 了 😎</h3>'+
      '<p class="cert-name">Google Gemini 团队教你造AI智能体</p>'+
      '<p>'+TOTAL+' 题全对。这份图解课的所有要点，你已经一个不落地收进了脑子里。</p>'+
      '<div class="cert-beat">🏆 AI 时代，你已超越 99.9% 的人</div><br><button type="button" class="cert-share" data-certshare="gold">📤 分享满分卡</button>'+
      '<div class="cert-seal">✦ 满分 · 金卡 ✦</div></div>';
    var anchor=$('#certActions');
    if(anchor&&anchor.parentElement){anchor.parentElement.insertBefore(d,anchor.nextSibling)}
    else{document.querySelector('.main').appendChild(d)}
    return d
  }
  window.__showGold=function(right,total){
    if(right>=total){
      var c=goldCard();c.hidden=false;
      if(window.__buzz)window.__buzz('heavy');
    }else{
      var c=$('#goldCard');if(c)c.hidden=true;
    }
  };
  var _orig=window.__showCertActions;
  window.__showCertActions=function(right,total){
    if(_orig)_orig(right,total);
    window.__showGold(right,total)
  };
})();


/* ===== 按课收藏 ===== */
(function(){
  'use strict';
  function $(s){return document.querySelector(s)}
  function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  var KEY='aiagent_tutorial_favs_v1';
  var _mem={},favStorageReady=false,pendingFavs={};
  function normalizeFavs(o){
    var out={};
    if(!o||typeof o!=='object'||Array.isArray(o))return out;
    Object.keys(o).forEach(function(id){
      var sec=/^c\d+$/.test(id)?document.getElementById(id):null;
      if(sec&&sec.classList.contains('lesson')&&typeof o[id]==='string')out[id]=o[id].slice(0,200);
    });
    return out;
  }
  function read(){
    try{var r=localStorage.getItem(KEY);if(r)return normalizeFavs(JSON.parse(r))}catch(e){}
    return normalizeFavs(_mem[KEY]||{});
  }
  function write(o,hydrating){
    favs=normalizeFavs(o);_mem[KEY]=favs;
    if(window.__cstore){window.__cstore.set(KEY,favs)}
    else{try{localStorage.setItem(KEY,JSON.stringify(favs))}catch(e){}}
  }
  function mergeFavs(remote,local){
    var hasRemote=!!(remote&&typeof remote==='object'&&!Array.isArray(remote));
    var out=normalizeFavs(hasRemote?remote:local);
    Object.keys(pendingFavs).forEach(function(id){
      if(pendingFavs[id]===null)delete out[id];else out[id]=pendingFavs[id];
    });
    return out;
  }
  function hydrateFavs(){
    if(!window.__cstore)return;
    window.__cstore.get(KEY,function(remote){
      var merged=mergeFavs(remote,favs);
      write(merged,true);pendingFavs={};favStorageReady=true;
      renderBtns();renderList();
    })
  }
  var favs=read();
  document.addEventListener('cstore-ready',hydrateFavs);
  if(window.__cstore)hydrateFavs();

  function lessonOf(sec){return sec.closest('.lesson')}
  function labelOf(sec){
    var num=sec.querySelector('.lesson-num');
    var h=sec.querySelector('h2');
    return (num?num.textContent.trim():'')+' '+(h?h.childNodes[0].textContent.trim().slice(0,18):'')
  }
  function renderBtns(){
    $$('.lesson[id]').forEach(function(sec){
      if(!/^c\d+$/.test(sec.id))return;
      var head=sec.querySelector('.lesson-head');
      if(!head)return;
      var id=sec.id;
      var b=head.querySelector('.fav-btn');
      var on=!!favs[id];
      if(!b){
        b=document.createElement('button');
        b.type='button';b.dataset.lid=id;
        b.setAttribute('aria-label','收藏本课');
        b.addEventListener('click',function(){
          if(favs[id]){delete favs[id]}else{favs[id]=labelOf(sec)}
          if(!favStorageReady)pendingFavs[id]=favs[id]||null;
          write(favs);renderBtns();renderList();
          if(window.__buzz)window.__buzz(favs[id]?'medium':'light');
        });
        /* 收藏按钮放进头部操作列（收藏在上，分享在下） */
        var act=head.querySelector('.head-actions');
        if(!act){act=document.createElement('div');act.className='head-actions';head.appendChild(act)}
        act.insertBefore(b,act.firstChild);
      }
      var wanted='fav-btn'+(on?' on':'');
      if(b.className!==wanted){b.className=wanted}
      var htmlFv='<span class="fv">'+(on?'★':'☆')+'</span>'+(on?'已收藏':'收藏');
      if(b.innerHTML!==htmlFv){b.innerHTML=htmlFv}
    })
  }
  function sortedFavIds(){
    return Object.keys(favs).sort(function(a,b){return parseInt(a.slice(1),10)-parseInt(b.slice(1),10)});
  }
  function appendFavLinks(host,ids){
    ids.forEach(function(id){
      var a=document.createElement('a');
      a.href='#'+id;a.textContent=favs[id]||id;host.appendChild(a);
    })
  }
  function renderList(){
    var ids=sortedFavIds(),host=$('#favList');
    if(host){
      host.textContent='';
      var h=document.createElement('h5');h.textContent='我的收藏'+(ids.length?'（'+ids.length+'）':'');host.appendChild(h);
      if(!ids.length){
        var empty=document.createElement('a');empty.style.color='var(--faint)';
        empty.textContent='还没有收藏，学习时点「☆ 收藏」把课存进来';host.appendChild(empty);
      }else appendFavLinks(host,ids);
    }
    /* 首页收藏面板（章节测试前）同步；持久化标题只作为纯文本进入 DOM。 */
    var panel=$('#favPanelList'),title=$('#favPanelTitle');
    if(panel){
      panel.textContent='';
      if(title){
        title.textContent='⭐ 我的收藏'+(ids.length?'（'+ids.length+'）':'');
        if(window.__lessonName){
          var hint=document.createElement('span');
          hint.style.cssText='font-weight:700;font-size:.68rem;color:var(--faint)';
          hint.textContent=' 点击直达课程';title.appendChild(hint);
        }
      }
      if(!ids.length){
        var blank=document.createElement('span');blank.className='fav-empty';
        blank.textContent='还没有收藏。在学习中点课程标题旁的「☆ 收藏」，就能把课存到这里。';panel.appendChild(blank);
      }else appendFavLinks(panel,ids);
    }
  }
  document.addEventListener('click',function(e){
    var a=e.target.closest?e.target.closest('#favList a'):null;
    if(a){var sb=$('.sidebar');if(sb)sb.classList.remove('open')}
  });
  function init(){
    var sb=$('.sidebar nav');
    if(sb&&!$('#favList')){
      var d=document.createElement('div');d.className='fav-list';d.id='favList';
      /* 收藏列表放目录标题正下方（原在侧栏最底部） */
      sb.parentElement.insertBefore(d,sb);
    }
    renderBtns();renderList();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
  else init();
  window.addEventListener('load',function(){if(!$('#favList'))init()});
})();


/* ===== 互动模拟器 ×3（判定规则全部来自原文）===== */
(function(){
  'use strict';
  function $(s){return document.querySelector(s)}
  function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function buzz(k){if(window.__buzz)window.__buzz(k)}

  /* --- 模拟器 1：模型 vs 代码（原文 §1：确定的归代码，模糊的归模型）--- */
  var S1=[
    {t:'算一笔订单的总金额', ok:'code', why:'金额必须分毫不差，代码算 100 万次都一样'},
    {t:'理解用户想干什么', ok:'model', why:'人类意图是模糊的，正是模型擅长的'},
    {t:'从工单里提取关键信息', ok:'model', why:'文本千变万化，需要模型的理解力'},
    {t:'校验密码格式是否合规', ok:'code', why:'规则写死，代码检查是确定的'},
    {t:'把钱从 A 账户转到 B 账户', ok:'code', why:'动钱的副作用必须由代码精确执行，不能让模型自由发挥'},
    {t:'判断客服留言的语气是否焦急', ok:'model', why:'语气判断是语义理解，没有唯一正确答案'}
  ];
  function initS1(){
    var host=$('#sim1Items');if(!host)return;
    var pool=S1.map(function(x,i){return x});
    var order=pool.map(function(x,i){return i});
    order.sort(function(){return Math.random()-.5});
    host.innerHTML='';
    order.forEach(function(idx){
      var it=S1[idx];
      var b=document.createElement('button');
      b.type='button';b.className='sim-item';b.textContent=it.t;
      b.addEventListener('click',function(){
        if(b.disabled)return;
        var pick=(this===null)?'':'';
        b.disabled=true;
        var to=$('#sim1'+(it.ok==='code'?'Code':'Model'));
        if(to)to.appendChild(b);
        /* 判定：点它时就已经分筐——这里改为点任务后弹两个选择 */
      });
      var wrap=document.createElement('div');
      b.addEventListener('click',function handler(e){});
      host.appendChild(b);
    });
    /* 改为点任务后选筐 */
    $$('#sim1Items .sim-item').forEach(function(b,i){
      b.addEventListener('click',function(){
        if(b.disabled)return;
        var idx=Number(b.getAttribute('data-i'));
        var it=S1[idx];
        var pick=prompt2(it.ok);
        function prompt2(){return null}
        /* 简化：按钮自带两个小按钮 */
      });
    });
    /* 简化交互：每个任务点开后出现「代码」「模型」二选一 */
    host.innerHTML='';
    order.forEach(function(idx){
      var it=S1[idx];
      var row=document.createElement('div');
      row.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:8px';
      var b=document.createElement('button');
      b.type='button';b.className='sim-item';b.textContent=it.t;b.setAttribute('data-i',idx);
      var bc=document.createElement('button');
      bc.type='button';bc.className='sim-item';bc.textContent='→ 代码';
      var bm=document.createElement('button');
      bm.type='button';bm.className='sim-item';bm.textContent='→ 模型';
      bc.style.display='none';bm.style.display='none';
      b.addEventListener('click',function(){bc.style.display='';bm.style.display=''});
      function answer(which){
        if(bc.disabled)return;
        bc.disabled=true;bm.disabled=true;b.disabled=true;
        var ok=which===it.ok;
        var target=which==='code'?bc:bm;
        target.classList.add(ok?'right':'wrong');
        var note=$('#sim1Note');
        if(note)note.innerHTML=(ok?'✅ ':'❌ ')+it.t+'：'+it.why+(ok?'':'<br>原文原则：确定的事交给代码，模糊的事交给模型。');
        buzz(ok?'light':'medium');
      }
      bc.addEventListener('click',function(){answer('code')});
      bm.addEventListener('click',function(){answer('model')});
      row.appendChild(b);row.appendChild(bc);row.appendChild(bm);
      host.appendChild(row);
    })
  }

  /* --- 模拟器 2：扇出并行（原文 §5：独立步骤并行跑）--- */
  function initS2(){
    var seq=$('#sim2Seq'),par=$('#sim2Par');
    if(!seq)return;
    var bars=['#sim2A','#sim2B','#sim2C'].map(function(x){return $(x)});
    function reset(){bars.forEach(function(b){b.style.transition='none';b.style.width='0'});void document.body.offsetWidth;bars.forEach(function(b){b.style.transition='width .5s'})}
    function runSequential(){
      reset();
      bars.forEach(function(b,i){setTimeout(function(){b.style.width='100%'},i*1000)});
      var n=$('#sim2Note');
      if(n)n.innerHTML='⏱ 串行：3 秒。每个查询等上一个做完才开始——慢。';
    }
    function runParallel(){
      reset();
      bars.forEach(function(b){setTimeout(function(){b.style.width='100%'},50)});
      var n=$('#sim2Note');
      if(n)n.innerHTML='⚡ 扇出并行：1 秒。三个独立查询同时跑——快 3 倍，结果不变。';
    }
    seq.addEventListener('click',function(){runSequential();buzz('light')});
    par.addEventListener('click',function(){runParallel();buzz('light')});
  }

  /* --- 模拟器 3：循环预算（原文 §6：预算/上限/可衡量目标）--- */
  function initS3(){
    var go=$('#sim3Go'),brake=$('#sim3Brake');
    if(!go)return;
    var n=0,cost=0,tm=null,braked=false;
    function paint(){
      var nn=$('#sim3N'),cc=$('#sim3Cost');
      if(nn)nn.textContent=n;
      if(cc){cc.textContent='¥'+cost.toFixed(2);cc.classList.toggle('ok',braked)}
    }
    function tick(){
      if(braked)return;
      n++;cost+=3.5;paint();
      tm=setTimeout(tick,700);
      var note=$('#sim3Note');
      if(note&&n>=8)note.innerHTML='🔥 还在烧钱！没装刹车的循环不会自己停。点「装上预算刹车」救它。';
    }
    go.addEventListener('click',function(){
      if(tm)clearTimeout(tm);
      n=0;cost=0;braked=false;paint();
      var b=$('#sim3Brake');if(b)b.disabled=false;
      tm=setTimeout(tick,700);
      var note=$('#sim3Note');
      if(note)note.innerHTML='循环跑起来了，每轮 ¥3.50……它不会自己停，因为没人给它设上限。';
      buzz('medium')
    });
    brake.addEventListener('click',function(){
      braked=true;if(tm)clearTimeout(tm);paint();
      var b=$('#sim3Brake');if(b)b.disabled=true;
      var note=$('#sim3Note');
      if(note)note.innerHTML='🛑 已停：成本上限 ¥20 触发，第 '+(Math.ceil(20/3.5))+' 轮刹车。原文：每个循环都要有预算、最大迭代次数和可客观检查的成功条件。';
      buzz('light')
    });
    brake.disabled=true;
  }

  function init(){initS1();initS2();initS3()}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
  else init();
})();

/* ===== 术语链接交互：点击 → 泡泡显示术语卡解释 ===== */
(function(){
  'use strict';
  var TERMS={"智能体": {"en": "Agent", "df": "能自己规划步骤、调用工具、完成任务的 AI 程序，不只是回答问题。"}, "模型": {"en": "Model / LLM", "df": "智能体的「大脑」，负责理解和推理。文档里叫 Gemini Neon 4，实际换成你用的模型即可。"}, "工具": {"en": "Tool", "df": "模型能调用的外部功能，比如查订单、发邮件。相当于给 AI 装上手和脚。"}, "状态": {"en": "State", "df": "任务进行到哪、已经知道什么，相当于 AI 的工作笔记本。"}, "确定性": {"en": "Deterministic", "df": "同样的输入，永远得到同样的结果。比如 1+1 永远等于 2。代码是确定性的，模型不是。"}, "幻觉": {"en": "Hallucination", "df": "模型一本正经地编造不存在的信息。这是为什么重要的事不能只信模型。"}, "不可逆操作": {"en": "Irreversible action", "df": "做了就收不回的动作，比如转钱、删库。必须额外确认。"}, "架构": {"en": "Architecture", "df": "系统的整体搭法——有哪几个部件、各自干什么、怎么配合。"}, "工作流": {"en": "Workflow", "df": "把任务拆成固定步骤，一步步执行，像流水线。"}, "并行": {"en": "Parallel", "df": "几件互不依赖的事同时干，节省时间。"}, "上下文": {"en": "Context", "df": "模型做决定时能看到的信息范围。给太多没用的，反而会干扰它。"}, "护栏": {"en": "Guardrails", "df": "一圈硬性规则，不管模型想干嘛都必须遵守，比如金额上限、审批要求。"}, "审计日志": {"en": "Audit log", "df": "把\"谁在什么时候做了什么\"记下来，出事能查、能追责。"}, "路由": {"en": "Routing", "df": "判断这个任务该走哪条处理路线，像路口的分流牌。"}, "幂等": {"en": "Idempotency", "df": "同一个请求重复发几次，效果跟发一次一样。比如用\"幂等键\"防止重复扣款。"}, "副作用": {"en": "Side effect", "df": "操作改变了外部世界，比如发了邮件、改了数据。相比\"只读查询\"要更谨慎。"}, "输入格式": {"en": "Input schema", "df": "规定工具参数\"必须长什么样\"的说明书，不合格式就拒绝执行。"}, "最小权限": {"en": "Least privilege", "df": "只给完成工作所需的最小权限，不多给一分，出事影响最小。"}, "节点": {"en": "Node", "df": "图里的一个\"工位\"：可以是一个函数、一次模型调用、一个等待状态、或一次人工操作。"}, "边": {"en": "Edge", "df": "工位之间的\"传送带\"，规定了什么条件下走到下一步、传什么数据。"}, "扇出 / 扇入": {"en": "Fan-out / Fan-in", "df": "扇出=把一个任务拆成几路同时跑；扇入=几路结果汇合到一起。"}, "人在环": {"en": "Human in the loop", "df": "关键决策留给人来拍板，机器不能自动放行。"}, "持久化": {"en": "Persistence", "df": "把流程进度存下来，这样等人批完还能接着跑，不会丢。"}, "有界循环": {"en": "Bounded loop", "df": "带上限的循环，\"有界\"=有边界，不会无限跑。"}, "预算": {"en": "Budget", "df": "允许消耗的资源上限：次数、时间、钱。"}, "评估器": {"en": "Evaluator", "df": "负责\"打分判定达标没\"的独立角色。"}, "升级": {"en": "Escalation", "df": "机器搞不定就交给人处理。"}, "交接": {"en": "Handoff", "df": "一个智能体把任务交给另一个时，传递的信息包。"}, "协调者": {"en": "Coordinator", "df": "负责分活和汇总的\"主管\"智能体。"}, "结构化数据": {"en": "Structured data", "df": "格式整齐、字段明确的数据（如 JSON），比大段文字更不容易丢信息。"}, "渐进式披露": {"en": "Progressive disclosure", "df": "信息一层层按需展示，不一次全倒出来。"}, "技能": {"en": "Skill", "df": "打包好的一块专业知识+操作步骤，需要时才加载。"}, "仓库地图": {"en": "Repository map", "df": "代码的\"目录索引\"，让 AI 快速知道东西在哪。"}, "语义记忆": {"en": "Semantic memory", "df": "对稳定偏好和模式的抽象理解，如\"这位用户喜欢简洁的回答\"。"}, "向量库": {"en": "Vector store", "df": "按\"意思相近\"来搜索的存储，适合模糊的语义记忆。"}, "置信度": {"en": "Confidence", "df": "这条记忆有多可信（如 0.86）。弱信号不要轻易记。"}, "来源溯源": {"en": "Provenance", "df": "记下这条记忆从哪来、什么时候、谁给的，方便核对。"}, "轨迹": {"en": "Trajectory", "df": "智能体一路走来的步骤序列。"}, "大模型裁判": {"en": "LLM judge", "df": "用另一个模型来打分，只在\"需要理解意思\"时才用。"}, "评分标准": {"en": "Rubric", "df": "打分的评分细则，规定各项怎么算分。"}, "回归": {"en": "Regression", "df": "改了东西之后，原本好的功能变坏了。"}, "闸门": {"en": "Gate", "df": "发布路上的一道关卡，不过不许往下走。"}, "灰度发布": {"en": "Canary rollout", "df": "先只放给一小部分用户试，没问题再全面放开。"}, "回滚": {"en": "Rollback", "df": "出问题了能一键退回上一个好版本。"}, "可观测性": {"en": "Observability", "df": "通过记录的数据，能看清系统内部在干什么的能力。"}, "追踪": {"en": "Trace", "df": "一次运行的完整事件链，串起来能回放整个过程。"}, "提示词": {"en": "Prompt", "df": "给模型的指令文字，规定角色、规则、输出格式。"}, "生成 vs 审查": {"en": "Generation vs Critique", "df": "\"做\"和\"挑错\"交给不同角色，避免自己既当运动员又当裁判。"}, "全新上下文": {"en": "Fresh context", "df": "审查者不带着执行时的聊天记录，从零开始看，更客观。"}};
  var pop=null, cur=null;
  function ensurePop(){
    if(pop)return pop;
    pop=document.createElement('div');pop.className='term-pop';pop.id='termPop';
    document.body.appendChild(pop);return pop;
  }
  function closePop(){
    if(pop){pop.classList.remove('show');cur=null}
    document.removeEventListener('click',onDoc,false);
  }
  function onDoc(e){
    var tg=e.target;
    if(cur&&(cur.contains(tg)||(pop&&pop.contains(tg))))return;
    closePop();
  }
  document.addEventListener('click',function(e){
    var t=e.target.closest?e.target.closest('.term-link'):null;
    if(!t)return;
    /* 仅课程正文（课节内、非试题区）弹出解释；术语速查表与测试题不加此能力 */
    var sec=t.closest('section.lesson');
    if(!sec||!/^c\d+$/.test(sec.id||''))return;
    if(t.closest('.quiz'))return;
    e.preventDefault();
    var term=t.getAttribute('data-term');
    var d=TERMS[term];
    if(!d)return;
    if(cur===t){closePop();return}
    closePop();
    cur=t;
    var p=ensurePop();
    p.innerHTML='<div class="tp-nm">'+term+(d.en?'<span class="en">'+d.en+'</span>':'')+'</div>'+
      '<div class="tp-df"><b>'+d.df+'</b></div>'+
      '<a href="#gloss">查看完整术语速查表 →</a>';
    var r=t.getBoundingClientRect();
    p.classList.add('show');
    var pw=p.offsetWidth, ph=p.offsetHeight;
    var left=Math.max(10,Math.min(window.innerWidth-pw-10,r.left+r.width/2-pw/2));
    var top=r.top-ph-10;
    if(top<70)top=r.bottom+10;
    p.style.left=left+'px';
    p.style.top=top+'px';
    setTimeout(function(){document.addEventListener('click',onDoc)},0);
  });
  window.addEventListener('scroll',function(){if(cur)closePop()},{passive:true});
})();


var QUIZ_BANK={"board1":{"chapters":[0,1,2,3,4],"items":[{"q":"「可靠智能体」的正确定义是？","o":["一个很大的提示词","围绕模型搭建的软件系统","一个更聪明的模型","一个自动化脚本"],"a":1,"e":"原文 §1：可靠智能体不是一个大提示词，而是围绕模型构建的软件系统。","s":"§1 Core idea"},{"q":"原文公式里，智能体系统由哪六部分组成？","o":["模型+提示词","模型+工具+状态+控制流+护栏+评估","模型+数据库","模型+插件+内存"],"a":1,"e":"原文 §1：Agent system = Model + Tools + State + Control flow + Guardrails + Evals。","s":"§1 Core idea"},{"q":"「不可逆操作」原文建议怎么处理？","o":["直接让模型决定","校验+确认+审计","跳过不做","多试几次"],"a":1,"e":"原文 §1：Irreversible action → validation + confirmation + audit。","s":"§1 Core idea"},{"q":"什么时候可以从单个智能体升级到专家团队？","o":["任务稍微变难时","存在稳定且独立的职责分区时","模型不够快时","想要更多智能体时"],"a":1,"e":"原文 §2 决策树第 2 步：有稳定、独立的职责分区才引入专家智能体。","s":"§2 Choosing an architecture"},{"q":"「必须重复执行直到满足客观标准」应该用哪种架构？","o":["顺序工作流","有界循环+外部评估器","单个智能体","图工作流"],"a":1,"e":"原文 §2 决策树第 5 步：用带外部评估器的有界循环。","s":"§2 Choosing an architecture"},{"q":"原文反对「什么场景都上图」的理由是？","o":["图画不出来","几个函数加一个智能体常常更快、更省、更好维护","图不能审批","图不支持并行"],"a":1,"e":"原文 §2 When not to use a graph：不要因为「agentic」就上图。","s":"§2 Choosing an architecture"},{"q":"生产级架构中，确定性的路由器由什么实现？","o":["模型自行判断","代码/策略节点","用户手选","随机分配"],"a":1,"e":"原文 §3 流水线：Deterministic router 是确定性节点。","s":"§3 Recommended production architecture"},{"q":"四层护卫中「Guard 层」不包含哪项？","o":["schema 校验","成本预算","工具白名单","生成更优雅的文案"],"a":3,"e":"原文 §3 Guard 层是确定性控制：校验/测试/lint/扫描/预算/白名单/服务端鉴权，不含文案生成。","s":"§3 Recommended production architecture"},{"q":"Review 层为什么要求独立上下文？","o":["省成本","评审者不能为生成者辩护，同上下文会自圆其说","速度更快","格式统一"],"a":1,"e":"原文 §3 Layer 3：生成与批评分离，评审在新上下文运行。","s":"§3 Recommended production architecture"},{"q":"好工具的公开接口应该比底层服务？","o":["更宽","更窄","一样","无所谓"],"a":1,"e":"原文 §4：工具是与真实世界的契约，公开接口应窄于底层服务。","s":"§4 Tool design"},{"q":"为什么禁止 manage_order(order_id, action, options) 这种宽工具？","o":["名字太长","宽接口让模型乱传参数、难以校验","运行慢","不兼容"],"a":1,"e":"原文 §4：避免宽工具，优先窄操作（get/check/preview/create 分开）。","s":"§4 Tool design"},{"q":"退款金额应该由谁计算？","o":["模型","代码","用户","随便"],"a":1,"e":"原文 §4：模型不应计算精确退款金额、验证自身权限或声称操作成功——代码必须做这些。","s":"§4 Tool design"},{"q":"架构选型的总原则是？","o":["一步到位上最复杂的","从能解决问题的最小设计开始，有可衡量的理由才加复杂度","永远单智能体","永远多智能体"],"a":1,"e":"原文 §2：Start with the smallest design that can solve the problem。","s":"§2 Choosing an architecture"},{"q":"「一个模型加 2~5 个工具能可靠解决吗」——是的话选什么？","o":["专家团队","单个智能体","图工作流","有界循环"],"a":1,"e":"原文 §2 决策树第 1 步：Yes→start with one agent。","s":"§2 Choosing an architecture"},{"q":"审计日志（Audit log）在流水线的哪个位置？","o":["最前面","输出校验之后、响应之前","没有这环节","用户侧"],"a":1,"e":"原文 §3 流水线末段：Output validation → Audit log → Response。","s":"§3 Recommended production architecture"},{"q":"鉴权（Authorization）应该在哪一侧执行？","o":["客户端","服务端","模型自己判断","都行"],"a":1,"e":"原文 §3 Guard 层：server-side authorization for every action；§18 同。","s":"§3 Recommended production architecture"},{"q":"技能（Skill）的元数据必须说清什么？","o":["作者是谁","何时适用（when the skill applies）","版本号","价格"],"a":1,"e":"原文 §8：Skill metadata must explain precisely when the skill applies。","s":"§8 Context and skills"},{"q":"技能指令里应定义什么？","o":["只有目标","流程、约束、校验步骤、停止条件","只有代码","只有示例"],"a":1,"e":"原文 §8：instructions should define process, constraints, validation steps, stopping conditions。","s":"§8 Context and skills"},{"q":"references/ 和 scripts/ 在技能目录里什么时候加载？","o":["一上来全加载","执行阶段按需加载","从不加载","每周加载"],"a":1,"e":"原文 §8 三阶段：Execution 时才 load supporting scripts and references。","s":"§8 Context and skills"},{"q":"「strict schemas」在基线阶段就要求，是为了？","o":["好看","输入输出可校验，错误早暴露","占内存","默认值"],"a":1,"e":"原文 §16 Phase 1：strict schemas；工具设计一脉相承。","s":"§16 Implementation roadmap"}]},"board2":{"chapters":[5,6,7],"items":[{"q":"图里「边（Edge）」携带什么？","o":["颜色和宽度","转移条件与数据契约","模型名字","用户密码"],"a":1,"e":"原文 §5：Edge = transition condition and data contract。","s":"§5 Graph engineering"},{"q":"扇出（fan-out）的前提条件是？","o":["任务之间互相独立","任务有先后依赖","任务都要调模型","任务都在同一台机器"],"a":0,"e":"原文 §5：Independent reads run concurrently；并行只用于真正独立的读取。","s":"§5 Graph engineering"},{"q":"join 节点做什么？","o":["随机挑一个分支","等所有必需分支完成并合并成类型化对象","取消慢分支","重新运行失败分支"],"a":1,"e":"原文 §5：join 等待所有必需分支并把结果合并进类型化对象。","s":"§5 Graph engineering"},{"q":"路由该用模型还是代码？","o":["永远用模型","选项集封闭且信号在结构化数据里→代码；开放式自然语言→模型+白名单校验","永远用代码","看心情"],"a":1,"e":"原文 §5 Routing：确定性路由优先；模型路由事后必须对照 allowlist 校验。","s":"§5 Graph engineering"},{"q":"人工审批的正确实现是？","o":["在提示词里写「请等待批准」","工作流在应用层真实持久化状态并暂停，人决策后 resume","发邮件等人回复","让模型自己等"],"a":1,"e":"原文 §5 Human in the loop：不要用提示词模拟等待，要在应用层停下。","s":"§5 Graph engineering"},{"q":"循环适合哪类任务？","o":["开放式无边界任务","有界、重复、可验证的任务","创意写作","任何任务"],"a":1,"e":"原文 §6：Loops work well for bounded, repetitive, verifiable tasks。","s":"§6 Loop engineering"},{"q":"原文列出的循环必备项不包括？","o":["max_iterations","max_cost","可衡量的成功条件","每天早上重启"],"a":3,"e":"原文 §6：必备 max_iterations/max_duration/max_tokens 或 max_cost/可衡量成功条件/动作白名单/重复失败停止/预算耗尽后人工升级。","s":"§6 Loop engineering"},{"q":"「Runaway loop」的成因是？","o":["模型太聪明","没有停止规则，token 和钱一直烧","用户太多","网络太慢"],"a":1,"e":"原文 §6 失败 1：Runaway loops——no stop rule。","s":"§6 Loop engineering"},{"q":"重复失败几次就应该停？","o":["从不","达到预设阈值（示例代码里是 2 次）","100 次","由模型自己决定"],"a":1,"e":"原文 §6 示例代码：repeated_failure_count >= 2 就 break。","s":"§6 Loop engineering"},{"q":"一个循环想产出大型多部件产物，原文怎么建议？","o":["加大预算","拆成图，图里每个节点内部再放小循环","换模型","放弃任务"],"a":1,"e":"原文 §6 失败 4 的修法：move complex work into a graph with smaller loops inside nodes。","s":"§6 Loop engineering"},{"q":"专家智能体的「专」来自哪里？","o":["不同的底层模型","各自的指令、工具和上下文","更大的参数量","更贵的订阅"],"a":1,"e":"原文 §7：All specialists may use the same underlying model；角色来自指令、工具、上下文。","s":"§7 Agent teams and handoffs"},{"q":"交接（handoff）应该用什么形式？","o":["自由发挥的总结","结构化数据（任务ID、事实、证据、请求的下一步动作）","一句话口头描述","截图"],"a":1,"e":"原文 §7：能用结构化数据就不要用自由格式总结。","s":"§7 Agent teams and handoffs"},{"q":"「Unverified autonomy」指？","o":["没有鉴权","智能体在被污染的上下文里给自己的工作打分","没有加密","没有测试"],"a":1,"e":"原文 §6 失败 2：the agent grades its own work in a polluted context。","s":"§6 Loop engineering"},{"q":"「make it better」这种目标的问题在于？","o":["太简单","没有可衡量的完成条件，循环停不下来","太长","用户看不懂"],"a":1,"e":"原文 §6 失败 3：Uncheckable goals，无可衡量的完成条件。","s":"§6 Loop engineering"},{"q":"预算耗尽后正确做法是？","o":["继续烧","升级给人工处理（escalate to human）","直接宣布成功","删日志"],"a":1,"e":"原文 §6 代码：return escalate_to_human(state)。","s":"§6 Loop engineering"},{"q":"协调者（Coordinator）的本质职责是？","o":["自己干活","把任务分派给正确的专家并验收交接","训练模型","写文档"],"a":1,"e":"原文 §7 图与评估两点：委派是否正确、事实是否完整传递。","s":"§7 Agent teams and handoffs"},{"q":"交接数据里 facts / evidence / uncertainties 的作用？","o":["装饰","事实、证据、不确定点让接收方不用猜","加密","压缩"],"a":1,"e":"原文 §7 JSON 结构：三字段让交接信息完整可查。","s":"§7 Agent teams and handoffs"},{"q":"requested_next_action 字段的意义是？","o":["无意义","接收方拿到明确的下一步，不用自由发挥","记录时间","存日志"],"a":1,"e":"原文 §7 示例：requested_next_action: check_refund_eligibility。","s":"§7 Agent teams and handoffs"},{"q":"专家拆分的成本是什么？","o":["没有成本","委派与交接可能失败，多智能体有协调成本","电力成本","不需要上下文"],"a":1,"e":"原文 §2 表格：Agent team 风险=Delegation and handoff failures。","s":"§7 Agent teams and handoffs"},{"q":"确定性路由的适用条件是？","o":["任何情况","选项集封闭、信号已在结构化数据里","只有自然语言","需要创意时"],"a":1,"e":"原文 §5 Routing：closed option set + signal present in structured data。","s":"§5 Graph engineering"}]},"board3":{"chapters":[8,9],"items":[{"q":"技能加载的三阶段顺序是？","o":["执行→激活→发现","发现→激活→执行","激活→发现→执行","一次性全加载"],"a":1,"e":"原文 §8：Discovery（只读名字简介）→ Activation（任务匹配才加载 SKILL.md）→ Execution（用到才加载脚本）。","s":"§8 Context and skills"},{"q":"系统提示词里应该放整本手册吗？","o":["应该，越多越好","不应该，大系统提示词会过时并挤占有用上下文","只放目录都不放","放视频链接"],"a":1,"e":"原文 §8：Large system prompts become stale and displace useful context；用简明的仓库地图替代。","s":"§8 Context and skills"},{"q":"仓库地图（repository map）的作用是？","o":["替代所有文档","让智能体先定位再按需阅读","美化输出","提高网速"],"a":1,"e":"原文 §8：Before editing, locate the nearest tests and read the relevant domain rule——地图是为了按需定位。","s":"§8 Context and skills"},{"q":"订单号、日期这类精确事实存哪？","o":["向量库","SQL/事务型数据库","原始音频","提示词"],"a":1,"e":"原文 §9 表格：Structured facts → SQL/transactional DB，key-based query。","s":"§9 Agent memory"},{"q":"语义记忆（稳定偏好）用什么检索？","o":["精确 key 查询","相似度搜索","遍历全表","手动翻找"],"a":1,"e":"原文 §9 表格：Semantic understanding → vector store，similarity search。","s":"§9 Agent memory"},{"q":"语义抽取应该在哪条路径上跑？","o":["实时关键路径上","异步、延迟不敏感路径","开机时同步跑","每条消息都跑"],"a":1,"e":"原文 §9：Run semantic extraction outside the latency-critical path。","s":"§9 Agent memory"},{"q":"记忆条目应该记录哪些元信息？","o":["只要内容","来源、时间、所有者、置信度、删除策略","只要时间","只要用户名"],"a":1,"e":"原文 §9：Store source, time, owner, confidence, and deletion policy。","s":"§9 Agent memory"},{"q":"用户对记忆有什么权利？","o":["无","查看、更正、删除","只能看","只能删光"],"a":1,"e":"原文 §9：Let users inspect, correct, and delete their memories。","s":"§9 Agent memory"},{"q":"原始音视频文件应该存哪？","o":["向量库","对象存储（object storage），显式引用","提示词","聊天记录"],"a":1,"e":"原文 §9 表格：Raw artifacts 用对象存储，显式引用。","s":"§9 Agent memory"},{"q":"写入记忆的时机规则是？","o":["想到就写","确认的事实立即写；语义记忆只从足够强的信号创建","从不写","只写负面"],"a":1,"e":"原文 §9 Writing rules：立即写确认事实/强信号才建语义记忆。","s":"§9 Agent memory"},{"q":"会话开始时要做哪三件事？","o":["发邮件","从 SQL 载入精确事实/检索相关语义记忆/构建有界上下文","清空所有记忆","问用户所有事"],"a":1,"e":"原文 §9 Session lifecycle 图。","s":"§9 Agent memory"},{"q":"会话结束时要做什么？","o":["直接关机","抽取持久理解/去重合并过期/保存来源与置信度","删除全部记忆","什么都不做"],"a":1,"e":"原文 §9 Session end 三步。","s":"§9 Agent memory"},{"q":"示例语义记忆里 confidence: 0.86 表示？","o":["进度百分比","这条记忆的置信度","折扣率","用户满意度"],"a":1,"e":"原文 §9 示例 JSON：confidence=置信度，配合来源使用。","s":"§9 Agent memory"},{"q":"expires_at 字段的作用？","o":["装饰","记忆有生命周期，到期失效","记录创建时间","加密"],"a":1,"e":"原文 §9 示例 JSON 与 §18：支持 TTL/更正/删除。","s":"§9 Agent memory"},{"q":"「sensitivity: low」属于记忆的什么标注？","o":["速度","敏感级（隐私分级）","温度","优先级"],"a":1,"e":"原文 §9 示例 JSON：sensitivity 是敏感级标注。","s":"§9 Agent memory"},{"q":"记忆为什么不能全塞一个向量库？","o":["向量库贵","不同记忆类型存取方式不同，混放检索不准也难管理","向量库慢","没这个说法"],"a":1,"e":"原文 §9 开头：Do not put all memory into one vector store。","s":"§9 Agent memory"},{"q":"会话期间（During session）确认事实怎么写？","o":["不写","同步写（synchronously）","周末写","异步写"],"a":1,"e":"原文 §9：Write confirmed facts synchronously。","s":"§9 Agent memory"},{"q":"会话期间语义抽取怎么跑？","o":["同步","排队异步（asynchronously）","不开","每秒"],"a":1,"e":"原文 §9：Queue semantic extraction asynchronously。","s":"§9 Agent memory"},{"q":"「Do not treat raw media as memory automatically」的意思是？","o":["不能存媒体","原始媒体默认不算记忆，要显式引用","媒体无用","媒体要删"],"a":1,"e":"原文 §9 Writing rules。","s":"§9 Agent memory"},{"q":"语义记忆示例里 source_session_ids 的作用是？","o":["装饰","溯源：这条记忆从哪些会话提炼","计数","加密"],"a":1,"e":"原文 §9 示例 JSON：provenance（来源追踪）。","s":"§9 Agent memory"}]},"board4":{"chapters":[10,11,12],"items":[{"q":"评估的两个层次是？","o":["好看和好用","结果（outcome）和轨迹（trajectory）","速度和成本","点赞和转发"],"a":1,"e":"原文 §10：Outcome 最终结果对不对；Trajectory 步骤序列对不对。","s":"§10 Evaluation strategy"},{"q":"「有说服力的文字回复」能证明外部操作真的发生了吗？","o":["能","不能， convincing 的文本不证明外部动作发生","部分能","看模型"],"a":1,"e":"原文 §10：A convincing text response does not prove that the external action happened。","s":"§10 Evaluation strategy"},{"q":"意义与质量类评估用什么方法？","o":["代码","LLM 裁判","不用评","用户投票"],"a":1,"e":"原文 §10 表格：Meaning and quality → LLM judge（清晰度/完整度/rubric 符合度）。","s":"§10 Evaluation strategy"},{"q":"评估集必须覆盖的边界情况不包括？","o":["工具不可用","重复副作用请求","提示词注入","用户头像好不好看"],"a":3,"e":"原文 §10 覆盖清单：正常/边界/缺失冲突数据/工具不可用/重复副作用/多轮需求变化/注入/错误交接/延迟超支/取消拒绝。","s":"§10 Evaluation strategy"},{"q":"怎么证明评估器本身可信？","o":["直接信","在标注样本上先测：已知好结果通过、已知坏结果失败","跑一次就行","看分数高低"],"a":1,"e":"原文 §10 Test the evaluator：known-good passes、known-bad fails。","s":"§10 Evaluation strategy"},{"q":"发布闸门里 critical_cases_pass_rate 要求？","o":["≥50%","≥95%","100%","无所谓"],"a":2,"e":"原文 §10 release gate：critical_cases_pass_rate = 100%，overall ≥95%，side_effect_errors=0。","s":"§10 Evaluation strategy"},{"q":"CI/CD 闸门的正确顺序是？","o":["先人工批准再测试","先便宜的客观检查（format/lint/测试/扫描）再语义审查再人工批准","只跑单元测试","直接部署"],"a":1,"e":"原文 §11：cheap objective checks before semantic review。","s":"§11 CI/CD and deterministic gates"},{"q":"怎么防止智能体「作弊」测试？","o":["相信它","闸门配置放在智能体写权限之外，改测试需单独批准","多测几遍","换模型"],"a":1,"e":"原文 §11：Keep gate configuration outside the agent's write scope；Existing tests require separate approval。","s":"§11 CI/CD and deterministic gates"},{"q":"闸门失败时返回给智能体什么？","o":["模糊提示","原始诊断信号：规则ID、文件、行号、断言","什么都不给","直接上线"],"a":1,"e":"原文 §11：return the raw diagnostic signal: rule ID, file, line, and assertion。","s":"§11 CI/CD and deterministic gates"},{"q":"最小追踪事件集不包括？","o":["run_started","model_called","approval_received","用户的心情"],"a":3,"e":"原文 §12：从 run_started 到 run_completed/failed/escalated 的事件链。","s":"§12 Observability"},{"q":"日志里绝对不能出现？","o":["耗时","模型版本","机密与未脱敏的敏感数据","工具名"],"a":2,"e":"原文 §12：Never place secrets or unredacted sensitive data in logs。","s":"§12 Observability"},{"q":"为什么记录模型/提示词/工具的版本？","o":["好看","调试与评估需要知道当时用的是哪一版","占内存","广告需要"],"a":1,"e":"原文 §12 Record：model, prompt, and tool versions。","s":"§12 Observability"},{"q":"参考答案（Reference answer）评估适合？","o":["开放式任务","答案稳定且已知的任务","从不适用","创意任务"],"a":1,"e":"原文 §10 表格：stable tasks with known answers。","s":"§10 Evaluation strategy"},{"q":"「要求（Requirements）」型评估用什么实现？","o":["精确比较器","checker（检查器）","LLM 裁判","不用实现"],"a":1,"e":"原文 §10 表格：Requirements 用 checker，适用多有效答案任务。","s":"§10 Evaluation strategy"},{"q":"工具评估要验证「没有不必要的调用」，意义是？","o":["省 token","多余调用意味着智能体决策混乱，是轨迹问题","速度","美观"],"a":1,"e":"原文 §10 Tool evaluation：absence of unnecessary calls。","s":"§10 Evaluation strategy"},{"q":"评估金融操作时用什么？","o":["真钱直接跑","mock 或沙箱","不评估","让用户测"],"a":1,"e":"原文 §10：金融与外部变更用 mock 或沙箱。","s":"§10 Evaluation strategy"},{"q":"评估器对「不完整答案」的正确行为？","o":["默默补全","不得悄悄补全","判满分","忽略"],"a":1,"e":"原文 §10：incomplete answers are not silently completed。","s":"§10 Evaluation strategy"},{"q":"为什么一次成功运行不能证明可靠？","o":["运气成分，要重复关键用例测通过率","代码会过期","用户会变","没有为什么"],"a":0,"e":"原文 §10 Stability：一次成功不能确立可靠性。","s":"§10 Evaluation strategy"},{"q":"p95_latency 指的是？","o":["平均延迟","95% 的请求在此时间内完成","最大延迟","最小延迟"],"a":1,"e":"原文 §10 release gate：p95_latency <= target。","s":"§10 Evaluation strategy"},{"q":"新测试为什么要先对旧实现跑一遍？","o":["仪式感","证明它真能抓住错误（先失败才有效）","传统","省时间"],"a":1,"e":"原文 §11：新测试必须先对旧实现失败。","s":"§11 CI/CD and deterministic gates"},{"q":"阻止 skip 标签和削弱断言的目的是？","o":["美观","防止智能体或人悄悄架空测试","省时间","减少日志"],"a":1,"e":"原文 §11：Block unexpected skip tags, weakened assertions。","s":"§11 CI/CD and deterministic gates"},{"q":"flakiness（测试抖动）怎么发现？","o":["看运气","重跑测试","删掉测试","不管它"],"a":1,"e":"原文 §11：Re-run tests to detect flakiness。","s":"§11 CI/CD and deterministic gates"},{"q":"tool_requested 和 tool_validated 两个事件之间发生了什么？","o":["没有事","工具参数被 schema 校验","模型睡觉","发邮件"],"a":1,"e":"原文 §12 事件链：请求工具、校验、完成是独立事件。","s":"§12 Observability"},{"q":"stopping reason 为什么要记录？","o":["无所谓","区分成功完成/失败/升级，是调试和评估的关键","凑数","美观"],"a":1,"e":"原文 §12 Record：stopping reason。","s":"§12 Observability"},{"q":"「meaning and quality」为什么必须用 LLM 裁判而不是代码？","o":["代码写不出","这类标准本质需要解释判断，代码无法穷举","裁判便宜","裁判快"],"a":1,"e":"原文 §10：Use a model judge only when the criterion genuinely requires interpretation。","s":"§10 Evaluation strategy"},{"q":"「correct tool selection」评估什么？","o":["界面","智能体是否选对了工具","网速","价格"],"a":1,"e":"原文 §10 Tool evaluation 第一条。","s":"§10 Evaluation strategy"},{"q":"「required call order」为什么值得单独测？","o":["美观","顺序错了结果可能对但过程危险（如先写后查）","速度","习惯"],"a":1,"e":"原文 §10 Tool evaluation：required call order。","s":"§10 Evaluation strategy"},{"q":"「no duplicated side effects」检查什么？","o":["界面","没有重复副作用（同一操作扣两次钱）","速度","日志"],"a":1,"e":"原文 §10 Tool evaluation + 幂等呼应。","s":"§10 Evaluation strategy"},{"q":"「agreement between the real tool result and the final response」防止？","o":["网速慢","模型说的和工具实际返回的不一致（谎报成功）","文件太大","日志太长"],"a":1,"e":"原文 §10 Tool evaluation 最后一条。","s":"§10 Evaluation strategy"},{"q":"「rubric is applied consistently across different wording」测什么？","o":["字体","评分标准对不同措辞的一致性","网速","价格"],"a":1,"e":"原文 §10 Test the evaluator 最后一条。","s":"§10 Evaluation strategy"}]},"board5":{"chapters":[13,14,16,17,19],"items":[{"q":"项目结构里 tools/ 为什么要分 read/ 和 write/？","o":["文件夹好看","读写分离是安全边界（§18 检查项）","编译需要","历史习惯"],"a":1,"e":"原文 §13 结构 + §18：Read and write operations are separated。","s":"§13 Suggested project structure"},{"q":"系统提示词模板的核心定位是？","o":["替代应用层控制","定义行为，不替代应用层控制","存放密钥","替代测试"],"a":1,"e":"原文 §14：Use the prompt to define behavior, not to replace application-level controls。","s":"§14 System prompt template"},{"q":"输出契约里的 status 不包括？","o":["continue","done","blocked","win"],"a":3,"e":"原文 §14：status = continue | done | needs_input | blocked。","s":"§14 System prompt template"},{"q":"模型什么情况下才能声称成功？","o":["自己觉得差不多时","工具返回确认之后","用户没异议时","永远不能"],"a":1,"e":"原文 §14 规则 3：Do not claim success until a tool returns confirmation。","s":"§14 System prompt template"},{"q":"独立评审者被要求「不得辩护主智能体的决策」，为什么？","o":["节省 token","评审必须独立，不能既当运动员又当裁判","显得专业","格式统一"],"a":1,"e":"原文 §15：You did not create the result and must not defend the primary agent's decisions。","s":"§15 Independent reviewer prompt"},{"q":"评审输出里 blocking_issues 和 non_blocking_issues 为什么要分开？","o":["好看","区分「挡发布」的缺陷和「建议」改进","加密需要","没为什么"],"a":1,"e":"原文 §15：Separate blocking defects from recommendations。","s":"§15 Independent reviewer prompt"},{"q":"路线图第一阶段（基线）包含什么？","o":["多智能体","一个智能体+2~5 个只读工具+严格 schema+全链路追踪+20~30 个评估用例","记忆系统","金丝雀发布"],"a":1,"e":"原文 §16 Phase 1: one agent; two to five read-only tools; strict schemas; full tracing; limits; 20–30 eval cases。","s":"§16 Implementation roadmap"},{"q":"金丝雀发布（canary rollout）属于第几阶段？","o":["一","三","六（生产加固）","没有这阶段"],"a":2,"e":"原文 §16 Phase 6: canary rollout and rollback。","s":"§16 Implementation roadmap"},{"q":"下面哪个是原文点名的反模式？","o":["精确规则写进代码","让智能体给自己打分（同上下文）","循环装预算","结构化交接"],"a":1,"e":"原文 §17：An agent grading its own work in the same context 是反模式。","s":"§17 Anti-patterns"},{"q":"「把依赖步骤并行化」为什么是错的？","o":["不省时间","并行只适用于真正独立的步骤，依赖步骤会互相等出错误","费电","不酷"],"a":1,"e":"原文 §17：Parallelizing dependent steps 是反模式（§5 同样强调 independent 才并行）。","s":"§17 Anti-patterns"},{"q":"一句话公式「把模型当会思考但不完全可靠的大脑」后半句是？","o":["让它多读书","用代码、流程、检查把它围起来","给它更多权限","换更好的模型"],"a":1,"e":"原文 §19 Compact operating formula：Move exact rules into code / Put mandatory steps in a graph / gates before release。","s":"§19 Compact operating formula"},{"q":"没有确定性闸门和回归评估，原文的态度是？","o":["可以发","不发布（Do not release）","看心情发","打折发布"],"a":1,"e":"原文 §19 最后一句：Do not release without deterministic gates and regression evals。","s":"§19 Compact operating formula"},{"q":"evals/ 目录下的 cases/rubrics/metrics 各放什么？","o":["代码","用例/评分标准/指标","图片","密钥"],"a":1,"e":"原文 §13 结构：evals/cases、rubrics、metrics。","s":"§13 Suggested project structure"},{"q":"policies/ 和 reviewers/ 为什么独立成目录？","o":["好看","策略与评审是独立于模型的确定性组件","习惯","加密"],"a":1,"e":"原文 §3 四层护卫与 §13 结构呼应。","s":"§13 Suggested project structure"},{"q":"规则 1「Never invent tool results」防的是什么？","o":["幻觉","模型编造工具结果/外部事实/已完成动作","慢","贵"],"a":0,"e":"原文 §14 规则 1。","s":"§14 System prompt template"},{"q":"「If data conflicts, expose the conflict」的意思是？","o":["隐瞒冲突","把冲突摆出来请求决策","自己挑一个","删除数据"],"a":1,"e":"原文 §14 规则 4。","s":"§14 System prompt template"},{"q":"「Do not repeat an action indefinitely」对应输出什么？","o":["继续跑","返回结构化 blocker（阻塞报告）","重试一万次","静默"],"a":1,"e":"原文 §14 规则 7。","s":"§14 System prompt template"},{"q":"输出契约里 uncertainties 字段让谁看？","o":["没人","调用方/应用层知道哪里不确定","只有模型","只有用户"],"a":1,"e":"原文 §14 输出 JSON。","s":"§14 System prompt template"},{"q":"评审者输入里为什么必须有 tool trace？","o":["装饰","对照证据核查声明","增加长度","加密"],"a":1,"e":"原文 §15：Verify that claims are supported by evidence。","s":"§15 Independent reviewer prompt"},{"q":"「Do not silently repair the result」是评审者的什么约束？","o":["可以修","不得悄悄替生成者修结果","必须修","修了再说"],"a":1,"e":"原文 §15 流程 5：只评不改。","s":"§15 Independent reviewer prompt"},{"q":"Phase 2「Safe actions」的核心是？","o":["加模型","读写分离+幂等键+策略检查+副作用确认+审计日志","记忆系统","金丝雀"],"a":1,"e":"原文 §16 Phase 2 清单。","s":"§16 Implementation roadmap"},{"q":"「regression cases from every incident」的意思是？","o":["事故不用记录","每次事故都变成回归用例，防止再犯","删掉事故","事故不用管"],"a":1,"e":"原文 §16 Phase 6 与 §18：Incidents become regression cases。","s":"§16 Implementation roadmap"},{"q":"「Adding more agents as a default solution」为什么是反模式？","o":["智能体太贵","默认加智能体不等于解决问题，先确认架构必要性","耗电","难看"],"a":1,"e":"原文 §17 反模式清单。","s":"§17 Anti-patterns"},{"q":"「Passing an entire chat instead of a structured handoff」错在？","o":["太长","整段聊天让接收方自己猜，信息密度低且易错","费流量","慢"],"a":1,"e":"原文 §17：结构化交接优于传整段聊天。","s":"§17 Anti-patterns"},{"q":"prompts/ 目录里至少有哪两个文件？","o":["a.md","system.md 和 reviewer.md","main.py","README"],"a":1,"e":"原文 §13 结构：prompts/system.md、prompts/reviewer.md。","s":"§13 Suggested project structure"},{"q":"「Validate the JSON at the application layer」的位置在？","o":["模型内","应用层（代码）","数据库","前端"],"a":1,"e":"原文 §14 结尾：应用层校验 JSON 并拒绝未知动作。","s":"§14 System prompt template"},{"q":"「reject unknown actions」防的是什么？","o":["慢","模型调用了未注册/未授权的工具","乱码","崩溃"],"a":1,"e":"原文 §14 结尾。","s":"§14 System prompt template"},{"q":"评审者输出的 recommended_next_action 有哪些取值？","o":["任意","accept | revise | human_review","yes/no","1-10"],"a":1,"e":"原文 §15 输出 JSON。","s":"§15 Independent reviewer prompt"},{"q":"Phase 3「Workflow」加入的是？","o":["记忆","类型化状态/确定性策略节点/路由/持久化恢复/人工审批/并行独立读取","金丝雀","多智能体"],"a":1,"e":"原文 §16 Phase 3 清单。","s":"§16 Implementation roadmap"},{"q":"Phase 4「Specialization」的拆分原则是？","o":["想拆就拆","只沿稳定的职责边界拆","按团队人数","随机"],"a":1,"e":"原文 §16 Phase 4：split only along stable responsibility boundaries。","s":"§16 Implementation roadmap"}]}};

/* ===== 章节测 / 全书测引擎 ===== */
(function(){
  'use strict';
  function $(s){return document.querySelector(s)}
  function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function shuffle(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t}return a}
  var EXAMS={
    b1:{name:'入门 · 先建立直觉',bank:'board1',n:5},
    b2:{name:'核心 · 两种控制系统',bank:'board2',n:5},
    b3:{name:'大脑 · 知识与记忆',bank:'board3',n:5},
    b4:{name:'可靠 · 怎么保证质量',bank:'board4',n:5},
    b5:{name:'落地 · 从想法到产品',bank:'board5',n:5},
    final:{name:'全书综合测试',bank:'all',n:20}
  };
  var cur=null,answers=[],idx=0;
  function pick(bankName,n){
    var pool=[];
    if(bankName==='all'){
      Object.keys(QUIZ_BANK).forEach(function(k){pool=pool.concat(QUIZ_BANK[k].items)});
    }else pool=QUIZ_BANK[bankName].items.slice();
    return shuffle(pool.slice()).slice(0,n)
  }
  function start(key){
    var cfg=EXAMS[key];if(!cfg)return;
    cur={key:key,cfg:cfg,qs:pick(cfg.bank,cfg.n)};
    answers=[];idx=0;
    $('#examTitle').textContent=cfg.name;
    $('#examroom').hidden=false;
    $('#examResult').innerHTML='';
    render();
    var room=$('#examroom');if(room&&room.scrollIntoView){try{room.scrollIntoView({behavior:'smooth',block:'start'})}catch(e){}}
  }
  function render(){
    var q=cur.qs[idx];
    $('#examProg').textContent='第 '+(idx+1)+' 题 / 共 '+cur.qs.length+' 题';
    var h='<div class="eq"><div class="eq-q">Q'+(idx+1)+'. '+q.q+'</div><div class="eq-opts">';
    for(var i=0;i<q.o.length;i++){
      var cls=answers[idx]===undefined?'':(i===q.a?' right':(i===answers[idx]?' wrong':''));
      h+='<button type="button" data-eo="'+i+'"'+(answers[idx]!==undefined?' disabled':'')+' class="'+cls+'">'+String.fromCharCode(65+i)+'. '+q.o[i]+'</button>'
    }
    h+='</div>';
    if(answers[idx]!==undefined){
      h+='<div class="eq-exp">'+(answers[idx]===q.a?'✅ 答对了。':'❌ 正确答案：'+String.fromCharCode(65+q.a)+'. '+q.o[q.a])+' '+q.e+'</div>';
      h+='<div class="exam-src">出处：'+q.s+'</div>';
      if(idx===cur.qs.length-1)h+='<button type="button" id="examSubmit2" style="margin-top:12px;width:100%;border:none;border-radius:10px;background:var(--brand);color:#fff;font-weight:800;padding:12px;cursor:pointer">交卷看分</button>';
      else h+='<button type="button" id="examNext2" style="margin-top:12px;width:100%;border:1.5px solid var(--brand);background:var(--brand-soft);color:var(--brand);font-weight:800;padding:11px;border-radius:10px;cursor:pointer">下一题</button>';
    }
    h+='</div>';
    $('#examQ').innerHTML=h;
    $('#examPrev').hidden=idx===0;
    $('#examNext').hidden=true;
    $('#examSubmit').hidden=true;
    /* 交卷后题目区整体锁定：隐藏导航与选项，避免 prev 复活题目与结果并存 */
    $$('#examQ [data-eo]').forEach(function(b){
      b.addEventListener('click',function(){
        if(answers[idx]!==undefined)return;
        var i=Number(b.getAttribute('data-eo'));
        answers[idx]=i;
        if(window.__buzz)window.__buzz(i===q.a?'light':'medium');
        render();
      })
    });
    var nx=$('#examNext2');
    if(nx)nx.addEventListener('click',function(){if(idx<cur.qs.length-1){idx++;render()}});
    var sb=$('#examSubmit2');
    if(sb)sb.addEventListener('click',finish);
  }
  function lockExam(){
    $('#examQ').innerHTML='';
    $('#examPrev').hidden=true;
    $('#examNext').hidden=true;
    $('#examSubmit').hidden=true;
  }
  function finish(){
    lockExam();
    var right=0;
    cur.qs.forEach(function(q,i){if(answers[i]===q.a)right++});
    var total=cur.qs.length;
    var pct=Math.round(right/total*100);
    var msg;
    if(pct===100)msg='🏆 满分！可以去应聘 Google 了 😎';
    else if(pct>=80)msg='🎉 优秀！这个板块你已经吃透了。';
    else if(pct>=60)msg='👍 及格！错题解析回原文看看。';
    else msg='🌱 别急，回对应课程再读一遍，测试随时再来。';
    $('#examResult').innerHTML='<div class="final-line">'+right+' / '+total+'（'+pct+' 分）</div><div style="text-align:center;font-size:.86rem">'+msg+'</div>';
    if(window.__buzz)window.__buzz(right/total>=0.8?'light':'medium');
    if(cur.key==='final'){
      if(window.__showCertActions)window.__showCertActions(right,total);
    }
    var note=$('#examResult');
    if(note)note.innerHTML+='<p style="text-align:center;font-size:.7rem;color:var(--faint);margin-top:10px">每题都标注了原文出处，可回对应课程复查。</p>'
  }
  document.addEventListener('click',function(e){
    var b=e.target.closest?e.target.closest('[data-examstart]'):null;
    if(b){start(b.getAttribute('data-examstart'));return}
    if(e.target.id==='examPrev'&&idx>0){idx--;render()}
    if(e.target.id==='examNext'&&idx<cur.qs.length-1){idx++;render()}
    if(e.target.id==='examSubmit')finish();
  })
})();
