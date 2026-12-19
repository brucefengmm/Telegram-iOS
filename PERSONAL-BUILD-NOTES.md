# Telegram-iOS 个人构建说明（2026-12-19）

目标：从官方源码 https://github.com/TelegramMessenger/Telegram-iOS 构建个人版 Telegram 并安装到 "Bruce iPhone18 pro"。

## 结论
- 仓库：官方 master 分支（commit 4334a025），App 版本 13.5，构建系统为 **Bazel 9.2.0**（`build-system/Make/Make.py`），要求 Xcode 27.1（本机 27.3，用 `--overrideXcodeVersion` 绕过）。
- 签名：参考 opencode-mobile 项目，用你的团队 **D7A8G8U3NT**（Shenzhen Hongshu Technology Co., Ltd.，付费账号，证书有效期至 2027-12）。
- Bundle ID：`com.sweetpt.Telegram`（官方 `ph.telegra.Telegraph` 已被注册无法使用）。

## 仓库内的本地修改（git diff 可见）
1. `build-system/personal-configuration.json`（新增）：个人构建配置（bundle_id、team_id、api_id/api_hash、关闭 siri/icloud）。
2. `build-system/Make/Make.py`：`--xcodeManagedCodesigning` 时不再强制排除扩展 targets。
3. `build-system/Make/BuildConfiguration.py`：XcodeManagedCodesigningSource 的 aps-environment 返回 `development`（保留推送通知）。
4. `Telegram/BUILD`：为 6 个扩展 targets 增加 Xcode 托管签名 profile 定义（仿主 App 的 `Telegram_xcode_profile` 模式）。
5. 根目录辅助脚本：`make-fake-profiles.py`（模拟器假 profile）、`fix-submodules.sh`、`fetch-tarballs.sh`（网络问题时的子模块修复）。
6. 仓库本地 git 配置：`url.https://gh-proxy.com/...` insteadOf github.com（克隆加速）。

## 网络说明
GitHub 直连不稳定（时通时不通）。大文件下载使用了 gh-proxy.com 镜像；子模块 tinyasr/tinylid/webrtc/wallet-engine/dav1d 最终通过 codeload tarball 直链获取**固定 commit 快照**（这些目录没有 .git 元数据，但构建只需要文件）。

## 签名材料（关键成果）
通过迷你工程 ~/mini-provision（自写 project.pbxproj）+ `xcodebuild -allowProvisioningUpdates` 让 Xcode 自动完成：
- 注册了 7 个 App ID：com.sweetpt.Telegram{,.Share,.NotificationContent,.NotificationService,.Widget,.SiriIntents,.BroadcastUpload}
- 团队上创建了 App Group：`group.com.sweetpt.Telegram`
- 启用了 Push Notifications 能力（主 App）
- 生成 7 个开发描述文件（含两台 iPhone 设备，有效期 2027-12-19），已归档到 `~/telegram-codesigning/profiles/`：
  Telegram / Share / NotificationContent / NotificationService / Widget / Intents(SiriIntents) / BroadcastUpload

## 真机构建命令
```sh
python3 build-system/Make/Make.py --overrideXcodeVersion \
  --cacheDir ~/telegram-bazel-cache build \
  --configurationPath build-system/personal-configuration.json \
  --codesigningInformationPath ~/telegram-codesigning \
  --buildNumber=1 --configuration=debug_arm64
```
产物：`bazel-bin/Telegram/Telegram.ipa`

## 安装到手机
```sh
xcrun devicectl device install app --device 00008160-0014284A22980036 <解包后的 Telegram.app 或 ipa>
```
设备已配对：Bruce iPhone18 pro（00008160-0014284A22980036）。

## TestFlight 分发（2026-12-19 起启用）

- App Store Connect：**Telegram Personal**（app id 6849444508，bundle com.sweetpt.Telegram，团队 D7A8G8U3NT）
- 配置：`build-system/personal-tf-configuration.json`（is_appstore_build=true）
- 描述文件脚本：`build-system/personal/tf-profiles.mjs`（重建 7 个 App Store 分发 profile 到 `~/telegram-codesigning/profiles-appstore/profiles/`）
- 测试员脚本：`build-system/personal/tf-testers.mjs`（内部组 "Internal Testers"，3 个 ADMIN 账号自动有权限）
- 编译上传：
```sh
python3 build-system/Make/Make.py --overrideXcodeVersion \
  --cacheDir ~/telegram-bazel-cache build \
  --configurationPath build-system/personal-tf-configuration.json \
  --codesigningInformationPath ~/telegram-codesigning/profiles-appstore \
  --buildNumber=2 --configuration=release_arm64   # buildNumber 每次上传 +1
xcrun altool --upload-app -f bazel-bin/Telegram/Telegram.ipa -t ios \
  --apiKey SSLGZSQ474 --apiIssuer 8e378adb-df24-404c-8669-72d39032539a
```
- 已上传 build 2（2026-12-19，processingState=VALID）
- **每个构建 90 天有效期**，到期重新编译上传（buildNumber +1）
- 推送通知为 production APNS，真正可用
- GitHub 备份：github.com/brucefengmm/Telegram-iOS 分支 `personal`（远程名 `fork`）；上游拉取走镜像 `origin`

## 备注
- api_id=8/api_hash 是 Telegram 官方公开的桌面端凭据（来自仓库 appstore-configuration.json），个人使用没有问题。
- 描述文件一年有效；设备 UDID 已注册。若以后新增设备，重跑 ~/mini-provision 的 xcodebuild 命令刷新 profile 即可。
- 首次全量编译预计 1–2 小时（M6/12 核），后续增量构建很快。
