# 中国象棋 · 离线版

零广告、完全离线的中国象棋 H5 游戏。专为乘飞机、地铁等无网络场景设计。

## 功能

- **人机对战**：内置纯 JS 象棋 AI（Alpha-Beta 剪枝 + 迭代加深 + 静态搜索），三档难度
  - 入门：深度 2，带随机性，适合初学者
  - 进阶：深度 3，主流水平
  - 挑战：深度 4，单步搜索约 50ms
- **完全离线**：PWA + Service Worker 全量预缓存，添加到主屏幕后飞行模式可玩
- **规则完整**：蹩马腿、塞象眼、炮架、将帅对脸、困毙判负、长将判负、60 回合无吃子判和
- **传统木质感**：程序化木纹棋盘、楷体棋子、宣纸背景，零图片资源（除图标）
- **自动续局**：每步自动存档，杀进程重进可恢复
- 体积 146KB，无框架、无构建、无任何网络请求

## 部署到 GitHub Pages（推荐）

Service Worker 与「添加到主屏幕」要求 HTTPS，GitHub Pages 免费提供。

```bash
# 1. 在 GitHub 创建一个仓库（如 xiangqi，公开）
cd xiangqi-h5
git init
git add -A
git commit -m "离线中国象棋 H5"
git branch -M main
git remote add origin https://github.com/<你的用户名>/xiangqi.git
git push -u origin main

# 2. 仓库设置 → Pages → Source 选 main 分支 / root → Save
# 3. 等待 1-2 分钟，访问 https://<你的用户名>.github.io/xiangqi/
```

## 导入到 iPhone

1. 用 iPhone 的 **Safari** 打开上面的网址（必须 Safari，Chrome 不支持添加 PWA）
2. 点底部 **分享** 按钮（方框加箭头）
3. 选择 **添加到主屏幕** → 确认
4. 主屏幕出现「中国象棋」图标，打开即全屏运行，无浏览器地址栏
5. **验证离线**：开启飞行模式，点开图标即可正常对弈

> 首次联网打开时 Service Worker 会预缓存全部资源；之后每次启动走本地缓存，不再需要网络。

## 本地运行

```bash
# Service Worker 需要 http 服务，不支持 file:// 直接打开
cd xiangqi-h5
python3 -m http.server 8461
# 浏览器访问 http://localhost:8461
```

## 开发测试（可选）

```bash
node tests/rules.test.js   # 26 项规则单测
node tests/selfplay.js     # AI 自对弈合法性验证
node tests/bench.js        # AI 单步耗时基准
```

`icon.html` 为开发辅助（图标生成页），可随仓库保留或删除。

## 文件结构

```
├── index.html            入口（iOS PWA meta）
├── manifest.webmanifest  PWA 清单
├── sw.js                 Service Worker（预缓存 13 项资源）
├── css/style.css         宣纸背景、布局、safe-area 适配
├── js/
│   ├── rules.js          棋规引擎（浏览器/Node 双端复用）
│   ├── eval.js           子力价值 + 位置价值表
│   ├── ai.js             Alpha-Beta 搜索 + 三档难度
│   ├── render.js         Canvas 程序化绘制（木纹/棋子/动画）
│   ├── ui.js             触控状态机、悔棋、存档、结算
│   └── main.js           入口 + SW 注册
├── icons/                应用图标
└── tests/                Node 单测与基准
```
