import { type Locator, type Page } from "@playwright/test";
import { type DashboardPage } from "../BasePage.ts";

/** The left navigation: page links, the project picker, the backend health line and the theme switch. */
export default class Sidebar {
  readonly root: Locator;
  readonly health: Locator;
  readonly projectSelect: Locator;
  readonly themeToggle: Locator;

  constructor(page: Page) {
    this.root = page.getByTestId("sidebar");
    this.health = this.root.getByTestId("backend-health");
    this.projectSelect = this.root.getByTestId("project-select");
    this.themeToggle = this.root.getByTestId("theme-toggle");
  }

  link(target: DashboardPage): Locator {
    return this.root.getByTestId(`nav-${target}`);
  }

  async goTo(target: DashboardPage): Promise<void> {
    await this.link(target).click();
  }
}
