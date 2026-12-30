# macOS 壁纸渲染对照

在同一台有 Retina 屏的 Mac 上，从仓库根目录运行。需安装 Xcode Command Line Tools、pnpm 和项目依赖。以下命令保留当前分支，另用临时目录构建旧版。两版依赖相同才可共用 `node_modules`。

```bash
lab=$(mktemp -d /tmp/tiny-terrarium-perf.XXXXXX)
echo "$lab"
mkdir "$lab/main"
git archive 269c665 | tar -x -C "$lab/main"
ln -s "$PWD/node_modules" "$lab/main/node_modules"
(cd "$lab/main" && pnpm build)
pnpm build
bash scripts/perf/run.sh "$lab/main/dist" "$lab/before" 20
bash scripts/perf/run.sh dist "$lab/after" 20
```

第二个参数须为尚不存在的输出目录。启动后先预热 5 秒，再计时 1–9999 秒，默认 20 秒。每轮输出 `report.json` 与测完后从 WKWebView 本身截取的 `scene.png`。建议在相同电源模式、屏幕刷新率和后台负载下交替串行跑三轮，核对两版的 `scene.seed`、`scene.viewport`、`scene.dpr` 和截图，再比较中位数。画布像素数见 `scene.pixels`。

- 测试壳使用独立临时 bundle、非持久化 WebKit 存储和空的原生消息处理器。仅加载给定构建，固定随机序列，从本地中午新建世界。无菜单、快捷键和存档文件操作。窗口不可激活、鼠标穿透，位于桌面背后，仅向测试页报告可见以维持调度。
- `cpuPercent` 是测试壳和归属它的 WebKit 进程累计 CPU 时间除以墙钟时间，100% 表示一个核心。GPU 进程一栏也是 CPU 用量。脚本依赖 macOS 非公开的进程归属查询，查询不可用或进程组不完整时会退出。数据不包含 WindowServer、实际 GPU 负载或整机瓦数。
- `meanFootprintMiB` 和 `peakFootprintMiB` 取各进程物理内存占用之和的均值与最大采样值，约每秒一次。
- `fps` 与 `p95FrameIntervalMs` 按主画布的渲染次数和相邻渲染间隔计算。当前 `SceneRenderer.render` 每帧获取一次主画布 2D 上下文。如改为缓存上下文或多画布，需要同步调整计数。该指标不能衡量显示器最终呈现的帧数。

## 同一城镇与电源状态

指定 `TT_FIXTURE` 可加载一份 v4 存档快照。大存档可能超过临时 WebKit 存储配额。测试页模拟原生主窗口，测量前通过 `snapshotForQuit()` 核对内存场景。旧版从启动时尝试写入 localStorage 的数据核对，测量前恢复原始写入方法。`scene.quotaExceeded` 仅表示启动时遇到浏览器存储配额限制。若出现保存失败横幅、错误页或场景不符，先排查后重新采样。测试壳不执行原生文件写入，结果不能验证落盘和备份。先复制一次，两版共用这一份。测试壳把副本放在临时应用的 Web 根目录之外，在注入时关闭真实天气同步、更新各部落的保存时间以跳过离线推进。使用可信的本地构建和存档，避免把城镇数据放进仓库。测试结束后删除自建的快照副本。

```bash
export TT_FIXTURE="$lab/town.json"
cp "$HOME/Library/Application Support/TinyTerrarium/world_save.json" "$TT_FIXTURE"
for i in 1 2 3; do
  bash scripts/perf/run.sh "$lab/main/dist" "$lab/old-$i" 30
  bash scripts/perf/run.sh dist "$lab/new-$i" 30
done
TT_PROFILE=battery bash scripts/perf/run.sh dist "$lab/battery" 12
TT_PROFILE=saver bash scripts/perf/run.sh dist "$lab/saver" 12
TT_PROFILE=covered bash scripts/perf/run.sh dist "$lab/covered" 10
TT_PROFILE=paused bash scripts/perf/run.sh dist "$lab/paused" 35
unset TT_FIXTURE
```

默认 `desktop`。其余四个档位只适用于新版，通过与原生壳相同的接口模拟状态。报告中 `scene.profile` 表示注入的状态，`lowPowerMode` 是主机实际设置。遮挡测试先完成一次可见预热，要求测量期间零绘制，恢复后 500 毫秒内至少两帧。截图在恢复后采集。测试不会切换整机电源设置，不能代替实际拔电、息屏和多屏遮挡验证。

## 长时间采样与暂停

同一快照先跑 15 秒短测，再跑 180 秒或更长时间，比较启动后的变化和峰值后的回落。两次测量使用不同的输出目录。

```bash
TT_FIXTURE="$lab/town.json" bash scripts/perf/run.sh dist "$lab/short" 15
TT_FIXTURE="$lab/town.json" bash scripts/perf/run.sh dist "$lab/long" 180
```

- `footprintMiBOverTime` 从测量起点开始逐秒记录进程组物理内存。`processes` 中每个进程也有同名序列。比较同一秒的 WebContent、GPU 与测试壳读数，避免把各自不同时间的峰值相加。单次回收或峰值不足以说明是否存在泄漏，比较时保留天气、画面构图和采样时长。
- 支持 `RUSAGE_INFO_V6` 且提供有效能耗读数的系统会输出 `processEnergyMilliwatts`。将各测试进程的 `ri_energy_nj` 增量求和并除以采样时长，换算为毫瓦。它仅反映系统归属给测试进程的平均功率，不涵盖屏幕、WindowServer 等整机用电。读数不可用时省略该指标。
- `saveRequests` 统计测量期间传给原生桥的保存请求次数。暂停测试先暂停、等待 1.5 秒，再要求静止场景零绘制、零保存请求，恢复后 500 毫秒内至少两帧。使用无巡游、无神迹的固定机位，运行超过 30 秒以覆盖一次正常的壁纸自动保存间隔。
