# Welcome to your Lovable project

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS

## 当前账号与部署状态

- 本项目有两种运行方式：在 Lovable 上运行时使用 Lovable Cloud 数据库和 Outlook 连接器；独立部署时使用本机 SQLite、本地文件和自己的微软应用直连，不依赖任何 Lovable 服务。独立部署步骤见 `DEPLOY.md`。
- 登录使用本项目自己的 `staff_accounts`（账号密码），不再使用 Lovable Auth 账号访问业务数据。旧账号不自动转换成本地账号；原有邮件和台账保留。
- 首次管理员登录账号为 `admin`，初始密码由项目负责人通过 Secrets 保存为 `ADMIN_INITIAL_PASSWORD`（至少 12 位）。只有账号表为空时，这个密码才能初始化管理员。初始化后修改管理员密码请使用页面里的“修改密码”。
- `SESSION_SECRET`（至少 32 位随机值）只在服务器使用，用于加密登录 cookie；部署时需妥善保管，更换后所有登录失效。不要在聊天、代码或日志里保存这两个秘密。
- 所有本地账号均为法务对接人，可以处理同一邮箱并管理设置。系统设置可以添加人员、修改姓名、重置他人密码和启用/停用；新增/重置密码只展示一次，首次登录必须修改。
- 邮件处理不再调用任何 AI：摘要为正文开头（最多 80 字），类别默认“其他”；律师信息使用名单与规则自动隐去。历史摘要不会重写。发送仍需人工确认，附件内部的联系信息仍需人工检查。
- 钉钉登录与按邮箱查询组织信息计划后续接入。
