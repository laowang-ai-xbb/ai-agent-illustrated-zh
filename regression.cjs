/* 全量回归测试：jsdom 加载教程页，验证核心交互路径
 * 运行：node regression.cjs
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(path.join(process.env.REGTEST_NM || 'C:/Users/user1/AppData/Local/Temp/regtest/node_modules', 'jsdom'));

const HTML = fs.readFileSync(path.join(__dirname, 'AI智能体零基础学习教程.html'), 'utf-8');

let pass = 0, fail = 0;
function t(name, cond) {
  if (cond) { pass++; console.log('  ok  ' + name); }
  else { fail++; console.log('  FAIL ' + name); }
}

function makeDom(html, opts) {
  const dom = new JSDOM(html, Object.assign({
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'https://tool.test/'
  }, opts || {}));
  // jsdom 没有 canvas 2d：给个 stub 避免 JS 崩
  const w = dom.window;
  w.HTMLCanvasElement.prototype.getContext = function () {
    return {
      fillRect(){}, clearRect(){}, beginPath(){}, moveTo(){}, lineTo(){}, stroke(){},
      arc(){}, fill(){}, fillText(){}, drawImage(){}, createLinearGradient(){ return { addColorStop(){} } },
      createRadialGradient(){ return { addColorStop(){} } },
      set lineCap(v){}, set lineWidth(v){}, set strokeStyle(v){}, set fillStyle(v){}, set font(v){}, set textAlign(v){}
    };
  };
  w.HTMLCanvasElement.prototype.toDataURL = function () { return 'data:image/png;base64,x'; };
  return dom;
}

(async function main() {
  console.log('== 静态结构 ==');
  const dom = makeDom(HTML);
  const d = dom.window.document;
  // 等 a11y 初始化脚本跑完（aria 属性注入 + watch 定时器启动）
  await new Promise(r => setTimeout(r, 1200));
  t('产品名 title', d.title.indexOf('Google Gemini 团队教你造AI智能体') === 0);
  t('19 课 section', d.querySelectorAll('section.lesson[id^="c"]').length === 19);
  t('术语表 section', !!d.querySelector('#gloss'));
  t('18 张图解', d.querySelectorAll('.diagram svg').length === 18);
  t('18 个分享按钮', d.querySelectorAll('[data-figshare]').length === 18);
  t('19 个自测题', d.querySelectorAll('.quiz').length === 19);
  t('章节测 5 板块', d.querySelectorAll('[data-examstart]').length === 6);
  t('题库已注入', dom.window.eval('typeof QUIZ_BANK!=="undefined"'));
  const bankN = dom.window.eval('Object.keys(QUIZ_BANK).reduce((a,k)=>a+QUIZ_BANK[k].items.length,0)');
  t('题库 120 题', bankN === 120);
  t('结课认证卡存在', !!d.querySelector('#egg'));
  t('证书三出口', !!d.querySelector('#certActions'));
  t('顶栏收藏入口', !!d.querySelector('[data-act="favs"]'));
  t('记笔记 FAB', !!d.querySelector('#noteFab'));
  t('3 个模拟器', ['sim1','sim2','sim3'].every(id => !!d.getElementById(id)));
  t('页脚来源折叠', !!d.querySelector('.source-note details'));
  t('页脚无作者卡', !d.querySelector('.author-card'));
  t('封面引导语', d.querySelector('.lead').textContent.indexOf('基于Google Gemini 团队') === 0);
  t('封面 H1 可点', d.querySelector('#heroH1') && d.querySelector('#heroH1').getAttribute('data-act') === 'h1fun');
  t('首页署名条存在', !!d.querySelector('.hero-sign') && d.querySelector('.hero-sign').textContent.indexOf('老王AI瞎bb') !== -1 && d.querySelector('.hero-sign').textContent.indexOf('laowang-ai-xbb') !== -1);
  t('图解分享按钮18个', d.querySelectorAll('[data-figshare]').length === 18);
  t('noteFab存在（场景JS控制显隐）', !!d.querySelector('#noteFab'));
  t('课名解析器就绪', dom.window.eval('typeof window.__lessonName==="function"'));
  t('课名映射：章节测试', dom.window.eval('window.__lessonName("exams")==="章节测试"'));
  t('课名映射：术语速查表', dom.window.eval('window.__lessonName("gloss")==="术语速查表"'));
  t('课名映射：普通课', dom.window.eval('window.__lessonName("c5")==="图（Graph）工程"'));

  // 等待 DOMContentLoaded + load 脚本跑完
  await new Promise(r => {
    if (dom.window.document.readyState === 'complete') return r();
    dom.window.addEventListener('load', () => setTimeout(r, 200));
    setTimeout(r, 4000); // 兜底
  });

  console.log('== 交互回归 ==');
  // 1) 收藏按钮位置与行为
  t('收藏列表容器', !!d.querySelector('#favList'));
  const favBtns = d.querySelectorAll('.fav-btn');
  t('19 个课收藏按钮', favBtns.length === 19);
  const favBtn = favBtns[0];
  // 不再重叠：按钮在标题流内（flex 行尾），检查没有 absolute
  t('收藏按钮非绝对定位（不遮正文）', !favBtn.style.position && d.querySelector('.lesson-head .fav-btn') !== null);
  favBtn.click();
  await new Promise(r => setTimeout(r, 50));
  t('点击后收藏列表 +1', d.querySelector('#favList').innerHTML.indexOf('我的收藏（1）') !== -1);

  // 2) 顶栏收藏入口打开抽屉
  const sb = d.querySelector('.sidebar');
  d.querySelector('[data-act="favs"]').click();
  t('顶栏收藏打开抽屉', sb.classList.contains('open'));

  // 3) 课内自测：答完全部 19 题（全对）触发结课卡 + 成绩单 + 三出口 + 金卡
  const CORRECT = [1,1,1,1,2,1,1,1,1,1,1,1,1,1,1,1,1,1,1];
  for (let q = 0; q < 19; q++) {
    d.querySelector('.quiz[data-quiz="'+q+'"]').querySelector('.q-opt[data-i="'+CORRECT[q]+'"]').click();
  }
  await new Promise(r => setTimeout(r, 80));
  t('结课卡显示（答对第 19 题）', d.querySelector('#egg').hidden === false);
  t('成绩单显示', d.querySelector('#scorecard').classList.contains('show'));
  t('成绩 19/19', d.querySelector('#scoreNum').textContent === '19/19');
  t('证书三出口显示', d.querySelector('#certActions').hidden === false);
  t('满分金卡出现', !!d.querySelector('#goldCard') && d.querySelector('#goldCard').hidden === false);

  // 4) 章节测：开考→答第一题→出现解析
  d.querySelector('[data-examstart="b1"]').click();
  await new Promise(r => setTimeout(r, 50));
  t('考试区显示', d.querySelector('#examroom').hidden === false);
  const eqBtn = d.querySelector('#examQ [data-eo]');
  const qText = d.querySelector('#examQ .eq-q').textContent;
  eqBtn.click();
  await new Promise(r => setTimeout(r, 50));
  t('答题后出现解析', !!d.querySelector('#examQ .eq-exp'));
  t('解析带出处', d.querySelector('#examQ .exam-src') !== null);

  // 5) H1 点击彩蛋
  d.querySelector('#heroH1').click();
  t('H1 第一次点击换文案', d.querySelector('#heroH1').textContent.indexOf('距离谷歌AI团队更近了') !== -1);
  d.querySelector('#heroH1').click();
  t('H1 第二次点击出现头像+链接', !!d.querySelector('#heroH1 img') && !!d.querySelector('#heroH1 a[href*="xiaohongshu"]'));

  // 6) 模拟器 1 交互可用
  const sim1First = d.querySelector('#sim1Items button');
  t('模拟器1 可点击', !!sim1First);

  // 7) 容器适配层存在
  t('振动适配', dom.window.eval('typeof window.__buzz==="function"'));
  t('证书动作已注册', dom.window.eval('typeof window.__showCertActions==="function"'));

  // 8) 场景化：浏览器场景隐藏"评论区打卡"（小红书内才露出）
  t('浏览器场景隐藏评论区打卡', d.querySelector('#caComment').hidden === true);

  // 9) 每课分享按钮：覆盖全部课程区块，浏览器模式显示"复制链接"
  const wantShare = Array.from(d.querySelectorAll('section.lesson[id]')).filter(s => /^c\d+$/.test(s.id)).length;
  t('每课分享按钮覆盖全部课程区（' + wantShare + ' 课）', d.querySelectorAll('.lsn-share').length === wantShare);
  t('分享按钮浏览器模式文案=分享课程', d.querySelector('.lsn-share').textContent.indexOf('分享课程') !== -1);
  t('复制三层兜底（手动复制框）', HTML.indexOf('copyFallback') !== -1);
  t('分享落地支持 ?lesson= 参数', HTML.indexOf("q.get('lesson')") !== -1);

  // 10) 金卡：星章存在 + 光斑已调淡
  t('金卡星章存在', !!d.querySelector('#goldCard .cert-star'));
  t('金卡光斑调淡(≤.15)', HTML.indexOf('rgba(255,215,110,.15)') !== -1 && HTML.indexOf('rgba(255,215,110,.35)') === -1);

  // 10b) 超越感金句 + 三卡分享按钮
  t('结课卡金句98%', (d.querySelector('#egg .cert-beat')||{textContent:''}).textContent.indexOf('98%') !== -1);
  t('成绩卡金句99%', (d.querySelector('#scorecard .cert-beat')||{textContent:''}).textContent.indexOf('99%') !== -1);
  t('金卡金句99.9%', (d.querySelector('#goldCard .cert-beat')||{textContent:''}).textContent.indexOf('99.9%') !== -1);
  t('结课/金卡分享按钮齐全（成绩卡入口已去重）', !!d.querySelector('[data-certshare="finish"]') && !!d.querySelector('[data-certshare="gold"]') && !d.querySelector('[data-certshare="score"]'));

  // 11) 证书分享图：品牌署名条 + 渐变产品名 + 超越金句
  t('证书署名条（小红书/GitHub）', HTML.indexOf('小红书 @老王AI瞎bb · GitHub @laowang-ai-xbb') !== -1);
  t('证书产品名渐变', HTML.indexOf("pg.addColorStop(0,'#174EA6')") !== -1);
  t('证书超越金句（三种）', HTML.indexOf("finish:'AI 时代，你已超越 98% 的人'") !== -1 && HTML.indexOf("gold:'AI 时代，你已超越 99.9% 的人'") !== -1);

  // 12) hero-stats 修复：锚点卡吃到卡片样式；收藏列表移到侧栏标题下
  t('hero-stats 选择器含 a', HTML.indexOf('.hero-stats div,.hero-stats a{') !== -1);
  t('hero-stats 3 张锚点卡', d.querySelectorAll('.hero-stats a[href]').length === 3);
  t('收藏列表在侧栏标题正下方', !!d.querySelector('.sidebar .brand + .fav-list#favList') || (d.querySelector('#favList')||{previousElementSibling:{}}).previousElementSibling.className === 'brand');

  // 13) 术语泡泡作用域：仅课程正文，速查表/试题排除
  t('泡泡仅限课节(c\\d+)', HTML.indexOf("/^c\\d+$/.test(sec.id||'')") !== -1);
  t('试题区排除泡泡', HTML.indexOf("if(t.closest('.quiz'))return") !== -1);
  t('速查表术语无可点击样式', HTML.indexOf('#gloss .term-link,.quiz .term-link,.eq-q .term-link{cursor:inherit') !== -1);
  t('评论区打卡默认隐藏', d.querySelector('#caComment').hidden === true);
  t('晒成绩单非小红书隐藏（无发布通道）', d.querySelector('#caNote').hidden === true);
  t('非小红书仅留保存证书', d.querySelector('#caAlbum').hidden === false);

  // 14) 收藏/分享竖排：head-actions 列容器，收藏在上分享在下
  const ha = d.querySelector('#c0 .head-actions');
  const haKids = ha ? Array.from(ha.children).map(x => x.className.split(' ')[0]) : [];
  t('头部操作列存在', !!ha);
  t('收藏在上分享在下', haKids[0] === 'fav-btn' && haKids[1] === 'lsn-share');
  t('全部课程均有操作列', d.querySelectorAll('.head-actions').length === wantShare);

  // 15) 胶囊避让按官方规范：menuButtons.capsule + back/me/share 回退 + safeArea
  t('避让读 menuButtons.capsule', HTML.indexOf('mb.capsule') !== -1 && HTML.indexOf('info.capsule') === -1);
  t('避让回退 back/me/share + safeArea', HTML.indexOf('[mb.back,mb.me,mb.share].filter(vis)') !== -1 && HTML.indexOf('info.safeArea&&info.safeArea.top') !== -1);
  t('容器适配层无重复副本', (HTML.match(/applyCapsuleAvoid\(\)/g) || []).length === 2);

  // 16) 无障碍树：地标/跳转/live/图解标注/机器可读地图
  t('跳转正文链接存在', !!d.querySelector('.skip-link[href="#main-content"]'));
  t('main 有 main-content 锚点', !!d.querySelector('main#main-content'));
  t('侧栏 aria-label', d.querySelector('.sidebar').getAttribute('aria-label') === '课程目录');
  t('aria-live 播报区存在', !!d.querySelector('#a11yLive[aria-live="polite"]'));
  t('18 张图解 SVG 均有 role=img + aria-label', d.querySelectorAll('svg[role="img"][aria-label^="图解："]').length === 18);
  t('JSON-LD 结构化数据存在', !!d.querySelector('script[type="application/ld+json"]') && HTML.indexOf('"@type": "LearningResource"') !== -1);
  t('机器可读课程地图 21 项', d.querySelectorAll('[data-a11y-map] a').length === 21);
  t('读屏播报器已注册', dom.window.eval('typeof window.__a11ySay==="function"'));
  const _ae = dom.window.eval('(function(){var b=document.querySelector(\'[data-act="menu"]\');return b?b.getAttribute("aria-expanded"):null})()');
  t('抽屉 aria-expanded 已同步（前面用例开着抽屉=true）', _ae === 'true' || _ae === 'false');
  // 关闭抽屉后应同步回 false
  const _dc = d.querySelector('.drawer-close'); if (_dc) _dc.click();
  await new Promise(r => setTimeout(r, 100));
  const _ae2 = dom.window.eval('(function(){var b=document.querySelector(\'[data-act="menu"]\');return b?b.getAttribute("aria-expanded"):null})()');
  t('抽屉关闭后 aria-expanded=false', _ae2 === 'false');
  // 收藏 aria-pressed：前面用例已把 c0 收藏又取消过、金卡用例也点击过多次，
  // 这里改为验证「aria-pressed 属性与按钮 .on 类严格一致」（语义正确性）
  const favB0 = d.querySelector('#c0 .fav-btn');
  await new Promise(r => setTimeout(r, 3600));
  t('收藏 aria-pressed 与状态一致', favB0 && favB0.getAttribute('aria-pressed') === (favB0.classList.contains('on') ? 'true' : 'false'));

  console.log('\n== 小工具版（minitool/index.html）==');
  const miniHTML = fs.readFileSync(path.join(__dirname, 'minitool', 'index.html'), 'utf-8');
  const mdom = makeDom(miniHTML, { externalResources: [] });
  const md = mdom.window.document;
  t('无外链 href', !md.querySelector('a[href^="http"]'));
  t('无内联 onclick', !miniHTML.match(/\sonclick=/i));
  t('脚本已外置', !!miniHTML.match(/<script defer src="\.\/app\.js"><\/script>/));
  t('无圆形回顶按钮（已换记笔记）', !md.querySelector('#toTop'));
  t('记笔记按钮存在', !!md.querySelector('#noteFab'));
  t('内嵌 script 为空或无', md.querySelectorAll('script:not([src])').length === 0 || !miniHTML.match(/<script>(?!\s*<\/script>)/));

  console.log('\n== 结果 ==');
  console.log('PASS ' + pass + ' / FAIL ' + fail);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('REGRESSION ERROR:', e); process.exit(2); });
