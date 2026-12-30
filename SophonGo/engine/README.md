# 引擎与模型锁定

| 资源 | 准确字节数 | SHA-256 |
|---|---:|---|
| katago-v1.18.2-cuda12.8-cudnn9.8.0-linux-x64.zip | 51350638 | `2cb197fc9bc2050f29112abb5b83cdbad63936cb4605d6e199772aedc9806c02` |
| zip 内的 katago AppImage | 51657208 | `a4b94e394791eaae1f9a2cc9b9e3911c51366b0895979df98bb4389986cc40cf` |
| kata1-b18c384nbt-s9996604416-d4316597426.bin.gz | 97898094 | `9d7a6afed8ff5b74894727e156f04f0cd36060a24824892008fbb6e0cba51f1d` |

引擎 ZIP 的 digest 来自 [GitHub 官方发布元数据](https://api.github.com/repos/lightvector/KataGo/releases/tags/v1.18.2)，AppImage 摘要从通过校验的 zip 内计算。网络摘要与长度来自 [训练站官方 API](https://katagotraining.org/api/networks/kata1-b18c384nbt-s9996604416-d4316597426/)。[原版发布](https://github.com/lightvector/KataGo/releases/tag/v1.18.2) · [权重目录](https://katagotraining.org/networks/) · [授权](../THIRD_PARTY_NOTICES.md)

Beast 驱动兼容 CUDA 12.8，官方构建自报编译版本 12.8.93、revision fd0723fdbc0e9d82cf269c9630af8c27c57c07c4。选择约 98 MB 的成熟卷积网络以验证 9 路互动的本机延迟，后续 19 路高段引擎独立选型和定标。官方构建名称中的 cuDNN 9.8.0 是构建标记。运行时 GPU 日志、完成响应和进程显存共同作为兼容证据。

配置基于[同一版本官方配置说明](https://github.com/lightvector/KataGo/blob/v1.18.2/cpp/configs/analysis_example.cfg)。每个局面 32 visits 的请求预算、最多并行搜索一个局面。多线程搜索实际 root visits 可略高于预算，原始值逐条写入结果。

## 在线 / 十九路模型

`./scripts/install-online-model.sh` 安装已经校验的 `kata1-tf3-b11c768-s12382M-d6533M`，262041254 字节，SHA-256 `956c98c653825131233ca63ffe39f2a2270db957faf8650cddc8a60165b438a1`。采用 `online.cfg` 支持 9/13/19 路。在线对弈 32 visits、深入复盘 256 visits，共享一套引擎，不按每位用户加载模型。选择官方 confidently-rated 网络并保留 M1 原网络作回归，不在运行期间自动更新权重。实测见 [M3–M5 验收](../docs/m3-m5-validation.md)。
