# Review3 工程图说明

这些图用于最终 PPT 和 Review3 文档，统一采用 Engineering / Semantic 视觉配置。图的事实来源是当前原型代码、测试结果和现有需求追溯材料。

| 文件 | 图型 | 说明 |
|---|---|---|
| fig-01-permission.svg | 功能结构图 | 普通使用者、管理者和共享规则边界 |
| fig-02-search-pipeline.svg | 业务流程图 | 输入法事件、查询预处理、过滤排序、分页和渲染 |
| fig-03-ranking-algorithm.svg | 数据处理流程图 | 7×24 小时候选、领域分桶、有效回复计数、排序和配额合并 |
| fig-04-governance-state.svg | 状态流程图 | 举报审核、隐藏 / 恢复和账号限制 |
| fig-05-test-evidence.svg | 测试证据链 | Node、Playwright、三浏览器、失败注入和质量工具 |

生成命令：

```text
node Review3/diagrams/generate-diagrams.js
```

SVG 在生成后检查中文、箭头端点、节点和文字是否超出画布；最终 PPT 再用 PowerPoint 导出 PDF 检查嵌入效果。
