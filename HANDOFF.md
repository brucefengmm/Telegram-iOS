# HANDOFF — Telegram Personal 云构建流水线（新会话从这里开始）

> 本文档是会话交接文件。上一个会话完成了全部基础设施搭建与多轮修复，
> 当前有一个云构建正在 GitHub Actions 上运行。按本文件的步骤继续即可。

## 一、目标与现状（截至 2026-12-21 下午）

**最终目标**：让 GitHub Actions 免费 runner（xcode-27 机型）自动编译 Telegram Personal
（com.sweetpt.Telegram），产出可安装的 IPA，并建立长期自动续期机制。**✅ 已达成**（首次成功 2026-12-21）。

| 路线 | 状态 |
|---|---|
| ☁️ AyuGram 式未签名 IPA 云构建 | ✅ **成功**：Run 50729697034 产出 artifact `telegram-personal-unsigned-5`（88 MB，sha256 已校验），已重签为可装 IPA |
| 📱 iPhone 上已装的 sideload debug 版 | ✅ 已登录正常使用（TestFlight 材料 + dev 签名，2027-12 前有效）；重签的新 IPA 暂未安装（用户选择暂不装） |
| 🧪 旧路线（串行签名 + 真分发证书 → TestFlight） | ❌ 已放弃：7GB runner 内存不够，尾部签名 3 次被 jetsam SIGKILL（串行化也无效） |

## 二、首次成功的构建（存档）

- Run: **50729697034**（2026-12-21 12:40–15:20，2h40m），workflow: `.github/workflows/unsigned-ipa.yml`
- 产物：artifact `telegram-personal-unsigned-5`，保留 30 天；每月 1 日 UTC 02:00 自动重建
- 本地文件：未签名 `/tmp/ipa-dl/Telegram-personal-unsigned.ipa`、已重签
  `/tmp/ipa-dl/Telegram-signed-20261221.ipa` 与 `~/Downloads/Telegram-signed-20261221.ipa`（重启会丢 /tmp，Downloads 那份保底）
- 已校验：IPA sha256 `6ff9af6e93e45008c64c8d591b67a8ce3e2785e7e5a5ba7bb491ecf5ec14cc99` 与 build-manifest.json 一致
- 手动装机命令（手机连 Mac 后）：
  ```bash
  xcrun devicectl device install app --device 00008160-0014284A22980036 ~/Downloads/Telegram-signed-20261221.ipa
  ```
  或重跑重签+装机一条龙：`bash build-system/personal/resign-install.sh <unsigned.ipa> 00008160-0014284A22980036`

## 三、日常操作（成功后的标准流程）

```bash
# 0. 触发新构建（或等每月 1 日自动触发）
gh workflow run unsigned-ipa.yml -R brucefengmm/Telegram-iOS --ref personal

# 1. 下载未签名 IPA（artifact 名用 gh run view 确认，形如 telegram-personal-unsigned-<n>）
gh run download <run_id> -R brucefengmm/Telegram-iOS \
  -n telegram-personal-unsigned-<run_number> -D /tmp/ipa-dl

# 2. 校验 sha256（对比 build-manifest.json）
shasum -a 256 /tmp/ipa-dl/Telegram-personal-unsigned.ipa

# 3. 重签并装到自己手机（脚本已就绪：开发证书 + 7 个开发描述文件全在 Mac 上）
bash build-system/personal/resign-install.sh /tmp/ipa-dl/Telegram-personal-unsigned.ipa \
  00008160-0014284A22980036
#    （不带 UDID 参数 = 只重签不安装；重签产物写到当前目录 Telegram-signed-<日期>.ipa）

# 4. 朋友安装：把未签名 IPA 发给对方，对方用 Sideloadly/AltStore + 自己 Apple ID 自签
#    （免费 7 天）；或把对方设备 UDID 用 API 注册进团队后重签分发（100 台/年）
```

## 四、长期机制（成功后建立）

- workflow 已带 `schedule: 每月 1 日 UTC 02:00` 自动产出最新未签名 IPA（无需 TestFlight、无 90 天限制）
- 自己手机更新：每月重签安装一次（脚本同上，10 分钟）
- 想要 TestFlight（production 推送）：用分发证书 + TF profile 重签 unsigned IPA → altool 上传
  （重签脚本需扩展：用 `~/telegram-codesigning/profiles-appstore/` 的分发 profile；该目录+脚本在 TF 流程暂停时已删，可从 git 历史恢复）

## 五、关键文件与资产（全部已提交到 fork 的 personal/master 分支）

| 文件 | 用途 |
|---|---|
| `.github/workflows/unsigned-ipa.yml` | AyuGram 式云构建工作流（含全部修复，已验证跑通） |
| `.github/workflows/testflight.yml` | 旧 TF 路线（免费机型不可行，留档） |
| `.github/workflows/diag.yml` | runner 磁盘诊断工作流 |
| `build-system/personal-configuration.json` | 个人构建配置（com.sweetpt.Telegram, team D7A8G8U3NT, api_id=8） |
| `build-system/personal/patch-rules-apple.py` | rules_apple 运行时 patch/restore（profile 处理豁免） |
| `build-system/personal/resign-install.sh` | 未签名 IPA 重签装机脚本（已实测跑通，见坑 #11） |
| `PERSONAL-BUILD-NOTES.md` | 全程操作手册与历史 |
| `~/telegram-codesigning/profiles/` | 7 个开发描述文件（2027-12 前有效） |
| GitHub 仓库 | github.com/brucefengmm/Telegram-iOS（fork，分支 personal/master，已推送全部提交） |

## 六、已修复的问题清单（勿重复踩坑）

1. **fork 子模块 URL 404**：tgcalls 用相对 URL `../tgcalls.git` → fork 下解析为 brucefengmm/tgcalls（不存在）→
   checkout 前注入 `git config --global url."https://github.com/TelegramMessenger/tgcalls.git".insteadOf ...`（相对+解析后两种形式都要）
2. **runner 磁盘 190G 只剩 45G**：删模拟器运行时镜像 21G（`/Library/Developer/CoreSimulator/Images`，注意 simctl runtime list 显示为空但文件在）+ 6 个多余 Xcode（**只删真实目录，绝不可删 Xcode_27.3* 软链接**——删了 bazel 会回退到 CommandLineTools）+ 预装工具链
3. **dav1d 硬编码 sysroot**：`arm64-iPhoneOS.meson` 硬编码 `/Applications/Xcode.app/...`——确保该路径存在（损坏时重建软链接到 Xcode_27.3.app）
4. **Metal 工具链缺失**：Xcode 26+ 拆分独立组件 → `xcodebuild -downloadComponent MetalToolchain` + 轮询等待异步挂载
5. **Make.py `--bazelArguments` 是死参数**（定义了但从未消费）→ 并发等限制用 `.bazelrc` 注入实现
6. **尾部签名 jetsam SIGKILL（真分发签名路线）**：3 次实验（并行/jobs=2/串行化）均在同一点死亡 → 免费机型内存不够，**已放弃该路线**
7. **Telegram 官方仓库的 fork：workflow_dispatch 触发要求工作流文件存在于默认分支** → `git push fork personal:master` 同步
8. **Xcode 选择与磁盘清理自相矛盾（Metal 步骤秒挂）**：versions.json 钉 27.1，select 步骤把
   `DEVELOPER_DIR=/Applications/Xcode_27.1.app` 写进 `GITHUB_ENV`，而清理步骤删掉 Xcode_27.1 真实目录（只留
   27.3 软链）→ Metal 步骤继承失效路径 `xcrun: error: missing DEVELOPER_DIR path`。修复：select 步骤直接选
   27.3（Make.py 已带 `--overrideXcodeVersion`，本机 27.3 编出过合格 IPA），全流程统一 27.3
9. **fork 的 personal 分支曾与本地历史分叉（改写过的旧提交）**：push 被拒 non-fast-forward 时先
   `git diff fork/personal HEAD` 比对树，确认本地领先后 `--force-with-lease` 覆盖；workflow_dispatch
   用 `--ref personal` 即可（yml 修复推上 personal 后不再依赖 master）
10. **dav1d sysroot（坑 #3 在 runner 上的形态，run 50702054012 的唯一失败点）**：设备 arm64 用 dav1d 上游
   `package/crossfiles/arm64-iPhoneOS.meson`，`isysroot` 和 `root` 都硬编码 `/Applications/Xcode.app`，
   且 `build-dav1d-bazel.sh` 只对 sim/macos 重写路径 → runner 上该名字不存在 → clang 拿到无效 sysroot →
   `stdlib.h file not found`。修复：清理步骤里 `sudo ln -sfn /Applications/Xcode_27.3.app
   /Applications/Xcode.app`。上次 run 其余 14,236/14,830 动作全部通过，说明修这一处即可完成构建
11. **重签脚本的扩展 bundle id 剥前缀错误（首次实跑发现）**：原脚本按 `TEAM.` / `cs.Telegram` 剥
   `com.sweetpt.Telegram.BroadcastUpload` 的前缀，两者都对不上 → 6 个扩展全部找不到 profile。修复：
   从 IPA 主 app 的 Info.plist 读真实 bundle id（`defaults read "$APP/Info" CFBundleIdentifier`）再剥，
   自适配任何 bundle_id 配置

## 七、已放弃路线的原因记录（供决策参考）

- **TestFlight 直接路线**（真分发签名 + Apple Distribution cert）：3 次在尾部签名阶段 codesign 被
  jetsam SIGKILL（并行/jobs=2/串行签名三种配置均失败）→ 免费 runner 7GB 内存不够。恢复该路线需要：
  xcode-27-xlarge 付费机型（~$30/次，需 GitHub billing）或本地 Mac 编译上传（本地已验证能编出合格 IPA）
- API 创建的第三张分发证书 X636RV88TG（私钥 /tmp/tf-dist.key，已失效/临时）——TestFlight 路线重启时重新创建即可

## 八、当前状态与后续（全部完成 ✅）

**闭环已实测验证**（2026-12-21）：云构建 → 下载校验 → 重签 → devicectl 装机 → 手机上登录使用正常。

1. **装机已完成**：Run 50729697034 的重签 IPA 已装上 Bruce iPhone 18 Pro 并实测可用
   （有效期至 2027-12-03，由 Apple Development 证书决定；描述文件到 2027-12-19）
2. **月度续期**：workflow 每月 1 日 UTC 02:00 自动构建新 unsigned IPA；每年 12 月前重签安装一次
   即可（第三节流程，约 10 分钟，无 7 天限制——付费账号 + 开发证书 + 设备 UDID 注册）
3. **想要 TestFlight（production 推送）**：用分发证书 + TF profile 重签 unsigned IPA → altool 上传
   （重签脚本需扩展：用 `~/telegram-codesigning/profiles-appstore/` 的分发 profile；该目录+脚本在 TF 流程暂停时已删，可从 git 历史恢复）
