import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { Session } from "../../shared/types.ts";
import type { ToolHost } from "../ports.ts";
import { tool, str } from "../tool.ts";
import { catalog } from "../../shared/catalog.ts";
import { builtins } from "../builtins.ts";
import { check, uuid } from "../store.ts";
export async function pluginTools(host: ToolHost, s: Session, root: string) {
  const db = host.db;
  const items: AgentTool[] = [];
  for (const plugin of builtins) {
    if (!host.extensions.allowed(plugin.id, s)) continue;
    const registered = await plugin.create(host, s, root);
    items.push(
      ...registered.map((t): AgentTool => ({
        ...t,
        execute: (...args) => {
          check(host.extensions.allowed(plugin.id, s), "该工具组已停用");
          return t.execute(...args);
        },
      })),
    );
  }

  if (s.profile === "minimal" || s.profile === "chat") return items;
  items.push(
    tool(
      "plugin_list",
      "List local plugins and available built-in extensions",
      {},
      () => ({
        installed: db
          .all("plugins")
          .map(({ name, type, enabled }) => ({ name, type, enabled })),
        extensions: host.extensions
          .list()
          .map(({ id, name, enabled, running, profiles, tools, source }) => ({
            id,
            name,
            enabled,
            running,
            profiles,
            tools,
            source,
          })),
        available: catalog.map((p) => p.name),
      }),
    ),
    tool(
      "plugin_install",
      "Install a builtin catalog item after confirmation",
      { name: str },
      async (a, signal) => {
        const item = catalog.find((p) => p.name === a.name);
        check(item, "仅支持安装本地目录中的插件");
        await host.approvals.ask(
          s,
          "安装插件",
          item.name + "\n" + item.content,
          signal,
        );
        signal?.throwIfAborted();
        check(
          !db.all("plugins").some((p) => p.name === item.name),
          "插件已安装",
        );
        db.put("plugins", { ...item, id: uuid(), enabled: true });
        host.emit("refresh", {});
        return item.name;
      },
    ),
    tool(
      "plugin_manager",
      "Enable or disable an installed tool group or trusted local extension after explicit approval. Affects all sessions in its configured profiles from next turn. List first with plugin_list.",
      { id: str, action: { type: "string", enum: ["enable", "disable"] } },
      async (a, signal) => {
        const p = host.extensions.list().find((x) => x.id === a.id);
        check(p && ["enable", "disable"].includes(a.action), "插件或操作无效");
        const enabling = a.action === "enable";
        check(p.enabled !== enabling, "该插件已经处于请求状态");
        await host.approvals.ask(
          s,
          enabling ? "启用插件" : "停用插件",
          [
            p.name + " · " + p.id + " · " + p.version,
            "影响所有会话的模式 " + p.profiles.join(", "),
            enabling && p.source !== "builtin"
              ? "会以服务账号执行可信 Node.js 代码，具有主机权限。版本 " +
                p.revision
              : "",
          ]
            .filter(Boolean)
            .join("\n"),
          signal,
        );
        await host.extensions.change(
          { action: a.action, id: p.id, revision: p.revision },
          signal,
        );
        return "Applied for subsequent turns";
      },
    ),
  );
  return [...items, ...host.extensions.tools(host.approvals, s, root)];
}
