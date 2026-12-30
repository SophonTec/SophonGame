# 第三方依赖与授权

| 项目 | 本阶段使用方式 | 许可与出处 |
|---|---|---|
| KataGo v1.18.2 | 官方 Linux x64 CUDA AppImage，以独立子进程执行。仓库只保存配置、安装与测试代码。 | David J Wu 等。引擎主体为 MIT，vendored 组件与部分文件各有条款。保留 [上游完整说明](engine/licenses/KataGo.txt) 和 [对应版本源树](https://github.com/lightvector/KataGo/tree/v1.18.2)。 |
| kata1-b18c384nbt-s9996604416-d4316597426 | 官方 kata1 卷积网络，安装时直接下载，归属与软件许可分别核查。 | David J Wu，KataGo Neural Network License，允许使用、修改及分发，复制或再分发时须保留声明。[权重许可文本](engine/licenses/kata1.txt) · [适用范围与例外](https://katagotraining.org/network_license/) · [模型元数据](https://katagotraining.org/api/networks/kata1-b18c384nbt-s9996604416-d4316597426/) |
| NVIDIA CUDA、cuDNN、驱动 | 使用 Beast 已安装的专有运行库；本项目不打包这些库。 | 由 NVIDIA 的相应软件许可管理。 |

四个 9 路测试局面均为本项目手工构造。M1 没有引入商业棋谱、题库、图片、字体、KaTrain 代码或外部教学素材。

## M2 Python 依赖

实际版本与制品摘要锁定于 uv.lock。安装包自身携带对应许可文件，本仓库使用包管理器安装。规则实现与合成测试棋谱由本项目编写。

| 依赖 | 版本 | 包元数据中的许可 |
|---|---|---|
| FastAPI | 0.165.0 | MIT |
| Starlette | 1.10.0 | BSD-3-Clause |
| Pydantic / pydantic-core | 2.14.4 / 2.50.5 | MIT |
| Uvicorn | 0.54.0 | BSD-3-Clause |
| AnyIO | 4.16.0 | MIT |
| Click | 8.5.1 | BSD-3-Clause |
| h11 | 0.16.0 | MIT |
| annotated-doc / annotated-types | 0.0.7 / 0.8.0 | MIT |
| typing-extensions / typing-inspection | 4.16.0 / 0.4.5 | PSF-2.0 / MIT |
| idna | 3.20 | BSD-3-Clause |
| opentelemetry-api | 1.45.2 | Apache-2.0 |
| HTTPX / httpcore，仅验收 | 0.28.1 / 1.0.9 | BSD-3-Clause |
| certifi，仅验收 | 2026.11.20 | MPL-2.0 |
| Ruff，仅开发检查 | 0.17.6 | MIT |

## M3–M5

- 在线网络 `kata1-tf3-b11c768-s12382M-d6533M` 来自 [KataGo 官方网络目录](https://katagotraining.org/networks/) 与 [模型元数据](https://katagotraining.org/api/networks/kata1-tf3-b11c768-s12382M-d6533M/)，采用相同 kata1 权重许可。精确 SHA-256 为 `956c98c653825131233ca63ffe39f2a2270db957faf8650cddc8a60165b438a1`，262041254 字节。选择依据是 2026-11-21 官方 confidently-rated 网络，不自动追随下一版本。
- React / React DOM：MIT。Vite / TypeScript / @vitejs/plugin-react：MIT。Playwright：Apache-2.0，限开发验收。精确依赖锁定在 `frontend/pnpm-lock.yaml` 与 `uv.lock`，安装包保留许可。
- Instrument Sans，The Instrument Sans Project Authors：SIL Open Font License 1.1，经 @fontsource 本地打包。字体许可复制到发布静态目录，未调用外部字体服务。
- 棋盘、图标、九节题目和测试棋谱为本项目原创代码与合成内容，没有复制 KaTrain UI、商业题库或职业比赛棋谱。
- `scripts/route-domain.py` 基于同组织 SophonTex 的 SophonTyping 部署脚本调整，仅处理本项目域名。
