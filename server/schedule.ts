import { RRuleTemporal } from "rrule-temporal";
import { CronExpressionParser } from "cron-parser";
import type { Task } from "../shared/types.ts";
import { check, required } from "./store.ts";

export function repeat(rule: string, now = Date.now()) {
  const expression = required(rule, 3000).replaceAll("\r\n", "\n");
  const lines = expression.split("\n");
  check(
    lines.length === 2 &&
      /^DTSTART(?::\d{8}T\d{6}Z|;TZID=[A-Za-z0-9_+./-]+:\d{8}T\d{6})$/.test(
        lines[0],
      ) &&
      lines[1].startsWith("RRULE:"),
    "需要包含时区的 DTSTART 和 RRULE 两行",
  );
  const keys = new Map<string, string>();
  for (const part of lines[1].slice(6).split(";")) {
    const [key, value, extra] = part.split("=");
    check(value && !extra && !keys.has(key), "重复或无效的 RRULE 字段");
    keys.set(key, value);
  }
  const freq = keys.get("FREQ");
  check(
    ["MINUTELY", "HOURLY", "DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(
      freq,
    ),
    "最短频率为每分钟",
  );
  const count = keys.get("COUNT");
  if (count)
    check(
      /^\d+$/.test(count) && Number(count) > 0 && Number(count) <= 1000,
      "COUNT 范围为 1–1000",
    );
  if (keys.has("UNTIL"))
    check(
      !count && /^\d{8}T\d{6}Z$/.test(keys.get("UNTIL")),
      "UNTIL 须为 UTC 时间且不能与 COUNT 共用",
    );
  if (keys.has("INTERVAL"))
    check(
      /^\d+$/.test(keys.get("INTERVAL")) &&
        Number.isSafeInteger(Number(keys.get("INTERVAL"))) &&
        Number(keys.get("INTERVAL")) > 0,
      "INTERVAL 须为正整数",
    );
  const ordinal = keys
    .get("BYDAY")
    ?.split(",")
    .some((day) => /\d/.test(day));
  if (keys.has("BYMONTHDAY") || ordinal)
    check(
      freq === "MONTHLY" || freq === "YEARLY",
      "月内日期和第几个星期仅适用于每月或每年",
    );
  if (keys.has("BYWEEKNO") || keys.has("BYYEARDAY"))
    check(freq === "YEARLY", "年内的周数和天数仅适用于每年");
  check(!ordinal || !keys.has("BYWEEKNO"), "带序号的星期不能搭配周数");
  if (keys.has("BYSETPOS"))
    check(
      [...keys.keys()].some((k) => k.startsWith("BY") && k !== "BYSETPOS"),
      "BYSETPOS 缺少其他日期或时间选择条件",
    );
  let candidates = 1;
  for (const [key, values] of keys) {
    if (!key.startsWith("BY")) continue;
    check(
      !["MINUTELY", "HOURLY"].includes(freq),
      "分钟和小时规则不接受 BY 字段",
    );
    const n = values.split(",").length;
    if (key === "BYSECOND") check(n === 1, "BYSECOND 只允许一个值");
    if (key === "BYSETPOS") check(n <= 31, "BYSETPOS 最多 31 项");
    else candidates *= n;
  }
  check(candidates <= 10080, "重复规则的候选项过多");
  const ruleSet = new RRuleTemporal({
    rruleString: expression,
    strict: true,
    maxIterations: 20000,
  });
  return ruleSet.next(new Date(now))?.epochMilliseconds;
}
export function nextTime(task: Partial<Task>, now = Date.now()) {
  if (task.rrule) {
    const next = repeat(task.rrule, now);
    check(next > now, "规则没有未来的执行时间");
    return next;
  }
  if (task.cron) {
    check(task.cron.trim().split(/\s+/).length === 5, "请填写五段 Cron");
    return CronExpressionParser.parse(task.cron, {
      currentDate: now,
      tz: task.zone || "Asia/Shanghai",
      strict: false,
    })
      .next()
      .getTime();
  }
  if (task.interval) {
    check(
      Number.isInteger(task.interval) &&
        task.interval >= 1 &&
        task.interval <= 525600,
      "间隔须为 1 至 525600 的整数分钟",
    );
    return now + task.interval * 60000;
  }
  check(Number.isSafeInteger(task.at) && task.at > now, "请选择未来时间");
  return task.at;
}
