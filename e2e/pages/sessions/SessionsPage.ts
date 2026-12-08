import { type Locator, type Page } from "@playwright/test";
import BasePage from "../BasePage.ts";
import Timeline from "../components/Timeline.ts";

export default class SessionsPage extends BasePage {
  readonly sessions: Locator;
  readonly detail: Locator;
  readonly detailSessionId: Locator;
  readonly detailTimeline: Timeline;
  readonly searchToggle: Locator;
  readonly searchInput: Locator;
  readonly modifiedFiles: Locator;
  readonly diff: Locator;
  readonly stepInput: Locator;
  readonly stepTitle: Locator;
  readonly stepOutput: Locator;
  readonly searchButton: Locator;
  readonly results: Locator;
  readonly resultsTimeline: Timeline;

  constructor(page: Page) {
    super(page);
    this.sessions = page.getByTestId("session-list").getByTestId("session-item");
    this.detail = page.getByTestId("session-detail");
    this.detailSessionId = this.detail.getByTestId("session-id");
    this.detailTimeline = new Timeline(this.detail);
    this.searchToggle = page.getByTestId("search-toggle");
    this.searchInput = page.getByTestId("search-input");
    this.modifiedFiles = this.detail.getByTestId("modified-files");
    this.diff = this.detail.getByTestId("diff");
    this.stepInput = this.detail.getByTestId("step-input");
    this.stepTitle = page.getByTestId("step-title");
    this.stepOutput = this.detail.getByTestId("step-output");
    this.searchButton = page.getByTestId("search-submit");
    this.results = page.getByTestId("search-results");
    this.resultsTimeline = new Timeline(this.results);
  }

  async goto(): Promise<void> {
    await this.open("sessions");
  }

  file(path: string): Locator {
    return this.modifiedFiles.getByRole("button", { name: path });
  }

  session(agentName: string): Locator {
    return this.sessions.filter({ hasText: agentName });
  }

  async pick(agentName: string): Promise<void> {
    await this.session(agentName).click();
  }

  /** The search sits behind a button so the session view keeps the screen; a search in the address opens it. */
  async searchAllEvents(text: string): Promise<void> {
    if (!(await this.searchInput.isVisible())) await this.searchToggle.click();
    await this.searchInput.fill(text);
    await this.searchButton.click();
  }
}
