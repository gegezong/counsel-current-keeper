# 法务对接台 · 独立部署说明

这份说明用于把系统放到自己的电脑或公司服务器上运行。独立运行时：

- 数据保存在一个 SQLite 文件里，图片和附件保存在同一个文件夹下，不使用任何云数据库；
- 邮箱通过你们自己登记的微软应用直接连接微软，不经过 Lovable；
- 登录使用系统自己的账号密码；
- 不调用任何 AI。

## 一、准备

- Node.js 22.13 或更高版本（推荐 24）。不需要另外安装数据库。
- 一个微软应用的“应用程序(客户端) ID”和“客户端密码的值”（见第四节）。

## 二、安装与启动

```sh
npm install
npm run build:standalone
```

把 `standalone.env.example` 复制为 `.env.standalone.local`，填写里面的值，然后：

```sh
npm run start:standalone
```

浏览器打开 `APP_BASE_URL`（默认 http://localhost:3000），用账号 `admin` 和 `ADMIN_INITIAL_PASSWORD` 里的初始密码登录，登录后请立即在页面左下角修改密码。

启动后系统每 10 分钟自动收取一次邮件（只入账、生成草稿，不会自动发信）。

## 三、配置项

| 名称 | 说明 |
| --- | --- |
| `DATA_DIR` | 数据文件夹。里面的 `legal-desk.db` 是全部台账数据，`files/` 是留存的图片和附件。 |
| `APP_BASE_URL` | 系统访问地址，同时决定微软回调地址。 |
| `PORT` | 端口，默认 3000。 |
| `SESSION_SECRET` | 至少 32 位随机字符，用于加密登录状态和保存的邮箱授权。 |
| `CRON_SECRET` | 至少 16 位随机字符，定时同步使用。 |
| `ADMIN_INITIAL_PASSWORD` | 管理员初始密码，至少 12 位，只在没有任何账号时生效一次。 |
| `MS_CLIENT_ID` | 微软应用的“应用程序(客户端) ID”。 |
| `MS_CLIENT_SECRET` | 微软应用“客户端密码”的值。 |
| `MS_TENANT` | 个人 outlook.com 邮箱填 `consumers`；公司 Microsoft 365 邮箱填公司的租户 ID；两种都要支持填 `common`。 |
| `SYNC_INTERVAL_MINUTES` | 自动收信间隔，默认 10。 |

## 四、微软应用需要怎样登记

在 Microsoft Entra 后台“应用注册”里新建应用后：

1. “身份验证”→ 添加平台“Web”，重定向 URI 填 `APP_BASE_URL` 加上 `/api/mail-auth/callback`，例如 `http://localhost:3000/api/mail-auth/callback`。系统设置的“对接邮箱”里会显示应填写的完整地址。
2. “证书和密码”→ 新建客户端密码，复制“值”。
3. “API 权限”→ Microsoft Graph → 委托的权限，添加 `Mail.ReadWrite`、`Mail.Send`、`offline_access`、`User.Read`。

微软只接受 `https://` 开头的回调地址，唯一的例外是 `http://localhost`。如果内网没有 https：把 `APP_BASE_URL` 保持为 `http://localhost:端口`，在服务器本机的浏览器里打开系统并完成一次“连接微软邮箱”即可；其他同事仍然可以用服务器的内网地址访问系统。

填好并重启后，登录系统 →“系统设置”→“对接邮箱”→“连接微软邮箱”，用对接邮箱登录微软并同意授权。授权保存在本机数据库里（已加密），之后自动续期。

## 五、把现有数据搬过来

1. 在现在的系统里登录 →“系统设置”→“数据备份与迁移”→“下载全部数据备份”，得到一个 ZIP 文件。
2. 在新部署的系统里登录 →“系统设置”→“数据备份与迁移”→“导入备份”，选择这个 ZIP。

导入只能在全新的系统里进行（还没有律师、事项和邮件）。登录账号不会迁移，其他对接人需要在新系统里重新添加。

## 六、日常备份

停止服务后，把整个 `DATA_DIR` 文件夹复制走即可；也可以随时在页面上“下载全部数据备份”。

## 七、目前还没有的功能

- 钉钉登录和按钉钉通讯录自动填写分公司、部门、咨询人：等钉钉应用创建并授权后再接入。
