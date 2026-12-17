# 验收标准与证据

## 功能验收

- [x] 使用者：浏览 / 搜索（高亮）/ 排序（最新 · 最热）/ 分页加载更多 / 刷新（3 秒冷却，防无限刷新）/ 发帖 / 回复 / 楼内引用 / 编辑（显示「已编辑」）/ 收藏 / 举报。
- [x] 管理者：置顶 / 加精 / 删除与恢复 / 隐藏恢复 / 举报处理 / 内容管理 / 分类目录 / 账号禁言。
- [x] 校园文化：投票 / 赞踩 / 积分 / 公益目标 / 物品 / 教程 / 直播楼 / 十大。

## 测试验收

- [x] Node 数据层 30/30。
- [x] 浏览器回归 60/60 × Chromium / Edge / Firefox。
- [x] 连续操作 36 轮、0 页面异常。

## 质量验收

- [x] 本机 SonarQube Community Build 对当前代码（`2608261`）扫描 PASS（Bugs / Vulnerabilities / Code Smells = 0，6 条质量门禁 OK）。
- [ ] SonarQube Cloud 网站扫描（待团队授权 / 个人仓库 fallback）。

## 交付物验收

- [x] PPTX（15 页）、演示 GIF、需求追溯、缺陷记录、AI 使用说明与摘要。
- [ ] AI 对话原始导出（待平台导出）。

## 证据索引

[submission-index.md](submission-index.md)
