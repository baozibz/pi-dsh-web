import type { Page } from "playwright-core";

export const checkNote = "核对 note.txt 当前编号";
export const checkReport = "确认报告格式";
export const updateReport = "更新报告中的编号";
export function card(page: Page, title: string) {
  return page
    .locator("#teamRows article")
    .filter({ has: page.locator("strong", { hasText: title }) });
}

export async function populateBoard(page: Page) {
  await page.click("#bar [data-act=agents]");
  await page.click("dialog [data-act=team]");
  for (const [title, scope] of [
    [checkNote, "reports"],
    [checkReport, ""],
    [updateReport, "reports/status.md"],
  ]) {
    await page.locator("dialog button.primary[data-act=boardItem]").click();
    await page.fill("dialog [name=title]", title);
    await page.fill("dialog [name=scopes]", scope);
    if (title === updateReport) {
      await page.getByRole("checkbox", { name: checkNote }).check();
      await page.getByRole("checkbox", { name: checkReport }).check();
    }
    await page.locator("dialog button.primary").click();
    await card(page, title).waitFor();
    if (title === checkNote) {
      await card(page, title).locator("[data-act=board-claim]").click();
      await card(page, title).getByText("进行中", { exact: true }).waitFor();
    }
  }
  await card(page, updateReport)
    .getByText(/前置已完成 0 \/ 2/)
    .waitFor();
  await card(page, updateReport)
    .getByText(/写入范围重叠/)
    .waitFor();
}
