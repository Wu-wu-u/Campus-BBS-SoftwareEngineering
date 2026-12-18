const fs = require('fs');
const path = require('path');
const out = __dirname;
const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const head = (title, sub, w=1600, h=900) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><marker id="a" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto"><path d="M0,0 L10,3 L0,6 Z" fill="#526579"/></marker></defs><rect width="100%" height="100%" fill="#fff"/><style>text{font-family:"Microsoft YaHei","Noto Sans CJK SC",sans-serif;fill:#1e293b}.t{font-size:34px;font-weight:700}.s{font-size:18px;fill:#526579}.n{font-size:22px;font-weight:700}.b{font-size:19px}.small{font-size:16px}.edge{stroke:#526579;stroke-width:3;fill:none;marker-end:url(#a)}.box{stroke:#8aa3bc;stroke-width:2;rx:12}.blue{fill:#eaf2ff}.green{fill:#edf7f0}.amber{fill:#fff8e7}.red{fill:#fff1f0}.purple{fill:#f2edfa}.cyan{fill:#eaf5f7}</style><text x="54" y="62" class="t">${esc(title)}</text><text x="54" y="96" class="s">${esc(sub)}</text>`;
const foot = `</svg>`;
function box(x,y,w,h,title,lines,cls='blue'){return `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="box ${cls}"/><text x="${x+22}" y="${y+36}" class="n">${esc(title)}</text>${lines.map((t,i)=>`<text x="${x+22}" y="${y+72+i*27}" class="b">${esc(t)}</text>`).join('')}`}
function arrow(x1,y1,x2,y2,label=''){return `<path d="M${x1} ${y1} L${x2} ${y2}" class="edge"/>${label?`<text x="${(x1+x2)/2}" y="${(y1+y2)/2-10}" class="small">${esc(label)}</text>`:''}`}
function write(name, body){fs.writeFileSync(path.join(out,name), body,'utf8');}

let s=head('功能与权限结构','普通使用者完成内容互动；管理者处理治理动作；两条路径共享同一套状态和审计数据');
s+=box(620,150,360,110,'校园 BBS',['统一入口','搜索 / 详情 / 发布 / 互动'],'purple');
s+=box(130,350,420,180,'普通使用者',['浏览、搜索、分页、收藏','发帖、回复、投票、积分','提交举报'],'blue');
s+=box(1050,350,420,180,'管理者工作台',['举报处理、内容隐藏 / 恢复','账号限制 / 恢复、分类目录','审计筛选与 JSON 导出'],'red');
s+=box(560,650,480,150,'共享业务规则',['匿名编号、重复请求、限频','状态一致性、失败回滚','localStorage 原型持久化'],'cyan');
s+=arrow(800,260,340,350,'普通路径'); s+=arrow(800,260,1260,350,'治理路径'); s+=arrow(340,530,680,650); s+=arrow(1260,530,920,650); s+=foot; write('fig-01-permission.svg',s);

s=head('搜索原理与结果更新','输入阶段、查询阶段和展示阶段分开；中文输入法组词完成后才触发更新');
s+=box(80,180,300,150,'输入事件',['keydown / compositionstart','compositionupdate','compositionend'],'blue');
s+=box(500,180,330,150,'查询预处理',['trim + 空输入判断','关键词分词 / 多词 AND','标题、正文、回复统一检索'],'amber');
s+=box(950,180,300,150,'过滤与排序',['版块过滤','最新 / 最热','收藏筛选'],'purple');
s+=box(380,500,360,150,'分页与空态',['按页切片','无结果显示空列表','保留输入焦点'],'green');
s+=box(860,500,360,150,'结果渲染',['关键词高亮','结果计数','刷新冷却与去重'],'cyan');
s+=arrow(380,255,500,255); s+=arrow(830,255,950,255); s+=arrow(1100,330,560,500); s+=arrow(1100,330,1040,500); s+=foot; write('fig-02-search-pipeline.svg',s);

s=head('十大讨论榜生成算法','固定时间窗口 + 领域配额 + 稳定排序键；每次查询重新计算');
s+=box(70,170,300,150,'候选帖子',['published_at >= now - 7×24h','排除删除帖、无效记录'],'blue');
s+=box(480,170,300,150,'领域分桶',['科技与学术','校园生活','文学与社群'],'amber');
s+=box(890,170,300,150,'有效回复计数',['只计有效回复','按帖子聚合'],'cyan');
s+=box(270,500,360,170,'每桶排序',['reply_count DESC','published_at DESC','post_id DESC'],'purple');
s+=box(790,500,430,170,'配额合并',['3 + 4 + 3 = 10','不足配额时保留实际候选','前台按榜单顺序展示'],'green');
s+=arrow(370,245,480,245); s+=arrow(780,245,890,245); s+=arrow(1040,320,450,500); s+=arrow(1040,320,1000,500); s+=arrow(630,585,790,585,'合并'); s+=foot; write('fig-03-ranking-algorithm.svg',s);

s=head('内容治理状态机','举报、内容和账号状态分别保存；治理动作必须留下结果和请求标识');
s+=box(90,220,270,120,'待处理举报',['重复请求被拦截'],'amber');
s+=box(500,220,270,120,'版主审核',['查看对象与历史'],'blue');
s+=box(910,140,300,120,'驳回',['内容保持可见','举报标记已处理'],'green');
s+=box(910,330,300,120,'隐藏内容',['前台不可见','管理台可恢复'],'red');
s+=box(500,560,300,120,'恢复内容',['举报列表与前台同步'],'green');
s+=box(100,560,280,120,'账号限制',['仍可阅读','禁止发帖 / 回复 / 互动'],'red');
s+=arrow(360,280,500,280); s+=arrow(770,250,910,200,'驳回'); s+=arrow(770,310,910,390,'隐藏'); s+=arrow(1060,450,650,560,'恢复'); s+=arrow(500,620,380,620,'账号治理'); s+=foot; write('fig-04-governance-state.svg',s);

s=head('测试证据链','同一份源码经过规则、页面、浏览器和失败路径验证，结果落到可复跑文件');
s+=box(70,180,280,160,'Node.js test',['35/35','storage / culture / failure'],'blue');
s+=box(450,180,280,160,'Playwright',['可访问性','焦点 / Escape / 390px'],'purple');
s+=box(830,180,280,160,'三浏览器回归',['Chromium 68/68','Edge 68/68 · Firefox 68/68'],'green');
s+=box(1210,180,280,160,'失败注入',['读写失败、回滚','重复请求、审计'],'red');
s+=box(360,520,360,150,'静态质量工具',['Semgrep 168 rules / 0','ESLint 0 errors / 0 warnings'],'amber');
s+=box(850,520,360,150,'CodeQL / SonarQube',['CodeQL 201 rules / 0','SonarQube 历史证据与配置说明'],'cyan');
s+=arrow(350,260,450,260); s+=arrow(730,260,830,260); s+=arrow(1110,260,1210,260); s+=arrow(1350,340,1040,520); s+=arrow(950,340,540,520); s+=foot; write('fig-05-test-evidence.svg',s);

s=head('登录、会话与申诉流程','密码只在登录请求中出现；服务端创建会话并在每个受保护接口重新检查角色与账号状态');
s+=box(70,180,280,150,'登录请求',['campusNo + password','失败计数 / 锁定窗口'],'blue');
s+=box(450,180,300,150,'密码与账号校验',['scrypt 哈希校验','active / muted / locked'],'amber');
s+=box(850,180,300,150,'会话 Cookie',['HttpOnly + SameSite','8 小时过期 / 退出撤销'],'purple');
s+=box(1230,180,270,150,'RBAC 中间层',['student / moderator / admin','逐接口检查'],'green');
s+=box(360,520,340,150,'账号申诉',['登录后提交 5–500 字理由','pending 状态和创建审计'],'cyan');
s+=box(850,520,380,150,'版主审核与审计',['approved / rejected','操作者、动作、目标、结果、时间'],'red');
s+=arrow(350,255,450,255); s+=arrow(750,255,850,255); s+=arrow(1150,255,1230,255); s+=arrow(1365,330,1020,520); s+=arrow(500,330,530,520); s+=arrow(700,595,850,595); s+=foot; write('fig-06-auth-session.svg',s);

console.log('generated diagrams');
