# 学生工作区接入

本目录保存与游戏直接相关的主站代码。运行这些组件需要 SophonTex Home 提供的学生会话、路由、语言包和平台 API。游戏本身可以在各自的子项目里单独构建。

## 导航与玩家身份

- 学生侧栏将三款棋合并为「桌游」，采用 `app/student/student-module-navigation.ts` 中的 36 项清单作为二级菜单。激活原有的三款棋时，将当前游戏标为二级菜单的选中项。原学习路径仍为 `/student/go`、`/student/chess` 和 `/student/xiangqi`。
- 学生大厅使用 `/student/boardgame`，通用游戏使用 `/student/boardgame/[game]`。游戏域名来自清单。保留独立站首页的防嵌入策略，仅各站 `/student` 页面允许主站嵌入。
- 在三个既有棋类组件中调用 `useBoardgameBridge(frame, session, slug)`。主站的同源代理会为这三个棋盘设置 `data-auth-mode="student"`。其余游戏由 `BoardgameWorkspace` 处理。
- Home API 端点名为 `studentBoardgame`，路径为 `/api/platform/student/boardgame`。正式会话校验和速率限制都在主站完成。仅将已验证的家庭与学生身份交给本机积分服务，禁止通过公网站点接受请求体中的玩家身份。
- 启动大厅时设置 `LEAGUE_DB`，主站的 `BOARDGAME_STUDENT_SOCKET` 配置为相同文件路径加 `.student.sock`。以同一非特权用户运行两个服务，将数据库和套接字放在该用户专属的目录中。

## 登录回跳

大厅向主站登录和注册页面传递站内相对路径 `/boardgame-return` 作为 `next`。登录或邮箱验证结束时，对该路径执行浏览器整页导航。主站返回 303，目标固定为 `https://boardgame.sophontex.com/?account=1`，只保留语言和来源游戏。家长在返回后可以选择本人或已授权的学生。令牌不会进入查询参数。

## 验证

在隔离环境中用一个测试家庭和两名学生验证以下行为。

1. 家长登录后回到大厅，并能选择学生。
2. 学生 A 在学生端对标准 AI 首胜后，两个入口都显示 1216。重复上报同一对局时胜局总数仍为 1。
3. 切换到学生 B 时，分数从 1200 开始。上一位玩家的对局不能结算给新玩家。
4. 对局中使用提示或悔棋后，战绩和积分保持不变。单人游戏不显示 Elo。
5. 点击游戏内的分数可以打开对应排行榜，收藏、最近玩过和存档按当前浏览器中的学生分别保存。
