# 🎬 流媒体解锁测试

**Shadowrocket 模块** · 基于当前出口节点的流媒体服务可用性与地区判定工具

开启模块后打开 https://streaming.test
即可检测当前节点对 Netflix、Disney+、YouTube、ChatGPT、TikTok 等 38 项服务的解锁情况：支持点击卡片逐个检测，也可一键串行检测全部；每项显示解锁状态、地区、耗时与详情，完整检测日志可展开查看并复制报告，方便排查节点解锁与地区问题。



---

## ✨ 功能

<p align="center">
  <img src="Streaming/preview-1.jpg" width="300" alt="流媒体解锁测试主页">
  <img src="Streaming/preview-2.jpg" width="300" alt="单项检测详情">
</p>

- 逐个或一键串行检测 **38 项**流媒体服务
- 覆盖 Netflix、Disney+、YouTube、ChatGPT、TikTok、Spotify 等
- 显示当前出口 IP、地区与解锁状态
- 官方图标 + Liquid Glass 界面，完整检测日志可折叠查看

## 📥 安装

模块添加方法：复制下方地址，打开 Shadowrocket「配置」→ 当前配置 →「模块」→ 右上角「+」→ 粘贴地址 → 完成，然后开启该模块。

```
https://raw.githubusercontent.com/huskydsb/Shadowrocket/main/Sgmodule/流媒体解锁测试.module
```

## 🚀 使用

使用前提：安装证书并开启 HTTPS 解密。

1. 安装证书：Shadowrocket「设置」→「证书」→「生成新的 CA 证书」→「安装证书」，按提示在系统「设置」→「通用」→「VPN 与设备管理」中安装描述文件，再到「关于本机」→「证书信任设置」中开启完全信任
2. 开启 HTTPS 解密：Shadowrocket「配置」→ 当前配置 →「HTTPS 解密」开启
3. 安装模块后开启模块
4. 打开 https://streaming.test
5. 点击单个服务检测，或一键串行检测全部
