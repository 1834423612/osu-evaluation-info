# 产品

<!-- impeccable:product-schema 1 -->

[English](PRODUCT.md) · 简体中文 · [设计系统](DESIGN.zh-CN.md) · [文档目录](docs/zh-CN/README.md)

## Platform

web

## Users

查询俄亥俄州立大学课程和教师、整理选课、学期规划与日历的读者。管理员通过独立账号权限核对来源关联并维护服务。

## Product Purpose

WahO! 是支持英文与简体中文的响应式课程工作区。读者可搜索目录、查看班次与大纲、比较分别标明来源的教学评价，并收藏或规划课程。

## Operating Context

课程搜索是首页。教师库、收藏工作区、学期规划、日历、字段说明与方法文档相互连接。无需账号即可在本机收藏；账号同步和公开分享需要显式操作。读者阅读时按需请求翻译，失败时保留原文。

## Capabilities and Constraints

- 官方目录和大纲读取具有单独标明的归档回退；选课人数通过独立的新鲜官方读取获取。
- 官方 SEI、SSLE 保留各自量表与身份。RMP 资料和评论是另一来源；同名或相同课程标签不证明官方授课关系。
- 收藏、分类、规划与日历使用现有版本化格式。同步冲突需要显式选择；导入与修改遵守容量及事务规则。
- 生产管理权限由已验证账号与当前数据库角色决定。管理员可授予 AI 限时的绑定数据只读或发布权限，也可逐项审核 AI 提案。
- 历史数据与完整目录浏览依赖 PostgreSQL，本机持久工作依赖浏览器存储。部分官方或翻译服务可能不可用。

## Brand Commitments

英文名称为 WahO!，中文名称为蛙O！现有青蛙形象作为辅助资源。两种语言都用直接的操作、事实和状态标签，不虚构机构背书或证据。

## Evidence on Hand

来源契约与限制见[课程运维](docs/zh-CN/catalog/operations.md)、[评价方法](docs/zh-CN/evaluations/methodology.md)、[RMP 映射](docs/zh-CN/rmp/mapping.md)与[大纲运维](docs/zh-CN/syllabus/operations.md)。带日期的审计与本地基准仅描述记录条件，不保证当前覆盖率或性能。

## Product Principles

- 来源、时间和不确定性影响判断时予以保留。
- 保持本机工作可用，上传、发布与冲突解决均为显式操作。
- 兼容改进保留已有保存格式和文档化 API 契约。
- 私有身份和安全数据与可选的公开署名单独保护。

## Accessibility & Inclusion

支持英文、简体中文、响应式布局、键盘操作、可见焦点和减少动态效果偏好。控件含义不能仅依赖颜色；可选服务失败时保留阅读内容。
