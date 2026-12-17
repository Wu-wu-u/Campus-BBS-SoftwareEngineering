# Review 3 原型展示截图

截图由 `python Review3/tests/capture_showcase.py` 在隔离的 Chromium 浏览器上下文中逐步点击生成；每个场景使用新上下文，不读取真实浏览器数据。图片是前端原型证据，不代表真实账号、网络直播或已部署数据库。局部图由 Playwright `element.screenshot` 直接截取界面元素，用于 PPT 保持文字可读。

| 功能与操作 | 证据图片 |
|---|---|
| 七天十大讨论榜 | [榜单局部](screenshots/final-top-ten-focus.png) · [全页](screenshots/final-top-ten.png) |
| 多词搜索及回复内容检索 | [搜索结果](screenshots/final-search.png) |
| 同日匿名编号、楼内引用、作者编辑入口 | [楼层局部](screenshots/final-anonymous-quote-focus.png) |
| 多选项投票、单账号改票与互斥赞踩 | [投票局部](screenshots/final-poll-reaction-focus.png) |
| 发布奖励、积分流水和预设校园目标支持 | [积分局部](screenshots/final-points-goal-focus.png) |
| 收出物品的类型与状态 | [物品局部](screenshots/final-item-focus.png) |
| 教程类型 | [教程详情](screenshots/final-tutorial-focus.png) |
| 观赛评论楼及回复 | [观赛局部](screenshots/final-live-focus.png) |
| 使用者与管理者工作台 | [举报处理](screenshots/moderator-reports.png) · [分类目录](screenshots/moderator-categories.png) · [账号管理](screenshots/final-account-controls-focus.png) |
| 赠送积分及回执 | [赠分详情](screenshots/final-gift-focus.png) |

十大榜按最近 7×24 小时分配科技与学术 3 席、校园生活 4 席、文学与社群 3 席；各领域按有效回复数、发布时间和 ID 依次排序，空位用全榜同规则补齐。投票/赞踩/积分不影响顺序。匿名显示编号会关联同一演示账号在本地自然日的发帖与回复。页面中演示账号切换及管理者入口不构成真实鉴权。观赛楼的跨标签更新由同源浏览器存储事件触发，不是网络推送。积分页为单余额原型，服务端双类账本见[设计草案](points-and-database.md)。
