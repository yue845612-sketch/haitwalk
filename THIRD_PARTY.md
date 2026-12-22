# 第三方软件

仓库通过 npm 引用以下直接依赖。精确版本和间接依赖见 [package-lock.json](./package-lock.json)。各依赖保留自身许可，月栖的非商业许可仅适用于本项目有权授权的原创部分。

| 软件 | 用途 | 原许可 |
| --- | --- | --- |
| [Three.js 0.180.0](https://www.npmjs.com/package/three/v/0.180.0) | 场景、着色器、相机与后处理 | [MIT](./src/client/credits.txt) |
| [ws 8.23.3](https://www.npmjs.com/package/ws/v/8.23.3) | WebSocket 服务 | MIT |
| [PGlite 0.6.3](https://www.npmjs.com/package/@electric-sql/pglite/v/0.6.3) | 本地内存数据库 | Apache-2.0，内含组件按各自许可使用 |
| [esbuild 0.25.12](https://www.npmjs.com/package/esbuild/v/0.25.12) | 打包前端 | MIT |

前端构建会把 Three.js 的许可声明随脚本一同输出。再次分发第三方依赖时，请同时遵守相应软件包中随附的许可与通知要求。
