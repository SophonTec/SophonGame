# SophonGame · 智子桌游

[游戏大厅](https://boardgame.sophontex.com/) · [学生桌游](https://www.sophontex.com/student/boardgame)

35 款中文 / English 桌游与益智游戏。26 款对战游戏支持练习 Elo，9 款单人游戏保留解题和闯关体验。每款游戏独立计分，初始 1200。练习分未与国际等级分校准。

| 目录 | 内容 |
| --- | --- |
| SophonBoardgame | 大厅、插画、收藏、最近玩过、玩家选择、匿名榜和 SQLite 计分 |
| SophonGames | 五子棋、黑白棋、斗地主、推箱子等 30 款游戏，子域列表见 deploy/hosts.json |
| SophonMahjong | 多规则麻将 |
| SophonArmyChess | 军棋 |
| SophonGo、SophonChess、SophonXiangqi | React 棋盘、FastAPI、棋谱、课程、AI 引擎接口 |
| integration/home | SophonTex 学生端和登录回跳的接入代码，依赖主站的导航、账户和平台接口 |
| sources.json | 对应各项目的源版本 |

## 本地运行

使用 Node.js 24、pnpm 10.28.2。每个项目保留独立依赖锁。在仓库根目录执行以下命令启动本地大厅。

```sh
cd SophonBoardgame
pnpm install --frozen-lockfile
pnpm build
node --test qa/*.test.mjs
node deploy/server.mjs
```

浏览器打开 http://127.0.0.1:18660/ 。默认使用内存数据库。大厅卡片指向公开游戏站点。单独调试通用游戏可在 SophonGames 目录执行 `pnpm install --frozen-lockfile` 和 `pnpm dev`，打开 http://127.0.0.1:18671/?game=sokoban 。麻将和军棋也可以在各自目录用 `pnpm dev` 启动。

三款棋的前端在各自 frontend 目录执行 `pnpm install --frozen-lockfile` 和 `pnpm build`。后端使用 Python 3.12 和 uv，可在各项目根目录执行 `uv run --frozen python -m unittest discover -s tests`。运行 AI 前请阅读对应 engine/README.md，准备本地引擎、配置和权重并遵守相应使用条款。

在仓库根目录执行 `node --test test/catalog.test.mjs` 校验大厅、游戏服务、学生子菜单和计分名单是否一致。

## 账户和积分

学生端沿用监护人授权的 SophonTex 学生会话。大厅与学生工作区用相同家庭和学生档案查找战绩。家长本人、孩子和游客分开计分。个人战绩默认不公开。对局结果由浏览器报告，仅供练习。使用提示、悔棋或让子后不计分。

主站只允许登录后返回固定的大厅域名。学生会话令牌由主站持有，游戏通过限定来源的窗口消息请求当前玩家的战绩。部署时将 `LEAGUE_DB` 设为私有目录中的 SQLite 路径，主站 `BOARDGAME_STUDENT_SOCKET` 指向加上 `.student.sock` 后缀的同一路径。仅可信的同机服务可以访问此套接字。请勿对外暴露该接口。

本仓库保留游戏源代码、测试、静态资源和接入模块。主站的账户系统、生产环境文件、数据库、运行快照和引擎二进制文件由各自的系统管理。第三方依赖、字体和引擎的许可见各项目内的许可文件。
