# 可复现数据层回归

在仓库根目录使用 Node.js 24 或更新版本执行：

```powershell
node --test Review3/tests/storage.test.cjs
```

无第三方依赖；20 项测试直接读取原型 HTML 中实际的内联脚本，在 Node.js 的隔离上下文中加载数据层。DOM 只提供初始化占位，localStorage 使用可注入读写故障的内存实现。源码中数据层边界消失时，测试会明确失败，防止空跑。

覆盖损坏记录回退、合法空状态、读取异常、嵌套结构与字段长度边界、超大存储、零写入预检、双键写入失败与回滚不确定性、文本转义，以及匿名编号碰撞修复与迁移幂等性。

这是数据层单元/回归证据；真实浏览器存储配额、DOM 事件、布局和手势仍需浏览器测试。当前不报告源码覆盖率；测试桩无法证明真实服务端安全或跨标签页事务。

GitHub Actions 配置 `.github/workflows/prototype-checks.yml` 会在原型、测试或工作流改动时执行同一命令。远端运行结果需在推送后确认，不能用本地通过代替 CI 通过。

## 浏览器验收

```powershell
python -m pip install playwright==1.62.0
python -m playwright install chromium
python Review3/tests/browser_regression.py -v
```

脚本启动临时 HTTP 服务，并为每项检查创建独立浏览器上下文。42 项浏览器测试及 Node.js 检查均已接入同一 GitHub Actions 工作流。新增用例检查指针取消与滚动误触、举报驳回写入失败、分类帖子计数、可访问名称和表单标签/反馈。默认使用 Playwright 自带的 Chromium。Windows 可用下面的命令复跑安装在本机的 Edge，或使用独立引擎 Firefox：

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

脚本逐项等候操作后的界面状态，并检查五类操作都完成相同数量的采样，结束时页面帖子数和持久化帖子数均为 14，收藏为 0。最终状态、未捕获异常或计时目标任一未满足时，命令返回非零。结果 JSON 包含源码哈希及各项实测数据。
