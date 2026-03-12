# Browser LLM Assistant

> 此项目完全由 AI 生成。因为我找不到满足我需求的现成插件，所以就~~自己~~让 AI 写了一个

轻量浏览器悬浮窗插件，支持：
- 右键“用 LLM 解释选中内容”
- 右键“用 LLM 总结 TLDR”
- 悬浮窗多轮对话
- 页面上下文动态截取（并保证选中文本优先包含）
- OpenAI-compatible 接口
- 流式返回

## 目录

- `manifest.json`：扩展清单
- `src/background/service-worker.js`：菜单、流式请求、会话管理
- `src/content/content-script.js`：页面上下文提取、悬浮窗 UI、消息展示
- `src/llm/openai-compatible-client.js`：SSE 流式解析与连接测试
- `src/llm/context-builder.js`：Prompt 与上下文拼装
- `src/options/options.html` / `src/options/options.js`：接口设置页

## 本地开发

1. 打开 Chrome/Edge，进入扩展页面
2. 开启开发者模式
3. 选择“加载已解压的扩展程序”，指向项目根目录
4. 打开扩展的“详情 -> 扩展程序选项”配置：
   - Base URL: 例如 `http://127.0.0.1:8000/v1`
   - Model: 例如 `gpt-4o-mini` 或本地模型名
   - API Key: 本地服务若无需认证可留空
5. 在网页上划词后右键，选择“用 LLM 解释选中内容”
6. 在网页空白处右键，选择“用 LLM 总结 TLDR”

## 说明

- 上下文策略：
  - 划词解释：优先传入划词 + 邻近段落 + 页面主体摘要
  - TLDR：传入页面主体摘要 + 页面元信息
- 流式：
  - 使用 `/chat/completions` + `stream=true`
  - 按 SSE `data:` 分片实时渲染

## 已知限制

- 某些受限页面（如 Chrome Web Store、浏览器内部页）无法注入 content script
- 页面内容提取当前使用通用规则，后续可增加 Readability 提升精度
- 当前会话缓存存在 service worker 内存中，浏览器回收 worker 后会清空

## 建议下一步

- 引入更精确的正文提取（Mozilla Readability）
- 增加会话持久化与“页面变化后自动刷新上下文”提示
- 增加“仅视口内容”模式进一步节省 token
