# 可复现数据层回归

在仓库根目录使用 Node.js 24 或更新版本执行：

```powershell
node --test Review3/tests/storage.test.cjs Review3/tests/culture.test.cjs
```

核心 Node 测试不依赖外部服务；当前数据层、可访问性和账号服务共 62 项通过，PostgreSQL Repository 测试 4 项通过。存储层直接读取 HTML 内联脚本，互动模块加载原型实际使用的 culture.js。DOM 只提供初始化占位，localStorage 使用可注入读写故障的内存实现。源码中边界消失时测试会明确失败，防止空跑。

覆盖损坏记录回退、合法空状态、读取异常、结构与大小边界、零写入预检、双键失败回滚、文本转义、匿名编号迁移和同日共号、内容与积分双键失败恢复；互动模块覆盖投票改票、互斥赞踩、赠分守恒与幂等、固定奖励去重及社区目标私密进度。

这是数据层单元/回归证据；真实浏览器存储配额、DOM 事件、布局和手势仍需浏览器测试。当前不报告源码覆盖率；测试桩无法证明真实服务端安全或跨标签页事务。

`accessibility.test.cjs` 是页面结构级回归，锁定跳过链接、主区域、状态播报、表单关联、键盘 Escape、按钮替代路径、时间语义和帮助边界。它不替代真实屏幕阅读器、移动设备触控或人工可用性评审。

浏览器回归还验证治理、内容、互动与失败审计事件：举报隐藏/恢复、帖子创建、回复创建、收藏、赞踩和失败治理操作后，事件包含动作、目标、结果、操作者和时间；同时验证审计记录可导出为 JSON、失败结果筛选和服务端入口结构。它是本地演示审计，不代表服务端不可篡改日志。

GitHub Actions 配置 `.github/workflows/prototype-checks.yml` 会在原型、测试或工作流改动时执行同一命令。远端运行结果需在推送后确认，不能用本地通过代替 CI 通过。

## 浏览器验收

```powershell
python -m pip install playwright==1.62.0
python -m playwright install chromium
python Review3/tests/browser_regression.py -v
```

脚本启动临时 HTTP 服务，并为每项检查创建独立浏览器上下文。当前脚本有 69 项浏览器用例；Chromium、Edge、Firefox 当前源码均为 69/69 通过。默认使用 Playwright 自带的 Chromium；代码变更后需确认 GitHub Actions 的实际远端结果，不将本地成功视为 CI 成功。Windows 可用下面的命令复跑安装在本机的 Edge，或使用独立引擎 Firefox：

```powershell
$env:REVIEW3_BROWSER = 'edge'
python Review3/tests/browser_regression.py -v

python -m playwright install firefox
$env:REVIEW3_BROWSER = 'firefox'
python Review3/tests/browser_regression.py -v
Remove-Item Env:REVIEW3_BROWSER
```

## 连续操作

```powershell
python Review3/tests/browser_soak.py --seconds 600 --output "$env:TEMP/review3-soak-600.json"
```

脚本逐项等候操作后的界面状态，并检查五类操作都完成相同数量的采样。历史报告对应 14 条样例；新版默认 18 条，脚本的最终计数需同步更新并复跑，不能沿用旧报告。最终状态、未捕获异常或计时目标任一未满足时，命令返回非零。结果 JSON 包含源码哈希及各项实测数据。
### 服务端稳定性冒烟

`node Review3/tests/server_soak.cjs` 并发请求本地 `/api/health` 100 次，输出错误数和 p95 响应时间。该脚本用于发现服务启动、请求处理和关闭异常，不代表生产 SLA、数据库容量或真实攻击流量。
