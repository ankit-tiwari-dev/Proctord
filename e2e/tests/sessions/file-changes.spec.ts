import { test, expect } from "../../fixtures/baseFixtures.ts";

test.describe("file changes in a session", { tag: ["@regression", "@sessions"] }, () => {
  test.beforeEach(async ({ allPages }) => {
    await allPages.sessionsPage.goto();
    await allPages.sessionsPage.pick("Claude Code");
  });

  test("the files the agent edited or wrote are listed with their diff", { tag: "@smoke" }, async ({ allPages }) => {
    const { sessionsPage } = allPages;
    await expect(sessionsPage.file("src/billing.ts")).toBeVisible();
    await expect(sessionsPage.file("src/money.ts")).toBeVisible();
    await expect(sessionsPage.diff).toContainText("assertPositive(amount);");
    await expect(sessionsPage.diff).toContainText("Run the billing tests before pushing this change.");
    await sessionsPage.file("src/money.ts").click();
    await expect(sessionsPage.diff).toContainText("export type Cents = number;");
  });

  test("picking a step shows what the agent sent and what came back", async ({ allPages }) => {
    const { sessionsPage } = allPages;
    await sessionsPage.detailTimeline.row("src/billing.ts").first().click();
    await expect(sessionsPage.stepInput).toContainText("src/billing.ts");
    await expect(sessionsPage.stepOutput).toContainText("assertPositive(amount);");
    await expect(sessionsPage.stepOutput).toContainText("The file src/billing.ts has been updated.");
  });

  test("a prompt shows the developer's words, and a command its line and what it printed", async ({ allPages }) => {
    const { sessionsPage } = allPages;
    await sessionsPage.detailTimeline.row("Prompt").click();
    // regression: a prompt row titled itself with the tool name the seeder gave it, "Bash".
    await expect(sessionsPage.stepTitle).toHaveText(/^Prompt/);
    await expect(sessionsPage.stepInput).toContainText("Make charge() take the customer explicitly");
    await sessionsPage.detailTimeline.row("npm test").first().click();
    await expect(sessionsPage.stepInput).toContainText("npm test");
    await expect(sessionsPage.stepOutput).toContainText("exit code 0");
    await expect(sessionsPage.stepOutput).toContainText("ℹ pass 14");
  });

  test("a blocked call says it never ran", async ({ allPages }) => {
    const { sessionsPage } = allPages;
    await sessionsPage.detailTimeline.row("rm -rf ../shared").click();
    await expect(sessionsPage.stepOutput).toContainText("the call was blocked, so it never ran");
  });

  test("a file a blocked call named is shown apart from the changes", async ({ allPages }) => {
    const { sessionsPage } = allPages;
    await sessionsPage.pick("Codex");
    await expect(sessionsPage.modifiedFiles).toContainText(".env");
    await expect(sessionsPage.modifiedFiles).toContainText("read blocked ×1");
  });
});
